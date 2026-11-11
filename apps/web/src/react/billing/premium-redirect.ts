import { combineLatest, from, map, Observable, of, Subscription, switchMap, take } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";

/** `hasPremiumPersonally$` of the active account, `false` without one. */
export function hasPremiumPersonally$(
  accounts: AccountService,
  billingProfile: BillingAccountProfileStateService,
): Observable<boolean> {
  return accounts.activeAccount$.pipe(
    switchMap((account) =>
      account ? billingProfile.hasPremiumPersonally$(account.id) : of(false),
    ),
  );
}

/**
 * The `SelfHostedPremiumComponent` constructor subscription: every `true` emission navigates to
 * the subscription page. It is not `take(1)`, so it re-fires for as long as the page is open.
 * Lives in a `.ts` file because `.subscribe` is banned in TSX.
 */
export function redirectWhilePremium(
  hasPremium$: Observable<boolean>,
  navigateToSubscription: () => Promise<boolean>,
): Subscription {
  return hasPremium$
    .pipe(
      switchMap((hasPremiumPersonally) =>
        hasPremiumPersonally ? navigateToSubscription() : of(true),
      ),
    )
    .subscribe();
}

/**
 * The `CloudHostedPremiumComponent` constructor subscriptions, in the same order:
 * 1. `combineLatest([hasSubscription$, hasOrgPremium$])`, `take(1)`: navigate to the subscription
 *    page when a subscription exists, otherwise to the vault when premium comes from an org.
 * 2. `combineLatest([hasOrgPremium$, hasPersonalPremium$, queryParams$])`, `take(1)`: open the
 *    Premium upgrade dialog for `callToAction=upgradeToPremium` without any premium.
 * The two are independent, as in Angular: neither waits for the other.
 */
export function cloudPremiumStartup(sources: {
  hasSubscription$: Observable<boolean>;
  hasOrgPremium$: Observable<boolean>;
  hasPersonalPremium$: Observable<boolean>;
  queryParams$: Observable<Readonly<Record<string, string>>>;
  navigateToSubscription: () => Promise<boolean>;
  navigateToVault: () => Promise<boolean>;
  openPremiumDialog: () => Promise<void>;
}): Subscription {
  const subscription = new Subscription();
  subscription.add(
    combineLatest([sources.hasSubscription$, sources.hasOrgPremium$])
      .pipe(
        take(1),
        switchMap(([hasSubscription, hasOrgPremium]) => {
          if (hasSubscription) {
            return from(sources.navigateToSubscription());
          }
          if (hasOrgPremium) {
            return from(sources.navigateToVault());
          }
          return of(true);
        }),
      )
      .subscribe(),
  );
  subscription.add(
    combineLatest([sources.hasOrgPremium$, sources.hasPersonalPremium$, sources.queryParams$])
      .pipe(
        map(
          ([hasOrgPremium, hasPersonalPremium, queryParams]) =>
            !hasOrgPremium &&
            !hasPersonalPremium &&
            queryParams["callToAction"] === "upgradeToPremium",
        ),
        take(1),
        switchMap((show) => (show ? from(sources.openPremiumDialog()) : of(void 0))),
      )
      .subscribe(),
  );
  return subscription;
}

/** The `dialogRef.closed` subscription: runs `onUpgraded` for a Premium or Families upgrade. */
export function finalizeOnUpgrade<R extends { status: string } | undefined>(
  closed$: Observable<R>,
  upgradedStatuses: readonly string[],
  onUpgraded: () => void,
): Subscription {
  return closed$.subscribe((result) => {
    if (result && upgradedStatuses.includes(result.status)) {
      onUpgraded();
    }
  });
}
