# u27-bit-providers: Providers setup, clients, members, events, billing

Status: **done (2026-11-13)**. Packages a–i are complete; automated validation and logged-in browser QA (React vs Angular, Vaultwarden + in-memory provider stub) pass.
Depends on u21-org-billing (done) and u23-admin-members (done). u31 depends on this unit.

## Scope

`#/providers/*` (`admin-console/providers/providers-routing.module.ts`) plus
`#/verify-recover-delete-provider` (bit `app-routing.module.ts`).

| Path                                               | Layout                       | Component                                                       | Guards                           |
| -------------------------------------------------- | ---------------------------- | --------------------------------------------------------------- | -------------------------------- |
| `providers`                                        | `UserLayoutComponent`        | `ProvidersComponent`                                            | `authGuard`                      |
| `providers/setup-provider`                         | `FrontendLayoutComponent`    | `SetupProviderComponent` (BaseAccept)                           | —                                |
| `providers/setup-business-unit`                    | `FrontendLayoutComponent`    | `SetupBusinessUnitComponent` (BaseAccept)                       | —                                |
| `providers/accept-provider`                        | `AnonLayoutWrapperComponent` | `AcceptProviderComponent` (BaseAccept)                          | —                                |
| `providers/setup`                                  | none                         | `SetupComponent`                                                | `authGuard`                      |
| `providers/:providerId` → `clients`                | `ProvidersLayoutComponent`   | `ManageClientsComponent`                                        | `providerPermissionsGuard()`     |
| `…/manage/members`                                 | same                         | `MembersComponent`                                              | `canManageUsers`                 |
| `…/manage/events`                                  | same                         | `EventsComponent` (dirt, BaseEvents)                            | `canAccessEventLogs`             |
| `…/billing/{subscription,payment-details,history}` | same                         | `ProviderSubscription…`, `…PaymentDetails…`, `…BillingHistory…` | `isProviderAdmin` (on `billing`) |
| `…/settings/account`                               | same                         | `AccountComponent`                                              | `isProviderAdmin`                |
| `verify-recover-delete-provider`                   | anon                         | `VerifyRecoverDeleteProviderComponent`                          | —                                |

Redirects: `:providerId` → `clients`, `manage` → `members`, `billing` → `subscription`,
`settings` → `account`. No resolvers, no `canDeactivate`.

## Inventory (non-spec ts+html lines)

| Area                                                                                       | Lines | Notes                                                                            |
| ------------------------------------------------------------------------------------------ | ----- | -------------------------------------------------------------------------------- |
| clients (page, no-clients, 4 dialogs, replace pipe)                                        | 1,580 | create client, add existing org, rename, manage seats; `bit-table-scroll`, menus |
| manage/members (page, add/edit, bulk confirm, bulk remove, provider-actions service)       | 1,164 | parallels u23 org members                                                        |
| setup (setup, setup-provider, accept-provider, setup-business-unit, verify-recover-delete) | 680   | three `BaseAcceptComponent` subclasses; `setup` makes the provider key           |
| billing/providers (subscription + status, payment details, history/invoices, warnings)     | 1,225 | reuses u21 display pieces and billing history                                    |
| settings/account                                                                           | 218   | rename/email, delete provider with user verification                             |
| providers list, layout, guard, web-provider.service, module/routing                        | 685   | layout + side nav + tax-id warning                                               |
| dirt/provider-events                                                                       | 258   | `BaseEventsComponent` subclass                                                   |

### Reused, not ported

- Services: `WebProviderService`, `ProviderApiService`, `ProviderActionsService`, `ProviderWarningsService`,
  billing clients. Plain classes read with `useService`.
- React pieces from earlier units: u18 `accept-invites.tsx` (BaseAccept flow) and the
  `verify-recover-delete` page; u21 `payment-details.tsx`, `enter-billing-address.tsx`,
  `enter-payment-method.tsx`, `billing-history.tsx`, `billing-warnings.tsx`; u23 members page store,
  bulk dialogs and `member-helpers`; u15 `organization-events.tsx` (event table + CSV export); u16
  user-verification prompt; u11 table, u09 dialogs, u06 forms.

### Key management

`setup.component.ts` (provider key creation, about line 145) and `WebProviderService` (wrapping the org key
with the provider key, client org key pair) do crypto. React must call the **same** service and key-service
methods with the same arguments. No new crypto. Say this in the PR so key-management can review it.

## Packages (leaves first): to-do list

- [x] **a. Anonymous and accept pages (M).** `verify-recover-delete-provider`, `accept-provider`,
      `setup-provider`, `setup-business-unit`. Reuse the u18 BaseAccept flow (token/query-param handling,
      login redirects, `pageTitle`). Port specs. Completed 2026-11-13; details below.
- [x] **b. Providers list (S).** `#/providers` in the user layout: provider cards/list, empty state.
- [x] **c. Provider setup (M).** `#/providers/setup`: name/email form + u21 `EnterBillingAddress` /
      `EnterPaymentMethod`. Provider key creation goes through the existing key service (see Key
      management). Error and redirect behavior must match exactly. Completed 2026-11-13; details
      below.
- [x] **d. Clients (L).** `manage-clients` page (search, scroll table, avatar, menus, no-clients state)
      and its 4 dialogs (create client, add existing organization, manage name, manage subscription
      seats), plus the `replace` pipe as a helper. Crypto stays in `WebProviderService`.
- [x] **e. Members (L).** Provider members page, add/edit member dialog, bulk confirm (public-key
      fingerprint flow), bulk remove, `ProviderActionsService` usage. Reuse the u23 store and bulk-dialog
      parts where they are generic; don't fork org-specific logic. Completed 2026-11-13.
- [x] **f. Events (S).** Provider event log on top of the u15 React events pieces (date range, paging,
      CSV export, user names from provider users). Completed 2026-11-13.
- [x] **g. Billing (M).** Subscription + status card (client seat table), payment details (u21
      displays + account credit), billing history/invoices (u21), provider warnings (tax-id, unpaid)
      wired the same way as org billing warnings. Completed 2026-11-13.
- [x] **h. Settings / account (S–M).** Provider name/billing email form, delete provider (confirm
      dialog → u16 user verification → API → toast/redirect). Completed 2026-11-13.
- [x] **i. Layout decision + final validation (S).** `ProvidersLayoutComponent` (side nav, permission-
      gated nav items, tax-id warning banner) stays Angular-hosted and moves to React in u31, as SM
      package k did. Run full Jest, `nx build web -c commercial-dev`, u03 smoke `-g u27` flag on/off,
      parity reviewer per package, logged-in browser QA. Completed 2026-11-13 (layout deferred to u31;
      logged-in browser QA still open).

Each page gets `reactRoute({ path, reactId, react, angular })` with its own rollback flag. Planned
ids: `provider-verify-recover-delete`, `provider-accept`, `provider-setup-provider`,
`provider-setup-business-unit`, `providers`, `provider-setup`, `provider-clients`, `provider-members`,
`provider-events`, `provider-subscription`, `provider-payment-details`, `provider-billing-history`,
`provider-account`. Files go next to the originals as `*.react.tsx`.

## Progress log

### Package a — anonymous and accept pages complete (2026-11-13)

Implemented:

- Four rollback-safe `reactRoute` leaves: `provider-verify-recover-delete`, `provider-accept`,
  `provider-setup-provider`, and `provider-setup-business-unit`. All retain their original layout,
  guard, route metadata, URL, and Angular component when the route flag is disabled. Development
  enables the four React ids.
- The unit 18 `useBaseAcceptFlow` is now exported and reused rather than forked. Provider links keep
  its one-shot query parsing, authentication split, API-error interpolation, failure toast, and
  redirect behavior. The hook now also exposes the authentication branch so anonymous content
  stays hidden after an authenticated handler, matching `BaseAcceptComponent.authed`.
- Provider invite acceptance preserves the request object, success toast, vault redirect, login
  query, and direct `finish-signup` parameters. Provider setup forwards the complete original query
  object when authenticated and shows the same login card when logged out.
- Business-unit setup calls the existing crypto services with the same sequence and arguments as
  Angular: wait for the active user and org key, `makeOrgKey<ProviderKey>`, wrap the org key with the
  provider key, submit both encrypted keys, full-sync, notify, and redirect. No crypto was added or
  reimplemented.
- Provider recovery deletion validates the same three query parameters, renders the provider name
  as text, submits `ProviderVerifyRecoverDeleteRequest`, shows the same confirmation, and redirects.

Tests added (6 scenarios): logged-out provider registration, authenticated invite acceptance,
authenticated provider setup forwarding, business-unit key/API/sync wiring, recovery deletion, and
malformed-link failure. The existing unit 18 accept-flow suite (22 scenarios) remains green.

Validation:

| Check                                             | Result                                                                                                                           |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Package a + reused u18 Jest                       | Pass: 2 suites, 28 tests                                                                                                         |
| ESLint (all Package a files, shared hook, routes) | Pass                                                                                                                             |
| `nx build web -c commercial-dev`                  | Pass; webpack warnings only                                                                                                      |
| u03 logged-out smoke `--grep u27`                 | Environment-blocked: the managed sandbox rejects the local HTTPS listener on `0.0.0.0:8091` with `EPERM`; no scenario ran        |
| Repository TypeScript                             | No Package a diagnostics after focused fixes; the full config retains unrelated pre-existing diagnostics in other migration work |

Parity review: **PARITY (source)**. Required parameters, authenticated/anonymous branching, request
types, toasts, redirects, query forwarding, layout placement, route data, and key-management calls
match the Angular sources. Logged-in browser QA needs a provider-capable backend and remains part of
package i/final Unit 27 validation.

### Package b — providers list complete (2026-11-13)

Implemented the rollback-safe `providers` React route inside the existing authenticated user layout.
The page observes the active user's provider state, uses the original locale-aware name sort, removes
the frontend-layout body class, and preserves the loading indicator, avatar rows, provider links,
disabled-provider warning, and intentionally blank empty state of the Angular source.

Tests cover loading and active-user lookup, locale-sorted links, layout cleanup, the accessible
disabled warning, and the empty result. Package b Jest and ESLint pass; the commercial web build
passes with its existing webpack warnings.

### Package c — provider setup complete (2026-11-13)

Implemented the rollback-safe `provider-setup` React route at `#/providers/setup`, retaining the
authenticated route group and original Angular component when the flag is disabled. The page reuses
u21's `EnterPaymentMethod` and `EnterBillingAddress`, preserves the name/email and checkout-address
validation, removes the frontend-layout body class, and enables the React route in development.

The invitation flow keeps the original one-shot query parameters, malformed-link error toast,
provider preflight lookup, replacement-history redirect for an already configured provider, and
load-error validation/redirect behavior. Submission calls the existing key service with the active
user to create the provider key, tokenizes through the existing payment component, sends the same
`ProviderSetupRequest`, shows the same success toast, performs the same forced full sync, and then
navigates to the provider. API error messages are translated before `ValidationService` displays
them, matching Angular. No crypto was added or reimplemented.

Tests cover the complete key/payment/API/sync request, malformed invitations, already-configured
provider redirects, and translated API errors. Focused packages a–c Jest passes (3 suites, 13 tests),
package c ESLint and formatting pass, and `nx build web -c commercial-dev` passes with the existing
webpack warnings. Repository TypeScript reports only the previously recorded unrelated migration
diagnostics; none point to package c.

Parity review: **PARITY (source)**. Query requirements, loading branches, provider lookup, request
fields and ordering, key-service arguments, payment cancellation, toasts, validation errors, sync,
redirects, route guard, and rollback behavior match the Angular source. Live payment/provider browser
QA remains part of package i because it needs a provider-capable backend and payment test services.

### Package d — provider clients complete (2026-11-13)

Implemented the rollback-safe `provider-clients` React route beneath the existing provider layout and
permission guard. The page preserves the provider/business-unit labels, query-seeded debounced search,
virtual scrolling, sortable seat and plan columns, organization links, admin-only add/unlink actions,
service-user actions, disabled-provider restrictions, and no-clients state. Development enables the
new route id while the Angular component remains the rollback target.

All four dialogs were ported: create client, add an existing organization, update a client name, and
manage subscription seats. Create/link operations continue to call `WebProviderService` with the same
active-user and provider/organization arguments, so provider and organization key handling remains in
the existing reviewed service. Plan discounts, annual monthly-cost display, included/purchased seat
calculations, occupied-seat minimums, and provider-admin versus service-user limits match the Angular
sources. Update, detach, toast, billing-error, validation-error, close-result, and reload behavior are
preserved.

Validation: focused Jest passes (1 suite, 5 tests); focused ESLint and the bit-web build TypeScript
configuration pass; `nx build web -c commercial-dev` passes with the existing webpack warnings after
raising Node's heap limit (the default 4 GB attempt exhausted memory). Source parity review found no
new cryptography and no guard, route-data, or rollback differences. Live provider API/browser QA remains
part of package i because it requires a provider-capable backend.

### Package e — provider members complete (2026-11-13)

Implemented the rollback-safe `provider-members` React route (`manage/members.react.tsx`) under the
existing `providerPermissionsGuard(canManageUsers)`, plus `dialogs/add-edit-member-dialog.react.tsx`.
Development enables the route id; the Angular `MembersComponent` stays the rollback target.

The page keeps the query-seeded 200 ms debounced search, status toggles with berries, default
email sort, 70 px virtual rows, select-all/row selection, confirm banner, badges, role labels,
bulk menu flags (true on an empty selection, as in Angular), `isProcessing` gating, the
`?viewEvents=` deep link (opens the shared Angular entity-events dialog), per-user reinvite /
confirm / remove through `ProviderActionsService`, and cloud vs. self-hosted bulk limits
(500 confirm/remove, 8000 reinvite toast path; self-hosted uses the React `BulkStatusDialog`).

Reuse instead of forks (u23 files, org behavior unchanged; u23 suites 133/133 pass):
- `bulk-confirm-dialog.tsx`: new `source` data variant (`isAccepted`, `getPublicKeys`,
  `getCryptoKey`, `postConfirmRequest`) mirroring `BaseBulkConfirmComponent`'s abstract members.
  The org path builds its source internally with the same calls as before.
- `bulk-action-dialogs.tsx`: `BulkRemoveDialog` accepts a `deleteUsers` variant.
- `members-page-logic.ts`: selection helpers made generic over `{ id }`.

Key management: provider bulk confirm uses `keyService.providerKeys$` + the existing
`encryptService.encapsulateKeyUnsigned`; single confirm stays in `ProviderActionsService`. No new
crypto.

Quirks kept: Angular `accessEvents` is never true, so the row "Event logs" item never renders
(`ACCESS_EVENTS = false`); per-user action toasts use the key `success`; `avatarColor` is read
untyped as in the Angular template.

Validation: new `members.react.spec.tsx` (5 tests: counts/flags, invite request, edit request,
provider bulk confirm via source, provider bulk remove); provider suites 9/9, 72 tests pass; u23
members suites pass; ESLint/Prettier clean; `nx build web -c commercial-dev` passes. Parity review:
**PARITY**; its two low findings (row remove icon `fixedWidth`, empty-state using the debounced
filter) were fixed. Manual QA (virtual scroll, berries, entity-events dialog, form error timing)
remains for package i with the provider stub backend.

### Package f — provider events complete (2026-11-13)

Implemented the rollback-safe `provider-events` React route (`dirt/provider-events/events.react.tsx`)
under the existing `providerPermissionsGuard(canAccessEventLogs)` and `titleId: eventLogs`. Development
enables the route id; the Angular `EventsComponent` stays the rollback target.

Reuse: u15 `EventMessage` (sanitized message rendering) and `formatMedium` (now exported from
`apps/web/src/react/reports/organization-events.tsx`; org behavior unchanged, its suite passes).
The org page has no generic events hook, so the provider page carries its own small loader that
mirrors `BaseEventsComponent` (default dates, `formatDateFilters` toast, append vs replace, export
loop from the current token, `provider-events.csv`, `text/plain`).

Behavior kept: provider lookup through the active account, redirect to `/providers/:id` when the
provider is missing or lacks `useEvents`; provider users keyed by `userId` via `UserNamePipe`; the
VFO1-gated `getProviderOrganizations` call that names client orgs in event copy;
`disableLink = true` with no linkable member ids (base `initBase` finds no `organizationId` on
provider routes); `loaded` is set even when the initial date parse fails; labels
`startDate`/`endDate`/`refresh`/`exportVerb`, device icon + sr-only `appName, ip`, spinner inside
"load more" while loading.

Quirks kept: the installation branch returns a bare string, so the user name and email are undefined;
export leaves `loading` true when date parsing fails; the unread `providerUsersIdMap` was not ported
(it has no effect on behavior).

Accepted low differences (parity review): dates are marked dirty on input `onChange` rather than on native
`change` (same as the u15 org page); the page remounts when `providerId` changes.

Validation: new `events.react.spec.tsx` (6 tests: user names + VFO1 off, client org name with VFO1 on,
unknown/installation users, redirect without `useEvents`, load more + full export, invalid-range
toast); with the u15 org events suite, 2 suites and 10 tests pass. ESLint and Prettier pass, and the bit-web
TypeScript check reports nothing in the changed files; `nx build web -c commercial-dev` passes
(existing webpack warnings, 8 GB heap). Parity review: **PARITY**, low items only.
Manual QA (locale date format, message HTML, styling) remains for package i.

### Package g — provider billing complete (2026-11-13)

Three rollback-safe `reactRoute` leaves under the existing `billing` parent (guard
`isProviderAdmin`, `"" → subscription` redirect unchanged), each with its original Angular component
as the rollback target and enabled in development:

| Route id                   | React file                                              | Angular rollback                    |
| -------------------------- | ------------------------------------------------------- | ----------------------------------- |
| `provider-subscription`    | `subscription/provider-subscription.react.tsx`          | `ProviderSubscriptionComponent`     |
| `provider-payment-details` | `payment-details/provider-payment-details.react.tsx`    | `ProviderPaymentDetailsComponent`   |
| `provider-billing-history` | `billing-history/provider-billing-history.react.tsx`    | `ProviderBillingHistoryComponent`   |

**Subscription:** ports the page and `ProviderSubscriptionStatusComponent` (status → label/date/
callout mapping incl. `pending_cancellation`, past-due grace/suspension text, `undefined` for unknown
statuses; `titlecase` date label, `tw-capitalize` status). Plan rows keep the exact text
`<plan> orgSeats (<cadence>) ×<seats> @ <cost>`, active-plan filter, per-seat discount, discount badge,
strikethrough hint, `Total:` and cadence label. Loads are queued in route-param order like `concatMap`.

**Payment details:** same orchestration as the u21 org page (React state, Angular-hosted
`DisplayPaymentMethod` / `DisplayBillingAddress` / `DisplayAccountCredit`). Provider tax-id warning comes
from `ProviderWarningsService.getTaxIdWarning$`; billing-address edits that change the tax id call
`refreshTaxIdWarning()`; `providerBankAccountVerified` messages are filtered on provider id **and**
admin id, and a newer message supersedes an in-flight refresh (`switchMap`). No free-trial warning or
auto-open payment dialog (the provider page has neither).

**Billing history:** ports `InvoicesComponent` + `NoInvoicesComponent` (date / invoice link / total /
status / "downloadCSV"), `expandInvoiceStatus` (open past due → unpaid; unknown status omits the cell),
client report download `bitwarden_provider-billing-history_<yyyyMMdd>_<number>` as `text/csv`. Loads once
on mount like `ngOnInit`.

Reuse: u21 `billing-format` (`formatBillingDate`, `formatDollars`), `Spinner`, and `useLocale` (now
exported from `apps/web/src/react/billing/billing-history.tsx`; u21 behavior unchanged).

Layout warnings: the provider tax-id / suspension banners are rendered by `ProvidersLayoutComponent`, which
stays Angular until package i / u31. The payment page shares the same root `ProviderWarningsService`, so
refreshes reach the Angular banner.

Quirks kept: the no-invoices empty state also shows while loading; a failed invoice load leaves the spinner
up; a failed client report still downloads with undefined data; a failed payment-details load leaves the
spinner up and ignores later updates.

Deliberate differences (parity reviewed):
- After a failed subscription load Angular's template throws on the missing subscription; React renders
  nothing in that area (`handleError` still runs).
- Payment details ignores `taxIdWarningRefreshed$` emissions that arrive before the view loads. Angular
  avoids the BehaviorSubject's initial `null` replay overwriting the loaded warning only by timing (one
  request vs five); React makes that ordering explicit.
- The shared `Spinner` adds `aria-hidden` to the subscription spinner icon (sr-only text unchanged).

Validation: new `provider-billing.react.spec.tsx` (7 tests: plan math/titlecase, status + rows + discount +
total, load error, payment-details hosting + tax-id refresh + bank-verified filtering, invoice status
expansion, invoice list + CSV download, empty state). Billing/provider suites together: 17 suites, 267
tests pass (u21 suites unchanged). ESLint and Prettier pass; bit-web TypeScript reports nothing in the
changed files; `nx build web -c commercial-dev` passes (existing webpack warnings, 8 GB heap). Parity
review: no high findings; its two medium findings (subscription load ordering on provider change,
bank-verified refresh cancellation) and the billing-history reload were fixed. Manual QA: non-en locale
date/currency output, invoice header-cell styling, Callout/Badge/Hint visuals, hosted payment components'
change detection, tax-id refresh end to end — package i.

### Package h — provider settings/account complete (2026-11-13)

Implemented the rollback-safe `provider-account` React route (`settings/account.react.tsx`) under the
existing `providerPermissionsGuard(isProviderAdmin)` and `titleId: myProvider`. Development enables the
route id; the Angular `AccountComponent` stays the rollback target.

Behavior kept: spinner markup while loading; form only when the provider loaded; name + billing email
(`Validators.email` only) with bitSubmit-equivalent touch/validate gating; `ProviderUpdateRequest` with
`name`/`businessName`/`billingEmail`, then `fullSync(true)`, provider reload (form not re-patched), toast
`title: null` / `providerUpdated`; load errors logged as `Handled exception: …`. Delete: provider-clients
check → Angular simple dialog (same keys/placeholders/buttons/`danger`) and stop; otherwise the
Angular-hosted `UserVerificationDialogComponent` (same args as u16/export page) → `deleteProvider` →
`providerDeleted`/`providerDeletedDesc` toast → navigate `/`. Reuses the React `DangerZone` and `WebHeader`.
No crypto.

Quirks kept: inputs stay editable when self-hosted (Angular's `[disabled]` on `formControlName` only
warns); danger zone renders while loading / after load failure; redirect to `/` even when delete fails
(error only logged); the clients dialog reads `provider.name` unguarded.

Deliberate difference (parity reviewed, same as package f): the page remounts when `providerId` changes,
so it shows the spinner and drops late responses instead of keeping the stale provider visible.

Validation: new `account.react.spec.tsx` (6 tests: load + save request/sync/toast, invalid email blocks
save, clients warning dialog, verification cancel, delete + toast + redirect, failed delete still
redirects) passes; ESLint and Prettier clean; bit-web TypeScript reports nothing in changed files;
`nx build web -c commercial-dev` passes (8 GB heap). Parity review: **PARITY**; low items only
(`app-danger-zone` host element absent, email error timing to confirm). Manual QA (avatar, form-button
loading state, dialog visuals, error timing) — package i.

### Package i — layout decision and final validation (2026-11-13)

**Layout: `ProvidersLayoutComponent` stays Angular and moves with u31**, the same exit as u26 package k.
No code was ported. The reasons come from the source:

1. The layout is `<app-layout>` hosting the primary `<router-outlet>`. `reactRoute` replaces only a routed
   leaf, and the layout chrome belongs to u31.
2. `<app-side-nav variant="secondary">` lives inside the Angular `bit-layout`, which reads `SideNavService`
   (overlay, push mode, version). The u10 React `SideNavProvider` doesn't share that state.
3. `<app-tax-id-warning>` is Angular. The React payment-details page (package g) already refreshes it through
   the shared root `ProviderWarningsService`, so the banner stays in sync without a bridge.

Handoff to u31 (the provider nav must keep):

- `bit-nav-logo` with `logo$`, route `.` and the `providerPortal` label. The whole side nav renders only once `provider$` emits.
- Clients item (`clientsTranslationKey$`: clients vs. business-unit label, icon `bwi-provider`), with the
  end-slot `bwi-exclamation-triangle tw-text-danger` icon and the `providerIsDisabled` title when the provider is disabled.
- Manage group (route `manage`) when `showManageTab(provider)`: Members always, Event logs only when `provider.useEvents`.
- Billing group (subscription, payment-details, history) when `canAccessBilling$`.
- Settings item when `showSettingsTab(provider)`.
- Tax-id warning banner above the outlet when `subscriber$` emits, with `getTaxIdWarning$` and
  `(billingAddressUpdated) → refreshTaxIdWarning()`.

Build fix found in this pass: `settings/account.react.tsx` line 190, the delete handler was annotated
`(): void` (TS7011, type-only, the same fix as u25/u26). The package h build had passed earlier because
the webpack cache was warm. The package h suite still passes (6/6), and ESLint and Prettier are clean.

## Final validation (2026-11-13)

| Check                                                              | Result                                                         |
| ------------------------------------------------------------------ | -------------------------------------------------------------- |
| Full bit-web Jest                                                  | Pass: 145 suites, 1,572 tests, 0 failed                        |
| `nx build web -c commercial-dev`, flags on (first run)             | **Failed: 1 TS7011** in `account.react.tsx`. Fixed as above     |
| `nx build web -c commercial-dev`, flags on                         | Pass, 0 errors, 10 existing warnings (8 GB heap)               |
| u03 smoke `-g u27`, flags on (React)                               | **12 passed**, 8 logged-in skipped                             |
| Same build with all 13 provider ids removed (Angular, rollback)    | Build passes; smoke **12 passed**, 8 skipped                   |
| `development.json` restored                                        | Identical to the backup (`cmp`); `dist` rebuilt with flags on  |

Logs: `.debug/u27-qa/`. Parity: packages a–h each passed their `angular-parity-reviewer` pass (recorded
above). Package i ported nothing, so it had no parity review. Rollback: the 13 ids are independent.

### Needs manual QA (why the unit is `needs-qa`, not `done`)

(Resolved 2026-11-13; see Browser QA below.) Logged-in QA needs a provider (MSP) backend. Vaultwarden has none, so it needs a stub like u26's
`sm-stub.mjs` (providers, provider users and orgs, provider billing, invoices) or a real Bitwarden server. Compare flag
off and flag on for:

- a/c: accept/setup flows end to end, payment tokenization (needs payment test services).
- d: virtual scroll, menus, the four client dialogs, seat math against real plans.
- e: virtual scroll, berries, the entity-events dialog, form error timing, bulk confirm fingerprints.
- f: locale date format, event message HTML, CSV export.
- g: non-en date and currency, invoice header styling, Callout/Badge/Hint visuals, hosted payment components,
  tax-id refresh reaching the Angular banner.
- h: avatar, form-button loading state, dialog visuals, email error timing, delete flow.
- Guards: `providerPermissionsGuard` deny redirect and toast with the flags on.

When the pass is green, set u27 to `done` in `state.json`.

## Browser QA (2026-11-13): passed

Harness: `.debug/u27-qa` (gitignored). The React build has all `reactRoutes`. The Angular baseline is the same
build minus the 13 u27 ids. Both are served by Vaultwarden from the u24/u26 seed (React https://localhost:18460,
Angular https://localhost:18461). `scripts/provider-stub.mjs` provides an in-memory provider (MSP) API:
provider, users (invite/confirm/public-keys/delete), clients (organizations, addable, existing, create, seats/name),
`/plans`, events, billing subscription/invoices/vnext (address, credit, payment method, warnings). It also adds the
provider to `sync`/`profile`. The provider key is a real 64-byte key wrapped (RSA-OAEP/SHA-1) to each seed
user's public key (`fixtures/provider-key.json`), so the client decrypts it normally.

Suites:
- qa1, owner = ProviderAdmin: providers list; clients list, search, row menu, manage seats + save, manage name,
  Add menu, create-client dialog + required, add-existing dialog; members list, row menu, invite dialog,
  required, save, edit, confirm (fingerprint flow); events; subscription; payment details; billing history;
  settings + save; delete-provider dialog.
- qa2, admin@qa.test = ServiceUser: clients view and nav, and the `providerPermissionsGuard` deny path for
  billing, members, events and settings (the "Access denied" toast, then redirect to clients).

Final result: **qa1 25/25 same, qa2 5/5 same**, no unhandled stub calls. The one 404 console error on the
providers list appears in both builds (a non-provider Vaultwarden gap).

Fixed from QA:
- **Create-client and add-existing dialogs crashed** with `NG0201: No provider found for WebProviderService`.
  The service is provided in `ProvidersModule`, not at the root. Angular dialogs inherit the opening page's
  module injector, but React dialogs render under the root locator. The clients page now passes the instance
  it resolved through the route injector in the dialog data (`client-dialogs.react.tsx`,
  `manage-clients.react.tsx`). The spec no longer registers the service on the locator, so the regression is covered.
- **`#/providers` had no page title:** `WebHeader title=""` replaced with `t("providers")` (Angular `<app-header>`
  falls back to route `titleId: "providers"`). Spec added.
- **Plan cards** in the create-client dialog were `<button>`s with simplified classes and a space before `/`.
  They are now Angular's focusable `<div tabindex=0>` with the exact `PlanCard.getContainerClasses()` set, the
  `tw-relative` wrapper and the hover/selected classes.
- **Empty invite:** React blocked submit on validation, but Angular doesn't (see quirks). Spec added.

Quirks recorded, kept for parity (not fixed):
- The invite dialog submits with an empty email: Angular `submit` never checks `formGroup.invalid` and
  `[bitSubmit]` doesn't either, so it POSTs `emails: [""]` (a real server rejects it with an error toast).
  React keeps `markAllAsTouched()` so the required error shows, and posts the same request.
- Create-client plan cards select on click only; Enter/Space on a focused card does nothing (Angular `(click)`
  on a `tabindex=0` div).

Not covered by the stub (staging check before u32): accept/setup flows that tokenize a payment method
(Stripe/PayPal/bank), hosted payment components, the setup-business-unit flow and real seat math against
live plans. Non-en locale formatting was not rerun here.

### Final validation after QA fixes

| Check                                                        | Result                                   |
| ------------------------------------------------------------ | ---------------------------------------- |
| Provider Jest (`admin-console/providers`)                    | Pass: 10 suites, 80 tests                 |
| ESLint / Prettier on changed files                           | Clean (only existing Angular-template warnings) |
| `npm run build:bit:dev`, all flags on (QA React build)        | Pass                                      |
| Browser QA qa1 / qa2, React vs Angular                       | 25/25 and 5/5 same                         |

## Risks and open points

- **Browser QA backend:** Vaultwarden has no provider (MSP) API. QA needs a stub like u26's `sm-stub.mjs`
  (providers, provider users, provider orgs, billing endpoints) or a real Bitwarden server. Decide
  before package d.
- **Members overlap with u23:** the provider page has its own permission model (`canManageUsers`) and
  user types. Share only presentational parts so u23 can't regress.
- **Billing:** provider billing is server-driven (Stripe portal links, invoices). The stub returns
  fixed fixtures; real payment flows need a staging check before u32.
- **Guards:** `providerPermissionsGuard` predicates must behave the same with flags on, including the
  redirect and toast when the guard denies access.
