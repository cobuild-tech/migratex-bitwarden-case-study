import {
  KeyboardEvent,
  ReactElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BehaviorSubject,
  catchError,
  concat,
  defer,
  distinctUntilChanged,
  EMPTY,
  filter,
  firstValueFrom,
  map,
  Observable,
  of,
  scan,
  switchMap,
} from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { OrganizationKeysRequest } from "@bitwarden/common/admin-console/models/request/organization-keys.request";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { PlanInterval, PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { OrganizationSubscriptionResponse } from "@bitwarden/common/billing/models/response/organization-subscription.response";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { KeyService } from "@bitwarden/key-management";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { Cart } from "@bitwarden/pricing/types/cart";
import {
  Badge,
  BaseCard,
  Button,
  Callout,
  Dialog,
  DialogService,
  Spinner,
  SubmitForm,
  ToastService,
  Toggle,
  ToggleGroup,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";

import { OrganizationPlanChangePreviewRequest } from "../../app/billing/clients/invoice-preview.client";
import { OrganizationSubscriptionPlan } from "../../app/billing/types/organization-subscription";
import { PreviewInvoiceClient } from "../../app/billing/clients/preview-invoice.client";
import { SubscriberBillingClient } from "../../app/billing/clients/subscriber-billing.client";
import { OrganizationWarningsService } from "../../app/billing/organizations/warnings/services/organization-warnings.service";
import {
  BillingAddress,
  getCardBrandIcon,
  MaskedPaymentMethod,
} from "../../app/billing/payment/types";
import { BillingNotificationService } from "../../app/billing/services/billing-notification.service";
import { InvoicePreviewService } from "../../app/billing/services/invoice-preview.service";

import { formatBillingDate, formatDollars } from "./billing-format";
import { CartSummary } from "./cart-summary";
import {
  buildUpgradeRequest,
  canSelectPlan,
  changePlanPricing,
  enterpriseSelection,
  isSecretsManagerTrial,
  isSubscriptionCancelled,
  legacyPlan,
  legacyPremiumAccessAddon,
  planCardState,
  PlanCardState,
  planChangeRequest,
  planChangeRequestKey,
  remainingTrialDays,
  restartsSubscription,
  SelectableContext,
  selectablePlans,
  submitLabelKey,
} from "./change-plan-logic";
import { ChangePlanLegacySummary } from "./change-plan-summary";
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

export { additionalServiceAccounts, planChangeRequest } from "./change-plan-logic";

export type ChangePlanDialogData = {
  organizationId: string;
  productTierType: ProductTierType;
  subscription?: OrganizationSubscriptionResponse;
  /** Angular `@Input()`s; dialog callers never set them, so they default to `false`. */
  acceptingSponsorship?: boolean;
  showFree?: boolean;
};

export const ChangePlanDialogResultType = Object.freeze({
  Closed: "closed",
  Submitted: "submitted",
} as const);
export type ChangePlanDialogResult =
  (typeof ChangePlanDialogResultType)[keyof typeof ChangePlanDialogResultType];

export function openReactChangePlanDialog(dialogs: DialogService, data: ChangePlanDialogData) {
  return dialogs.open<ChangePlanDialogResult, ChangePlanDialogData>(ChangePlanDialog, { data });
}

const PLAN_NAME_KEYS: Partial<Record<ProductTierType, string>> = {
  [ProductTierType.Enterprise]: "planNameEnterprise",
  [ProductTierType.Free]: "planNameFree",
  [ProductTierType.Families]: "planNameFamilies",
  [ProductTierType.Teams]: "planNameTeams",
  [ProductTierType.TeamsStarter]: "planNameTeamsStarter",
};

// Literal class names so Tailwind generates them; Angular built `'tw-grid-cols-' + n`.
const GRID_COLUMNS = ["", "tw-grid-cols-1", "tw-grid-cols-2", "tw-grid-cols-3", "tw-grid-cols-4"];

const CARD_CLASSES: Record<PlanCardState, string> = {
  selected:
    "tw-cursor-pointer tw-block tw-rounded tw-border tw-border-solid tw-border-primary-600 hover:tw-border-primary-700 tw-border-2 !tw-border-primary-700 tw-rounded-lg",
  notSelected:
    "tw-cursor-pointer tw-block tw-rounded tw-border tw-border-solid tw-border-secondary-300 hover:tw-border-text-main focus:tw-border-2 focus:tw-border-primary-700",
  disabled:
    "tw-cursor-not-allowed tw-bg-secondary-100 tw-font-normal tw-bg-blur tw-text-muted tw-block tw-rounded",
};

const ADDRESS_DEBOUNCE_MS = 1000;

const isAddressComplete = (fields: BillingAddressFields) => !!fields.country && !!fields.postalCode;

type Loaded = {
  subscription: OrganizationSubscriptionResponse;
  organization: Organization;
  plans: PlanResponse[];
  paymentMethod: MaskedPaymentMethod | null;
  billingAddress: BillingAddress | null;
  premiumAccessAddon: boolean;
};

type PreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; messageKey: string }
  | { status: "ready"; cart: Cart };

type CostInputs = {
  key: string;
  preview: boolean;
  request?: OrganizationPlanChangePreviewRequest;
  plan?: OrganizationSubscriptionPlan;
  planType: PlanType;
  address: BillingAddress | null;
};

type CostState = {
  preview: PreviewState;
  estimatedTax: number;
  estimatedTotal?: number;
  /** The plan `estimatedTotal` was calculated for. */
  totalPlanType?: PlanType;
};

const INITIAL_COST: CostState = { preview: { status: "idle" }, estimatedTax: 0 };

function previewErrorKey(error: unknown): string {
  const response =
    error instanceof ErrorResponse ? error : (error as { cause?: unknown } | undefined)?.cause;
  return response instanceof ErrorResponse && response.statusCode === 400
    ? "billingPreviewInvalidAddressError"
    : "invoicePreviewErrorMessage";
}

/** React port of `ChangePlanDialogComponent`. */
export function ChangePlanDialog() {
  const data = useDialogData<ChangePlanDialogData>();
  const ref = useDialogRef<ChangePlanDialogResult>();
  const { t } = useI18n();
  const locale = useLocale();
  const navigate = useNavigate();
  const api = useService(ApiService);
  const organizationApi = useService(OrganizationApiServiceAbstraction);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const billing = useService(SubscriberBillingClient);
  const previewInvoice = useService(PreviewInvoiceClient);
  const invoicePreview = useService(InvoicePreviewService);
  const notifications = useService(BillingNotificationService);
  const warnings = useService(OrganizationWarningsService);
  const config = useService(ConfigService);
  const keys = useService(KeyService);
  const legacyKeys = useService(LegacyCompatKeyService);
  const sync = useService(SyncService);
  const messaging = useService(MessagingService);
  const toast = useService(ToastService);
  const previewEnabled = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.PM36631_PreviewDrivenCart), [config]),
    false,
  );
  // `Vfo1TerminologyService.enabled`: the VFO1Foundation flag, `false` until it emits.
  const vfo1 = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]),
    false,
  );

  const acceptingSponsorship = !!data.acceptingSponsorship;
  const showFree = !!data.showFree;
  const paymentRef = useRef<EnterPaymentMethodHandle>(null);
  const [loaded, setLoaded] = useState<Loaded>();
  const [selected, setSelected] = useState<PlanResponse>();
  const [interval, setIntervalValue] = useState<PlanInterval>(PlanInterval.Annually);
  const [changingPaymentMethod, setChangingPaymentMethod] = useState(false);
  const [paymentFields, setPaymentFields] = useState<PaymentMethodFields>(emptyPaymentMethod);
  const [address, setAddress] = useState<BillingAddressFields>(emptyBillingAddress);
  const [debouncedAddress, setDebouncedAddress] = useState(address);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [openedAt] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    void (async () => {
      const subscription =
        data.subscription ?? (await organizationApi.getSubscription(data.organizationId));
      const userId = await firstValueFrom(accounts.activeAccount$.pipe(map((a) => a?.id)));
      const organization = await firstValueFrom(
        organizations.organizations$(userId).pipe(getOrganizationById(data.organizationId)),
      );
      let paymentMethod: MaskedPaymentMethod | null = null;
      let billingAddress: BillingAddress | null = null;
      if (subscription.subscription?.status !== "canceled") {
        try {
          const subscriber = { type: "organization" as const, data: organization };
          [paymentMethod, billingAddress] = await Promise.all([
            billing.getPaymentMethod(subscriber),
            billing.getBillingAddress(subscriber),
          ]);
        } catch (error) {
          notifications.handleError(error);
        }
      }
      const plans = (await api.getPlans()).data.filter((plan) => !!plan.PasswordManager);
      if (!active) {
        return;
      }
      const cancelled = isSubscriptionCancelled(subscription);
      const context: SelectableContext = {
        plans,
        current: subscription.plan,
        organization,
        interval: PlanInterval.Annually,
        cancelled,
        acceptingSponsorship,
        showFree,
      };
      setLoaded({
        subscription,
        organization,
        plans,
        paymentMethod,
        billingAddress,
        premiumAccessAddon: legacyPremiumAccessAddon(
          plans,
          subscription.plan,
          acceptingSponsorship,
        ),
      });
      setSelected(enterpriseSelection(context, subscription.plan));
    })();
    return () => {
      active = false;
    };
  }, [
    acceptingSponsorship,
    accounts,
    api,
    billing,
    data.organizationId,
    data.subscription,
    notifications,
    organizationApi,
    organizations,
    showFree,
  ]);

  const subscription = loaded?.subscription;
  const organization = loaded?.organization;
  const current = subscription?.plan;
  const cancelled = !!subscription && isSubscriptionCancelled(subscription);
  const showPreview = previewEnabled && !cancelled;
  const restart =
    !!subscription && !!organization && restartsSubscription(subscription, organization);
  // `canUpdatePaymentInformation`, plus the restart path, which always tokenizes a new method.
  const showPaymentForm =
    !!loaded &&
    (changingPaymentMethod ||
      !loaded.paymentMethod ||
      cancelled ||
      restart ||
      (loaded.organization.productTierType === ProductTierType.Free && !showFree));

  const context = useMemo<SelectableContext | undefined>(
    () =>
      loaded
        ? {
            plans: loaded.plans,
            current: loaded.subscription.plan,
            organization: loaded.organization,
            interval,
            cancelled,
            acceptingSponsorship,
            showFree,
          }
        : undefined,
    [acceptingSponsorship, cancelled, interval, loaded, showFree],
  );
  const selectable = useMemo(() => (context ? selectablePlans(context) : []), [context]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedAddress(address), ADDRESS_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [address]);

  // Selecting a plan refreshes immediately; address edits wait for the debounce, as in Angular.
  const costAddress = useMemo(
    () =>
      isAddressComplete(debouncedAddress)
        ? getBillingAddressFromFields(debouncedAddress)
        : (loaded?.billingAddress ?? null),
    [debouncedAddress, loaded?.billingAddress],
  );
  const costInputs = useMemo<CostInputs | null>(() => {
    if (!loaded || !selected) {
      return null;
    }
    const request = planChangeRequest(selected, costAddress);
    return {
      // The preview dedupes like the Angular signal's `equal`; the legacy tax refreshes on every
      // plan selection and settled address.
      key: showPreview
        ? `preview|${planChangeRequestKey(request)}`
        : `legacy|${selected.type}|${costAddress ? JSON.stringify(costAddress) : ""}`,
      preview: showPreview,
      request,
      plan: legacyPlan(selected.type),
      planType: selected.type,
      address: costAddress,
    };
  }, [costAddress, loaded, selected, showPreview]);
  const costInputs$ = useMemo(() => new BehaviorSubject<CostInputs | null>(null), []);
  useEffect(() => costInputs$.next(costInputs), [costInputs$, costInputs]);
  const cost$ = useMemo(
    () =>
      costInputs$.pipe(
        filter((inputs): inputs is CostInputs => inputs != null),
        distinctUntilChanged((a, b) => a.key === b.key),
        switchMap((inputs): Observable<Partial<CostState>> => {
          if (inputs.preview) {
            const request = inputs.request;
            if (!request) {
              return of({ preview: { status: "idle" } });
            }
            return concat(
              of<Partial<CostState>>({ preview: { status: "loading" } }),
              defer(() => invoicePreview.previewPlanChangeCart(data.organizationId, request)).pipe(
                map((cart): Partial<CostState> => ({ preview: { status: "ready", cart } })),
                catchError((error: unknown) => {
                  const messageKey = previewErrorKey(error);
                  notifications.showError(t(messageKey));
                  return of<Partial<CostState>>({ preview: { status: "error", messageKey } });
                }),
              ),
            );
          }
          const { address, plan, planType } = inputs;
          // `refreshSalesTax` keeps the previous amounts without any billing address.
          if (!address) {
            return EMPTY;
          }
          const failed: Partial<CostState> = {
            estimatedTax: 0,
            estimatedTotal: undefined,
            totalPlanType: planType,
          };
          // Angular sent an unsupported plan to the API and fell back on the failure.
          if (!plan) {
            return of(failed);
          }
          return defer(() =>
            previewInvoice.previewTaxForOrganizationSubscriptionPlanChange(
              data.organizationId,
              plan,
              address,
            ),
          ).pipe(
            map((amounts): Partial<CostState> => ({
              estimatedTax: amounts.tax,
              estimatedTotal: amounts.total,
              totalPlanType: planType,
            })),
            catchError(() => of(failed)),
          );
        }),
        scan((state, patch) => ({ ...state, ...patch }), INITIAL_COST),
      ),
    [costInputs$, data.organizationId, invoicePreview, notifications, previewInvoice, t],
  );
  const cost = useObservable(cost$, INITIAL_COST);
  const preview = cost.preview;
  const estimatedTax = cost.estimatedTax;
  // `selectPlan` cleared the previous plan's server total until the refresh for the new one lands.
  const estimatedTotal = cost.totalPlanType === selected?.type ? cost.estimatedTotal : undefined;

  const selectPlan = useCallback(
    (plan: PlanResponse | undefined, planInterval = interval) => {
      if (!current || !canSelectPlan(plan, current, planInterval, cancelled)) {
        return;
      }
      setSelected(plan);
    },
    [cancelled, current, interval],
  );

  const changeInterval = (value: PlanInterval) => {
    setIntervalValue(value);
    if (context && selected) {
      selectPlan(enterpriseSelection({ ...context, interval: value }, selected), value);
    }
  };

  const onCardKeyDown = (event: KeyboardEvent<HTMLElement>, index: number) => {
    if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key) || !current) {
      return;
    }
    event.preventDefault();
    const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
    let next = index;
    do {
      next = (next + direction + selectable.length) % selectable.length;
    } while (next !== index && !canSelectPlan(selectable[next], current, interval, cancelled));
    if (next !== index) {
      selectPlan(selectable[next]);
      document.getElementById(`${next}a_plan_card`)?.focus();
    }
  };

  const submit = async () => {
    if (!loaded || !organization || !subscription || !current || !selected) {
      return;
    }
    if (showPreview && preview.status !== "ready") {
      return;
    }
    if (showPaymentForm && (!isAddressComplete(address) || !paymentRef.current?.validate())) {
      return;
    }
    const subscriber = { type: "organization" as const, data: organization };
    const billingAddress = getBillingAddressFromFields(address);
    if (restart) {
      const paymentMethod = await paymentRef.current!.tokenize();
      if (!paymentMethod) {
        return;
      }
      await billing.restartSubscription(subscriber, paymentMethod, billingAddress);
      warnings.refreshInactiveSubscriptionWarning();
    } else {
      let orgKeys: OrganizationKeysRequest | undefined;
      if (showPaymentForm) {
        const paymentMethod = await paymentRef.current!.tokenize();
        if (!paymentMethod) {
          return;
        }
        // Sequential: one of them creates the Stripe customer when upgrading from Free.
        await billing.updateBillingAddress(subscriber, billingAddress);
        await billing.updatePaymentMethod(subscriber, paymentMethod, null);
      }
      if (!organization.hasPublicAndPrivateKeys) {
        const userId = await firstValueFrom(accounts.activeAccount$.pipe(map((a) => a?.id)));
        const shareKey = await firstValueFrom(
          keys
            .orgKeys$(userId)
            .pipe(map((value) => value?.[data.organizationId as OrganizationId] ?? null)),
        );
        const pair = await legacyKeys.makeKeyPair(shareKey);
        orgKeys = new OrganizationKeysRequest(pair[0], pair[1].encryptedString);
      }
      await organizationApi.upgrade(
        data.organizationId,
        buildUpgradeRequest({
          selected,
          current,
          subscription,
          organization,
          changingPaymentMethod,
          address,
          premiumAccessAddon: loaded.premiumAccessAddon,
          keys: orgKeys,
        }),
      );
    }
    toast.showToast({
      variant: "success",
      title: null,
      message: t(cancelled ? "restartOrganizationSubscription" : "organizationUpgraded"),
    });
    await sync.fullSync(true);
    if (!acceptingSponsorship) {
      await navigate(`/organizations/${data.organizationId}/billing/subscription`);
    }
    // TODO carried over from Angular: no one appears to listen to this message.
    messaging.send("organizationCreated", { organizationId: data.organizationId });
    await ref.close(ChangePlanDialogResultType.Submitted);
  };

  const header = cancelled
    ? t("restartSubscription")
    : vfo1
      ? t("upgradeYourPlan")
      : t("upgradeFreeOrganization", t(PLAN_NAME_KEYS[data.productTierType] ?? ""));
  const intervalKey: "year" | "month" = (cancelled ? current?.isAnnual : selected?.isAnnual)
    ? "year"
    : "month";
  const smTrial = isSecretsManagerTrial(subscription);
  const discount = acceptingSponsorship
    ? (loaded?.plans.find((plan) => plan.type === PlanType.FamiliesAnnually)?.PasswordManager
        .basePrice ?? 0)
    : 0;
  const pricing =
    selected && current && subscription
      ? changePlanPricing({
          selected,
          current,
          subscription,
          useSecretsManager: !!organization?.useSecretsManager,
          discount,
          estimatedTax,
        })
      : undefined;
  const trialDays = selected?.trialPeriodDays ?? 0;
  const trialRemaining = remainingTrialDays(subscription, openedAt);
  const teamsStarterAvailable =
    !!selected &&
    !!loaded?.plans.some(
      (plan) =>
        plan.productTier === selected.productTier &&
        plan.type === PlanType.TeamsStarter &&
        !plan.disabled &&
        !plan.legacyYear,
    );

  return (
    <SubmitForm onSubmit={submit}>
      <Dialog
        title={loaded ? header : undefined}
        size="large"
        loading={!loaded || !selected}
        footer={
          <>
            <Button
              formButton
              type="submit"
              buttonType="primary"
              disabled={showPreview && preview.status !== "ready"}
            >
              {t(
                subscription && organization
                  ? submitLabelKey(subscription, organization)
                  : "upgrade",
              )}
            </Button>
            <Button
              formButton
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close(ChangePlanDialogResultType.Closed)}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        {loaded && organization && subscription && current && selected && pricing && (
          <>
            <p>{t("upgradePlans")}</p>
            <div className="tw-mb-3 tw-flex tw-justify-between">
              <span hidden={cancelled} className="tw-text-lg tw-pr-1 tw-font-medium">
                {t("selectAPlan")}
              </span>
              <div className="tw-flex tw-items-center tw-gap-2">
                {!cancelled && (
                  <div className="tw-inline-block">
                    <ToggleGroup
                      selected={interval}
                      onSelectedChange={changeInterval}
                      label={t("planBillingInterval")}
                    >
                      <Toggle value={PlanInterval.Annually}>
                        {PlanInterval[PlanInterval.Annually]}
                      </Toggle>
                      <Toggle value={PlanInterval.Monthly}>
                        {PlanInterval[PlanInterval.Monthly]}
                      </Toggle>
                    </ToggleGroup>
                  </div>
                )}
              </div>
            </div>
            <div
              className={`tw-grid tw-grid-flow-col tw-gap-4 tw-mb-4 ${GRID_COLUMNS[selectable.length] ?? ""}`}
            >
              {selectable.map((plan, index) => {
                const state = planCardState(plan, current, selected, interval);
                const selectableCard = canSelectPlan(plan, current, interval, cancelled);
                return (
                  <BaseCard
                    key={`${plan.type}-${index}`}
                    id={`${index}a_plan_card`}
                    className={`${CARD_CLASSES[state]} ${state === "disabled" && cancelled ? "tw-w-80" : ""}`}
                    tabIndex={state === "selected" ? 0 : -1}
                    aria-disabled={selectableCard ? "false" : "true"}
                    onClick={() => selectPlan(plan)}
                    onFocus={() => selectPlan(plan)}
                    onKeyDown={(event) => onCardKeyDown(event, index)}
                  >
                    <PlanCardContent
                      plan={plan}
                      current={current}
                      selected={selected}
                      cancelled={cancelled}
                      acceptingSponsorship={acceptingSponsorship}
                      subscription={subscription}
                      useSecretsManager={organization.useSecretsManager}
                      teamsStarterAvailable={teamsStarterAvailable}
                      intervalKey={intervalKey}
                      locale={locale}
                    />
                  </BaseCard>
                );
              })}
            </div>
            <br />
            {organization.useSecretsManager && (
              <Callout
                type="info"
                title={smTrial ? "PASSWORD MANAGER SUBSCRIPTION" : "SECRETS MANAGER SUBSCRIPTION"}
              >
                {t(
                  smTrial
                    ? "secretsManagerComplimentaryPasswordManager"
                    : "secretsManagerSubscriptionInfo",
                )}
              </Callout>
            )}
            <br />
            {(selected.productTier !== ProductTierType.Free || cancelled) && (
              <>
                <Typography as="h2" variant="h4">
                  {t("paymentMethod")}
                </Typography>
                {!changingPaymentMethod && loaded.paymentMethod && !cancelled && (
                  <PaymentMethodLine
                    paymentMethod={loaded.paymentMethod}
                    onChange={() => setChangingPaymentMethod(true)}
                  />
                )}
                {showPaymentForm && (
                  <>
                    <EnterPaymentMethod
                      ref={paymentRef}
                      value={paymentFields}
                      onChange={setPaymentFields}
                    />
                    <EnterBillingAddress
                      value={address}
                      onChange={setAddress}
                      scenario={{
                        type: "checkout",
                        supportsTaxId: selected.productTier !== ProductTierType.Families,
                      }}
                    />
                  </>
                )}
                {showPreview ? (
                  <PreviewCart
                    state={preview}
                    freeUpgradeTrialDays={
                      current.productTier === ProductTierType.Free && trialDays > 0 ? trialDays : 0
                    }
                    trialRemaining={trialRemaining}
                    trialEndDate={subscription.subscription?.trialEndDate}
                    locale={locale}
                  />
                ) : (
                  <ChangePlanLegacySummary
                    open={summaryOpen}
                    onToggle={() => setSummaryOpen((value) => !value)}
                    selected={selected}
                    subscription={subscription}
                    useSecretsManager={organization.useSecretsManager}
                    interval={interval}
                    intervalKey={intervalKey}
                    pricing={pricing}
                    acceptingSponsorship={acceptingSponsorship}
                    smTrial={smTrial}
                    estimatedTax={estimatedTax}
                    estimatedTotal={estimatedTotal}
                    locale={locale}
                  />
                )}
              </>
            )}
          </>
        )}
      </Dialog>
    </SubmitForm>
  );
}

function PreviewCart({
  state,
  freeUpgradeTrialDays,
  trialRemaining,
  trialEndDate,
  locale,
}: {
  state: PreviewState;
  freeUpgradeTrialDays: number;
  trialRemaining: number;
  trialEndDate?: string;
  locale: string;
}) {
  const { t } = useI18n();
  if (state.status === "loading") {
    return (
      <div className="tw-mt-4 tw-text-center">
        <Spinner />
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <Callout type="danger" className="tw-mt-4 tw-block">
        {t(state.messageKey)}
      </Callout>
    );
  }
  if (state.status !== "ready") {
    return null;
  }
  return (
    <div className="tw-mt-4">
      <CartSummary cart={state.cart} />
      {freeUpgradeTrialDays > 0 ? (
        <Callout type="info" title={null} accessibleName={t("trial")} className="tw-mt-4 tw-block">
          {t("planChangeTrialIncluded", freeUpgradeTrialDays)}
        </Callout>
      ) : (
        trialRemaining > 0 && (
          <Callout
            type="info"
            title={null}
            accessibleName={t("trial")}
            className="tw-mt-4 tw-block"
          >
            {t(
              trialRemaining === 1 ? "planChangeTrialRemaining" : "planChangeTrialRemainingPlural",
              trialRemaining,
              formatBillingDate(trialEndDate, "MMM. d, y", locale),
            )}
          </Callout>
        )
      )}
    </div>
  );
}

function PaymentMethodLine({
  paymentMethod,
  onChange,
}: {
  paymentMethod: MaskedPaymentMethod;
  onChange: () => void;
}) {
  const { t } = useI18n();
  const change = (
    <button
      type="button"
      className="tw-ml-2 tw-text-primary-600 tw-cursor-pointer tw-border-0 tw-bg-transparent tw-p-0"
      onClick={onChange}
    >
      {t("changePaymentMethod")}
    </button>
  );
  if (paymentMethod.type === "bankAccount") {
    return (
      <p>
        <i className="bwi bwi-fw bwi-billing" aria-hidden="true"></i> {paymentMethod.bankName}, *
        {paymentMethod.last4}
        {paymentMethod.hostedVerificationUrl && <span> - {t("unverified")}</span>}
        {change}
      </p>
    );
  }
  if (paymentMethod.type === "payPal") {
    return (
      <p>
        <i className="bwi bwi-fw bwi-paypal tw-text-primary-600" aria-hidden="true"></i>{" "}
        {paymentMethod.email}
        {change}
      </p>
    );
  }
  const brandIcon = getCardBrandIcon(paymentMethod);
  const brand = paymentMethod.brand.replace(/\b\w/g, (letter) => letter.toUpperCase());
  return (
    <p className="tw-flex tw-items-center tw-gap-2">
      <i
        className={`bwi bwi-fw ${brandIcon !== null ? `credit-card-icon ${brandIcon}` : "bwi-credit-card"}`}
        aria-hidden="true"
      ></i>
      {brand}, *{paymentMethod.last4}, {paymentMethod.expiration}
      {change}
    </p>
  );
}

function PlanCardContent({
  plan,
  current,
  selected,
  cancelled,
  acceptingSponsorship,
  subscription,
  useSecretsManager,
  teamsStarterAvailable,
  intervalKey,
  locale,
}: {
  plan: PlanResponse;
  current: PlanResponse;
  selected: PlanResponse;
  cancelled: boolean;
  acceptingSponsorship: boolean;
  subscription: OrganizationSubscriptionResponse;
  useSecretsManager: boolean;
  teamsStarterAvailable: boolean;
  intervalKey: "year" | "month";
  locale: string;
}) {
  const { t } = useI18n();
  const pm = plan.PasswordManager;
  const active = plan === selected;
  const perPeriod = (value: number) => formatDollars(plan.isAnnual ? value / 12 : value, locale);
  const check = <i className="bwi bwi-check tw-text-success bwi-li" aria-hidden="true"></i>;
  const features = (keys: string[], className = "bwi-ul tw-text-xs") => (
    <ul className={className}>
      {keys.map((key) => (
        <li key={key}>
          {check} {t(key)}
        </li>
      ))}
    </ul>
  );
  const heading = (key: string) => (
    <p className="tw-text-xs tw-px-2 tw-font-medium tw-mb-1">{t(key)}</p>
  );

  let body: ReactElement;
  if (plan.productTier === ProductTierType.Enterprise) {
    body = (
      <>
        {useSecretsManager && heading("bitwardenPasswordManager")}
        <p className="tw-text-xs tw-px-2 tw-mb-1">{t("enterprisePlanUpgradeMessage")}</p>
        {features([
          "includeEnterprisePolicies",
          "passwordLessSso",
          "accountRecovery",
          "customRoles",
        ])}
        {useSecretsManager && heading("bitwardenSecretsManager")}
        {useSecretsManager &&
          features([
            "unlimitedSecretsStorage",
            "unlimitedUsers",
            "unlimitedProjects",
            "UpTo50MachineAccounts",
          ])}
      </>
    );
  } else if (plan.productTier === ProductTierType.Teams && teamsStarterAvailable) {
    body = (
      <ul className="tw-px-2 tw-pb-2 tw-list-inside tw-mb-0 tw-text-xs">
        <li>{t("includeAllTeamsStarterFeatures")}</li>
        <li>{t("chooseMonthlyOrAnnualBilling")}</li>
        <li>{t("abilityToAddMoreThanNMembers", 10)}</li>
      </ul>
    );
  } else {
    body = (
      <>
        {useSecretsManager && heading("bitwardenPasswordManager")}
        {plan.productTier === ProductTierType.Teams && (
          <p className="tw-text-xs tw-px-2 tw-mb-1">{t("teamsPlanUpgradeMessage")}</p>
        )}
        {plan.productTier === ProductTierType.Families && (
          <>
            <p className="tw-text-xs tw-px-2 tw-mb-1">{t("familyPlanUpgradeMessage")}</p>
            <FamilyFeatures check={check} />
          </>
        )}
        {plan.productTier === ProductTierType.Teams &&
          features(["secureDataSharing", "eventLogMonitoring", "directoryIntegration"])}
        {useSecretsManager &&
          plan.productTier !== ProductTierType.Families &&
          heading("bitwardenSecretsManager")}
        {useSecretsManager &&
          plan.productTier === ProductTierType.Teams &&
          features(["unlimitedSecretsStorage", "unlimitedProjects", "UpTo20MachineAccounts"])}
      </>
    );
  }

  return (
    <>
      <div className="tw-relative">
        {plan.productTier === ProductTierType.Enterprise && !cancelled && (
          <div
            className={`tw-text-center !tw-border-0 tw-text-sm tw-font-medium tw-py-1 ${active ? "tw-bg-primary-700 !tw-text-contrast" : "tw-bg-secondary-100"}`}
          >
            {t("recommended")}
          </div>
        )}
        <div className={`tw-px-2 tw-pb-1 ${active ? "tw-py-0" : "tw-py-1"}`}>
          <h3 className="tw-text-xl tw-mt-1.5 tw-font-medium tw-mb-0 tw-leading-8 tw-flex tw-items-center">
            <span className="tw-capitalize tw-whitespace-nowrap">
              {t(plan.nameLocalizationKey)}
            </span>
            {plan === current && (
              <Badge variant="secondary" className="tw-ml-2 tw-align-middle">
                {t("current")}
              </Badge>
            )}
          </h3>
          {plan.productTier !== ProductTierType.Free && !!pm.basePrice && !acceptingSponsorship && (
            <span>
              <b className="tw-text-lg tw-font-medium">{perPeriod(pm.basePrice)}</b>
              <span className="tw-text-xs tw-px-0">
                {/* Quirk kept: Angular rendered the Families unit untranslated. */}/
                {plan.productTier === ProductTierType.Families ? "month" : t("monthPerMember")}
              </span>
              <b className="tw-text-sm tw-font-medium">
                {pm.hasAdditionalSeatsOption && (
                  <>
                    {" "}
                    {t("additionalUsers").toLowerCase()} {perPeriod(pm.seatPrice)} /{t(intervalKey)}
                  </>
                )}
              </b>
            </span>
          )}
          {!pm.basePrice && pm.hasAdditionalSeatsOption && (
            <span>
              <b className="tw-text-lg tw-font-medium">
                {t(
                  "costPerMember",
                  perPeriod(
                    (subscription.useSecretsManager ? (plan.SecretsManager?.seatPrice ?? 0) : 0) +
                      pm.seatPrice,
                  ),
                )}
              </b>
              <span className="tw-text-xs tw-px-0"> /{t("monthPerMember")}</span>
            </span>
          )}
          {plan.productTier === ProductTierType.Free && <span>{t("freeForever")}</span>}
        </div>
      </div>
      {body}
    </>
  );
}

function FamilyFeatures({ check }: { check: ReactElement }) {
  const { t } = useI18n();
  const config = useService(ConfigService);
  const vfo1 = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]),
    false,
  );
  return (
    <ul className="bwi-ul tw-text-xs tw-mb-1">
      <li>
        {check} {t("premiumAccounts")}
      </li>
      <li>
        {check} {t("unlimitedSharing")}
      </li>
      <li>
        {check} {t(vfo1 ? "unlimitedSharedFolders" : "unlimitedCollections")}
      </li>
    </ul>
  );
}
