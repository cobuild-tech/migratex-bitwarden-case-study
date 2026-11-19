# u17-individual-billing

Status: done (2026-11-04). Packages a–f implemented and validated; manual QA pending. `add-plan` was not ported (open question 1).

## Scope

Routes under `#/settings/subscription/*` (`individual-billing-routing.module.ts`, lazy `IndividualBillingModule`) and `#/settings/add-plan` (`oss-routing.module.ts` 854–865). Use the `reactRoute()` pattern from u16.

| URL                               | Component                                        | Guards / matchers                                                 |
| --------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| `subscription` (shell)            | SubscriptionComponent                            | –                                                                 |
| `subscription` (empty path)       | redirects to `user-subscription`                 | –                                                                 |
| `user-subscription` (self-hosted) | SelfHostedAccountSubscriptionComponent           | canMatch `isSelfHosted`, `hasPremiumPersonallyGuard`              |
| `user-subscription` (cloud)       | CloudHostedAccountSubscriptionComponent          | –                                                                 |
| `premium` (self-hosted / cloud)   | SelfHostedPremium / CloudHostedPremium           | canMatch `isSelfHosted`                                           |
| `payment-details`                 | AccountPaymentDetailsComponent                   | –                                                                 |
| `billing-history`                 | BillingHistoryViewComponent                      | redirects itself when self-hosted                                 |
| `add-plan`                        | CreateOrganizationComponent (organization-plans) | `#/create-organization` → `addPlanRedirectGuard` (VFO1Foundation) |

The `canMatch` split between self-hosted and cloud stays on the Angular route. `reactRoute()` wraps each variant separately.

## Packages (leaves first)

| #   | Package                    | Contents                                                                                                                                                                                                                                   | Size (lines) | Risk     |
| --- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | -------- |
| a   | Billing history            | React page with cursor paging (page size 5, loadMore) and the self-host redirect. Shared `app-billing-history` table: React port, Angular kept for org. Write a spec first.                                                                | ~270         | low      |
| b   | Self-hosted pages          | SelfHostedAccountSubscription and SelfHostedPremium, plus a React PricingCard. UpdateLicenseDialog stays bridged. Port the story.                                                                                                          | ~350         | low–med  |
| c   | Subscription shell         | Header, VFO1 breadcrumbs, tabs (user-subscription/premium link switch), tabs hidden when self-hosted; hosts children through the bridge.                                                                                                   | ~90          | med      |
| d   | Payment details            | React page. DisplayPaymentMethod, DisplayAccountCredit and the Stripe/Braintree dialogs stay bridged (shared with org and provider).                                                                                                       | ~100         | med      |
| e   | Cloud premium              | CloudHostedPremium: `callToAction=upgradeToPremium` auto-open, redirects, `refreshIdentityToken` + `fullSync(true)` after upgrade. UnifiedUpgradeDialog stays bridged.                                                                     | ~350         | med–high |
| f   | Cloud account subscription | CloudHostedAccountSubscription, adjust-storage dialog, React Subscription/Storage/AdditionalOptions cards. Flags PM36631 and PM29593, license download; offboarding, upgrade and resubscribe dialogs stay bridged. Port the existing spec. | ~1,000       | high     |

Batches: a–b, then c–d, then e–f.

## Stays in Angular / TypeScript

- `libs/pricing` and `libs/subscription` Angular components, which org billing (u21) also uses. Their types and const exports have no Angular dependency, so React imports them directly.
- The `upgrade/*` dialogs and services: UnifiedUpgrade and PremiumOrgUpgrade (~3–4k lines, also used by vault prompts).
- UpdateLicenseDialog, offboarding-survey, EnterPaymentMethod, StripeService, BraintreeService.
- These services: AccountBillingClient, SubscriberBillingClient, SubscriptionPreviewService, ApiService, ConfigService, EnvironmentService, SyncService, FileDownloadService.

## Quirks to keep (parity)

- Cloud premium and cloud subscription redirect to each other based on whether a subscription exists. Each makes its own `getSubscription` call, so mismatched or failed responses can bounce between them.
- The self-hosted premium redirect is not `take(1)`; it re-fires.
- The shell's link-switch `getSubscription` error is logged and treated as false.
- Monthly price is annual / 12 with `toFixed(2)`.
- The Contact support URL and the `bitwarden_premium_license.json` file name are hard-coded.
- Redirects run before any dialog opens.

## Validation

- u03 e2e: 6 guarded checks. Vaultwarden has no billing API, so pages are checked for landing and boot only.
- New specs for the untested pages: shell, self-hosted pages, premium pages, payment-details, billing-history, storage dialog.
- `angular-parity-reviewer` runs on each package.

## Open questions

1. `add-plan` is org-plan creation (organization-plans, Stripe). Move it to u21 (recommended), or keep it here bridged to Angular?
2. Plan row says "port libs/pricing and libs/subscription". Inventory shows both are shared with org billing, so the proposal is React versions of only the cards u17 needs, with the Angular libs kept until u21. OK?

## Implemented: package a — billing history (2026-11-04)

- `apps/web/src/react/billing/billing-history.tsx`:
  - `BillingHistoryViewPage`: cursor paging with page size 5, a ref-based re-entrancy guard, and the self-host redirect to `/settings/subscription`.
  - `BillingHistory`: a React port of `app-billing-history`. The Angular table stays for org billing (u21).
  - `paymentMethodClasses`.
- `apps/web/src/react/billing/billing-format.ts`: `formatBillingDate` and `formatDollars`, which mirror `DatePipe` and `CurrencyPipe` with `"$"`. They use the i18n `locale$`.
- Route: `reactRoute({ reactId: "billing-history" })`. The rollback is `BillingHistoryViewComponent`.

## Implemented: package b — self-hosted pages (2026-11-04)

- `apps/web/src/react/billing/self-hosted-subscription.tsx`:
  - `SelfHostedAccountSubscriptionPage`: `resource()` becomes a derived-loading load keyed by account and reload token.
  - `SelfHostedPremiumPage`.
  - `isLicenseActive`.
- `apps/web/src/react/billing/premium-redirect.ts`: the redirect subscription. It lives in a `.ts` file because `.subscribe` is banned in TSX.
- `apps/web/src/react/billing/pricing-card.tsx`: React `PricingCard`, which defaults to the app locale. The `libs/pricing` Angular card stays.
- `apps/web/src/react/billing/pricing-card.stories.tsx`.
- `UpdateLicenseDialogComponent` stays Angular and is opened through the Angular `DialogService`.
- Routes:
  - `reactRoute({ reactId: "self-hosted-subscription" })` and `reactRoute({ reactId: "self-hosted-premium" })`. Each keeps `canMatch: [isSelfHosted]`; the subscription route also keeps `hasPremiumPersonallyGuard`.
  - The cloud routes are unchanged and still match second.
  - All three ids were added to `reactRoutes` in `config/development.json`.

### Quirks kept (a–b)

- A rejected history request leaves `loading` on, which blocks "load more".
- When self-hosted, the history tables render empty before the redirect.
- Non-refunded transactions get the title `t("")`.
- The `cloudUrlNotConfigured` branch is dead (the URL always has a suffix). The Premium and Families buttons open the same URL.
- The upload-license link is an `<a>` with no `href`, so it is not keyboard-focusable.
- The premium redirect fires on every `true` emission (no `take(1)`).

### Differences (a–b)

- If `getUserSubscription()` fails, the React page shows the card with no badge or expiration. Angular's `resource()` errors and its template throws.
- `lastValueFrom(dialog.closed, { defaultValue: undefined })`: a dialog that closes without emitting no longer throws `EmptyError` (an unhandled rejection). This matches u16.
- The story covers the React `PricingCard`. The Angular page story is unchanged.

### Validation (a–b)

- Jest: 18/18 in `src/react/billing`.
  - `billing-history.spec.tsx`: 8 cases. These pages had no Angular specs, so the specs were written first.
  - `self-hosted-subscription.spec.tsx`: 10 cases.
- tsc (`apps/web/tsconfig.json`) reports 0 errors. eslint and prettier are clean.
- angular-parity-reviewer: no high-severity gaps.
  - Fixed: `PricingCard` now uses the app locale (it defaulted to en-US).
  - Recorded as differences: the error-state handling and the dialog `defaultValue`.

### Needs manual QA (a–b)

- On a self-hosted build with the flags on:
  - the upload/update license dialog from React (focus return, then reload, or toast and redirect);
  - the premium redirect;
  - visual parity of Table, Card, Badge and Button;
  - a non-en locale.
- Vaultwarden has no billing API, so the u03 smoke test only checks landing and boot.

## Implemented: package c — subscription shell (2026-11-04)

- `apps/web/src/react/billing/subscription-shell.tsx`: `SubscriptionShellPage`.
  - Contains `WebHeader`, the VFO1 breadcrumbs, and three tabs. The tabs are hidden when self-hosted; `isSelfHost()` is read once.
  - The subscription tab links to `user-subscription` or `premium`, depending on `AccountBillingClient.getSubscription()`.
  - Children render through `AngularRouterOutlet`. There is no `Container` because the original has no `bit-container`.
- Route: the shell route is now `reactRoute({ path: "", reactId: "subscription-shell", ... children })`. The rollback is `SubscriptionComponent`.

## Implemented: package d — payment details (2026-11-04)

- `apps/web/src/react/billing/payment-details.tsx`: `AccountPaymentDetailsPage`.
  - `getPaymentMethod` and `getCredit` load in parallel for each account.
  - The previous view stays on screen until the new load arrives.
  - `updated` patches the payment method in the view.
  - `DisplayPaymentMethodComponent` and `DisplayAccountCreditComponent` are hosted through `AngularComponentHost`.
- `Spinner` is now exported from `self-hosted-subscription.tsx`.
- Route: `reactRoute({ reactId: "payment-details" })`. The rollback is `AccountPaymentDetailsComponent`.
- `subscription-shell` and `payment-details` were added to `reactRoutes` in `config/development.json`.

### Quirks kept (c–d)

- The subscription tab links to `premium` until the lookup resolves. A failed lookup is logged and treated as false.
- Payment details: a null account, or a failed `getPaymentMethod`/`getCredit`, kills the view stream for good, as in Angular. The spinner stays (or the stale view stays), no later account switch reloads, and `updated` stops applying. An `errored` ref reproduces this.

### Validation (c–d)

- Jest: 33/33 in `src/react/billing`.
  - `subscription-shell.spec.tsx`: 9 cases.
  - `payment-details.spec.tsx`: 6 cases.
- tsc reports 0 errors. eslint shows 0 errors; the 5 warnings are `no-bwi-class-usage` in untouched Angular templates. prettier is clean.
- angular-parity-reviewer:
  - Shell: PARITY.
  - Payment details: two medium gaps, both from React recovering after an errored stream. Fixed with the `errored` ref and covered by a spec.

### Needs manual QA (c–d)

- The hosted payment-method and credit components: their dialogs, the round trip of `updated`, and spacing inside `Container`.
- The tab active state against real child routes, including the subscription tab switching between premium and user-subscription.

## Implemented: package e — cloud premium (2026-11-04)

- `apps/web/src/react/billing/cloud-premium.tsx`:
  - `CloudHostedPremiumPage`: shows the Premium and Families cards once the tiers emit. Prices go through `cardData`: annual / 12 with `toFixed(2)`, and the tier type is checked.
  - `UnifiedUpgradeDialogComponent` stays Angular. On `UpgradedToPremium` or `UpgradedToFamilies` the page runs `refreshIdentityToken` then `fullSync(true)`. Dialog subscriptions are dropped on unmount (`takeUntilDestroyed`).
- `premium-redirect.ts`:
  - `cloudPremiumStartup`: the two independent `take(1)` constructor streams, the redirect (`../user-subscription`, else `/vault`) and the `callToAction=upgradeToPremium` auto-open.
  - `finalizeOnUpgrade`.
- `billing-test-utils.renderWithServices` takes an optional `queryParams`.
- Route: `reactRoute({ path: "premium", reactId: "cloud-premium" })`, after the self-hosted `canMatch` route. The rollback is `CloudHostedPremiumComponent`. Added to `reactRoutes` in `config/development.json`.

### Quirks kept (e)

- The redirect and the auto-open are independent. With a subscription, `callToAction` set and no premium, the page can both navigate and open the dialog.
- A failed `getSubscription` counts as no subscription.
- If the page unmounts while the dialog is open, finalize is skipped.
- A tier type other than standalone/packaged shows $0.
- The unused `subscriber` field is dropped (dead code in the original).

### Differences (e)

- The query params are read once at mount. This is equivalent because `ActivatedRoute.queryParams` emits synchronously and only the first value is read.
- StrictMode (on in the bridge host) remounts the page in dev. The auto-open checks that its startup subscription is still open, so only one dialog opens. In dev only, `getSubscription` may be called twice.

### Validation (e)

- Jest: 44/44 in `src/react/billing`. `cloud-premium.spec.tsx` has 10 cases, including StrictMode; the original had no spec.
- tsc reports 0 errors. eslint and prettier are clean.
- angular-parity-reviewer: no high-severity gaps. The three medium items were resolved:
  - Relative navigation: the bridge uses `relativeTo: this.route`, the same as Angular.
  - The query-param snapshot: `queryParams` emits synchronously.
  - The StrictMode double auto-open: guarded, with a spec.
  - The low item, `formatDollars` vs `CurrencyPipe` in non-en locales, goes to manual QA.

### Needs manual QA (e)

- `/settings/subscription/premium?callToAction=upgradeToPremium` auto-opens the dialog once.
- An account with a subscription goes to `user-subscription`; an org-premium account goes to `/vault`.
- The full upgrade, then token refresh and sync.
- Price formatting in a non-en locale.

## Implemented: package f — cloud account subscription (2026-11-04)

- `apps/web/src/react/billing/cloud-subscription.tsx`: `CloudHostedAccountSubscriptionPage`.
  - `resource()` becomes a derived-loading load keyed by account id and reload token. A reload shows the spinner, as the template does.
  - PM36631 selects the preview source (a 404 means no subscription). PM29593 combined with personal premium shows the upgrade callout.
  - Pure helpers: `subscriptionFlags` and `adjustStorageDialogParams`.
  - These dialogs stay Angular through the Angular `DialogService`: UnifiedUpgrade (resubscribe), PremiumOrgUpgrade (upgrade plan) and offboarding (cancel). Reinstate uses the React `openSimpleDialog`.
- `apps/web/src/react/billing/subscription-cards.tsx`: React `SubscriptionCard`, `StorageCard` and `AdditionalOptionsCard`, plus the pure `subscriptionBadge`, `subscriptionCallout` and `storageCardState`, and `useLocale`. The `libs/subscription` Angular cards stay for org billing (u21).
- `apps/web/src/react/billing/subscription-cart-summary.component.ts`: a bridge-only Angular adapter that hosts the shared `billing-cart-summary` with the subscription card's `#cartSummaryHeader` template, which React cannot supply as a `TemplateRef`. `SubscriptionCard` mounts it through `AngularComponentHost`. Remove it when `CartSummaryComponent` is ported (u21).
- `apps/web/src/react/billing/adjust-storage-dialog.tsx`: a React port of `AdjustAccountSubscriptionStorageDialogComponent` using `useBitForm`. The max validator is computed once; an empty number field becomes `null`.
- Route: `reactRoute({ path: "user-subscription", reactId: "cloud-subscription" })`, after the self-hosted `canMatch` route. The rollback is `CloudHostedAccountSubscriptionComponent`. Added to `reactRoutes` in `config/development.json`.

### Quirks kept (f)

- Any offboarding result other than `Closed` reloads, including a backdrop or Escape dismissal (`undefined`).
- The storage dialog hint runs `term` through i18n twice (`t(t("year"))`).
- `hasPremiumFromAnyOrganization` is read when the load settles, with initial value `false`.
- A stale in-flight load that finds no subscription still navigates. Angular does the same.
- The Contact support URL and the license file name are hard-coded.

### Differences (f)

- A failed load renders nothing. Angular's `subscription.value()` throws in the template.
- A storage action without dialog params does not open the dialog. Angular opens it with `undefined` data and the dialog throws.
- Dialog `closed` uses `{ defaultValue: undefined }`, so there is no `EmptyError`, as in u16 and a–e.
- The load is keyed by `account.id`, not object identity, so a re-emitted account object for the same user does not reload.
- An `activeAccount$` that has not emitted yet waits; Angular's first run would redirect to premium. React's `reload()` during an in-flight load restarts it; Angular ignores the reload. Neither case is reachable from the UI.

### Validation (f)

- Jest: 74/74 in `src/react/billing`. `cloud-subscription.spec.tsx` has 30 cases: the 4 cases of the Angular spec are ported, plus redirects, every card action, flags, badges and callouts, storage state, and the dialog.
- tsc (`tsconfig.build.json`) reports 0 errors; the new files are also clean under `tsconfig.json`. eslint and prettier are clean.
- Parity review (a general-purpose agent, because `angular-parity-reviewer` is not installed in this session): no high-severity gaps. Four low items, all recorded above as differences or quirks.

### Needs manual QA (f)

- Cart summary spacing inside the React card, and the header text per status.
- The add/remove storage round trip against a real billing API; dialog size compared with `bit-dialog`.
- Reinstate, resubscribe, upgrade plan (PM29593) and the offboarding flows.
- Relative navigation to `../billing-history` and `../payment-details`.
- The past-due callout date in a non-en locale.
