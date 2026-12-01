import { useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, map } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationBillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/organizations/organization-billing-api.service.abstraction";
import { PaymentMethodType, PlanInterval, ProductTierType } from "@bitwarden/common/billing/enums";
import { ChangePlanFrequencyRequest } from "@bitwarden/common/billing/models/request/change-plan-frequency.request";
import { OrganizationSubscriptionResponse } from "@bitwarden/common/billing/models/response/organization-subscription.response";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ListResponse } from "@bitwarden/common/models/response/list.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  Button,
  Card,
  Dialog,
  DialogRef,
  DialogService,
  Hint,
  IconButton,
  ToastService,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { PreviewInvoiceClient } from "../../app/billing/clients/preview-invoice.client";
import { SubscriberBillingClient } from "../../app/billing/clients/subscriber-billing.client";
import { DEFAULT_TRIAL_LENGTH_DAYS } from "../../app/billing/constants";
import { PlanCardService } from "../../app/billing/services/plan-card.service";
import { PricingSummaryService } from "../../app/billing/services/pricing-summary.service";
import { PlanCard as PlanCardData } from "../../app/billing/shared/plan-card/plan-card.types";
import { PricingSummaryData } from "../../app/billing/shared/pricing-summary/pricing-summary.types";
import { BitwardenSubscriber } from "../../app/billing/types";

import { formatDollars } from "./billing-format";
import {
  BillingAddressFields,
  emptyBillingAddress,
  EnterBillingAddress,
  getBillingAddressFromFields,
} from "./enter-billing-address";
import {
  emptyPaymentMethod,
  EnterPaymentMethod,
  EnterPaymentMethodHandle,
  PaymentMethodFields,
} from "./enter-payment-method";
import { useLocale } from "./subscription-cards";

export type TrialPaymentDialogData = {
  organizationId: string;
  subscription: OrganizationSubscriptionResponse;
  productTierType: ProductTierType;
  initialPaymentMethod?: PaymentMethodType;
};

export const TRIAL_PAYMENT_METHOD_DIALOG_RESULT_TYPE = {
  CLOSED: "closed",
  SUBMITTED: "submitted",
} as const;

export type TrialPaymentDialogResultType =
  (typeof TRIAL_PAYMENT_METHOD_DIALOG_RESULT_TYPE)[keyof typeof TRIAL_PAYMENT_METHOD_DIALOG_RESULT_TYPE];

const ADDRESS_DEBOUNCE_MS = 500;

/** `TrialPaymentDialogComponent.open`. */
export function openTrialPaymentDialog(
  dialogService: DialogService,
  data: TrialPaymentDialogData,
): DialogRef<TrialPaymentDialogResultType, TrialPaymentDialogData> {
  return dialogService.open<TrialPaymentDialogResultType, TrialPaymentDialogData>(
    TrialPaymentDialog,
    { data },
  );
}

const PLAN_NAME_KEYS: Partial<Record<ProductTierType, string>> = {
  [ProductTierType.Enterprise]: "planNameEnterprise",
  [ProductTierType.Free]: "planNameFree",
  [ProductTierType.Families]: "planNameFamilies",
  [ProductTierType.Teams]: "planNameTeams",
  [ProductTierType.TeamsStarter]: "planNameTeamsStarter",
};

/** `getTierFromLegacyEnum` */
const tierOf = (organization: Organization) => {
  switch (organization.productTierType) {
    case ProductTierType.Families:
      return "families" as const;
    case ProductTierType.Teams:
      return "teams" as const;
    case ProductTierType.Enterprise:
      return "enterprise" as const;
  }
};

const isSecretsManagerTrial = (sub: OrganizationSubscriptionResponse | undefined) =>
  sub?.subscription?.items?.some((item) =>
    sub?.customerDiscount?.appliesTo?.includes(item.productId),
  ) ?? false;

const trialLengthOf = (sub: OrganizationSubscriptionResponse | undefined): number => {
  const { trialStartDate, trialEndDate } = sub?.subscription ?? {};
  if (!trialStartDate || !trialEndDate) {
    return DEFAULT_TRIAL_LENGTH_DAYS;
  }
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.round(
    (new Date(trialEndDate).getTime() - new Date(trialStartDate).getTime()) / msPerDay,
  );
};

const addressValid = (fields: BillingAddressFields) => !!fields.country && !!fields.postalCode;
const paymentValid = (fields: PaymentMethodFields) =>
  fields.type !== "bankAccount" || Object.values(fields.bankAccount).every(Boolean);

const errorMessage = (error: unknown) =>
  typeof error === "object" && error !== null && "message" in error
    ? (error as { message: string }).message
    : String(error);

type Loaded = {
  sub: OrganizationSubscriptionResponse;
  organization: Organization;
  currentPlan: PlanResponse;
  plans?: ListResponse<PlanResponse>;
  selectedInterval: PlanInterval;
};

/**
 * React port of `TrialPaymentDialogComponent` (`app-trial-payment-dialog`): asks a trialing
 * organization for a payment method before the trial ends, with a cadence choice and pricing summary.
 */
export function TrialPaymentDialog() {
  const data = useDialogData<TrialPaymentDialogData>();
  const ref = useDialogRef<TrialPaymentDialogResultType>();
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const toast = useService(ToastService);
  const organizationService = useService(OrganizationService);
  const organizationApi = useService(OrganizationApiServiceAbstraction);
  const accountService = useService(AccountService);
  const planCardService = useService(PlanCardService);
  const pricingSummaryService = useService(PricingSummaryService);
  const apiService = useService(ApiService);
  const organizationBillingApi = useService(OrganizationBillingApiServiceAbstraction);
  const subscriberBilling = useService(SubscriberBillingClient);
  const previewInvoice = useService(PreviewInvoiceClient);
  const config = useService(ConfigService);
  const vfo1 = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]),
    false,
  );

  const ctx = useRef<Loaded | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [planCards, setPlanCards] = useState<PlanCardData[]>([]);
  const [summary, setSummary] = useState<PricingSummaryData | null>(null);
  const [paymentFields, setPaymentFields] = useState<PaymentMethodFields>(emptyPaymentMethod);
  const [address, setAddress] = useState<BillingAddressFields>(emptyBillingAddress);
  const addressRef = useRef(address);
  useEffect(() => {
    addressRef.current = address;
  }, [address]);
  const paymentRef = useRef<EnterPaymentMethodHandle>(null);
  const currentPlanName = t(PLAN_NAME_KEYS[data.productTierType] ?? "planNameFree");

  const getEstimatedTax = async (state: Loaded): Promise<number> => {
    const fields = addressRef.current;
    if (!addressValid(fields)) {
      return 0;
    }
    const cadence =
      state.currentPlan.productTier !== ProductTierType.Families
        ? state.currentPlan.isAnnual
          ? "annually"
          : "monthly"
        : null;
    const tier = tierOf(state.organization);
    if (!tier || !cadence) {
      return 0;
    }
    const costs = await previewInvoice.previewTaxForOrganizationSubscriptionPlanChange(
      state.organization.id,
      { tier, cadence },
      getBillingAddressFromFields(fields),
    );
    return costs.tax;
  };

  const refreshPricingSummary = async () => {
    const state = ctx.current;
    if (!state) {
      return;
    }
    const estimatedTax = await getEstimatedTax(state);
    setSummary(
      await pricingSummaryService.getPricingSummaryData(
        state.currentPlan,
        state.sub,
        state.organization,
        state.selectedInterval,
        isSecretsManagerTrial(state.sub),
        estimatedTax,
      ),
    );
  };

  // `ngOnInit`
  useEffect(() => {
    let active = true;
    void (async () => {
      const sub = data.subscription ?? (await organizationApi.getSubscription(data.organizationId));
      if (sub?.plan == null) {
        throw new Error("Subscription plan is required");
      }
      const userId = await firstValueFrom(accountService.activeAccount$.pipe(map((a) => a?.id)));
      if (!userId) {
        throw new Error("User ID is required");
      }
      const organization = await firstValueFrom(
        organizationService.organizations$(userId).pipe(getOrganizationById(data.organizationId)),
      );
      if (!organization) {
        throw new Error("Organization not found");
      }
      const state: Loaded = {
        sub,
        organization,
        currentPlan: sub.plan,
        selectedInterval: PlanInterval.Annually,
      };
      const cards = await planCardService.getCadenceCards(
        state.currentPlan,
        sub,
        isSecretsManagerTrial(sub),
      );
      const billingAddress = await subscriberBilling.getBillingAddress({
        type: "organization",
        data: organization,
      });
      if (!active) {
        return;
      }
      ctx.current = state;
      setPlanCards(cards);
      if (billingAddress) {
        const { taxId, ...location } = billingAddress;
        const fields = { ...emptyBillingAddress(), ...location, taxId: taxId ? taxId.value : null };
        addressRef.current = fields;
        setAddress(fields);
      }
      setLoaded({ ...state });
      await refreshPricingSummary();
      state.plans = await apiService.getPlans();
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Country, postal code and tax id changes refresh the summary (debounced).
  useEffect(() => {
    if (!loaded) {
      return;
    }
    const timer = setTimeout(() => void refreshPricingSummary(), ADDRESS_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, address.country, address.postalCode, address.taxId]);

  const selectPlan = async () => {
    const state = ctx.current;
    if (!state) {
      return;
    }
    if (
      state.selectedInterval === PlanInterval.Monthly &&
      state.currentPlan.productTier == ProductTierType.Families
    ) {
      return;
    }
    const filtered = (state.plans?.data ?? []).filter(
      (plan) =>
        plan.productTier === state.currentPlan.productTier &&
        plan.isAnnual === (state.selectedInterval === PlanInterval.Annually),
    );
    if (filtered.length > 0) {
      state.currentPlan = filtered[0];
      setLoaded({ ...state });
    }
    try {
      await refreshPricingSummary();
    } catch (error) {
      const message = errorMessage(error);
      const translated = i18n.t(message);
      toast.showToast({
        title: "",
        variant: "error",
        message: !translated || translated === "" ? message : translated,
      });
    }
  };

  const setSelected = async (card: PlanCardData) => {
    const state = ctx.current;
    if (!state) {
      return;
    }
    state.selectedInterval = card.isAnnual ? PlanInterval.Annually : PlanInterval.Monthly;
    setPlanCards((cards) => cards.map((c) => ({ ...c, isSelected: !c.isSelected })));
    await selectPlan();
    await refreshPricingSummary();
  };

  const onSubscribe = async () => {
    const state = ctx.current;
    if (!state || !addressValid(address) || !paymentValid(paymentFields)) {
      paymentRef.current?.validate();
      return;
    }
    try {
      const paymentMethod = await paymentRef.current?.tokenize();
      if (!paymentMethod) {
        return;
      }
      const billingAddress = getBillingAddressFromFields(address);
      const subscriber: BitwardenSubscriber = { type: "organization", data: state.organization };
      await Promise.all([
        subscriberBilling.updatePaymentMethod(subscriber, paymentMethod, null),
        subscriberBilling.updateBillingAddress(subscriber, billingAddress),
      ]);
      if (state.currentPlan.type !== state.sub.planType) {
        const request = new ChangePlanFrequencyRequest();
        request.newPlanType = state.currentPlan.type;
        await organizationBillingApi.changeSubscriptionFrequency(data.organizationId, request);
      }
      toast.showToast({
        variant: "success",
        title: undefined,
        message: i18n.t("updatedPaymentMethod"),
      });
      await ref.close(TRIAL_PAYMENT_METHOD_DIALOG_RESULT_TYPE.SUBMITTED);
    } catch (error) {
      const message = errorMessage(error);
      toast.showToast({ variant: "error", title: undefined, message: i18n.t(message) || message });
    }
  };

  const tier = loaded?.currentPlan.productTier;
  const organization = loaded?.organization;
  const supportsTaxId = !!organization && organization.productTierType !== ProductTierType.Families;
  const features: string[] =
    tier === ProductTierType.Enterprise
      ? [
          t("includeEnterprisePolicies"),
          t("passwordLessSso"),
          t("accountRecovery"),
          organization?.canAccessSecretsManager
            ? t("unlimitedSecretsAndProjects")
            : t("customRoles"),
        ]
      : tier === ProductTierType.Teams
        ? [
            t("secureDataSharing"),
            t("eventLogMonitoring"),
            t("directoryIntegration"),
            ...(organization?.canAccessSecretsManager ? [t("unlimitedSecretsAndProjects")] : []),
          ]
        : tier === ProductTierType.Families
          ? [
              t("premiumAccounts"),
              t("unlimitedSharing"),
              t(vfo1 ? "createUnlimitedSharedFolders" : "createUnlimitedCollections"),
            ]
          : [];

  return (
    <Dialog
      titleContent={
        <span className="tw-font-medium">{t("subscribeToEnterprise", currentPlanName)}</span>
      }
      footer={
        <>
          <Button type="button" buttonType="primary" action={onSubscribe}>
            {t("subscribe")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={(): void => void ref.close(TRIAL_PAYMENT_METHOD_DIALOG_RESULT_TYPE.CLOSED)}
          >
            {t("later")}
          </Button>
        </>
      }
    >
      <p>
        {t(
          "subscribeEnterpriseSubtitleSpecificTrialLength",
          currentPlanName,
          trialLengthOf(loaded?.sub ?? data.subscription),
        )}
      </p>

      {features.length > 0 && (
        <ul className="bwi-ul tw-text-xs">
          {features.map((feature) => (
            <li key={feature}>
              <i className="bwi bwi-check tw-text-muted bwi-li" aria-hidden="true"></i> {feature}
            </li>
          ))}
        </ul>
      )}

      {tier !== ProductTierType.Families && (
        <div>
          <div className="tw-mb-3 tw-flex tw-justify-between">
            <h4 className="tw-text-lg tw-text-main">{t("selectAPlan")}</h4>
          </div>
          {planCards.length > 0 && (
            <div
              className={`tw-grid tw-grid-flow-col tw-gap-4 tw-mb-2 ${GRID_COLS[planCards.length] ?? ""}`}
            >
              {planCards.map((card, index) => (
                <PlanCard key={index} plan={card} onCardClicked={() => void setSelected(card)} />
              ))}
            </div>
          )}
        </div>
      )}

      <Typography as="h2" variant="h4">
        {t("paymentMethod")}
      </Typography>
      <EnterPaymentMethod ref={paymentRef} value={paymentFields} onChange={setPaymentFields} />
      <EnterBillingAddress
        scenario={{ type: "checkout", supportsTaxId }}
        value={address}
        onChange={setAddress}
      />
      {summary && <PricingSummary summaryData={summary} />}
    </Dialog>
  );
}

const GRID_COLS: Record<number, string> = {
  1: "tw-grid-cols-1",
  2: "tw-grid-cols-2",
  3: "tw-grid-cols-3",
  4: "tw-grid-cols-4",
};

/** React port of `PlanCardComponent` (`app-plan-card`). */
export function PlanCard({
  plan,
  onCardClicked,
}: {
  plan: PlanCardData;
  onCardClicked: () => void;
}) {
  const { t } = useI18n();
  const locale = useLocale();
  const containerClasses = plan.isDisabled
    ? "tw-cursor-not-allowed tw-bg-secondary-100 tw-font-normal tw-bg-blur tw-text-muted tw-block tw-rounded"
    : plan.isSelected
      ? "tw-cursor-pointer tw-block tw-rounded tw-border tw-border-solid tw-border-primary-600 tw-border-2 tw-rounded-lg hover:tw-border-primary-700 focus:tw-border-3 focus:tw-border-primary-700 focus:tw-rounded-lg"
      : "tw-cursor-pointer tw-block tw-rounded tw-border tw-border-solid tw-border-secondary-300 hover:tw-border-text-main focus:tw-border-2 focus:tw-border-primary-700";
  return (
    <Card
      className={`tw-h-full ${containerClasses}`}
      onClick={onCardClicked}
      tabIndex={!plan.isSelected || plan.isDisabled ? -1 : 0}
      data-selected={plan.isSelected}
    >
      <div className="tw-relative">
        {plan.isAnnual && (
          <div
            className={`tw-text-center !tw-border-0 tw-text-sm tw-font-medium tw-py-1 ${
              plan.isSelected ? "tw-bg-primary-700 !tw-text-contrast" : "tw-bg-secondary-100"
            }`}
          >
            {t("recommended")}
          </div>
        )}
        <div className={`tw-px-2 tw-pb-[4px] ${plan.isSelected ? "tw-py-0" : "tw-py-1"}`}>
          <h3 className="tw-text-[1.25rem] tw-mt-[6px] tw-font-medium tw-mb-0 tw-leading-[2rem] tw-flex tw-items-center">
            <span className="tw-capitalize tw-whitespace-nowrap">{plan.title}</span>
          </h3>
          <span>
            <b className="tw-text-lg tw-font-medium">
              {formatDollars(plan.costPerMember, locale)}{" "}
            </b>
            <span className="tw-text-xs tw-px-0"> /{t("monthPerMember")}</span>
          </span>
        </div>
      </div>
    </Card>
  );
}

/** React port of `PricingSummaryComponent` (`app-pricing-summary`). */
export function PricingSummary({ summaryData }: { summaryData: PricingSummaryData }) {
  const { t } = useI18n();
  const locale = useLocale();
  const [opened, setOpened] = useState(summaryData.totalOpened ?? false);
  const money = (value: number | null | undefined) => formatDollars(value, locale);
  const plan = summaryData.selectedPlan;
  const org = summaryData.organization;
  const interval = t(summaryData.selectedPlanInterval);
  const annually = summaryData.selectedInterval === PlanInterval.Annually;
  const total = summaryData.total - summaryData.totalAppliedDiscount;
  const row = "tw-mb-0 tw-flex tw-justify-between tw-text-sm";

  const passwordManager = (!summaryData.isSecretsManagerTrial || org?.useSecretsManager) &&
    plan && (
      <>
        <p className="tw-font-medium tw-mt-3 tw-mb-1">{t("passwordManager")}</p>
        {!!plan.PasswordManager.basePrice && (
          <p className="tw-mb-1 tw-flex tw-justify-between tw-text-sm">
            <span>
              {annually ? (
                <>
                  {summaryData.passwordManagerSeats} {t("members")} &times;{" "}
                  {money(
                    plan.isAnnual
                      ? plan.PasswordManager.basePrice / 12
                      : plan.PasswordManager.basePrice,
                  )}{" "}
                  /{interval}
                </>
              ) : (
                <>
                  {t("basePrice")}: {money(plan.PasswordManager.basePrice)} {t("monthAbbr")}
                </>
              )}
            </span>
            <span>
              {summaryData.acceptingSponsorship ? (
                <>
                  <span className="tw-line-through">{money(plan.PasswordManager.basePrice)}</span>{" "}
                  {t("freeWithSponsorship")}
                </>
              ) : (
                money(plan.PasswordManager.basePrice)
              )}
            </span>
          </p>
        )}
        {plan.PasswordManager.hasAdditionalSeatsOption && (
          <p className={row}>
            <span>
              {!!plan.PasswordManager.baseSeats && <span>{t("additionalUsers")}:</span>}{" "}
              {summaryData.passwordManagerSeats || 0}&nbsp;
              {!plan.PasswordManager.baseSeats && <span>{t("members")}</span>} &times;{" "}
              {money(plan.PasswordManager.seatPrice)} /{interval}
            </span>
            <span>
              {summaryData.isSecretsManagerTrial
                ? t("freeForOneYear")
                : money(summaryData.passwordManagerSeatTotal)}
            </span>
          </p>
        )}
        {plan.PasswordManager.hasAdditionalStorageOption && (summaryData.storageGb ?? 0) > 0 && (
          <p className={row}>
            <span>
              {summaryData.storageGb} {t("additionalStorageGbMessage")} &times;{" "}
              {money(summaryData.additionalStoragePriceMonthly)} /{interval}
            </span>
            <span>
              {annually
                ? money(summaryData.additionalStorageTotal)
                : money(
                    (summaryData.storageGb ?? 0) * plan.PasswordManager.additionalStoragePricePerGb,
                  )}
            </span>
          </p>
        )}
      </>
    );

  const secretsManager = org?.useSecretsManager && (
    <>
      <p className="tw-font-medium tw-mt-3 tw-mb-1">{t("secretsManager")}</p>
      {!!plan?.SecretsManager?.basePrice && (
        <p className="tw-mb-1 tw-flex tw-justify-between tw-text-sm">
          <span>
            {annually ? (
              <>
                {summaryData.sub?.smSeats} {t("members")} &times;{" "}
                {money(
                  plan.isAnnual
                    ? plan.SecretsManager.basePrice / 12
                    : plan.SecretsManager.basePrice,
                )}{" "}
                /{interval}
              </>
            ) : (
              <>
                {t("basePrice")}: {money(plan.SecretsManager.basePrice)} {t("monthAbbr")}
              </>
            )}
          </span>
          {summaryData.selectedInterval === PlanInterval.Monthly && (
            <span>{money(plan.SecretsManager.basePrice)}</span>
          )}
        </p>
      )}
      {plan?.SecretsManager?.hasAdditionalSeatsOption && (
        <p className={row}>
          <span>
            {!!plan.SecretsManager.baseSeats && <span>{t("additionalUsers")}:</span>}{" "}
            {summaryData.sub?.smSeats || 0}&nbsp;
            {!plan.SecretsManager.baseSeats && <span>{t("members")}</span>} &times;{" "}
            {money(plan.SecretsManager.seatPrice)} /{interval}
          </span>
          <span>{money(summaryData.secretsManagerSeatTotal)}</span>
        </p>
      )}
      {plan?.SecretsManager?.hasAdditionalServiceAccountOption &&
        (summaryData.additionalServiceAccount ?? 0) > 0 && (
          <p className={row}>
            <span>
              {summaryData.additionalServiceAccount} {t("serviceAccounts").toLowerCase()} &times;{" "}
              {money(plan.SecretsManager.additionalPricePerServiceAccount)} /{interval}
            </span>
            <span>{money(summaryData.additionalServiceAccountTotal)}</span>
          </p>
        )}
    </>
  );

  return (
    <>
      <div className="tw-mt-4">
        <p className="tw-text-lg tw-mb-1">
          <span className="tw-font-medium">
            {t("total")}: {money(total)} USD
          </span>
          <span className="tw-text-xs tw-font-light"> / {interval}</span>
          <IconButton
            type="button"
            size="small"
            icon={opened ? "bwi-angle-down" : "bwi-angle-up"}
            label={t(opened ? "hidePricingSummary" : "showPricingSummary")}
            onClick={() => setOpened((value) => !value)}
          />
        </p>
      </div>
      {opened && (
        <>
          <div className="tw-flex tw-flex-wrap tw-gap-4">
            <Hint className="tw-w-full">
              {summaryData.isSecretsManagerTrial ? (
                <>
                  {secretsManager}
                  {passwordManager}
                </>
              ) : (
                <>
                  {passwordManager}
                  {secretsManager}
                </>
              )}
              {(summaryData.discountPercentageFromSub ?? 0) > 0 && (
                <p className={row}>
                  <span className="tw-text-xs">
                    {t("providerDiscount", summaryData.discountPercentageFromSub).toLowerCase()}
                  </span>
                  <span className="tw-line-through tw-text-xs">
                    {money(summaryData.totalAppliedDiscount)}
                  </span>
                </p>
              )}
            </Hint>
          </div>
          <div className="tw-flex tw-flex-wrap tw-gap-4 tw-mt-4">
            <Hint className="tw-w-full">
              <p className="tw-flex tw-justify-between tw-border-0 tw-border-solid tw-border-t tw-border-secondary-300 tw-pt-2 tw-mb-0">
                <span className="tw-font-medium">{t("estimatedTax")}</span>
                <span>{money(summaryData.estimatedTax)}</span>
              </p>
            </Hint>
          </div>
          <div className="tw-flex tw-flex-wrap tw-gap-4 tw-mt-4">
            <Hint className="tw-w-full">
              <p className="tw-flex tw-justify-between tw-border-0 tw-border-solid tw-border-t tw-border-secondary-300 tw-pt-2 tw-mb-0">
                <span className="tw-font-medium">{t("total")}</span>
                <span>
                  {money(total)} <span className="tw-text-xs tw-font-medium">/ {interval}</span>
                </span>
              </p>
            </Hint>
          </div>
        </>
      )}
    </>
  );
}
