import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, lastValueFrom, map, switchMap } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DialogService } from "@bitwarden/components";
import { CommandDefinition, MessageListener } from "@bitwarden/messaging";
import { Container } from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";

import { SubscriberBillingClient } from "../../app/billing/clients";
import { OrganizationWarningsService } from "../../app/billing/organizations/warnings/services";
import {
  ChangePaymentMethodDialogComponent,
  DisplayAccountCreditComponent,
  DisplayBillingAddressComponent,
  DisplayPaymentMethodComponent,
} from "../../app/billing/payment/components";
import { BillingAddress, MaskedPaymentMethod } from "../../app/billing/payment/types";
import { BitwardenSubscriber } from "../../app/billing/types";
import { TaxIdWarningType } from "../../app/billing/warnings/types";
import { AngularComponentHost } from "../angular-component-host";
import { WebHeader } from "../web-header";

import { OrganizationFreeTrialWarning } from "./billing-warnings";
import { Spinner } from "./self-hosted-subscription";

type View = {
  account: BitwardenSubscriber;
  paymentMethod: MaskedPaymentMethod | null;
  credit: number | null;
};

/**
 * React port of `AccountPaymentDetailsComponent` (`#/settings/subscription/payment-details`).
 * The payment-method and credit displays (and their dialogs) stay Angular, hosted, because org
 * and provider billing share them.
 */
export function AccountPaymentDetailsPage() {
  const accounts = useService(AccountService);
  const billingClient = useService(SubscriberBillingClient);
  const account = useObservable(accounts.activeAccount$, undefined);

  // `viewState$`: the last loaded view, patched by `updated`. A new account load replaces it, and
  // the previous view stays on screen until then (Angular never resets it).
  const [view, setView] = useState<View | null>(null);
  // Angular's `view$` errors for good on a null account or a failed load: no later account
  // reloads and `updated` no longer reaches the screen. `errored` reproduces that dead stream.
  const errored = useRef(false);

  useEffect(() => {
    // Quirk kept: `mapAccountToSubscriber` throws with no account and a rejected load errors the
    // stream; either way the view never arrives and the spinner stays.
    if (errored.current || account === undefined) {
      return;
    }
    if (!account) {
      errored.current = true;
      return;
    }
    let current = true;
    const subscriber: BitwardenSubscriber = { type: "account", data: account };
    Promise.all([
      billingClient.getPaymentMethod(subscriber),
      billingClient.getCredit(subscriber),
    ]).then(
      ([paymentMethod, credit]) => {
        if (current) setView({ account: subscriber, paymentMethod, credit });
      },
      () => {
        if (current) errored.current = true;
      },
    );
    return () => {
      current = false;
    };
  }, [account, billingClient]);

  const setPaymentMethod = (paymentMethod: MaskedPaymentMethod) =>
    !errored.current &&
    setView((previous) => (previous ? { ...previous, paymentMethod } : previous));

  return (
    <Container>
      {!view ? (
        <Spinner />
      ) : (
        <>
          <AngularComponentHost
            component={DisplayPaymentMethodComponent}
            inputs={{ subscriber: view.account, paymentMethod: view.paymentMethod }}
            outputs={{ updated: setPaymentMethod }}
          />
          <AngularComponentHost
            component={DisplayAccountCreditComponent}
            inputs={{ subscriber: view.account, credit: view.credit }}
          />
        </>
      )}
    </Container>
  );
}

type OrganizationView = {
  organization: BitwardenSubscriber;
  paymentMethod: MaskedPaymentMethod | null;
  billingAddress: BillingAddress | null;
  credit: number | null;
  taxIdWarning: TaxIdWarningType | null;
};

const BANK_ACCOUNT_VERIFIED_COMMAND = new CommandDefinition<{ organizationId: string }>(
  "organizationBankAccountVerified",
);

/** React route page for organization payment details. Shared payment controls remain bridged
 * until package C moves them, but all page state and event orchestration lives in React. */
export function OrganizationPaymentDetailsPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const billingClient = useService(SubscriberBillingClient);
  const warnings = useService(OrganizationWarningsService);
  const messages = useService(MessageListener);
  const dialogs = useService(DialogService);
  const [view, setView] = useState<OrganizationView | null>(null);
  const viewRef = useRef<OrganizationView | null>(null);
  const errored = useRef(false);
  const autoDialogPending = useRef(
    (history.state?.launchPaymentModalAutomatically as boolean | undefined) ?? false,
  );

  const organization$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((account) =>
          account == null ? Promise.resolve([]) : organizations.organizations$(account.id),
        ),
        map((values) => values.find((organization) => organization.id === organizationId)),
      ),
    [accounts, organizationId, organizations],
  );
  const organization = useObservable<Organization | undefined>(organization$, undefined);

  const updateView = useCallback((updater: (current: OrganizationView) => OrganizationView) => {
    if (errored.current || !viewRef.current) return;
    const next = updater(viewRef.current);
    viewRef.current = next;
    setView(next);
  }, []);

  const setBillingAddress = useCallback(
    (billingAddress: BillingAddress) => {
      if (viewRef.current?.billingAddress?.taxId !== billingAddress.taxId) {
        warnings.refreshTaxIdWarning();
      }
      updateView((current) => ({ ...current, billingAddress }));
    },
    [updateView, warnings],
  );

  const setPaymentMethod = useCallback(
    async (paymentMethod: MaskedPaymentMethod) => {
      const current = viewRef.current;
      if (!current) return;
      if (!current.paymentMethod) warnings.refreshFreeTrialWarning();
      const billingAddress =
        current.billingAddress ?? (await billingClient.getBillingAddress(current.organization));
      updateView((latest) => ({ ...latest, paymentMethod, billingAddress }));
    },
    [billingClient, updateView, warnings],
  );

  const changePaymentMethod = useCallback(async () => {
    const current = viewRef.current;
    if (!current) return;
    const result = await lastValueFrom(
      ChangePaymentMethodDialogComponent.open(dialogs, {
        data: { subscriber: current.organization },
      }).closed,
    );
    if (result?.type === "success") await setPaymentMethod(result.paymentMethod);
  }, [dialogs, setPaymentMethod]);

  useEffect(() => {
    if (!organization || errored.current) return;
    let current = true;
    const subscriber: BitwardenSubscriber = { type: "organization", data: organization };
    Promise.all([
      billingClient.getPaymentMethod(subscriber),
      billingClient.getBillingAddress(subscriber),
      billingClient.getCredit(subscriber),
      firstValueFrom(warnings.getTaxIdWarning$(organization)),
    ]).then(
      ([paymentMethod, billingAddress, credit, taxIdWarning]) => {
        if (!current) return;
        const next = {
          organization: subscriber,
          paymentMethod,
          billingAddress,
          credit,
          taxIdWarning,
        };
        viewRef.current = next;
        setView(next);
      },
      () => {
        if (current) errored.current = true;
      },
    );
    return () => {
      current = false;
    };
  }, [billingClient, organization, warnings]);

  useEffect(() => {
    if (!view || !autoDialogPending.current) return;
    autoDialogPending.current = false;
    history.replaceState({ ...history.state, launchPaymentModalAutomatically: false }, "");
    void changePaymentMethod();
  }, [changePaymentMethod, view]);

  useEffect(() => {
    // Event streams require every emission and explicit effect cleanup; sampled render state would
    // lose same-value refreshes.
    // eslint-disable-next-line no-restricted-syntax -- subscription is disposed in the effect cleanup.
    const taxSubscription = warnings.taxIdWarningRefreshed$.subscribe((taxIdWarning) => {
      const current = viewRef.current;
      if (!current) return;
      void billingClient
        .getBillingAddress(current.organization)
        .then((billingAddress) =>
          updateView((latest) => ({ ...latest, taxIdWarning, billingAddress })),
        );
    });
    // eslint-disable-next-line no-restricted-syntax -- subscription is disposed in the effect cleanup.
    const messageSubscription = messages
      .messages$(BANK_ACCOUNT_VERIFIED_COMMAND)
      .subscribe((message) => {
        const current = viewRef.current;
        if (message.organizationId !== current?.organization.data.id) return;
        void Promise.all([
          billingClient.getPaymentMethod(current.organization),
          billingClient.getBillingAddress(current.organization),
        ]).then(async ([paymentMethod, billingAddress]) => {
          if (paymentMethod) await setPaymentMethod(paymentMethod);
          if (billingAddress) setBillingAddress(billingAddress);
        });
      });
    return () => {
      taxSubscription.unsubscribe();
      messageSubscription.unsubscribe();
    };
  }, [billingClient, messages, setBillingAddress, setPaymentMethod, updateView, warnings]);

  return (
    <>
      {organization && (
        <OrganizationFreeTrialWarning
          organization={organization}
          onClick={() => void changePaymentMethod()}
        />
      )}
      <WebHeader title={t("paymentDetails")} />
      <Container>
        {!view ? (
          <Spinner />
        ) : (
          <>
            <AngularComponentHost
              component={DisplayPaymentMethodComponent}
              inputs={{ subscriber: view.organization, paymentMethod: view.paymentMethod }}
              outputs={{ updated: (value) => void setPaymentMethod(value) }}
            />
            <AngularComponentHost
              component={DisplayBillingAddressComponent}
              inputs={{
                subscriber: view.organization,
                billingAddress: view.billingAddress,
                taxIdWarning: view.taxIdWarning,
              }}
              outputs={{ updated: setBillingAddress }}
            />
            <AngularComponentHost
              component={DisplayAccountCreditComponent}
              inputs={{ subscriber: view.organization, credit: view.credit }}
            />
          </>
        )}
      </Container>
    </>
  );
}
