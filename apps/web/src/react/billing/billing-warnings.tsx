import { useCallback, useEffect, useState } from "react";
import { firstValueFrom, lastValueFrom, Observable, of } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { Banner, Callout, DialogService, Link } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { BILLING_DISK, StateProvider, UserKeyDefinition } from "@bitwarden/state";

import { SubscriberBillingClient } from "../../app/billing/clients/subscriber-billing.client";
import { OrganizationWarningsService } from "../../app/billing/organizations/warnings/services/organization-warnings.service";
import {
  OrganizationFreeTrialWarning as FreeTrialWarning,
  OrganizationResellerRenewalWarning as ResellerRenewalWarning,
  OrganizationScheduledPriceIncreaseWarning as ScheduledPriceIncreaseWarning,
} from "../../app/billing/organizations/warnings/types";
import {
  EditBillingAddressDialog,
  EditBillingAddressDialogData,
  EditBillingAddressDialogResult,
} from "./payment-dialogs";
import { NonIndividualSubscriber } from "../../app/billing/types";
import { TaxIdWarningType, TaxIdWarningTypes } from "../../app/billing/warnings/types";

function useAsyncWarning<T>(load: () => Observable<T>) {
  const [warning, setWarning] = useState<T>();
  useEffect(() => {
    // Warning streams can refresh with the same value; keep every emission and dispose on change.
    // eslint-disable-next-line no-restricted-syntax
    const subscription = load().subscribe(setWarning);
    return () => subscription.unsubscribe();
  }, [load]);
  return warning;
}

export function OrganizationFreeTrialWarning({
  organization,
  includeOrganizationNameInMessaging = false,
  onClick,
}: {
  organization?: Organization;
  includeOrganizationNameInMessaging?: boolean;
  onClick?: () => void;
}) {
  const { t } = useI18n();
  const warnings = useService(OrganizationWarningsService);
  const load = useCallback(
    () =>
      organization
        ? warnings.getFreeTrialWarning$(organization, includeOrganizationNameInMessaging)
        : of<FreeTrialWarning | null>(null),
    [includeOrganizationNameInMessaging, organization, warnings],
  );
  const warning = useAsyncWarning(load);
  if (!warning) return null;
  return (
    <Banner id="free-trial-banner" icon="bwi-billing" variant="success">
      {warning.message}{" "}
      {warning.isSalesAssisted ? (
        t("freeTrialSalesAssistedContactRep")
      ) : (
        <Link
          as="button"
          type="button"
          linkType="secondary"
          onClick={onClick}
          className="tw-cursor-pointer"
        >
          {t("clickHereToAddPaymentMethod")}
        </Link>
      )}
    </Banner>
  );
}

export function OrganizationResellerRenewalWarning({
  organization,
}: {
  organization: Organization;
}) {
  const warnings = useService(OrganizationWarningsService);
  const load = useCallback(
    () => warnings.getResellerRenewalWarning$(organization),
    [organization, warnings],
  );
  const warning = useAsyncWarning<ResellerRenewalWarning | null>(load);
  return warning ? (
    <Banner id="reseller-warning-banner" icon="bwi-billing" variant="primary">
      {warning.message}
    </Banner>
  ) : null;
}

export function OrganizationScheduledPriceIncreaseWarning({
  organization,
}: {
  organization: Organization;
}) {
  const i18n = useService(I18nService);
  const warnings = useService(OrganizationWarningsService);
  const load = useCallback(
    () => warnings.getScheduledPriceIncreaseWarning$(organization),
    [organization, warnings],
  );
  const warning = useAsyncWarning<ScheduledPriceIncreaseWarning | null>(load);
  if (!warning) return null;
  const price = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(warning.seatPrice) ? 0 : 2,
    maximumFractionDigits: Number.isInteger(warning.seatPrice) ? 0 : 2,
  }).format(warning.seatPrice);
  const date = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(warning.effectiveDate);
  const message = i18n.t(
    warning.cadence === "annually"
      ? "scheduledPriceIncreaseWarningAnnually"
      : "scheduledPriceIncreaseWarningMonthly",
    price,
    date,
  );
  return (
    <Callout type="info" title={null} accessibleName={i18n.t("priceIncreaseNotice")}>
      {message}
    </Callout>
  );
}

type DismissibleWarning = Exclude<TaxIdWarningType, typeof TaxIdWarningTypes.PendingVerification>;
type DismissalCounts = Partial<Record<DismissibleWarning, number>>;
type SessionDismissals = Partial<Record<DismissibleWarning, boolean>>;
const DISMISSALS_COUNT_KEY = new UserKeyDefinition<DismissalCounts>(
  BILLING_DISK,
  "taxIdWarningDismissalCounts",
  { deserializer: (value) => value, clearOn: [] },
);
const DISMISSED_THIS_SESSION_KEY = new UserKeyDefinition<SessionDismissals>(
  BILLING_DISK,
  "taxIdWarningDismissedThisSession",
  { deserializer: (value) => value, clearOn: ["logout"] },
);

export function TaxIdWarning({
  subscriber,
  getWarning$,
  onBillingAddressUpdated,
}: {
  subscriber: NonIndividualSubscriber;
  getWarning$: () => Observable<TaxIdWarningType | null>;
  onBillingAddressUpdated?: () => void;
}) {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const state = useService(StateProvider);
  const dialogs = useService(DialogService);
  const billing = useService(SubscriberBillingClient);
  const [warning, setWarning] = useState<TaxIdWarningType | null>(null);
  const [visible, setVisible] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    // This effect combines an event stream with async persisted state and owns its cleanup.
    // eslint-disable-next-line no-restricted-syntax
    const subscription = getWarning$().subscribe(async (next) => {
      if (!active) return;
      setWarning(next);
      if (!next || next === TaxIdWarningTypes.PendingVerification) {
        setVisible(false);
        return;
      }
      const account = await firstValueFrom(accounts.activeAccount$);
      if (!account || !active) return;
      const counts = await firstValueFrom(state.getUser(account.id, DISMISSALS_COUNT_KEY).state$);
      const session = await firstValueFrom(
        state.getUser(account.id, DISMISSED_THIS_SESSION_KEY).state$,
      );
      setVisible(!(session?.[next] ?? false) && (counts?.[next] ?? 0) < 3);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [accounts, getWarning$, state, version]);

  const dismiss = async () => {
    if (!warning || warning === TaxIdWarningTypes.PendingVerification) return;
    const account = await firstValueFrom(accounts.activeAccount$);
    if (!account) return;
    await Promise.all([
      state.getUser(account.id, DISMISSALS_COUNT_KEY).update((value) => ({
        ...value,
        [warning]: (value?.[warning] ?? 0) + 1,
      })),
      state.getUser(account.id, DISMISSED_THIS_SESSION_KEY).update((value) => ({
        ...value,
        [warning]: true,
      })),
    ]);
    setVisible(false);
  };

  const edit = async () => {
    const billingAddress = await billing.getBillingAddress(subscriber);
    const result = await lastValueFrom(
      dialogs.open<EditBillingAddressDialogResult, EditBillingAddressDialogData>(
        EditBillingAddressDialog,
        {
          data: { subscriber, billingAddress, taxIdWarning: warning ?? undefined },
        },
      ).closed,
    );
    if (result?.type === "success") {
      onBillingAddressUpdated?.();
      setVersion((current) => current + 1);
    }
  };

  if (!visible || !warning || warning === TaxIdWarningTypes.PendingVerification) return null;
  const missing = warning === TaxIdWarningTypes.Missing;
  return (
    <Banner id="tax-id-warning-banner" variant="warning" onDismiss={() => void dismiss()}>
      {t(missing ? "missingTaxIdWarning" : "unverifiedTaxIdWarning")}{" "}
      <Link
        as="button"
        type="button"
        linkType="secondary"
        onClick={() => void edit()}
        className="tw-cursor-pointer"
      >
        {t(missing ? "addTaxId" : "editTaxId")}
      </Link>
    </Banner>
  );
}
