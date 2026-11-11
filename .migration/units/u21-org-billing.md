# u21-org-billing

Status: **done** (2026-11-05). Packages a–g are complete and source-validated. Manual
Stripe/Braintree sandbox and self-hosted QA is still pending (see each package).
Depends on u17-individual-billing (done). Blocks u27-bit-providers.

## Package a — history + payment details complete (2026-11-05)

The organization `history` and `payment-details` routes now use React pages through `reactRoute`,
with the original Angular components retained as flag-off rollback paths. Both route layers keep
the parent `canAccessBillingTab` guard and their existing leaf permission and unmanaged-org guards.

- `OrganizationBillingHistoryPage` loads open/paid invoices and transactions with organization
  scope, retains cursors and the re-entrancy guard, and reuses the Unit 17 `BillingHistory` view.
  Its existing `<= pageSize` load-more behavior is deliberately retained as a parity contract.
- `OrganizationPaymentDetailsPage` resolves the active organization, loads payment method,
  billing address, credit and tax warning, and handles tax-warning refreshes and
  `organizationBankAccountVerified` messages.
- The payment-method, billing-address, account-credit and free-trial-warning controls remain
  hosted Angular components until package c ports those shared controls. Trial-warning clicks and
  `launchPaymentModalAutomatically` still open the change-payment-method dialog.
- Development enables `organization-billing-history` and `organization-payment-details`; either
  id can be removed from `reactRoutes` for immediate route-level rollback.

Validation:

- Focused RTL: **2 suites, 19 tests passed** (including existing Unit 17 regressions).
- Targeted ESLint and Prettier: clean.
- Targeted TypeScript diagnostics: no errors in Package A files. The full web config continues to
  report unrelated pre-existing diagnostics elsewhere in the worktree.
- Manual Stripe/Braintree sandbox QA remains pending.

## Package b — self-hosted subscription complete (2026-11-05)

The self-hosted organization `subscription` route now uses
`SelfHostedOrganizationSubscriptionPage` through `reactRoute`, while preserving the original
route-build-time `WebPlatformUtilsService.isSelfHost()` branch and the Angular component as the
flag-off rollback path.

- The React page preserves organization/account resolution, provider-managed subscription hiding,
  plan and grace-period dates, cloud subscription launch, cloud-communication gating, Families-only
  manual upload, automatic billing sync setup, manual sync, identity-token refresh and
  `updatedOrgLicense` messages.
- The provider-managed `SubscriptionHiddenComponent` remains Angular-hosted until Package d ports
  the shared cloud subscription status/hidden views.
- `DownloadLicenseDialog`, `BillingSyncKeyDialog`, and `BillingSyncApiKeyDialog` are reusable React
  ports for the cloud pages in Packages d–e. Organization license upload is now native React.
- Development enables `organization-self-hosted-subscription`; removing that id from `reactRoutes`
  restores the Angular route without changing the build-time self-host switch.

Parity review: **PARITY** for the self-hosted route and download/key dialogs. No high or medium
code-level gaps remain. The legacy billing-sync delete action deliberately still calls the API with
an undefined connection id when delete is selected before initial setup.

Validation:

- Focused RTL: **1 suite, 17 tests passed** for self-hosted individual and organization pages,
  download license, connection creation, cloud-communication disablement, Families behavior and
  Angular-hosted provider fallback.
- Package a+b billing regression: **3 suites, 36 tests passed**.
- Targeted ESLint and Prettier: clean.
- Targeted TypeScript diagnostics: no Package b errors. Full web TypeScript still reports unrelated
  pre-existing diagnostics elsewhere in the worktree.
- `web:build:oss-selfhost` reached webpack compilation, then failed only on existing diagnostics in
  `apps/web/src/react/auth/lock.tsx` and the existing unresolved type import in
  `apps/web/src/react/billing/pricing-card.tsx`; Package b emitted no build error.
- Needs manual QA: compare the Angular and React screens on a self-hosted instance; upload/download
  a real license; create, update, delete and manually sync a billing-sync connection; exercise API
  key verification/rotation from the later cloud subscription package.

## Package c — shared billing controls + warnings complete (2026-11-05)

React-native shared billing controls now cover the payment and warning contracts required by the
remaining organization-billing packages.

- `EnterPaymentMethod` supports card, US bank account, PayPal and account credit selection; isolated
  Stripe instances; Braintree drop-in creation; optional embedded billing country/postal code; bank
  validation; and imperative `validate`/`tokenize` methods with the legacy error/toast behavior.
- `EnterBillingAddress` supports checkout and update scenarios, country/postal and full-address
  fields, existing-address hydration, tax-ID availability and reset behavior, multi-format tax-ID
  recognition, normalization and failed-verification guidance.
- React free-trial, reseller-renewal, scheduled-price-increase and tax-ID warnings preserve the
  service streams, messages, actions, UTC price-increase date, tax-warning dismissal limits and
  billing-address edit flow.
- The migrated organization payment-details route now renders its free-trial warning natively in
  React. Other Angular consumers remain unchanged until their owning Packages d–g move, which keeps
  their existing rollback paths intact.

Validation:

- Focused RTL plus payment-details regression: **2 suites, 17 tests passed**.
- Full Unit 21 Packages a–c React regression: **4 suites, 43 tests passed**.
- Targeted ESLint and Prettier: clean.
- Targeted TypeScript diagnostics: no Package c errors. Full web TypeScript continues to report
  unrelated pre-existing diagnostics elsewhere in the migration worktree.
- Manual Stripe/Braintree sandbox QA remains pending; PayPal redirect, Stripe card setup and bank
  verification require configured external credentials.

## Package d — cloud subscription pages complete (2026-11-05)

The cloud organization `subscription` route now uses `OrganizationCloudSubscriptionPage` through
`reactRoute`. Removing `organization-cloud-subscription` from the development `reactRoutes` flag
restores the original PM36631 feature-flagged Angular route pair.

- The React page preserves both PM36631 variants. Flag-off keeps the legacy independent-owner,
  reseller-owner and non-consolidated MSP-user visibility rules, legacy subscription status and
  discounted line-item table. Flag-on uses the preview-driven subscription card, access resolver,
  error/retry state and subscription preview service.
- React-native subscription status and provider-managed hidden views preserve sponsored plans,
  pending cancellation, past-due/unpaid/cancelled callouts, pending annual plan names and billing
  dates.
- Password Manager seat adjustment, Secrets Manager subscription and adjustment, autoscale limits,
  organization storage adjustment, organization-store refresh, identity-token refresh and success
  toasts are React-owned.
- Churn mitigation is React-native, including percentage/fixed repeating offers, redemption error
  handling and accepted/declined/closed results. The existing Angular offboarding survey remains the
  post-decline handoff, and the Package E change-plan dialog remains behind the dialog bridge.
- Self-host license download and billing-sync API-key management reuse the Package B React dialogs;
  reseller seat counts, provider portal navigation and consolidated-billing messaging retain their
  legacy/vNext gates.

Parity review: **PARITY for code-level route, data, mutation and visibility contracts** after fixing
legacy reseller/MSP access, fixed-amount discount consumption, PM36631-only preview content,
pending-cancellation dates/callouts, deep-link tier handling and self-host visibility. The legacy
and vNext Angular components remain as the rollback source of truth.

Validation:

- Package D focused RTL: **1 suite, 7 tests passed** for visibility rules, cancellation detection,
  subscription descriptions, provider-managed state, reinstatement and sponsored/pending plan
  status.
- Full Unit 21 Packages a–d React regression: **5 suites, 50 tests passed**.
- Targeted ESLint and Prettier: clean.
- Targeted TypeScript diagnostics: no Package D or route errors. The full web config continues to
  report unrelated pre-existing diagnostics elsewhere in the migration worktree.
- `build:bit:dev` reached and completed webpack compilation. It reported only the existing four
  `apps/web/src/react/auth/lock.tsx` diagnostics and the existing unresolved
  `@bitwarden/react-components/shared/icon` import in `pricing-card.tsx`; Package D emitted no build
  error.
- Needs manual QA: compare PM36631 off/on with an independent, reseller-managed and consolidated
  provider organization; adjust PM/SM seats and storage against a billing sandbox; accept and
  decline percentage and fixed-amount churn offers; verify billing-sync and license dialogs.

Behavior differences: none found in the code-level contracts checked. Visual spacing, live
proration totals and third-party billing responses still require the manual QA above.

## Package e — change-plan dialog complete (2026-11-05)

`ChangePlanDialog` (`apps/web/src/react/billing/change-plan-dialog.tsx`) is the React port of
`ChangePlanDialogComponent`. Its rules live in framework-neutral `change-plan-logic.ts` (each
function names the Angular member it replaces) and the legacy cost breakdown in
`change-plan-summary.tsx`. The React cloud subscription page (Package d) and the React org event
log open it through `openReactChangePlanDialog`; the Angular dialog stays the source for the
Angular callers (collection dialog, Angular events page, warnings service, billing constraint) and
for the flag-off route rollback.

- Plan cards: selectable-plan filtering, Enterprise-first initial selection, interval toggle,
  disabled current/monthly-Families cards, arrow-key navigation, recommended badge, per-tier
  pricing (incl. `costPerMember` for seat-only plans) and the Enterprise/Teams/Families/Teams
  Starter feature lists with SM variants and VFO1 terminology.
- Payment: saved card (brand icon)/bank (unverified)/PayPal line with "change payment method";
  React `EnterPaymentMethod`/`EnterBillingAddress` from Package c when a new method is needed.
- Cost: PM36631 preview cart (`InvoicePreviewService.previewPlanChangeCart`, deduped by the same
  fields as the Angular signal's `equal`, submit gated until loaded, 400 → address error toast and
  callout, trial-included/remaining callouts, `CartSummaryComponent` hosted). Flag-off or
  cancelled: legacy tax preview with 1 s address debounce, server total with client-estimate
  fallback, and the full annual/monthly × PM/SM/SM-trial breakdown.
- Submit: restart (`restartSubscription` + inactive-subscription warning refresh) vs upgrade
  (`OrganizationUpgradeRequest` with seats, storage, SM seats/post-grace machine accounts,
  legacy premium add-on, billing country/postal only after "change payment method", sequential
  address → payment update, legacy org key-pair backfill), then toast, full sync, navigate to the
  subscription page (unless accepting a sponsorship), `organizationCreated`, close `"submitted"`.
- The unreachable inline `app-change-plan` wrapper was **not** ported (see decisions); the earlier
  draft React `ChangePlan` wrapper was removed.

Parity review: **PARITY** for selection, pricing, request, preview and submit contracts. Deliberate
differences (all safer or unreachable):

- A missing Enterprise card keeps the previous selection instead of throwing and leaving the dialog
  loading.
- The SM subtotal is recalculated per selected plan; Angular cached the first plan's value.
- The restart path always shows the payment form (Angular tokenized a hidden, empty form for a
  cancelled org downgraded to Free that still had a saved method).
- An open "change payment method" form must validate before submit; Angular submitted and failed in
  tokenization.
- The dialog closes with `"submitted"` rather than `undefined`; every caller only checks `Closed`.
- The "change payment method" link is a `<button>`, not a clickable `<span>`.
- The unused single-org policy lookup is dropped (no rendered or submitted effect).

Validation:

- Package E logic: **1 suite, 39 tests**; dialog RTL: **1 suite, 12 tests** (titles, initial
  selection, disabled current card, server/fallback totals, interval toggle, upgrade with saved and
  new payment method, preview gating/dedupe/400, restart). All pass.
- Full React billing + reports regression: **21 suites, 297 tests passed** (includes fixing the
  org events spec for the React dialog dependency introduced by the Package e switch).
- Targeted ESLint and Prettier: clean. Targeted TypeScript: no Package e errors. Full web tsc still
  reports pre-existing diagnostics elsewhere (Angular specs, `react/auth/lock.tsx`, and 3 each in
  Package c's `enter-billing-address.tsx` / `enter-payment-method.tsx`).
- Needs manual QA: upgrade Free → Teams/Enterprise and Teams → Enterprise against a billing
  sandbox with PM36631 off and on; monthly toggle; Secrets Manager org and SM trial pricing; change
  payment method (card, bank, PayPal); restart a canceled subscription; trialing org callouts.

## Package f — organization-plans + create-organization complete (2026-11-05)

`/create-organization` and `/settings/add-plan` now render React pages (`CreateOrganizationPage`,
`AddPlanPage` in `apps/web/src/react/billing/create-organization.tsx`) through `reactRoute`, both
under the `create-organization` rollback id. `addPlanRedirectGuard` and the route titles are kept;
removing the id from `reactRoutes` restores `CreateOrganizationComponent` on both routes.

- `OrganizationPlans` (`organization-plans.tsx`) is the React port of `OrganizationPlansComponent`
  for **organization creation**, including the Families sponsorship inputs
  (`acceptingSponsorship`, `showFree`, `showCancel`, `onSuccess`, `onCanceled`) so
  families-for-enterprise can move onto it later. Its rules live in framework-neutral
  `organization-plans-logic.ts` (each function names the Angular member it replaces).
- Ported: product tier and interval radios with all feature/price lines, the Families/Teams/
  Enterprise filters, `changedProduct` add-on resets, users/add-ons/premium-access/summary
  sections, `app-org-info` (name, billing email with active-account default, VFO1 layout),
  `sm-subscribe` (marketing card, subscribe checkbox, seats and machine accounts), payment method
  (Package c React control, bank hidden when upgrading from Premium), billing address with tax ID
  for business tiers, legacy cart and tax preview (1 s debounce, sponsored storage-only tax), the
  PM36631 preview-driven cart (checkout and premium-upgrade previews, sponsorship re-pricing,
  failure callout/toast and submit gating), eligible Families discounts and coupon ids, the
  PM29593 premium-to-organization upgrade, single-organization policy block, query-param plan/SM/
  trial/initiation-path mapping, the create request (existing
  `PremiumOrgUpgradeService.generateOrganizationEncryptionData`; **no new crypto**), success
  toast, full sync, navigation, `onSuccess` and the `organizationCreated` message, and the error
  handling for tokenization failure, tax-ID inference, unverified bank account and expired
  discounts.
- Self-hosted: the Angular `organization-self-hosting-license-uploader` stays hosted through
  `AngularComponentHost`; its output drives the same toast/navigate/`onSuccess` path.
- **Not ported (unreachable):** the upgrade inputs (`organizationId`, `currentPlan`,
  `preSelectedProductTier`) are only set by the unreachable `app-change-plan` (see Package e), and
  no template passes `providerId`; `isInTrialFlow`/`onTrialBillingSuccess` are never set true. The
  Angular `OrganizationPlansComponent` stays the source for families-for-enterprise (until u27 or a
  later sponsorship move), the bit-web providers module import, and the flag-off rollback.

Parity review: **PARITY** for creation-flow selection, validation, pricing, preview, request and
submit contracts. Deliberate differences (safer or unobservable):

- Cost refreshes are keyed on the inputs that affect them (form, address, coupons, upgrade state,
  flag), so payment-method edits no longer re-request an identical preview/tax.
- A failing legacy tax preview is logged and keeps the previous estimate. Angular's
  `switchMap(from(promise))` errored the subscription, silently stopping all later tax refreshes.
- `businessOwned` has no UI in the creation flow (`app-org-info` never rendered a checkbox), so
  `changedOwnedBusiness` is not ported; the Teams/Enterprise business default is.

Validation:

- Package f logic: **1 suite, 37 tests**; component/page RTL: **1 suite, 18 tests** (plan load and
  email default, name validation, Free and paid create requests, initiation path and trial length,
  missing address, tokenization failure, tax-ID and expired-discount errors, single-org block,
  debounced tax, PM36631 preview and failure gating, PM29593 upgrade and Free fallback, tier switch,
  sponsorship, self-hosted uploader, query params). All pass.
- React billing regression: **12 suites, 206 tests passed**. Reports + routing + Angular
  create-organization/organization-plans (rollback) regression: **15 suites, 309 tests passed**.
- Targeted ESLint and Prettier: clean. Targeted TypeScript (web and bit-web configs): no Package f
  errors. Full tsc still reports pre-existing diagnostics elsewhere (e.g. `oss-routing.module.spec.ts`).
- Needs manual QA: create Free, Families, Teams, Teams Starter and Enterprise organizations against
  a billing sandbox with PM36631 off and on; marketing deep links (`?plan=teams&product=1&
  trialLength=…`); `/settings/add-plan` with VFO1 on (breadcrumbs, copy); premium user with
  PM29593 on; single-org policy; eligible Families discount; self-hosted license upload.

## Package g — trial initiation complete (2026-11-05)

`#/trial-initiation` and `#/secrets-manager-trial-initiation` now render
`CompleteTrialInitiationPage` (`apps/web/src/react/billing/complete-trial-initiation.tsx`) through
`reactRoute`, both under the `trial-initiation` rollback id. `unauthGuardFn()`, the
`freeTrialTextResolver` page title and the anon-layout data (`maxWidth: "3xl"`, `BusinessWelcome`)
stay on the routes; removing the id from `reactRoutes` restores `CompleteTrialInitiationComponent`.

- Rules live in framework-neutral `trial-initiation-logic.ts` (each function names the Angular
  member it replaces): query-param application (including Angular's keep-previous-value mutations
  on later emissions), stepper eligibility, `showBillingStep`, payment skipping, no-payment
  initiation path (sales-assisted / SM / PM), plan type, `trial` input, `TitleCasePipe` and the
  plan description.
- `VerticalStepper` (`vertical-stepper.tsx`) ports the `app-vertical-stepper`/`-step`/
  `-step-content` markup with the linear `CdkStepper` rules (`selectStep`): leaving a step marks it
  interacted, moves need every earlier step completed, the "Create Account" step is not editable,
  and `isStepDisabled` matches. The CL `Stepper` was not reused because its markup and selection
  rules differ.
- `TrialBillingStep` (`trial-billing-step.tsx`) ports `app-trial-billing-step`: cadence radios,
  Families discount badges (`DiscountBadgeComponent` hosted) and coupon ids, the Package c React
  `EnterPaymentMethod`/`EnterBillingAddress` (tax ID hidden for Families), the no-trial
  price/estimated-tax/total block with the 500 ms debounced `getCosts` on the last valid address,
  tokenization, `startTrial`, success toast, and the expired-discount refresh + warning.
  `TrialBillingStepService` and `freeTrialTextResolver` are reused unchanged.
- The page ports the non-stepper flow (finish registration → `/login?email=`), the stepper flow
  (finish registration → password login → org name → billing or no-payment trial or SM Free →
  confirmation with Get Started / Invite Users links), the `emailVerifiedV2` toast and the
  `sponsorshipToken` previous-URL write. `auth-input-password` stays Angular-hosted through
  `AngularComponentHost`, as in u18. `TrialConfirmationDetails` ports
  `app-trial-confirmation-details`. **No crypto changes**: registration and org creation call the
  existing `RegistrationFinishService` and `OrganizationBillingService`.

Parity quirks kept (all present in the Angular source):

- The billing step's plan sub-label is always the **annual** description, even after choosing
  monthly: Angular's `firstValueFrom(selectionDescription$)` resubscribes to
  `valueChanges.pipe(startWith(Annually))`. Flag for the Billing team rather than silently fixed.
- A failed registration shows the error but still navigates to login (non-stepper) or attempts the
  password login (stepper).
- The Secrets Manager Free org is created with the Password Manager marketing initiation path.
- The `sponsorshipToken` redirect only sets an unused in-memory previous URL (Angular's PM-44167
  note); kept as is.
- After "Back" from billing, the billing header becomes clickable and skips "Next" (CDK linear
  semantics).
- Step labels ("Create Account", "Organization Information", "Billing", "Confirmation Details")
  stay hard-coded English.

Deliberate difference (safer, as in Package f): a failing `getCosts` is logged and keeps the
previous estimate; Angular's stream errored and stopped all later tax refreshes.

Validation:

- Package g logic: **1 suite, 22 tests**; page/billing-step/confirmation RTL: **1 suite, 12
  tests** (non-stepper login redirect and token forwarding, verified toast once, sponsorship URL,
  registration-error parity, full Teams stepper with monthly cadence and annual sub-label quirk,
  paymentOptional SM sales-assisted no-payment trial, SM Free, Families discounts/tax ID/debounced
  tax preview with coupons, address gate, expired discount, null tokenization, Back, confirmation
  copy). All pass.
- React billing + Angular trial-initiation (rollback) + routing regression: **20 suites, 286
  tests passed**.
- Targeted ESLint and Prettier: clean. Targeted TypeScript (web and bit-web configs): no Package g
  errors.
- Needs manual QA: marketing links for PM Teams/Enterprise/Families with `trialLength` 0 and >0,
  `paymentOptional=true`, SM with `productTier=0` and paid tiers, `salesAssistedToken`,
  `fromEmail=true`; compare flag-off/on stepper visuals; card/bank/PayPal against a billing sandbox;
  Families eligible discount; post-registration login with 2FA or new-device verification.

## Scope

Routes:

- `#/organizations/:id/billing` (`organization-billing-routing.module.ts`, parent guard
  `organizationPermissionsGuard(canAccessBillingTab)`; `""` redirects to `subscription`)
  - `subscription`: self-hosted builds use `OrganizationSubscriptionSelfhostComponent` (decided at
    route-build time); cloud uses `featureFlaggedRoute` on `PM36631_PreviewDrivenCart`
    (`OrganizationSubscriptionCloudComponent` / `...CloudVNextComponent`).
  - `payment-details`: `OrganizationPaymentDetailsComponent`; guards `canEditPaymentMethods`,
    `organizationIsUnmanaged`.
  - `history`: `OrgBillingHistoryViewComponent`; guards `canViewBillingHistory`,
    `organizationIsUnmanaged`.
- `#/trial-initiation` and `#/secrets-manager-trial-initiation` (`oss-routing.module.ts:815/827`):
  `CompleteTrialInitiationComponent`, `unauthGuardFn()`, `freeTrialTextResolver`, anon layout
  `maxWidth: "3xl"`, `BusinessWelcome` icon. The SM route was not in the plan row but shares the
  component, so it moves with this unit.
- `#/create-organization` (`oss-routing.module.ts:963`): `CreateOrganizationComponent`,
  `addPlanRedirectGuard`; wraps `<app-organization-plans>`.

## Inventory (LOC .ts / .html; spec)

Under `apps/web/src/app/billing/`:

| Piece                                                                                                                         | Size                  | Spec     | Notes                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| organization-plans                                                                                                            | 1530 / 505            | 3735     | Reactive forms, flags PM29593 + PM36631; shared with families-for-enterprise and bit-web providers (u27) |
| change-plan-dialog                                                                                                            | 1269 / 954            | 598      | 7 inputs, 3 outputs, flag PM36631                                                                        |
| change-plan                                                                                                                   | 48 / 26               | —        | Thin wrapper                                                                                             |
| organization-subscription-cloud                                                                                               | 647 / 316             | 813      | Flag-off variant                                                                                         |
| organization-subscription-cloud-vnext                                                                                         | 738 / 255             | 1012     | Flag-on variant                                                                                          |
| organization-subscription-selfhost                                                                                            | 209 / 146             | none     |                                                                                                          |
| adjust-subscription, sm-adjust-subscription, sm-subscribe-standalone                                                          | 152, 220, 91          | none     |                                                                                                          |
| subscription-status, subscription-hidden                                                                                      | 211, 25               | 135      |                                                                                                          |
| churn-mitigation-offer-dialog                                                                                                 | 165 / 120             | 319      |                                                                                                          |
| download-license, billing-sync-key, billing-sync-api-key                                                                      | 67, 90, 138           | none     |                                                                                                          |
| organization-subscription-data.service, resolve-org-subscription-access                                                       | 112, 54               | 371, 446 | RxJS data layer                                                                                          |
| organization-payment-details                                                                                                  | 235                   | none     |                                                                                                          |
| organization-billing-history-view                                                                                             | 96 / 28               | none     |                                                                                                          |
| warnings/ (free-trial, reseller-renewal, price-increase, service)                                                             | —                     | yes      | Likely shown in org layout banners too (to confirm)                                                      |
| trial-initiation/ (complete-trial-initiation, trial-billing-step + service, resolver, confirmation-details, vertical-stepper) | 437, 227, 214, 41, 29 | yes      | Unauthenticated payment/tax                                                                              |

Shared Angular controls used throughout: `app-enter-payment-method`, `app-enter-billing-address`,
`app-org-info`.

Reusable React from u17 (`apps/web/src/react/billing/`): `payment-details.tsx`,
`billing-history.tsx`, `self-hosted-subscription.tsx`, `subscription-shell.tsx`,
`subscription-cards.tsx`, `pricing-card.tsx`, `cloud-subscription.tsx`, `adjust-storage-dialog.tsx`,
`billing-test-utils.tsx`. To confirm whether u17 already has React payment-method/billing-address
controls.

Feature flags: `PM36631_PreviewDrivenCart`, `PM29593_PremiumToOrganizationUpgrade`. Self-hosted is
a build/environment switch.

## Packages (leaves first)

- **a. History + payment-details (S).** Org `history` and `payment-details` routes on the u17 React
  pages with the org guards. Risk: Stripe payment method and tax ID entry.
- **b. Self-hosted subscription (S–M).** Self-host page, download-license, billing-sync key
  components on `self-hosted-subscription.tsx`. Risk: route-build-time self-host switch;
  license upload/download.
- **c. Shared billing controls + warnings (M).** React `EnterPaymentMethod` (card, PayPal, bank
  account) and `EnterBillingAddress` (tax), plus warning banners. Needed by d–g and u27. Risk:
  Stripe Elements/Braintree, PayPal redirect, tax preview.
- **d. Cloud subscription pages (L).** Legacy + vNext behind PM36631, subscription-status, adjust
  components, SM subscribe, churn dialog, data service and access resolver. Risk: two flag variants;
  seat/storage/SM proration.
- **e. Change-plan dialog (L).** change-plan-dialog + change-plan. Risk: upgrade proration,
  preview-driven cart, payment within the dialog.
- **f. Organization-plans + create-organization (L).** Keep the Angular `<app-organization-plans>`
  for families-for-enterprise and bit-web providers (u27) until they move, or bridge React into
  Angular. Risk: ~1.5k lines of plan/tax/payment logic, two flags, premium-to-org upgrade.
- **g. Trial initiation (M).** `trial-initiation` + `secrets-manager-trial-initiation`, stepper,
  trial-billing-step + service, resolver, anon layout. Depends on c; can run alongside d–f. Risk:
  logged-out payment/tax; org creation with key generation — no crypto changes.

Order: a → b → c → d → e → f → g.

## Validation approach (per package)

Port existing specs to RTL (plans and change-plan specs are the main reference cases); add RTL
coverage for the spec-less pieces; flag-on/flag-off rollback contract; parity review; full web Jest,
ESLint, Prettier, tsc. Manual QA against live Stripe/Braintree sandbox and a self-hosted instance.
