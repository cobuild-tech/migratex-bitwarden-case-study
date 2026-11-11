import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, lastValueFrom } from "rxjs";

import { GearIcon } from "@bitwarden/assets/svg";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { InternalOrganizationServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { OrganizationData } from "@bitwarden/common/admin-console/models/data/organization.data";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { OrganizationSmSubscriptionUpdateRequest } from "@bitwarden/common/billing/models/request/organization-sm-subscription-update.request";
import { OrganizationSubscriptionUpdateRequest } from "@bitwarden/common/billing/models/request/organization-subscription-update.request";
import { SecretsManagerSubscribeRequest } from "@bitwarden/common/billing/models/request/sm-subscribe.request";
import { OrganizationSubscriptionResponse } from "@bitwarden/common/billing/models/response/organization-subscription.response";
import { BillingSubscriptionItemResponse } from "@bitwarden/common/billing/models/response/subscription.response";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { StorageRequest } from "@bitwarden/common/models/request/storage.request";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import {
  Badge,
  BaseCard,
  Button,
  Callout,
  Container,
  Dialog,
  DialogService,
  Input,
  Link,
  ProgressBar,
  Svg,
  ToastService,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useParams,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import {
  SubscriptionCardAction,
  SubscriptionCardActions,
  SubscriptionPreview,
} from "@bitwarden/subscription";

import { OrganizationSubscriptionDataService } from "../../app/billing/organizations/organization-subscription-data.service";
import {
  OrgSubscriptionAccess,
  resolveOrgSubscriptionAccess,
} from "../../app/billing/organizations/resolve-org-subscription-access";
import { SecretsManagerSubscriptionOptions } from "../../app/billing/organizations/sm-adjust-subscription.component";
import {
  OrganizationBillingClient,
  ChurnMitigationOfferResponseModel,
} from "../../app/billing/clients";
import {
  OffboardingSurveyDialogResultType,
  openOffboardingSurvey,
} from "../../app/billing/shared/offboarding-survey.component";
import { WebHeader } from "../web-header";

import { formatBillingDate, formatDollars } from "./billing-format";
import { OrganizationScheduledPriceIncreaseWarning } from "./billing-warnings";
import { ChangePlanDialogResultType, openReactChangePlanDialog } from "./change-plan-dialog";
import {
  BillingSyncApiKeyDialog,
  DownloadLicenseDialog,
  Spinner as LegacySpinner,
} from "./self-hosted-subscription";
import { SubscriptionCard, useLocale } from "./subscription-cards";

const FAMILIES_OR_STARTER_PLANS = new Set<PlanType>([
  PlanType.FamiliesAnnually,
  PlanType.FamiliesAnnually2025,
  PlanType.FamiliesAnnually2019,
  PlanType.TeamsStarter2023,
  PlanType.TeamsStarter,
]);

export const subscriptionPendingCancellation = (
  subscription: OrganizationSubscriptionResponse["subscription"],
): boolean =>
  !!subscription &&
  !subscription.cancelled &&
  (subscription.cancelAtEndDate ||
    (subscription.status === "active" && subscription.cancelledDate != null));

/** Visibility contract of the legacy cloud page while PM36631 is off. */
export function resolveLegacyOrgSubscriptionAccess(org: Organization): OrgSubscriptionAccess {
  const consolidated = org.hasProvider && org.hasBillableProvider;
  const showSubscription =
    (!org.hasProvider && org.isOwner) ||
    (org.hasReseller && org.isOwner) ||
    (org.hasProvider && org.isProviderUser && !consolidated);
  return {
    showSubscription,
    showSubscriptionStatus: showSubscription,
    canEditSubscription: showSubscription && org.canEditSubscription,
    showSelfHost:
      org.productTierType === ProductTierType.Families ||
      org.productTierType === ProductTierType.Enterprise,
    isFreeOrg: org.isFreeOrg,
    canUseBillingSync: org.productTierType === ProductTierType.Enterprise,
    showProviderManagedBilling: consolidated,
  };
}

export function organizationSubscriptionDescription(
  response: OrganizationSubscriptionResponse,
  organization: Organization,
  sponsored: boolean,
  t: (key: string, ...args: (string | number)[]) => string,
): string {
  if (response.planType === PlanType.Free)
    return t("subscriptionFreePlan", response.seats.toString());
  if (FAMILIES_OR_STARTER_PLANS.has(response.planType)) {
    return t(
      sponsored ? "subscriptionSponsoredFamiliesPlan" : "subscriptionUpgrade",
      response.seats.toString(),
    );
  }
  if (response.maxAutoscaleSeats === response.seats && response.seats != null) {
    return t("subscriptionSeatMaxReached", response.seats.toString());
  }
  if (organization.productTierType === ProductTierType.TeamsStarter) {
    return t("subscriptionUserSeatsWithoutAdditionalSeatsOption", 10);
  }
  const key = response.plan.isAnnual
    ? "annualSubscriptionUserSeatsMessage"
    : "monthlySubscriptionUserSeatsMessage";
  return response.maxAutoscaleSeats == null
    ? t(key)
    : t(key, response.maxAutoscaleSeats.toString());
}

async function upsertOrganization(
  response: ConstructorParameters<typeof OrganizationData>[0],
  previous: Organization,
  accounts: AccountService,
  organizations: InternalOrganizationServiceAbstraction,
) {
  const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
  await organizations.upsert(
    new OrganizationData(response, {
      isMember: previous.isMember,
      isProviderUser: previous.isProviderUser,
    }),
    userId,
  );
}

function NumberInput({
  id,
  label,
  value,
  min,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="tw-block tw-w-2/3 tw-mb-4" htmlFor={id}>
      <span className="tw-block tw-font-semibold tw-mb-1">{label}</span>
      <Input
        id={id}
        type="number"
        step={1}
        min={min}
        value={value}
        onChange={(event: ChangeEvent<HTMLInputElement>) =>
          onChange(event.currentTarget.valueAsNumber)
        }
      />
    </label>
  );
}

export function AdjustOrganizationSubscription({
  organization,
  response,
  onAdjusted,
}: {
  organization: Organization;
  response: OrganizationSubscriptionResponse;
  onAdjusted: () => void;
}) {
  const { t } = useI18n();
  const api = useService(OrganizationApiServiceAbstraction);
  const accounts = useService(AccountService);
  const organizations = useService(InternalOrganizationServiceAbstraction);
  const toast = useService(ToastService);
  const [seats, setSeats] = useState(response.seats ?? 0);
  const [limited, setLimited] = useState(response.maxAutoscaleSeats != null);
  const [maximum, setMaximum] = useState(response.maxAutoscaleSeats ?? response.seats ?? 0);
  const [saving, setSaving] = useState(false);
  const seatPrice =
    response.plan.PasswordManager.seatPrice *
    (1 - (response.customerDiscount?.percentOff ?? 0) / 100);
  const valid = seats >= 0 && (!limited || maximum >= seats);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    try {
      const updated = await api.updatePasswordManagerSeats(
        organization.id,
        new OrganizationSubscriptionUpdateRequest(
          seats - (response.seats ?? 0),
          limited ? maximum : null,
        ),
      );
      await upsertOrganization(updated, organization, accounts, organizations);
      toast.showToast({ variant: "success", title: null, message: t("subscriptionUpdated") });
      onAdjusted();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)}>
      <NumberInput
        id="pmSeatCount"
        label={t("subscriptionSeats")}
        value={seats}
        min={0}
        onChange={setSeats}
      />
      <p className="tw-text-muted">
        <strong>{t("total")}:</strong> {seats} &times; {formatDollars(seatPrice, "en-US")} ={" "}
        {formatDollars(seats * seatPrice, "en-US")} / {t(response.plan.isAnnual ? "year" : "month")}
      </p>
      <label className="tw-flex tw-gap-2 tw-mb-4">
        <input
          type="checkbox"
          checked={limited}
          onChange={(event) => setLimited(event.currentTarget.checked)}
        />
        <span>
          <strong>{t("limitSubscription")}</strong>
          <br />
          {t("limitSubscriptionDesc")}
        </span>
      </label>
      {limited && (
        <NumberInput
          id="pmSeatLimit"
          label={t("maxSeatLimit")}
          value={maximum}
          min={seats}
          onChange={setMaximum}
        />
      )}
      <Button type="submit" buttonType="primary" disabled={!valid || saving}>
        {t("save")}
      </Button>
    </form>
  );
}

export function AdjustSecretsManagerSubscription({
  organization,
  options,
  onAdjusted,
}: {
  organization: Organization;
  options: SecretsManagerSubscriptionOptions;
  onAdjusted: () => void;
}) {
  const { t } = useI18n();
  const api = useService(OrganizationApiServiceAbstraction);
  const accounts = useService(AccountService);
  const organizations = useService(InternalOrganizationServiceAbstraction);
  const toast = useService(ToastService);
  const [seats, setSeats] = useState(options.seatCount);
  const [seatLimitOn, setSeatLimitOn] = useState(options.maxAutoscaleSeats != null);
  const [seatLimit, setSeatLimit] = useState(options.maxAutoscaleSeats ?? options.seatCount);
  const [services, setServices] = useState(options.additionalServiceAccounts);
  const [serviceLimitOn, setServiceLimitOn] = useState(options.maxAutoscaleServiceAccounts != null);
  const [serviceLimit, setServiceLimit] = useState(
    options.maxAutoscaleServiceAccounts ??
      options.baseServiceAccountCount + options.additionalServiceAccounts,
  );
  const valid =
    seats >= 1 &&
    services >= 0 &&
    (!seatLimitOn || seatLimit >= seats) &&
    (!serviceLimitOn || serviceLimit >= services + options.baseServiceAccountCount);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const request = new OrganizationSmSubscriptionUpdateRequest();
    request.seatAdjustment = seats - options.seatCount;
    request.serviceAccountAdjustment = services - options.additionalServiceAccounts;
    request.maxAutoscaleSeats = seatLimitOn ? seatLimit : null;
    request.maxAutoscaleServiceAccounts = serviceLimitOn ? serviceLimit : null;
    const updated = await api.updateSecretsManagerSubscription(organization.id, request);
    await upsertOrganization(updated, organization, accounts, organizations);
    toast.showToast({ variant: "success", title: null, message: t("subscriptionUpdated") });
    onAdjusted();
  };

  return (
    <form onSubmit={(event) => void submit(event)}>
      <NumberInput
        id="smSeatCount"
        label={t("subscriptionSeats")}
        value={seats}
        min={1}
        onChange={setSeats}
      />
      <label className="tw-flex tw-gap-2 tw-mb-4">
        <input
          id="limitSmSeats"
          type="checkbox"
          checked={seatLimitOn}
          onChange={(e) => setSeatLimitOn(e.currentTarget.checked)}
        />
        <span>{t("limitSmSubscriptionDesc")}</span>
      </label>
      {seatLimitOn && (
        <NumberInput
          id="smSeatLimit"
          label={t("maxSeatLimit")}
          value={seatLimit}
          min={seats}
          onChange={setSeatLimit}
        />
      )}
      <NumberInput
        id="additionalServiceAccountCount"
        label={t("additionalMachineAccounts")}
        value={services}
        min={0}
        onChange={setServices}
      />
      <p className="tw-text-muted">
        {t("includedMachineAccounts", options.baseServiceAccountCount)}{" "}
        {options.graceServiceAccounts > 0 &&
          t("graceMachineAccounts", options.graceServiceAccounts)}
      </p>
      <label className="tw-flex tw-gap-2 tw-mb-4">
        <input
          id="limitServiceAccounts"
          type="checkbox"
          checked={serviceLimitOn}
          onChange={(e) => setServiceLimitOn(e.currentTarget.checked)}
        />
        <span>{t("limitMachineAccountsDesc")}</span>
      </label>
      {serviceLimitOn && (
        <NumberInput
          id="additionalServiceAccountLimit"
          label={t("machineAccountLimit")}
          value={serviceLimit}
          min={services + options.baseServiceAccountCount}
          onChange={setServiceLimit}
        />
      )}
      <Button type="submit" buttonType="primary" disabled={!valid}>
        {t("save")}
      </Button>
    </form>
  );
}

export function SecretsManagerSubscribe({
  organization,
  plan,
  onSubscribed,
}: {
  organization: Organization;
  plan: PlanResponse;
  onSubscribed: () => void;
}) {
  const { t } = useI18n();
  const api = useService(ApiService);
  const organizationsApi = useService(OrganizationApiServiceAbstraction);
  const organizations = useService(InternalOrganizationServiceAbstraction);
  const accounts = useService(AccountService);
  const toast = useService(ToastService);
  const [seats, setSeats] = useState(0);
  const [services, setServices] = useState(0);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const request = new SecretsManagerSubscribeRequest();
    request.additionalSmSeats = plan.SecretsManager.hasAdditionalSeatsOption ? seats : 0;
    request.additionalServiceAccounts = plan.SecretsManager.hasAdditionalServiceAccountOption
      ? services
      : 0;
    const updated = await organizationsApi.subscribeToSecretsManager(organization.id, request);
    await upsertOrganization(updated, organization, accounts, organizations);
    await api.refreshIdentityToken();
    toast.showToast({ variant: "success", title: null, message: t("subscribedToSecretsManager") });
    onSubscribed();
  };
  return (
    <form className="tw-mt-7" onSubmit={(event) => void submit(event)}>
      <Typography as="h3" variant="h3">
        {t("secretsManager")}
      </Typography>
      {plan.SecretsManager.hasAdditionalSeatsOption && (
        <NumberInput
          id="newSmSeats"
          label={t("additionalSeats")}
          value={seats}
          min={0}
          onChange={setSeats}
        />
      )}
      {plan.SecretsManager.hasAdditionalServiceAccountOption && (
        <NumberInput
          id="newSmServices"
          label={t("additionalMachineAccounts")}
          value={services}
          min={0}
          onChange={setServices}
        />
      )}
      <Button type="submit" buttonType="primary">
        {t("subscribe")}
      </Button>
    </form>
  );
}

type StorageDialogData = {
  organizationId: string;
  price: number;
  cadence: "month" | "year";
  type: "Add" | "Remove";
};
function OrganizationAdjustStorageDialog() {
  const { t } = useI18n();
  const data = useDialogData<StorageDialogData>();
  const ref = useDialogRef<"submitted" | "closed">();
  const api = useService(OrganizationApiServiceAbstraction);
  const toast = useService(ToastService);
  const [storage, setStorage] = useState(0);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (storage < 0 || storage > 99) return;
    const request = new StorageRequest();
    request.storageGbAdjustment = data.type === "Add" ? storage : -storage;
    await api.updateStorage(data.organizationId, request);
    toast.showToast({
      variant: "success",
      title: null,
      message: t("adjustedStorage", request.storageGbAdjustment.toString()),
    });
    await ref.close("submitted");
  };
  return (
    <form onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t(data.type === "Add" ? "addStorage" : "removeStorage")}
        footer={
          <>
            <Button type="submit" buttonType="primary">
              {t("submit")}
            </Button>
            <Button type="button" onClick={(): void => void ref.close("closed")}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        <p>{t(data.type === "Add" ? "storageAddNote" : "storageRemoveNote")}</p>
        <NumberInput
          id="storage"
          label={t(data.type === "Add" ? "gbStorageAdd" : "gbStorageRemove")}
          value={storage}
          min={0}
          onChange={setStorage}
        />
      </Dialog>
    </form>
  );
}

export const ChurnResult = {
  Accepted: "accepted",
  Declined: "declined",
  Closed: "closed",
} as const;
type ChurnResult = (typeof ChurnResult)[keyof typeof ChurnResult];
type ChurnData = {
  organizationId: OrganizationId;
  offer: ChurnMitigationOfferResponseModel;
  accessEndDate: string | null;
  planName: string;
  nextChargeDate: string | null;
  isAnnual: boolean;
};

export function ChurnMitigationOfferDialog() {
  const { t } = useI18n();
  const locale = useLocale();
  const data = useDialogData<ChurnData>();
  const ref = useDialogRef<ChurnResult>();
  const client = useService(OrganizationBillingClient);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const [redeemed, setRedeemed] = useState(false);
  const [loading, setLoading] = useState(false);
  const count =
    data.offer.durationInMonths == null
      ? 1
      : data.offer.durationInMonths % 12 === 0
        ? data.offer.durationInMonths / 12
        : data.offer.durationInMonths;
  const unit =
    data.offer.durationInMonths == null
      ? data.isAnnual
        ? "year"
        : "month"
      : data.offer.durationInMonths % 12 === 0
        ? count === 1
          ? "year"
          : "years"
        : count === 1
          ? "month"
          : "months";
  const discount =
    data.offer.percentOff != null
      ? `${data.offer.percentOff}%`
      : data.offer.amountOff != null
        ? formatDollars(data.offer.amountOff, locale, "1.2-2")
        : data.offer.name;
  const accept = async () => {
    setLoading(true);
    try {
      await client.redeemChurnOffer(data.organizationId);
      setRedeemed(true);
    } catch (error) {
      log.error(error);
      toast.showToast({ variant: "error", title: "", message: t("unexpectedError") });
    } finally {
      setLoading(false);
    }
  };
  return (
    <Dialog
      title={t(redeemed ? "churnOfferSuccessTitle" : "churnOfferTitle")}
      footer={
        redeemed ? (
          <Button
            type="button"
            buttonType="primary"
            onClick={(): void => void ref.close(ChurnResult.Accepted)}
          >
            {t("close")}
          </Button>
        ) : (
          <>
            <Button
              type="button"
              buttonType="primary"
              disabled={loading}
              onClick={(): void => void accept()}
            >
              {t("churnOfferAccept", discount)}
            </Button>
            <Button
              type="button"
              buttonType="dangerGhost"
              disabled={loading}
              onClick={(): void => void ref.close(ChurnResult.Declined)}
            >
              {t("churnOfferDecline")}
            </Button>
          </>
        )
      }
    >
      {redeemed ? (
        <>
          <p>
            {data.offer.amountOff != null && data.offer.duration === "repeating"
              ? t(
                  "churnOfferSuccessBodyRecurringAmount",
                  discount,
                  t(data.isAnnual ? "year" : "month"),
                  `${count} ${t(unit)}`,
                )
              : t("churnOfferSuccessBody", discount, `${count} ${t(unit)}`)}
          </p>
          <BaseCard>
            <dl className="tw-grid tw-grid-cols-2 tw-gap-y-2">
              <dt>{t("plan")}</dt>
              <dd>{data.planName}</dd>
              <dt>{t("status")}</dt>
              <dd>{t("active")}</dd>
              {data.nextChargeDate && (
                <>
                  <dt>{t("nextCharge")}</dt>
                  <dd>{formatBillingDate(data.nextChargeDate, "longDate", locale)}</dd>
                </>
              )}
            </dl>
          </BaseCard>
        </>
      ) : (
        <>
          <p>
            {t("churnOfferPreamble")}{" "}
            <strong>{formatBillingDate(data.accessEndDate, "longDate", locale)}</strong>
            {t("churnOfferPreambleSuffix")}
          </p>
          <BaseCard className="tw-bg-bg-brand-soft">
            <Typography as="h3" variant="h3">
              {t("churnOfferDiscountHeading", discount)}
            </Typography>
            <p>
              {t(
                data.offer.amountOff != null && data.offer.duration === "repeating"
                  ? "churnOfferDiscountBodyRecurringAmount"
                  : "churnOfferDiscountBody",
                discount,
                t(data.isAnnual ? "year" : "month"),
                `${count} ${t(unit)}`,
              )}
            </p>
          </BaseCard>
        </>
      )}
    </Dialog>
  );
}

export function SubscriptionStatus({
  response,
  hideCallout,
  onReinstate,
}: {
  response: OrganizationSubscriptionResponse;
  hideCallout?: boolean;
  onReinstate: () => void;
}) {
  const { t } = useI18n();
  const locale = useLocale();
  const subscription = response.subscription;
  const pending = subscriptionPendingCancellation(subscription);
  const status = !subscription ? "free" : pending ? "pending_cancellation" : subscription.status;
  const statusLabel: Record<string, string> = {
    trialing: "trial",
    active: "active",
    past_due: "pastDue",
    unpaid: "unpaid",
    pending_cancellation: "pendingCancellation",
    incomplete_expired: "canceled",
    canceled: "canceled",
  };
  const sponsored = subscription?.items.some((item) => item.sponsoredSubscriptionItem);
  const danger = status === "unpaid" || status === "canceled" || status === "incomplete_expired";
  const warning = status === "past_due" || status === "pending_cancellation";
  const calloutTitle = status === "unpaid" ? t("unpaidInvoice") : t(statusLabel[status] ?? status);
  const calloutBody =
    status === "pending_cancellation"
      ? t("subscriptionPendingCanceled")
      : status === "unpaid"
        ? t("toReactivateYourSubscription")
        : status === "canceled" || status === "incomplete_expired"
          ? t("subscriptionCanceled")
          : status === "past_due"
            ? t(
                subscription?.collectionMethod === "charge_automatically"
                  ? "pastDueWarningForChargeAutomatically"
                  : "pastDueWarningForSendInvoice",
                subscription?.gracePeriod ?? 0,
                formatBillingDate(subscription?.suspensionDate, "mediumDate", locale),
              )
            : "";
  const statusDate =
    status === "past_due" || status === "unpaid"
      ? subscription?.unpaidPeriodEndDate
      : subscription?.periodEndDate;
  return (
    <>
      {!hideCallout && (danger || warning) && (
        <Callout type={danger ? "danger" : "warning"} title={calloutTitle}>
          <p>{calloutBody}</p>
          {status === "pending_cancellation" && (
            <Button type="button" buttonType="warning" onClick={onReinstate}>
              {t("reinstateSubscription")}
            </Button>
          )}
        </Callout>
      )}
      <dl className="tw-grid tw-grid-flow-col tw-grid-rows-2">
        <dt>{t("billingPlan")}</dt>
        <dd>{response.pendingAnnualUpgrade?.plan?.name ?? response.plan.name}</dd>
        {subscription && (
          <>
            <dt>{t("status")}</dt>
            <dd className="tw-capitalize">
              {sponsored ? t("sponsored") : t(statusLabel[status] ?? status)}
            </dd>
            <dt>{t(pending ? "cancellationDate" : "nextCharge")}</dt>
            <dd>{formatBillingDate(statusDate, "mediumDate", locale)}</dd>
          </>
        )}
      </dl>
    </>
  );
}

export function SubscriptionHidden({ providerName }: { providerName?: string }) {
  const { t } = useI18n();
  return (
    <div className="tw-flex tw-flex-col tw-items-center tw-text-info">
      <div className="tw-size-56 tw-content-center">
        <Svg content={GearIcon} />
      </div>
      <p className="tw-font-medium">{t("billingManagedByProvider", providerName ?? "")}</p>
      <p>{t("billingContactProviderForAssistance")}</p>
    </div>
  );
}

function LegacySubscriptionDetails({ response }: { response: OrganizationSubscriptionResponse }) {
  const { t } = useI18n();
  const locale = useLocale();
  const effectivePlan = response.pendingAnnualUpgrade?.plan ?? response.plan;
  const items = [
    ...(response.pendingAnnualUpgrade?.lineItems ?? response.subscription?.items ?? []),
  ]
    .map((item: BillingSubscriptionItemResponse) => ({
      ...item,
      productName:
        item.amount * item.quantity === effectivePlan.SecretsManager?.seatPrice * item.quantity ||
        item.name.includes("Service Accounts")
          ? "secretsManager"
          : "passwordManager",
    }))
    .sort((a, b) =>
      a.productName === b.productName
        ? Number(a.addonSubscriptionItem) - Number(b.addonSubscriptionItem)
        : a.productName.localeCompare(b.productName),
    );
  if (response.customerDiscount?.percentOff === 100) items.reverse();
  const rows = items.reduce<{
    remaining: number;
    values: Array<
      (typeof items)[number] & { originalTotal: number; total: number; discounted: boolean }
    >;
  }>(
    (state, item) => {
      const originalTotal = item.amount * item.quantity;
      const applies =
        !response.customerDiscount?.appliesTo?.length ||
        response.customerDiscount.appliesTo.includes(item.productId);
      const applied = applies ? Math.min(state.remaining, originalTotal) : 0;
      const percentageTotal =
        applies && response.customerDiscount?.percentOff != null
          ? originalTotal * (1 - response.customerDiscount.percentOff / 100)
          : originalTotal;
      const total = applied > 0 ? originalTotal - applied : percentageTotal;
      return {
        remaining: state.remaining - applied,
        values: [
          ...state.values,
          { ...item, originalTotal, total, discounted: total < originalTotal },
        ],
      };
    },
    { remaining: response.customerDiscount?.amountOff ?? 0, values: [] },
  ).values;
  const smTrial = response.customerDiscount?.id === "sm-standalone";
  return (
    <div className="tw-flex-col">
      <strong className="tw-flex tw-items-center tw-gap-3 tw-border-0 tw-border-b tw-border-solid tw-border-secondary-300 tw-pb-2">
        {t("details")}
        {!!response.customerDiscount?.percentOff && !smTrial && (
          <Badge variant="success">
            {t("providerDiscount", response.customerDiscount.percentOff)}
          </Badge>
        )}
        {!!response.customerDiscount?.amountOff && !smTrial && (
          <Badge variant="success">
            {t(
              "providerDiscountAmountOff",
              formatDollars(response.customerDiscount.amountOff, locale),
            )}
          </Badge>
        )}
      </strong>
      <table className="tw-w-full">
        <tbody>
          {rows.map((item) => (
            <tr key={`${item.productId}:${item.name}`}>
              <td className={item.addonSubscriptionItem ? "tw-pl-20" : undefined}>
                {!item.addonSubscriptionItem && `${t(item.productName)} - `}
                {item.name} {item.quantity > 1 ? `×${item.quantity}` : ""} @{" "}
                {formatDollars(item.amount, locale)}
              </td>
              <td className="tw-text-right">
                {smTrial && item.productName === "passwordManager" ? (
                  t("freeForOneYear")
                ) : (
                  <div className="tw-flex tw-flex-col">
                    <span>
                      {formatDollars(item.total, locale)} / {t(item.interval)}
                    </span>
                    {item.discounted && (
                      <span className="tw-line-through tw-text-muted">
                        {formatDollars(item.originalTotal, locale)} / {t(item.interval)}
                      </span>
                    )}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Loaded = {
  key: number;
  subscription: OrganizationSubscriptionResponse | null;
  preview: SubscriptionPreview | null;
  error: boolean;
};

export function OrganizationCloudSubscriptionPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const query = useQueryParams();
  const navigate = useNavigate();
  const config = useService(ConfigService);
  const data = useService(OrganizationSubscriptionDataService);
  const api = useService(OrganizationApiServiceAbstraction);
  const accountApi = useService(ApiService);
  const billing = useService(OrganizationBillingClient);
  const angularDialogs = useService(AngularDialogService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const platform = useService(PlatformUtilsService);
  const previewDriven$ = useMemo(
    () => config.getFeatureFlag$(FeatureFlag.PM36631_PreviewDrivenCart),
    [config],
  );
  const previewDriven = useObservable(previewDriven$, false);
  const organization$ = useMemo(() => data.organization$(organizationId), [data, organizationId]);
  const organization = useObservable(organization$, undefined);
  const [refresh, setRefresh] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const openedUpgrade = useRef(false);
  const refreshAll = () => setRefresh((value) => value + 1);
  const loadKey = refresh;

  useEffect(() => {
    let current = true;
    if (!organization) return;
    const access = previewDriven
      ? resolveOrgSubscriptionAccess(organization)
      : resolveLegacyOrgSubscriptionAccess(organization);
    Promise.all([
      access.showSubscriptionStatus
        ? previewDriven
          ? firstValueFrom(data.organizationSubscription$(organizationId))
          : api.getSubscription(organizationId)
        : Promise.resolve(null),
      previewDriven && access.showSubscription && !access.isFreeOrg
        ? data.getSubscriptionPreview(organizationId)
        : Promise.resolve(null),
    ]).then(
      ([subscription, preview]) =>
        current && setLoaded({ key: loadKey, subscription, preview, error: false }),
      () => current && setLoaded({ key: loadKey, subscription: null, preview: null, error: true }),
    );
    return () => {
      current = false;
    };
  }, [api, data, loadKey, organization, organizationId, previewDriven]);

  const access: OrgSubscriptionAccess | null = organization
    ? previewDriven
      ? resolveOrgSubscriptionAccess(organization)
      : resolveLegacyOrgSubscriptionAccess(organization)
    : null;
  const response = loaded?.subscription ?? null;
  const loading = !organization || loaded?.key !== loadKey;
  const subscription = response?.subscription;
  const pending = subscriptionPendingCancellation(subscription);
  const sponsored = !!subscription?.items.some((item) => item.sponsoredSubscriptionItem);
  const interval = response?.plan.isAnnual ? "year" : "month";
  const smOptions: SecretsManagerSubscriptionOptions | null = response?.plan.SecretsManager
    ? {
        seatCount: response.smSeats ?? 0,
        maxAutoscaleSeats: response.maxAutoscaleSmSeats,
        seatPrice: response.plan.SecretsManager.seatPrice,
        baseServiceAccountCount: response.plan.SecretsManager.baseServiceAccount,
        graceServiceAccounts: response.smServiceAccountsGrace ?? 0,
        additionalServiceAccounts: Math.max(
          0,
          (response.smServiceAccounts ?? 0) -
            response.plan.SecretsManager.baseServiceAccount -
            (response.smServiceAccountsGrace ?? 0),
        ),
        maxAutoscaleServiceAccounts: response.maxAutoscaleSmServiceAccounts,
        additionalServiceAccountPrice:
          response.plan.SecretsManager.additionalPricePerServiceAccount,
        interval,
      }
    : null;

  const changePlan = useCallback(
    async (tier?: ProductTierType) => {
      if (!organization || !response) return;
      const result = await lastValueFrom(
        openReactChangePlanDialog(dialogs, {
          organizationId,
          subscription: response,
          productTierType: tier ?? organization.productTierType,
        }).closed,
      );
      if (result !== ChangePlanDialogResultType.Closed) refreshAll();
    },
    [dialogs, organization, organizationId, response],
  );
  useEffect(() => {
    if (openedUpgrade.current || query.upgrade == null || !response) return;
    openedUpgrade.current = true;
    const parsed = query.productTierType ? Number(query.productTierType) : undefined;
    void changePlan(
      previewDriven &&
        parsed != null &&
        Object.values(ProductTierType).includes(parsed as ProductTierType)
        ? (parsed as ProductTierType)
        : undefined,
    );
  }, [changePlan, previewDriven, query.productTierType, query.upgrade, response]);

  const reinstate = async () => {
    if (
      !(await angularDialogs.openSimpleDialog({
        title: { key: previewDriven ? "keepSubscription" : "reinstateSubscription" },
        content: {
          key: previewDriven ? "undoCancellationRequestConfirmation" : "reinstateConfirmation",
        },
        type: previewDriven ? "info" : "warning",
      }))
    )
      return;
    try {
      await api.reinstate(organizationId);
      toast.showToast({
        variant: "success",
        title: null,
        message: t(previewDriven ? "subscriptionIsNowActive" : "reinstated"),
      });
      refreshAll();
    } catch (error) {
      log.error(error);
    }
  };
  const cancel = async () => {
    if (!response) return;
    const offer = await billing.getChurnOffer(organizationId as OrganizationId);
    if (offer) {
      const result = await firstValueFrom(
        dialogs.open<ChurnResult, ChurnData>(ChurnMitigationOfferDialog, {
          data: {
            organizationId: organizationId as OrganizationId,
            offer,
            accessEndDate: subscription?.periodEndDate ?? null,
            planName: response.plan.name,
            nextChargeDate: subscription?.periodEndDate ?? null,
            isAnnual: response.plan.isAnnual,
          },
        }).closed,
      );
      if (result === ChurnResult.Accepted) {
        refreshAll();
        return;
      }
      if (result !== ChurnResult.Declined) return;
    }
    const result = await lastValueFrom(
      openOffboardingSurvey(angularDialogs, {
        data: {
          type: "Organization",
          id: organizationId,
          plan: response.plan.type,
          productTier: response.plan.productTier,
        },
      }).closed,
    );
    if (result !== OffboardingSurveyDialogResultType.Closed) refreshAll();
  };
  const adjustStorage = async (type: "Add" | "Remove") => {
    if (!response) return;
    const result = await firstValueFrom(
      dialogs.open<"submitted" | "closed", StorageDialogData>(OrganizationAdjustStorageDialog, {
        data: {
          organizationId,
          price: response.plan.PasswordManager.additionalStoragePricePerGb,
          cadence: interval,
          type,
        },
      }).closed,
    );
    if (result === "submitted") refreshAll();
  };
  const removeSponsorship = async () => {
    if (
      !(await angularDialogs.openSimpleDialog({
        title: { key: "removeSponsorship" },
        content: { key: "removeSponsorshipConfirmation" },
        acceptButtonText: { key: "remove" },
        type: "warning",
      }))
    )
      return;
    try {
      await accountApi.deleteRemoveSponsorship(organizationId);
      toast.showToast({ variant: "success", title: null, message: t("removeSponsorshipSuccess") });
      refreshAll();
    } catch (error) {
      log.error(error);
    }
  };
  const handleCard = (action: SubscriptionCardAction) => {
    if (action === SubscriptionCardActions.ReinstateSubscription) void reinstate();
    else if (
      action === SubscriptionCardActions.UpgradePlan ||
      action === SubscriptionCardActions.Resubscribe
    )
      void changePlan();
    else if (action === SubscriptionCardActions.ManageInvoices)
      void navigate(["../history"], { relative: true });
    else if (action === SubscriptionCardActions.UpdatePayment)
      void navigate(["../payment-details"], { relative: true });
    else if (action === SubscriptionCardActions.ContactSupport)
      platform.launchUri("https://bitwarden.com/contact/");
  };

  return (
    <>
      <WebHeader title={t("subscription")} />
      <Container>
        {loading ? (
          <LegacySpinner />
        ) : !organization || !access ? null : access.showSubscription ? (
          !response ? (
            loaded?.error ? (
              <Callout type="danger" title={t("subscriptionDetailsNotLoading")}>
                <Button type="button" onClick={refreshAll}>
                  {t("refresh")}
                </Button>
              </Callout>
            ) : (
              <LegacySpinner />
            )
          ) : (
            <>
              {!organization.isFreeOrg &&
                (previewDriven && loaded.preview ? (
                  <SubscriptionCard
                    title={t(
                      "organizationSubscriptionCardTitle",
                      t(response.plan.nameLocalizationKey),
                      t(response.plan.isAnnual ? "annualLower" : "monthlyLower"),
                    )}
                    subscription={loaded.preview}
                    onCallToAction={handleCard}
                  >
                    <OrganizationScheduledPriceIncreaseWarning organization={organization} />
                    {response.pendingAnnualUpgrade && (
                      <Callout type="info">
                        {t(
                          "pendingAnnualUpgradeNotice",
                          formatBillingDate(
                            response.pendingAnnualUpgrade.effectiveDate,
                            "mediumDate",
                            "en-US",
                          ),
                        )}
                      </Callout>
                    )}
                  </SubscriptionCard>
                ) : (
                  <>
                    <SubscriptionStatus
                      response={response}
                      hideCallout={
                        !!response.exemptFromBillingAutomation && organization.hasReseller
                      }
                      onReinstate={() => void reinstate()}
                    />
                    <LegacySubscriptionDetails response={response} />
                  </>
                ))}
              {organization.isFreeOrg && (
                <BaseCard>
                  <p>
                    {organization.usePasswordManager &&
                      `${t("passwordManager")} - ${t("freeOrganization")}`}
                  </p>
                  <p>
                    {organization.useSecretsManager &&
                      `${t("secretsManager")} - ${t("freeOrganization")}`}
                  </p>
                </BaseCard>
              )}
              {!previewDriven && response.pendingAnnualUpgrade && (
                <Callout type="info">
                  {t(
                    "pendingAnnualUpgradeNotice",
                    formatBillingDate(
                      response.pendingAnnualUpgrade.effectiveDate,
                      "mediumDate",
                      "en-US",
                    ),
                  )}
                </Callout>
              )}
              {!previewDriven && (
                <OrganizationScheduledPriceIncreaseWarning organization={organization} />
              )}
              {access.canEditSubscription &&
                ((!subscription?.cancelled &&
                  response.plan.productTier !== ProductTierType.Enterprise) ||
                  (subscription?.cancelled &&
                    response.plan.productTier === ProductTierType.Free)) && (
                  <Button
                    className="tw-mt-5"
                    type="button"
                    buttonType="secondary"
                    onClick={(): void => void changePlan()}
                  >
                    {t("changeBillingPlan")}
                  </Button>
                )}
              {access.canEditSubscription &&
                response.plan.SecretsManager &&
                !organization.useSecretsManager &&
                !pending &&
                !subscription?.cancelled && (
                  <SecretsManagerSubscribe
                    organization={organization}
                    plan={response.plan}
                    onSubscribed={refreshAll}
                  />
                )}
              {access.canEditSubscription && (
                <>
                  <Typography as="h2" variant="h2" className="tw-mt-7">
                    {t("manageSubscription")}
                  </Typography>
                  <p>{organizationSubscriptionDescription(response, organization, sponsored, t)}</p>
                  {response.plan.PasswordManager.hasAdditionalSeatsOption &&
                    !pending &&
                    !subscription?.cancelled &&
                    response.customerDiscount?.id !== "sm-standalone" && (
                      <>
                        <Typography as="h3" variant="h3">
                          {t("passwordManager")}
                        </Typography>
                        <AdjustOrganizationSubscription
                          organization={organization}
                          response={response}
                          onAdjusted={refreshAll}
                        />
                      </>
                    )}
                  {sponsored && (
                    <Button
                      type="button"
                      buttonType="danger"
                      onClick={(): void => void removeSponsorship()}
                    >
                      {t("removeSponsorship")}
                    </Button>
                  )}
                  {response.customerDiscount?.id !== "sm-standalone" && (
                    <>
                      <Typography as="h4" variant="h4" className="tw-mt-9">
                        {t("storage")}
                      </Typography>
                      <p>
                        {t(
                          "subscriptionStorage",
                          response.maxStorageGb ?? 0,
                          response.storageName ?? "0 MB",
                        )}
                      </p>
                      <ProgressBar
                        value={
                          response.maxStorageGb
                            ? +(100 * (response.storageGb / response.maxStorageGb)).toFixed(2)
                            : 0
                        }
                        variant="success"
                      />
                      {subscription && !subscription.cancelled && !pending && (
                        <div className="tw-flex tw-gap-2 tw-mt-3">
                          <Button
                            type="button"
                            buttonType="secondary"
                            onClick={(): void => void adjustStorage("Add")}
                          >
                            {t("addStorage")}
                          </Button>
                          <Button
                            type="button"
                            buttonType="secondary"
                            onClick={(): void => void adjustStorage("Remove")}
                          >
                            {t("removeStorage")}
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                  {organization.useSecretsManager &&
                    response.plan.SecretsManager?.hasAdditionalSeatsOption &&
                    smOptions &&
                    !pending &&
                    !subscription?.cancelled && (
                      <>
                        <Typography as="h3" variant="h3" className="tw-mt-9">
                          {t("secretsManager")}
                        </Typography>
                        <AdjustSecretsManagerSubscription
                          organization={organization}
                          options={smOptions}
                          onAdjusted={refreshAll}
                        />
                      </>
                    )}
                  <Typography as="h2" variant="h2" className="tw-mt-7">
                    {t("additionalOptions")}
                  </Typography>
                  <p>{t("additionalOptionsDesc")}</p>
                  {subscription && !subscription.cancelled && !pending && (
                    <Button type="button" buttonType="danger" onClick={(): void => void cancel()}>
                      {t("cancelSubscription")}
                    </Button>
                  )}
                </>
              )}
              {access.showSelfHost && (
                <>
                  {organization.hasReseller && (
                    <ResellerSeats
                      organization={organization}
                      seats$={data.resellerSeatsRemaining$(organizationId)}
                    />
                  )}
                  <SelfHost
                    organization={organization}
                    hasToken$={data.hasBillingSyncToken$(organizationId)}
                    onRefresh={refreshAll}
                  />
                </>
              )}
            </>
          )
        ) : (
          <ManagedView
            organization={organization}
            response={response}
            access={access}
            resellerSeats$={data.resellerSeatsRemaining$(organizationId)}
            onRefresh={refreshAll}
            previewDriven={previewDriven}
          />
        )}
      </Container>
    </>
  );
}

function ResellerSeats({
  organization,
  seats$,
}: {
  organization: Organization;
  seats$: ReturnType<OrganizationSubscriptionDataService["resellerSeatsRemaining$"]>;
}) {
  const { t } = useI18n();
  const seats = useObservable(seats$, null);
  return seats == null ? null : <p>{t("seatsRemaining", seats, organization.seats)}</p>;
}

function SelfHost({
  organization,
  hasToken$,
  onRefresh,
}: {
  organization: Organization;
  hasToken$: ReturnType<OrganizationSubscriptionDataService["hasBillingSyncToken$"]>;
  onRefresh: () => void;
}) {
  const { t } = useI18n();
  const dialogs = useService(DialogService);
  const hasToken = useObservable(hasToken$, false);
  return (
    <>
      <Typography as="h2" variant="h2" className="tw-mt-7">
        {t("selfHostingTitleProper")}
      </Typography>
      <p>{t("toHostBitwardenOnYourOwnServer")}</p>
      <div className="tw-flex tw-gap-2">
        <Button
          type="button"
          buttonType="secondary"
          onClick={(): void => {
            dialogs.open(DownloadLicenseDialog, { data: { organizationId: organization.id } });
          }}
        >
          {t("downloadLicense")}
        </Button>
        {organization.productTierType === ProductTierType.Enterprise && (
          <Button
            type="button"
            buttonType="secondary"
            onClick={async () => {
              await firstValueFrom(
                dialogs.open(BillingSyncApiKeyDialog, {
                  data: { organizationId: organization.id, hasBillingToken: hasToken },
                }).closed,
              );
              onRefresh();
            }}
          >
            {t(hasToken ? "viewBillingToken" : "setUpBillingSync")}
          </Button>
        )}
      </div>
    </>
  );
}

function ManagedView({
  organization,
  response,
  access,
  resellerSeats$,
  onRefresh,
  previewDriven,
}: {
  organization: Organization;
  response: OrganizationSubscriptionResponse | null;
  access: OrgSubscriptionAccess;
  resellerSeats$: ReturnType<OrganizationSubscriptionDataService["resellerSeatsRemaining$"]>;
  onRefresh: () => void;
  previewDriven: boolean;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const data = useService(OrganizationSubscriptionDataService);
  const seats = useObservable(resellerSeats$, null);
  return (
    <>
      {access.showSubscriptionStatus && response && (
        <SubscriptionStatus response={response} hideCallout onReinstate={() => undefined} />
      )}
      <Typography as="h2" variant="h2">
        {t("manageSubscription")}
      </Typography>
      {access.showProviderManagedBilling ? (
        organization.isProviderUser ? (
          <p>
            {t("manageSubscriptionFromThe")}{" "}
            <Link
              as="button"
              onClick={() =>
                void navigate(["/providers", organization.providerId, "billing", "subscription"])
              }
            >
              {t("providerPortal")}
            </Link>
            .
          </p>
        ) : (
          <p>
            {t("billingManagedByProvider", organization.providerName)}.{" "}
            {t("billingContactProviderForAssistance")}.
          </p>
        )
      ) : (
        !access.showSubscriptionStatus && (
          <SubscriptionHidden providerName={organization.providerName} />
        )
      )}
      {organization.hasReseller && seats != null && (
        <p>{t("seatsRemaining", seats, organization.seats)}</p>
      )}
      {access.showSelfHost &&
        (previewDriven
          ? (access.showSubscriptionStatus && response != null) || access.showProviderManagedBilling
          : access.showProviderManagedBilling) && (
          <SelfHost
            organization={organization}
            hasToken$={data.hasBillingSyncToken$(organization.id)}
            onRefresh={onRefresh}
          />
        )}
    </>
  );
}
