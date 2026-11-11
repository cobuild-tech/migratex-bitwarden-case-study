import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, lastValueFrom, map, of, switchMap } from "rxjs";

import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { SubscriptionPricingServiceAbstraction } from "@bitwarden/common/billing/abstractions/subscription-pricing.service.abstraction";
import {
  PersonalSubscriptionPricingTier,
  PersonalSubscriptionPricingTierIds,
} from "@bitwarden/common/billing/types/subscription-pricing-tier";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { Maybe } from "@bitwarden/pricing";
import { DialogService, ToastService, Typography } from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";
import {
  AdditionalOptionsCardAction,
  AdditionalOptionsCardActions,
  BitwardenSubscription,
  MAX_STORAGE_GB,
  StorageCardAction,
  StorageCardActions,
  SubscriptionCardAction,
  SubscriptionCardActions,
  SubscriptionPreview,
  SubscriptionStatuses,
} from "@bitwarden/subscription";

import { AccountBillingClient } from "../../app/billing/clients/account-billing.client";
import { AdjustAccountSubscriptionStorageDialogParams } from "../../app/billing/individual/subscription/adjust-account-subscription-storage-dialog.component";
import {
  PremiumOrgUpgradeDialogComponent,
  PremiumOrgUpgradeDialogParams,
} from "../../app/billing/individual/upgrade/premium-org-upgrade-dialog/premium-org-upgrade-dialog.component";
import {
  UnifiedUpgradeDialogComponent,
  UnifiedUpgradeDialogStatus,
  UnifiedUpgradeDialogStep,
} from "../../app/billing/individual/upgrade/unified-upgrade-dialog/unified-upgrade-dialog.component";
import { SubscriptionPreviewService } from "../../app/billing/services/subscription-preview.service";
import {
  OffboardingSurveyDialogResultType,
  openOffboardingSurvey,
} from "../../app/billing/shared/offboarding-survey.component";

import { AdjustStorageDialog, AdjustStorageDialogResult } from "./adjust-storage-dialog";
import { Spinner } from "./self-hosted-subscription";
import { AdditionalOptionsCard, StorageCard, SubscriptionCard } from "./subscription-cards";

type AnySubscription = BitwardenSubscription | SubscriptionPreview;

/** The page's computed flags (`subscriptionTerminal`, `canAddStorage`, ...). */
export function subscriptionFlags(
  subscription: Maybe<AnySubscription>,
  premiumProvidedStorage: Maybe<number>,
) {
  const terminal = subscription
    ? subscription.status === SubscriptionStatuses.Incomplete ||
      subscription.status === SubscriptionStatuses.IncompleteExpired ||
      subscription.status === SubscriptionStatuses.Canceled ||
      subscription.status === SubscriptionStatuses.Unpaid
    : undefined;
  const pendingCancellation = subscription
    ? (subscription.status === SubscriptionStatuses.Trialing ||
        subscription.status === SubscriptionStatuses.Active) &&
      !!subscription.cancelAt
    : undefined;
  const storage = subscription?.storage;
  const purchasedStorage = subscription?.cart.passwordManager.additionalStorage?.quantity;

  let canAddStorage: Maybe<boolean>;
  if (terminal) {
    canAddStorage = false;
  } else if (storage && premiumProvidedStorage) {
    canAddStorage = storage.available < MAX_STORAGE_GB - premiumProvidedStorage;
  }

  let canRemoveStorage: Maybe<boolean>;
  if (terminal || !purchasedStorage) {
    canRemoveStorage = false;
  } else if (storage) {
    canRemoveStorage = storage.available > storage.used;
  }

  return {
    terminal,
    purchasedStorage,
    canAddStorage,
    canRemoveStorage,
    canCancelSubscription: terminal ? false : !pendingCancellation,
  };
}

/** `getAdjustStorageDialogParams`. */
export function adjustStorageDialogParams(
  action: StorageCardAction,
  purchasedStorage: number | undefined,
  storagePrice: Maybe<number>,
  providedStorage: Maybe<number>,
): Maybe<AdjustAccountSubscriptionStorageDialogParams> {
  switch (action) {
    case StorageCardActions.AddStorage:
      if (storagePrice && providedStorage) {
        return {
          type: "add",
          price: storagePrice,
          provided: providedStorage,
          cadence: "annually",
          existing: purchasedStorage,
        };
      }
      break;
    case StorageCardActions.RemoveStorage:
      if (purchasedStorage) {
        return { type: "remove", existing: purchasedStorage };
      }
      break;
  }
}

type Loaded =
  | { key: string; status: "resolved"; value: AnySubscription | null }
  | { key: string; status: "error" };

/**
 * React port of `CloudHostedAccountSubscriptionComponent`,
 * `#/settings/subscription/user-subscription` when not self-hosted. The upgrade, resubscribe and
 * offboarding dialogs stay Angular; the storage dialog and the three cards are React.
 */
export function CloudHostedAccountSubscriptionPage() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const accountBilling = useService(AccountBillingClient);
  const billingProfile = useService(BillingAccountProfileStateService);
  const config = useService(ConfigService);
  const dialogs = useService(DialogService);
  const angularDialogs = useService(AngularDialogService);
  const fileDownload = useService(FileDownloadService);
  const preview = useService(SubscriptionPreviewService);
  const pricing = useService(SubscriptionPricingServiceAbstraction);
  const toast = useService(ToastService);
  const navigate = useNavigate();

  // `undefined` until `activeAccount$` emits (`toSignal` without an initial value).
  const account = useObservable<Account | null | undefined>(accounts.activeAccount$, undefined);

  const hasPremiumPersonally$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((a) => (a ? billingProfile.hasPremiumPersonally$(a.id) : of(false))),
      ),
    [accounts, billingProfile],
  );
  const hasPremiumPersonally = useObservable(hasPremiumPersonally$, false);
  const hasOrgPremium$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((a) => (a ? billingProfile.hasPremiumFromAnyOrganization$(a.id) : of(false))),
      ),
    [accounts, billingProfile],
  );
  const hasOrgPremium = useObservable(hasOrgPremium$, false);
  // The loader reads the signal's value when its request settles, not when it starts.
  const hasOrgPremiumRef = useRef(hasOrgPremium);
  useLayoutEffect(() => {
    hasOrgPremiumRef.current = hasOrgPremium;
  });

  const premiumPlan$ = useMemo(
    () =>
      pricing
        .getPersonalSubscriptionPricingTiers$()
        .pipe(
          map((tiers) =>
            tiers.find((tier) => tier.id === PersonalSubscriptionPricingTierIds.Premium),
          ),
        ),
    [pricing],
  );
  const premiumPlan = useObservable<PersonalSubscriptionPricingTier | undefined>(
    premiumPlan$,
    undefined,
  );
  const upgradeFlag$ = useMemo(
    () => config.getFeatureFlag$(FeatureFlag.PM29593_PremiumToOrganizationUpgrade),
    [config],
  );
  const upgradeEnabled = useObservable(upgradeFlag$, false);

  // `resource()`: loads per account and on `reload()`. Loading covers reloads, so the whole page
  // shows the spinner while reloading, as the template does.
  const [reloadToken, setReloadToken] = useState(0);
  const reload = () => setReloadToken((token) => token + 1);
  const loadKey = `${account === undefined ? "?" : (account?.id ?? "")}:${reloadToken}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (account === undefined) {
      return;
    }
    let current = true;
    const load = async (): Promise<AnySubscription | null> => {
      if (!account) {
        await navigate(["/settings/subscription/premium"]);
        return null;
      }
      const previewDrivenCart = await firstValueFrom(
        config.getFeatureFlag$(FeatureFlag.PM36631_PreviewDrivenCart),
      );
      const subscription = previewDrivenCart
        ? await getAccountSubscriptionPreview(preview)
        : await accountBilling.getSubscription();
      if (!subscription) {
        await navigate([hasOrgPremiumRef.current ? "/vault" : "/settings/subscription/premium"]);
        return null;
      }
      return subscription;
    };
    load().then(
      (value) => current && setLoaded({ key: loadKey, status: "resolved", value }),
      () => current && setLoaded({ key: loadKey, status: "error" }),
    );
    return () => {
      current = false;
    };
    // `loadKey` covers `account` and the reload token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey]);

  const loading = account === undefined || loaded?.key !== loadKey;
  const subscription = loaded?.status === "resolved" ? loaded.value : null;

  const storagePrice = premiumPlan?.passwordManager.annualPricePerAdditionalStorageGB;
  const providedStorage = premiumPlan?.passwordManager.providedStorageGB;
  const flags = subscriptionFlags(subscription, providedStorage);
  const canUpgradeFromPremium = hasPremiumPersonally && upgradeEnabled;

  const onSubscriptionCardAction = async (action: SubscriptionCardAction) => {
    switch (action) {
      case SubscriptionCardActions.ContactSupport:
        window.open("https://bitwarden.com/contact/", "_blank");
        break;
      case SubscriptionCardActions.ManageInvoices:
        await navigate(["../billing-history"], { relative: true });
        break;
      case SubscriptionCardActions.ReinstateSubscription: {
        const confirmed = await dialogs.openSimpleDialog({
          title: { key: "reinstateSubscription" },
          content: { key: "reinstateConfirmation" },
          type: "warning",
        });
        if (!confirmed) {
          return;
        }
        await accountBilling.reinstateSubscription();
        toast.showToast({ variant: "success", title: "", message: t("reinstated") });
        reload();
        break;
      }
      case SubscriptionCardActions.UpdatePayment:
        await navigate(["../payment-details"], { relative: true });
        break;
      case SubscriptionCardActions.Resubscribe: {
        if (!account) {
          return;
        }
        const dialogRef = UnifiedUpgradeDialogComponent.open(angularDialogs, {
          data: {
            account,
            initialStep: UnifiedUpgradeDialogStep.Payment,
            selectedPlan: PersonalSubscriptionPricingTierIds.Premium,
          },
        });
        const result = await lastValueFrom(dialogRef.closed, { defaultValue: undefined });
        if (result?.status === UnifiedUpgradeDialogStatus.UpgradedToPremium) {
          reload();
        }
        break;
      }
      case SubscriptionCardActions.UpgradePlan: {
        if (!account) {
          return;
        }
        const data: PremiumOrgUpgradeDialogParams = { account, redirectOnCompletion: true };
        const dialogRef = PremiumOrgUpgradeDialogComponent.open(angularDialogs, { data });
        await firstValueFrom(dialogRef.closed, { defaultValue: undefined });
        break;
      }
    }
  };

  const onStorageCardAction = async (action: StorageCardAction) => {
    const data = adjustStorageDialogParams(
      action,
      flags.purchasedStorage,
      storagePrice,
      providedStorage,
    );
    // Angular opens the dialog even without params, and the dialog then throws on creation.
    if (!data) {
      return;
    }
    const dialogRef = dialogs.open<AdjustStorageDialogResult>(AdjustStorageDialog, { data });
    const result = await lastValueFrom(dialogRef.closed, { defaultValue: undefined });
    if (result === "submitted") {
      reload();
    }
  };

  const onAdditionalOptionsCardAction = async (action: AdditionalOptionsCardAction) => {
    switch (action) {
      case AdditionalOptionsCardActions.DownloadLicense: {
        const license = await accountBilling.getLicense();
        fileDownload.download({
          fileName: "bitwarden_premium_license.json",
          blobData: JSON.stringify(license, null, 2),
        });
        break;
      }
      case AdditionalOptionsCardActions.CancelSubscription: {
        const dialogRef = openOffboardingSurvey(angularDialogs, { data: { type: "User" } });
        const result = await lastValueFrom(dialogRef.closed, { defaultValue: undefined });
        if (result === OffboardingSurveyDialogResultType.Closed) {
          return;
        }
        // Quirk kept: a dismissal without a result (backdrop or Escape) also reloads.
        reload();
      }
    }
  };

  if (loading) {
    return <Spinner />;
  }
  // A failed load (`resource` error status) renders nothing; Angular's template throws.
  if (!subscription) {
    return null;
  }

  return (
    <>
      <div className="tw-flex tw-flex-col tw-gap-3 tw-items-center tw-text-center tw-pb-8 tw-pt-12 tw-px-14">
        <Typography as="h1" variant="h1" className="tw-m-0">
          {t("youHavePremium")}
        </Typography>
        <Typography as="p" variant="body1" className="tw-m-0 tw-text-muted">
          {t("viewAndManagePremiumSubscription")}
        </Typography>
      </div>

      <div className="tw-flex tw-flex-col tw-gap-10 tw-mx-auto tw-max-w-[800px] tw-pb-8">
        <SubscriptionCard
          title={t("premiumMembership")}
          subscription={subscription}
          showUpgradeButton={canUpgradeFromPremium}
          onCallToAction={(action) => void onSubscriptionCardAction(action)}
        />

        {subscription.storage && (
          <StorageCard
            storage={subscription.storage}
            addStorageDisabled={!flags.canAddStorage}
            removeStorageDisabled={!flags.canRemoveStorage}
            onCallToAction={(action) => void onStorageCardAction(action)}
          />
        )}

        <AdditionalOptionsCard
          downloadLicenseDisabled={!!flags.terminal}
          cancelSubscriptionDisabled={!flags.canCancelSubscription}
          onCallToAction={(action) => void onAdditionalOptionsCardAction(action)}
        />
      </div>
    </>
  );
}

/** `getAccountSubscriptionPreview`: a 404 means no subscription. */
async function getAccountSubscriptionPreview(
  preview: SubscriptionPreviewService,
): Promise<Maybe<SubscriptionPreview>> {
  try {
    return await preview.getAccountSubscriptionPreview();
  } catch (error: unknown) {
    if (error instanceof ErrorResponse && error.statusCode === 404) {
      return null;
    }
    throw error;
  }
}
