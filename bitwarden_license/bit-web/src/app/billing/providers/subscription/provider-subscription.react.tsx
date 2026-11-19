import { useEffect, useRef, useState } from "react";

import { ProviderType } from "@bitwarden/common/admin-console/enums";
import { BillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/billing-api.service.abstraction";
import {
  ProviderPlanResponse,
  ProviderSubscriptionResponse,
} from "@bitwarden/common/billing/models/response/provider-subscription-response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  Badge,
  Callout,
  Container,
  Hint,
  Table,
  TableCell,
  TableRow,
} from "@bitwarden/react-components";
import { useI18n, useParams, useService } from "@bitwarden/react-core";
import { BillingNotificationService } from "@bitwarden/web-vault/app/billing/services/billing-notification.service";
import {
  formatBillingDate,
  formatDollars,
} from "@bitwarden/web-vault/react/billing/billing-format";
import { useLocale } from "@bitwarden/web-vault/react/billing/billing-history";
import { Spinner } from "@bitwarden/web-vault/react/billing/self-hosted-subscription";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

/** Angular `TitleCasePipe`. */
export function titleCase(value: string | null | undefined): string {
  if (!value) return value ?? "";
  return value
    .split(/(\s+)/)
    .map((word) => (word.length ? word[0].toUpperCase() + word.slice(1).toLowerCase() : word))
    .join("");
}

/** `ProviderSubscriptionComponent.activePlans`. */
export function activePlans(subscription: ProviderSubscriptionResponse): ProviderPlanResponse[] {
  return subscription.plans.filter((plan) =>
    plan.purchasedSeats === 0 ? plan.seatMinimum > 0 : plan.purchasedSeats > 0,
  );
}

/** `getFormattedCost`: discounted cost per seat. */
export function formattedCost(
  cost: number,
  seatMinimum: number,
  purchasedSeats: number,
  discountPercentage: number,
): number {
  const costPerSeat = cost / (seatMinimum + purchasedSeats);
  return costPerSeat - (costPerSeat * discountPercentage) / 100;
}

const planName = (name: string) => name.substring(0, name.indexOf(" "));
const seatCount = (seatMinimum: number, purchasedSeats: number) => {
  const total = seatMinimum + purchasedSeats;
  return total > 1 ? total.toString() : "";
};
const cadenceName = (cadence: string) => (cadence === "Annual" ? "annually" : "monthly");
const cadenceLabel = (plan: ProviderPlanResponse | null) =>
  plan?.cadence === "Annual" ? "year" : "month";

type StatusData = {
  status?: { label: string; value: string };
  date?: { label: string; value: string };
  callout?: { severity: "danger" | "warning"; header: string; body: string };
};

/** `ProviderSubscriptionStatusComponent.data`. */
export function subscriptionStatusData(
  subscription: ProviderSubscriptionResponse,
  i18n: Pick<I18nService, "t">,
  locale: string,
): StatusData | undefined {
  const status =
    subscription.cancelAt && subscription.status === "active"
      ? "pending_cancellation"
      : subscription.status;
  const statusLabel = i18n.t("status");
  const nextCharge = i18n.t("nextCharge");
  const expired = i18n.t("subscriptionExpired");
  const cancellation = i18n.t("cancellationDate");
  switch (status) {
    case "active":
      return {
        status: { label: statusLabel, value: i18n.t("active") },
        date: { label: nextCharge, value: subscription.currentPeriodEndDate },
      };
    case "trialing":
      return {
        status: { label: statusLabel, value: i18n.t("trial") },
        date: { label: nextCharge, value: subscription.currentPeriodEndDate },
      };
    case "past_due": {
      const pastDue = i18n.t("pastDue");
      const suspensionDate = formatBillingDate(
        subscription.suspension.suspensionDate,
        "mediumDate",
        locale,
      );
      const key =
        subscription.collectionMethod === "charge_automatically"
          ? "pastDueWarningForChargeAutomatically"
          : "pastDueWarningForSendInvoice";
      return {
        status: { label: statusLabel, value: pastDue },
        date: { label: expired, value: subscription.suspension.unpaidPeriodEndDate },
        callout: {
          severity: "warning",
          header: pastDue,
          body: i18n.t(key, subscription.suspension.gracePeriod, suspensionDate),
        },
      };
    }
    case "unpaid":
      return {
        status: { label: statusLabel, value: i18n.t("unpaid") },
        date: { label: expired, value: subscription.suspension.unpaidPeriodEndDate },
        callout: {
          severity: "danger",
          header: i18n.t("unpaidInvoice"),
          body: i18n.t("toReactivateYourSubscription"),
        },
      };
    case "pending_cancellation": {
      const pending = i18n.t("pendingCancellation");
      return {
        status: { label: statusLabel, value: pending },
        date: { label: cancellation, value: subscription.cancelAt },
        callout: {
          severity: "warning",
          header: pending,
          body: i18n.t("subscriptionPendingCanceled") + i18n.t("providerReinstate"),
        },
      };
    }
    case "incomplete_expired":
    case "canceled": {
      const canceled = i18n.t("providersubscriptionCanceled");
      return {
        status: { label: statusLabel, value: canceled },
        date: { label: cancellation, value: subscription.currentPeriodEndDate },
        callout: {
          severity: "danger",
          header: canceled,
          body: i18n.t("providersubCanceledmessage"),
        },
      };
    }
  }
  // Angular's switch has no default: other statuses return undefined.
  return undefined;
}

function SubscriptionStatus({ subscription }: { subscription: ProviderSubscriptionResponse }) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const locale = useLocale();
  const data = subscriptionStatusData(subscription, i18n, locale);
  const plan =
    subscription.providerType === ProviderType.Msp
      ? "managedServiceProvider"
      : subscription.providerType === ProviderType.BusinessUnit
        ? "businessUnit"
        : undefined;
  return (
    <>
      {data?.callout && (
        <Callout type={data.callout.severity} title={data.callout.header}>
          <p>{data.callout.body}</p>
        </Callout>
      )}
      <dl className="tw-grid tw-grid-flow-col tw-grid-rows-2">
        <dt>{t("billingPlan")}</dt>
        <dd>{plan ? t(plan) : ""}</dd>
        {data?.status && data?.date && (
          <>
            <dt>{data.status.label}</dt>
            <dd>
              <span className="tw-capitalize">{data.status.value}</span>
            </dd>
            <dt>{titleCase(data.date.label)}</dt>
            <dd>{formatBillingDate(data.date.value, "mediumDate", locale)}</dd>
          </>
        )}
      </dl>
    </>
  );
}

/** React port of `ProviderSubscriptionComponent` (`providers/:providerId/billing/subscription`). */
export function ProviderSubscriptionPage() {
  const { t } = useI18n();
  const { providerId = "" } = useParams();
  const billingApi = useService(BillingApiServiceAbstraction);
  const notifications = useService(BillingNotificationService);
  const locale = useLocale();
  const [subscription, setSubscription] = useState<ProviderSubscriptionResponse | null>(null);
  const [totalCost, setTotalCost] = useState(0);
  const [firstLoaded, setFirstLoaded] = useState(false);
  // Angular leaves `loading` undefined until the first load starts.
  const [loading, setLoading] = useState(true);
  // `concatMap` over route params: each provider id's load waits for the previous one. The
  // instance is reused, so state from an earlier provider stays until the next load lands.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    queue.current = queue.current.then(async () => {
      if (!mounted.current) return;
      setLoading(true);
      try {
        const response = await billingApi.getProviderSubscription(providerId);
        if (!mounted.current) return;
        setSubscription(response);
        setTotalCost(
          ((100 - response.discountPercentage) / 100) *
            response.plans.reduce((acc, plan) => acc + plan.cost, 0),
        );
      } catch (error) {
        notifications.handleError(error);
      } finally {
        if (mounted.current) setLoading(false);
      }
      if (mounted.current) setFirstLoaded(true);
    });
  }, [billingApi, notifications, providerId]);

  const plans = subscription ? activePlans(subscription) : [];
  const discount = subscription?.discountPercentage ?? 0;

  return (
    <>
      <WebHeader title={t("subscription")} />
      <Container>
        {!firstLoaded && loading && <Spinner />}
        {/* Quirk: after a failed load Angular's template throws reading the missing subscription,
            leaving the area empty; React renders nothing there. */}
        {firstLoaded && !loading && subscription && (
          <>
            <SubscriptionStatus subscription={subscription} />
            <div className="tw-flex-col">
              <strong className="tw-flex tw-items-center tw-gap-3 tw-border-0 tw-border-b tw-border-solid tw-border-secondary-300 tw-pb-2">
                {t("details")}
                {!!discount && (
                  <Badge variant="success" className="tw-inline-flex tw-items-center">
                    {t("providerDiscount", discount)}
                  </Badge>
                )}
              </strong>
              <Table>
                {plans.map((plan, index) => (
                  <TableRow key={index}>
                    <TableCell className="tw-pl-0 tw-py-3">
                      {`${planName(plan.planName)} ${t("orgSeats")} (${t(cadenceName(plan.cadence))}) ×${seatCount(plan.seatMinimum, plan.purchasedSeats)} @ ${formatDollars(formattedCost(plan.cost, plan.seatMinimum, plan.purchasedSeats, discount), locale)}`}
                    </TableCell>
                    <TableCell className="tw-text-right tw-py-3">
                      {formatDollars(((100 - discount) / 100) * plan.cost, locale)} /{" "}
                      {t(cadenceLabel(plan))}
                      {!!discount && (
                        <div>
                          <Hint className="tw-text-sm tw-line-through">
                            {formatDollars(plan.cost, locale)} / {t(cadenceLabel(plan))}
                          </Hint>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell className="tw-pl-0 tw-py-3"></TableCell>
                  <TableCell className="tw-text-right">
                    <span className="tw-font-medium">Total:</span>{" "}
                    {formatDollars(totalCost, locale)} /{" "}
                    {t(cadenceLabel(plans.length > 0 ? plans[0] : null))}
                  </TableCell>
                </TableRow>
              </Table>
            </div>
          </>
        )}
      </Container>
    </>
  );
}
