import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { catchError, firstValueFrom, from, map, of, Subscription, switchMap } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { SubscriptionPricingServiceAbstraction } from "@bitwarden/common/billing/abstractions/subscription-pricing.service.abstraction";
import {
  PersonalSubscriptionPricingTier,
  PersonalSubscriptionPricingTierIds,
} from "@bitwarden/common/billing/types/subscription-pricing-tier";
import { SyncService } from "@bitwarden/common/platform/sync";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { Badge, Link, Section, Typography } from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";

import { AccountBillingClient } from "../../app/billing/clients/account-billing.client";
import {
  UnifiedUpgradeDialogComponent,
  UnifiedUpgradeDialogParams,
  UnifiedUpgradeDialogStatus,
  UnifiedUpgradeDialogStep,
} from "../../app/billing/individual/upgrade/unified-upgrade-dialog/unified-upgrade-dialog.component";

import { cloudPremiumStartup, finalizeOnUpgrade } from "./premium-redirect";
import { PricingCard } from "./pricing-card";

type CardData = { price: number; features: string[] };

/** `premiumCardData$` / `familiesCardData$`: annual price / 12 with `toFixed(2)`. */
export function cardData(
  tiers: PersonalSubscriptionPricingTier[],
  id: string,
  type: "standalone" | "packaged",
): CardData {
  const tier = tiers.find((t) => t.id === id);
  return {
    price:
      tier?.passwordManager.type === type && tier.passwordManager.annualPrice
        ? Number((tier.passwordManager.annualPrice / 12).toFixed(2))
        : 0,
    features: tier?.passwordManager.features.map((f) => f.value) || [],
  };
}

const UPGRADED = [
  UnifiedUpgradeDialogStatus.UpgradedToPremium,
  UnifiedUpgradeDialogStatus.UpgradedToFamilies,
] as const;

/**
 * React port of `CloudHostedPremiumComponent`, `#/settings/subscription/premium` when not
 * self-hosted. `UnifiedUpgradeDialogComponent` stays Angular.
 */
export function CloudHostedPremiumPage() {
  const { t } = useI18n();
  const accountBilling = useService(AccountBillingClient);
  const accounts = useService(AccountService);
  const api = useService(ApiService);
  const angularDialogs = useService(AngularDialogService);
  const sync = useService(SyncService);
  const billingProfile = useService(BillingAccountProfileStateService);
  const pricing = useService(SubscriptionPricingServiceAbstraction);
  const navigate = useNavigate();
  const queryParams = useQueryParams();

  // Constructor-time snapshot: the startup effect runs once, like the Angular constructor.
  const [startup] = useState(() => ({ queryParams }));

  const tiers$ = useMemo(() => pricing.getPersonalSubscriptionPricingTiers$(), [pricing]);
  // `@if (data$ | async; as data)`: hidden until the tiers emit.
  const tiers = useObservable<PersonalSubscriptionPricingTier[] | null>(tiers$, null);
  const premium = tiers
    ? cardData(tiers, PersonalSubscriptionPricingTierIds.Premium, "standalone")
    : null;
  const families = tiers
    ? cardData(tiers, PersonalSubscriptionPricingTierIds.Families, "packaged")
    : null;

  // `takeUntilDestroyed` on each dialog's `closed`: unmounting drops the finalize step.
  const dialogSubscriptions = useRef(new Subscription());
  useEffect(() => {
    const subscriptions = new Subscription();
    dialogSubscriptions.current = subscriptions;
    return () => subscriptions.unsubscribe();
  }, []);

  const openUpgradeDialog = useCallback(
    async (planType: "Premium" | "Families", isMounted: () => boolean = () => true) => {
      const account = await firstValueFrom(accounts.activeAccount$);
      // `isMounted`: StrictMode's dev remount must not leave a second auto-opened dialog.
      if (!account || !isMounted()) {
        return;
      }
      const data: UnifiedUpgradeDialogParams = {
        account,
        initialStep: UnifiedUpgradeDialogStep.Payment,
        selectedPlan:
          planType === "Premium"
            ? PersonalSubscriptionPricingTierIds.Premium
            : PersonalSubscriptionPricingTierIds.Families,
        redirectOnCompletion: true,
      };
      const dialogRef = UnifiedUpgradeDialogComponent.open(angularDialogs, { data });
      dialogSubscriptions.current.add(
        finalizeOnUpgrade(dialogRef.closed, UPGRADED, () => {
          void (async () => {
            await api.refreshIdentityToken();
            await sync.fullSync(true);
          })();
        }),
      );
    },
    [accounts, angularDialogs, api, sync],
  );

  useEffect(() => {
    const subscription = cloudPremiumStartup({
      hasSubscription$: accounts.activeAccount$.pipe(
        switchMap((a) =>
          a
            ? from(accountBilling.getSubscription()).pipe(
                map((s) => !!s),
                catchError(() => of(false)),
              )
            : of(false),
        ),
      ),
      hasOrgPremium$: accounts.activeAccount$.pipe(
        switchMap((a) => (a ? billingProfile.hasPremiumFromAnyOrganization$(a.id) : of(false))),
      ),
      hasPersonalPremium$: accounts.activeAccount$.pipe(
        switchMap((a) => (a ? billingProfile.hasPremiumPersonally$(a.id) : of(false))),
      ),
      queryParams$: of(startup.queryParams),
      navigateToSubscription: () => navigate(["../user-subscription"], { relative: true }),
      navigateToVault: () => navigate(["/vault"]),
      openPremiumDialog: () => openUpgradeDialog("Premium", () => !subscription.closed),
    });
    return () => subscription.unsubscribe();
    // Constructor semantics: run once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="tw-max-w-3xl tw-mx-auto">
      <Section>
        <div className="tw-text-center">
          <div className="tw-mt-8 tw-mb-6">
            <Badge variant="secondary" truncate={false}>
              {t("bitwardenFreeplanMessage")}
            </Badge>
          </div>

          <h2 className="tw-mt-2 tw-text-4xl">{t("upgradeCompleteSecurity")}</h2>
          <p className="tw-text-muted tw-mb-6 tw-mt-4">
            {t("individualUpgradeDescriptionMessage")}
          </p>
        </div>

        <div className="tw-grid tw-grid-cols-1 md:tw-grid-cols-2 tw-gap-6 tw-mt-6 tw-justify-center">
          <div>
            {premium && (
              <PricingCard
                tagline={t("advancedOnlineSecurity")}
                price={{ amount: premium.price, cadence: "monthly" }}
                button={{ type: "primary", text: t("upgradeToPremium") }}
                features={premium.features}
                onButtonClick={() => void openUpgradeDialog("Premium")}
                title={
                  <Typography as="h3" variant="h3" className="tw-m-0">
                    {t("premium")}
                  </Typography>
                }
              />
            )}
          </div>
          <div>
            {families && (
              <PricingCard
                tagline={t("planDescFamiliesV2")}
                price={{ amount: families.price, cadence: "monthly" }}
                button={{ type: "secondary", text: t("startFreeFamiliesTrial") }}
                features={families.features}
                onButtonClick={() => void openUpgradeDialog("Families")}
                title={
                  <Typography as="h3" variant="h3" className="tw-m-0">
                    {t("families")}
                  </Typography>
                }
              />
            )}
          </div>
        </div>

        <div className="tw-text-center tw-mt-6">
          <p className="tw-text-muted tw-mb-2 tw-italic">
            {t("individualUpgradeTaxInformationMessage")}
          </p>
          <Link
            linkType="primary"
            href="https://bitwarden.com/pricing/business/"
            target="_blank"
            rel="noopener noreferrer"
            endIcon="bwi-external-link"
          >
            {t("viewbusinessplans")}
          </Link>
        </div>
      </Section>
    </div>
  );
}
