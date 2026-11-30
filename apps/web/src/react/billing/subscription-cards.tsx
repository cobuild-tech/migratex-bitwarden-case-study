import { ReactNode, useMemo } from "react";
import { of } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import type { BitwardenIcon } from "@bitwarden/react-components";
import { Maybe } from "@bitwarden/pricing/types/maybe";
import {
  Badge,
  BadgeVariant,
  Button,
  ButtonType,
  Callout,
  CalloutTypes,
  Card,
  ProgressBar,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";
import {
  AdditionalOptionsCardAction,
  AdditionalOptionsCardActions,
  StorageCardAction,
  StorageCardActions,
  SubscriptionCardAction,
  SubscriptionCardActions,
} from "@bitwarden/subscription/types/card-actions";
import {
  BitwardenSubscription,
  SubscriptionStatuses,
} from "@bitwarden/subscription/types/bitwarden-subscription";
import { Storage } from "@bitwarden/subscription/types/storage";
import { SubscriptionPreview } from "@bitwarden/subscription/types/subscription-preview";

import { formatBillingDate, formatDollars } from "./billing-format";
import { CartSummary } from "./cart-summary";

type T = (key: string, ...args: (string | number | undefined)[]) => string;
type AnySubscription = BitwardenSubscription | SubscriptionPreview;

export type SubscriptionBadge = { text: string; variant: BadgeVariant };

export type SubscriptionCallout = Maybe<{
  title: string;
  type: CalloutTypes;
  icon?: BitwardenIcon;
  description: string;
  callsToAction?: {
    text: string;
    buttonType: ButtonType;
    action: SubscriptionCardAction;
    endIcon?: BitwardenIcon;
  }[];
}>;

const DATE_FORMAT = "MMMM d, y";

/** `SubscriptionCardComponent.badge`. */
export function subscriptionBadge(subscription: AnySubscription, t: T): SubscriptionBadge {
  const pendingCancellation: SubscriptionBadge = {
    text: t("pendingCancellation"),
    variant: "warning",
  };
  switch (subscription.status) {
    case SubscriptionStatuses.Incomplete:
      return { text: t("updatePayment"), variant: "warning" };
    case SubscriptionStatuses.IncompleteExpired:
      return { text: t("expired"), variant: "danger" };
    case SubscriptionStatuses.Trialing:
      return subscription.cancelAt ? pendingCancellation : { text: t("trial"), variant: "success" };
    case SubscriptionStatuses.Active:
      return subscription.cancelAt
        ? pendingCancellation
        : { text: t("active"), variant: "success" };
    case SubscriptionStatuses.PastDue:
      return { text: t("pastDue"), variant: "warning" };
    case SubscriptionStatuses.Canceled:
      return { text: t("canceled"), variant: "danger" };
    case SubscriptionStatuses.Unpaid:
      return { text: t("unpaid"), variant: "danger" };
  }
}

/** `SubscriptionCardComponent.callout`. */
export function subscriptionCallout(
  subscription: AnySubscription,
  showUpgradeButton: boolean,
  t: T,
  locale: string,
): SubscriptionCallout {
  switch (subscription.status) {
    case SubscriptionStatuses.Incomplete:
      return {
        title: t("updatePayment"),
        type: "warning",
        description: t("weCouldNotProcessYourPayment"),
        callsToAction: [
          {
            text: t("updatePayment"),
            buttonType: "unstyled",
            action: SubscriptionCardActions.UpdatePayment,
          },
          {
            text: t("contactSupportShort"),
            buttonType: "unstyled",
            action: SubscriptionCardActions.ContactSupport,
          },
        ],
      };
    case SubscriptionStatuses.IncompleteExpired:
      return {
        title: t("expired"),
        type: "danger",
        description: t("yourSubscriptionIsExpired"),
        callsToAction: [
          {
            text: t("resubscribe"),
            buttonType: "unstyled",
            action: SubscriptionCardActions.Resubscribe,
          },
        ],
      };
    case SubscriptionStatuses.Trialing:
    case SubscriptionStatuses.Active:
      if (subscription.cancelAt) {
        return {
          title: t("pendingCancellation"),
          type: "warning",
          description: t("subscriptionPendingCanceled"),
          callsToAction: [
            {
              text: t("keepSubscription"),
              buttonType: "unstyled",
              action: SubscriptionCardActions.ReinstateSubscription,
              endIcon: "bwi-arrow-right",
            },
          ],
        };
      }
      if (!showUpgradeButton) {
        return null;
      }
      return {
        title: t("upgradeYourPlan"),
        type: "info",
        icon: "bwi-diamond",
        description: t("premiumShareEvenMore"),
        callsToAction: [
          {
            text: t("upgradeNow"),
            buttonType: "unstyled",
            action: SubscriptionCardActions.UpgradePlan,
          },
        ],
      };
    case SubscriptionStatuses.PastDue: {
      // `DatePipe` returns null for an absent date; `formatBillingDate` returns "".
      const suspension = formatBillingDate(subscription.suspension, DATE_FORMAT, locale);
      // past_due may omit suspension/gracePeriod; render no callout when absent.
      if (subscription.gracePeriod == null || !suspension) {
        return null;
      }
      return {
        title: t("pastDue"),
        type: "warning",
        description: t("youHaveAGracePeriod", subscription.gracePeriod, suspension),
        callsToAction: [
          {
            text: t("manageInvoices"),
            buttonType: "unstyled",
            action: SubscriptionCardActions.ManageInvoices,
          },
        ],
      };
    }
    case SubscriptionStatuses.Canceled:
      return {
        title: t("canceled"),
        type: "danger",
        description: t("yourSubscriptionIsCanceled"),
        callsToAction: [
          {
            text: t("resubscribe"),
            buttonType: "unstyled",
            action: SubscriptionCardActions.Resubscribe,
          },
        ],
      };
    case SubscriptionStatuses.Unpaid:
      return {
        title: t("unpaid"),
        type: "danger",
        description: t("toReactivateYourSubscription"),
        callsToAction: [
          {
            text: t("manageInvoices"),
            buttonType: "unstyled",
            action: SubscriptionCardActions.ManageInvoices,
          },
        ],
      };
  }
}

/** The app locale (`I18nService.locale$`), for `DatePipe`/`CurrencyPipe` parity. */
export function useLocale(): string {
  const i18n = useService(I18nService);
  const locale$ = useMemo(() => i18n.locale$ ?? of(""), [i18n]);
  return useObservable(locale$, "");
}

/**
 * React port of `billing-subscription-card`. The cart summary (and its status header) stays
 * Shared with the organization billing flows through the React `CartSummary` component.
 */
export function SubscriptionCard({
  title,
  subscription,
  showUpgradeButton = false,
  onCallToAction,
  children,
}: {
  title: string;
  subscription: AnySubscription;
  showUpgradeButton?: boolean;
  onCallToAction: (action: SubscriptionCardAction) => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const locale = useLocale();
  const badge = subscriptionBadge(subscription, t);
  const callout = subscriptionCallout(subscription, showUpgradeButton, t, locale);
  const date = (value: Date | undefined) =>
    value ? formatBillingDate(value, DATE_FORMAT, locale) : "";
  const summaryHeader = ({ amountDue }: { amountDue: number }) => {
    let content: ReactNode;
    switch (subscription.status) {
      case SubscriptionStatuses.Incomplete:
        content = (
          <>
            {t("yourSubscriptionWillBeSuspendedOn")}{" "}
            <strong>{date(subscription.suspension)}</strong>
          </>
        );
        break;
      case SubscriptionStatuses.IncompleteExpired:
        content = (
          <>
            {t("yourSubscriptionWasSuspendedOn")} <strong>{date(subscription.suspension)}</strong>
          </>
        );
        break;
      case SubscriptionStatuses.Trialing:
      case SubscriptionStatuses.Active:
        content = subscription.cancelAt ? (
          <>
            {t("yourSubscriptionWillBeCanceledOn")} <strong>{date(subscription.cancelAt)}</strong>
          </>
        ) : (
          <>
            {t("yourNextChargeIsFor")} <strong>{formatDollars(amountDue, locale)} USD</strong>{" "}
            {t("dueOn")} <strong>{date(subscription.nextCharge)}</strong>
          </>
        );
        break;
      case SubscriptionStatuses.PastDue:
        content = subscription.suspension ? (
          <>
            {t("yourSubscriptionWillBeSuspendedOn")}{" "}
            <strong>{date(subscription.suspension)}</strong>
          </>
        ) : (
          t("subscriptionPastDueWillPauseSoon")
        );
        break;
      case SubscriptionStatuses.Canceled:
        content = (
          <>
            {t("yourSubscriptionWasCanceledOn")} <strong>{date(subscription.canceled)}</strong>
          </>
        );
        break;
      case SubscriptionStatuses.Unpaid:
        content = subscription.suspension ? (
          <>
            {t("yourSubscriptionWasSuspendedOn")} <strong>{date(subscription.suspension)}</strong>
          </>
        ) : (
          t("subscriptionPastDuePaused")
        );
        break;
    }
    return (
      <h2
        className="!tw-m-0 tw-text-base tw-font-semibold"
        id="cart-summary-header-custom"
        data-test-id="cart-summary-header-custom"
      >
        {content}
      </h2>
    );
  };

  return (
    <Card className="tw-size-full tw-flex tw-flex-col">
      <div className="tw-flex tw-items-center tw-justify-between tw-mb-4">
        <Typography as="h2" variant="h3" className="tw-m-0">
          {title}
        </Typography>
        <Badge variant={badge.variant} className="tw-ml-3">
          {badge.text}
        </Badge>
      </div>

      <CartSummary cart={subscription.cart} header={summaryHeader} />

      {callout && (
        <Callout type={callout.type} icon={callout.icon} title={callout.title}>
          <div className="tw-flex tw-flex-col tw-gap-2">
            <p className="tw-m-0">{callout.description}</p>
            {callout.callsToAction && (
              <div className="tw-flex tw-flex-row tw-gap-2">
                {callout.callsToAction.map((cta) => (
                  <Button
                    key={cta.action}
                    type="button"
                    buttonType={cta.buttonType}
                    endIcon={cta.endIcon}
                    onClick={() => onCallToAction(cta.action)}
                  >
                    {cta.text}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </Callout>
      )}

      {children}
    </Card>
  );
}

/** `StorageCardComponent`'s computed state. */
export function storageCardState(storage: Storage, t: T) {
  const full = storage.used >= storage.available;
  return {
    title: full ? t("storageFull") : t("storage"),
    description: full
      ? t("storageFullDescription", storage.available.toString())
      : t("storageUsedDescription", storage.readableUsed, storage.available.toString()),
    percentageUsed: storage.available === 0 ? 0 : (storage.used / storage.available) * 100,
    progressBarColor: full ? ("danger" as const) : ("primary" as const),
  };
}

/** React port of `billing-storage-card`. */
export function StorageCard({
  storage,
  addStorageDisabled = false,
  removeStorageDisabled = false,
  onCallToAction,
}: {
  storage: Storage;
  addStorageDisabled?: boolean;
  removeStorageDisabled?: boolean;
  onCallToAction: (action: StorageCardAction) => void;
}) {
  const { t } = useI18n();
  const state = storageCardState(storage, t);
  return (
    <Card className="tw-size-full tw-flex tw-flex-col">
      <div className="tw-flex tw-flex-col tw-gap-3 tw-mb-4">
        <Typography as="h3" variant="h3" className="tw-m-0">
          {state.title}
        </Typography>
        <Typography as="p" variant="body1" className="tw-m-0 tw-text-main">
          {state.description}
        </Typography>
      </div>
      <div className="tw-mb-4">
        <ProgressBar value={state.percentageUsed} variant={state.progressBarColor} hideStartHint />
      </div>
      <div className="tw-flex tw-gap-4">
        <Button
          type="button"
          buttonType="secondary"
          disabled={addStorageDisabled}
          onClick={() => onCallToAction(StorageCardActions.AddStorage)}
        >
          {t("addStorage")}
        </Button>
        <Button
          type="button"
          buttonType="secondary"
          disabled={removeStorageDisabled}
          onClick={() => onCallToAction(StorageCardActions.RemoveStorage)}
        >
          {t("removeStorage")}
        </Button>
      </div>
    </Card>
  );
}

/** React port of `billing-additional-options-card`. */
export function AdditionalOptionsCard({
  downloadLicenseDisabled = false,
  cancelSubscriptionDisabled = false,
  onCallToAction,
}: {
  downloadLicenseDisabled?: boolean;
  cancelSubscriptionDisabled?: boolean;
  onCallToAction: (action: AdditionalOptionsCardAction) => void;
}) {
  const { t } = useI18n();
  return (
    <Card className="tw-size-full tw-flex tw-flex-col">
      <Typography as="h3" variant="h3" className="tw-m-0 tw-mb-4">
        {t("additionalOptions")}
      </Typography>
      <Typography as="p" variant="body1" className="tw-m-0 tw-mb-4 tw-text-main">
        {t("additionalOptionsDesc")}
      </Typography>
      <div className="tw-flex tw-gap-4">
        <Button
          type="button"
          buttonType="secondary"
          disabled={downloadLicenseDisabled}
          onClick={() => onCallToAction(AdditionalOptionsCardActions.DownloadLicense)}
        >
          {t("downloadLicense")}
        </Button>
        <Button
          type="button"
          buttonType="danger"
          disabled={cancelSubscriptionDisabled}
          onClick={() => onCallToAction(AdditionalOptionsCardActions.CancelSubscription)}
        >
          {t("cancelSubscription")}
        </Button>
      </div>
    </Card>
  );
}
