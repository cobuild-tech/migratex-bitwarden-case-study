import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { filter, firstValueFrom, switchMap } from "rxjs";

import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { CommandDefinition, MessageListener } from "@bitwarden/messaging";
import { Container } from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";
import { UserId } from "@bitwarden/user-core";
import { SubscriberBillingClient } from "@bitwarden/web-vault/app/billing/clients";
import {
  DisplayAccountCreditComponent,
  DisplayBillingAddressComponent,
  DisplayPaymentMethodComponent,
} from "@bitwarden/web-vault/app/billing/payment/components";
import {
  BillingAddress,
  MaskedPaymentMethod,
} from "@bitwarden/web-vault/app/billing/payment/types";
import { BitwardenSubscriber } from "@bitwarden/web-vault/app/billing/types";
import { TaxIdWarningType } from "@bitwarden/web-vault/app/billing/warnings/types";
import { AngularComponentHost } from "@bitwarden/web-vault/react/angular-component-host";
import { Spinner } from "@bitwarden/web-vault/react/billing/self-hosted-subscription";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { ProviderWarningsService } from "../warnings/services";

type View = {
  activeUserId: UserId;
  provider: BitwardenSubscriber;
  paymentMethod: MaskedPaymentMethod | null;
  billingAddress: BillingAddress | null;
  credit: number | null;
  taxIdWarning: TaxIdWarningType | null;
};

const BANK_ACCOUNT_VERIFIED_COMMAND = new CommandDefinition<{
  providerId: string;
  adminId: string;
}>("providerBankAccountVerified");

/**
 * React port of `ProviderPaymentDetailsComponent` (`providers/:providerId/billing/payment-details`).
 * Page state and event wiring live in React; the shared payment-method, billing-address and credit
 * displays stay Angular-hosted, as on the u21 organization page.
 */
export function ProviderPaymentDetailsPage() {
  const { t } = useI18n();
  const { providerId = "" } = useParams();
  const accounts = useService(AccountService);
  const providers = useService(ProviderService);
  const billingClient = useService(SubscriberBillingClient);
  const warnings = useService(ProviderWarningsService);
  const messages = useService(MessageListener);
  const [view, setView] = useState<View | null>(null);
  const viewRef = useRef<View | null>(null);
  // A failed load errors Angular's `view$` for good; the spinner stays and updates stop.
  const errored = useRef(false);

  const provider$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => providers.get$(providerId, userId)),
        filter((provider): provider is Provider => provider != null),
      ),
    [accounts, providerId, providers],
  );
  const provider = useObservable<Provider | null>(provider$, null);

  const updateView = useCallback((updater: (current: View) => View) => {
    if (errored.current || !viewRef.current) return;
    const next = updater(viewRef.current);
    viewRef.current = next;
    setView(next);
  }, []);

  const setBillingAddress = useCallback(
    (billingAddress: BillingAddress) => {
      if (!viewRef.current) return;
      if (viewRef.current.billingAddress?.taxId !== billingAddress.taxId) {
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
      const billingAddress =
        current.billingAddress ?? (await billingClient.getBillingAddress(current.provider));
      updateView((latest) => ({ ...latest, paymentMethod, billingAddress }));
    },
    [billingClient, updateView],
  );

  useEffect(() => {
    if (!provider || errored.current) return;
    let current = true;
    const subscriber: BitwardenSubscriber = { type: "provider", data: provider };
    Promise.all([
      firstValueFrom(accounts.activeAccount$.pipe(getUserId)),
      billingClient.getPaymentMethod(subscriber),
      billingClient.getBillingAddress(subscriber),
      billingClient.getCredit(subscriber),
      firstValueFrom(warnings.getTaxIdWarning$(provider)),
    ]).then(
      ([activeUserId, paymentMethod, billingAddress, credit, taxIdWarning]) => {
        if (!current) return;
        const next: View = {
          activeUserId,
          provider: subscriber,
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
  }, [accounts, billingClient, provider, warnings]);

  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- subscription is disposed in the effect cleanup.
    const taxSubscription = warnings.taxIdWarningRefreshed$
      .pipe(
        switchMap(async (taxIdWarning) => {
          // Angular ignores the BehaviorSubject's initial replay because its single request
          // resolves before the five-request view load. Skip emissions that arrive before the
          // view so a slower replay can't overwrite the loaded warning with `null`.
          const hadView = viewRef.current != null;
          const latestProvider = await firstValueFrom(provider$);
          const billingAddress = await billingClient.getBillingAddress({
            type: "provider",
            data: latestProvider,
          });
          return { hadView, taxIdWarning, billingAddress };
        }),
      )
      .subscribe(({ hadView, taxIdWarning, billingAddress }) => {
        if (hadView) updateView((latest) => ({ ...latest, taxIdWarning, billingAddress }));
      });
    let bankRefreshSequence = 0;
    // eslint-disable-next-line no-restricted-syntax -- subscription is disposed in the effect cleanup.
    const messageSubscription = messages
      .messages$(BANK_ACCOUNT_VERIFIED_COMMAND)
      .subscribe((message) => {
        // `withLatestFrom(view$)`: ignored until the view has loaded.
        const current = viewRef.current;
        if (
          current == null ||
          message.providerId !== current.provider.data.id ||
          message.adminId !== current.activeUserId
        ) {
          return;
        }
        // `switchMap`: a newer matching message supersedes an in-flight refresh.
        const sequence = ++bankRefreshSequence;
        void Promise.all([
          billingClient.getPaymentMethod(current.provider),
          billingClient.getBillingAddress(current.provider),
        ]).then(async ([paymentMethod, billingAddress]) => {
          if (sequence !== bankRefreshSequence) return;
          if (paymentMethod) await setPaymentMethod(paymentMethod);
          if (billingAddress) setBillingAddress(billingAddress);
        });
      });
    return () => {
      bankRefreshSequence = -1;
      taxSubscription.unsubscribe();
      messageSubscription.unsubscribe();
    };
  }, [
    billingClient,
    messages,
    provider$,
    setBillingAddress,
    setPaymentMethod,
    updateView,
    warnings,
  ]);

  return (
    <>
      <WebHeader title={t("paymentDetails")} />
      <Container>
        {!view ? (
          <Spinner />
        ) : (
          <>
            <AngularComponentHost
              component={DisplayPaymentMethodComponent}
              inputs={{ subscriber: view.provider, paymentMethod: view.paymentMethod }}
              outputs={{ updated: (value) => void setPaymentMethod(value) }}
            />
            <AngularComponentHost
              component={DisplayBillingAddressComponent}
              inputs={{
                subscriber: view.provider,
                billingAddress: view.billingAddress,
                taxIdWarning: view.taxIdWarning,
              }}
              outputs={{ updated: setBillingAddress }}
            />
            <AngularComponentHost
              component={DisplayAccountCreditComponent}
              inputs={{ subscriber: view.provider, credit: view.credit }}
            />
          </>
        )}
      </Container>
    </>
  );
}
