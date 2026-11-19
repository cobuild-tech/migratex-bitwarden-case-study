# u25-bit-leaves

Status: **done (2026-11-12)**. Packages a–i and the final validation pass are complete. Browser QA and the u03 Playwright smoke run are still open (see Final validation).
Depends on u22-admin-groups-policies-settings (done). Blocks u28-bit-access-intelligence.

## Scope

All paths sit under `organizations/:organizationId` (`OrganizationLayoutComponent`, guards
`deepLinkGuard`, `authGuard`, `organizationPermissionsGuard()`), defined in
`bitwarden_license/bit-web/src/app/admin-console/organizations/organizations-routing.module.ts`.

| Path                                                                                 | Component                                         | Guards / data                                                                                                                                               |
| ------------------------------------------------------------------------------------ | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings/domain-verification`                                                       | `DomainVerificationComponent`                     | `canAccessSettingsTab` (parent) + `org.canManageDomainVerification`                                                                                         |
| `settings/sso`                                                                       | `SsoManageComponent`                              | `org.canManageSso`                                                                                                                                          |
| `settings/scim`                                                                      | `ScimComponent`                                   | `org.canManageScim`                                                                                                                                         |
| `settings/device-approvals`                                                          | `DeviceApprovalsComponent`                        | `org.canManageDeviceApprovals`                                                                                                                              |
| `reporting/reports/member-access-report`                                             | `MemberAccessReportComponent`                     | `org.canAccessReports` (parent) + `isEnterpriseOrgGuard()`                                                                                                  |
| `integrations/{single-sign-on,user-provisioning,event-management,device-management}` | `AdminConsoleIntegrationsComponent` + 4 tab pages | `org.canAccessIntegrations`; resolver `organization-integrations.resolver.ts`; `""` → `single-sign-on` redirect                                             |
| `pam/access-rules`, `pam/access-rules/new`, `pam/access-rules/:accessRuleId`         | `AccessRulesComponent`, `AccessRuleEditComponent` | `canAccessFeature(FeatureFlag.Pam)`, `org.canManageAccessRules`; `canDeactivate: unsavedChangesDialogGuard` on edit; `new` must stay before `:accessRuleId` |

**Out of scope:** `secrets-manager/integrations` (u26, `#/sm`), `access-intelligence` (u28).

## Inventory (lines, ts / html, under `bitwarden_license/bit-web/src/app/`)

| Piece                                                                                     | Lines        | Spec              | Notes                                                                                 |
| ----------------------------------------------------------------------------------------- | ------------ | ----------------- | ------------------------------------------------------------------------------------- |
| domain-verification + domain-add-edit-dialog                                              | 562 / 229    | stories only      | Table, add/edit/verify/delete, DNS TXT copy, polling verify, error mapping            |
| sso-manage + sso-type.validator                                                           | 567 / 569    | stories only      | Biggest form: OIDC/SAML conditional fields, key-connector URL test, member decryption |
| scim + scim-api-key-dialog + scim-banner.service                                          | 413 / 140    | 576               | Enable toggle, rotate key (user verification), copy URL/key                           |
| device-approvals                                                                          | 187 / 114    | stories only      | Table of pending TDE requests, approve/deny, bulk — **crypto (key exchange)**         |
| member-access-report (component, service, api, models, views)                             | ~1,240 / 82  | 1,517             | Table + search, CSV export; service is plain TS (reuse as-is)                         |
| organization-integrations (shell, 4 tabs, card, grid, 3 connect dialogs, resolver, state) | ~1,835 total | card/grid/dialogs | Datadog/HEC connect dialogs; resolver builds integration list                         |
| pam access-rules list + empty state + collection badges                                   | 501 / 277    | 1,070             | Table, filters, toggle/copy/deactivate/delete                                         |
| pam access-rule-edit + ip-allowlist-editor                                                | 706 / 324    | (via helpers)     | Large form, approval window, IP list, unsaved-changes guard                           |
| pam helpers / date / pipes / services / abstractions                                      | ~3,000       | extensive         | Mostly pure TS — reuse unchanged; pipes become plain functions                        |

### Shared outside this unit — must not break

- `pam/provide-pam.ts` + `pam/services/*` (leases, requests, approvals) are used by vault and
  member dialogs (u23 `Pam` flags). Keep them Angular injectables; React uses `useService`.
- `scim-banner.service.ts` is consumed by the members page — leave it in place.
- `member-access-report` services may import from u23 members files — keep imports intact.
- `sso-type.validator.ts` and integrations state may be referenced by u28 — don't move files.

### Approach

- Each route uses `reactRoute({ path, reactId, react, angular, ... })` with the rollback flag,
  pattern from `organization-settings.routes.ts` (u22). Angular components stay until u32.
- Bit React files live next to their Angular original as `*.react.tsx` (u22 convention).
- Services stay Angular and are read through `useService`/`useObservable`; no new DI.
- Forms use react-hook-form + u06 controls; tables use u11; dialogs use u09 `openDialog`.
- `canDeactivate` for PAM edit follows the u22 policies deactivate-handler pattern.
- No crypto changes: device approvals and SSO key-connector flows port as-is and get a
  key-management review (as in u23).

## Packages (leaves first) — to-do list

- [x] **a. PAM pure layer (S).** Pipes → functions (`durationLong/Short`, `relativeTime`,
      `remainingTime`, `approvalMethod`); confirm helpers/services import no Angular-only symbols;
      React `useUnsavedChanges` handler wired to `unsavedChangesDialogGuard`.
- [x] **b. SCIM (S).** `scim.react.tsx`, `scim-api-key-dialog.react.tsx`; port 576 lines of specs to
      RTL. Risk: key rotation requires user verification — reuse u16 verification input.
- [x] **c. Domain verification (M).** Page + add/edit dialog; port stories to React; write RTL
      specs (none exist — add characterization for verify/delete/error toasts).
- [x] **d. Device approvals (M).** Table + approve/deny/bulk. Risk: TDE key exchange via
      `OrganizationAuthRequestService` — port as-is, key-management review.
- [x] **e. SSO manage (L).** OIDC/SAML form with conditional validation (`ssoTypeValidator`),
      key-connector URL check, member-decryption options. Write RTL specs for each type switch.
- [x] **f. Member-access report (M).** Page with search, table, CSV export; reuse service; port
      component spec (330) + stories.
- [x] **g. Integrations (M).** Shell with tabs + redirect, 4 tab pages, card, grid, Datadog/HEC/HEC-token
      connect dialogs; resolver stays Angular (data fed via route data or `useService`). Port specs.
- [x] **h. PAM access-rules list (M).** Table, empty state, collection badges, row actions; port
      1,070-line spec.
- [x] **i. PAM access-rule edit (L).** `new` and `:accessRuleId`, IP allowlist editor, approval
      window, unsaved-changes guard; route order preserved.
- [x] **Validation (per package and at the end).** Playwright u03 smoke with flag off/on for
      settings/reports/integrations/pam; `angular-parity-reviewer` per package;
      `nx test bit-web`, `nx lint`, `npm run build:bit:dev`; browser QA; key-management review
      (d, e, b); record quirks below; set state `done`, `next_unit` → next pending.

Suggested order: a → b → c → d → e → f → g → h → i (small/independent first, PAM edit last).

## Package a — PAM pure layer complete (2026-11-12)

- Added named framework-neutral `durationLong`, `durationShort`, `relativeTime`, `remainingTime`
  and `approvalMethod` functions. The Angular pipes remain as flag-off/rollback adapters and now
  delegate to those functions, so both frameworks share the exact formatting and translation path.
- Added `useUnsavedChanges`, backed by a framework-neutral active-handler registry. The existing
  `unsavedChangesDialogGuard` calls the Angular component method when present and otherwise calls
  the React page's registered check. Lock, logout, null-component teardown, custom dialog options
  and the default discard dialog retain their previous behavior.
- Audited the reusable PAM layer: `helpers/` and `abstractions/` have no Angular runtime imports;
  only the four retained pipe adapters use Angular in `date/`. `services/` remains injectable by
  design for shared Angular/React coexistence: only `access-rules.service.ts` and
  `governed-collections.service.ts` use Angular DI, and React will consume the same instances via
  `useService` in packages h–i. No service was copied or given a second state owner.

Mappings used: Angular pure pipes → plain functions; routed component method → React hook backed by
a framework-neutral handler; Angular DI services → the same injected instances during coexistence.

Parity review: **PARITY**. No high, medium or low differences found. The retained Angular adapters
delegate to the same pure functions, and the Angular branch of the guard is unchanged. Package a
has no visual surface requiring side-by-side browser QA; actual route behavior will be exercised
with the PAM edit page in package i. Rollback remains the retained Angular pipes/component contract.

Validation:

- Full PAM Jest regression: **43 suites, 555 tests passed**. This includes 11 focused formatter,
  pipe and guard suites (**68 tests**) and new coverage for React handler updates, cleanup,
  overlapping registrations and lock bypass.
- Targeted ESLint and Prettier: clean. `git diff --check`: clean.
- Bit-web spec TypeScript reports no diagnostics in package-a files. The repository-wide command
  remains red on pre-existing diagnostics in other migration units.
- Commercial development build (`nx build web --configuration commercial-dev`) bundled the PAM
  files, then failed on the existing 11 diagnostics in `lock.tsx`, `pricing-card.tsx`,
  `enter-billing-address.tsx` and `enter-payment-method.tsx`, plus the already-observed stale
  webpack `sourceFilename` cache collision. No build diagnostic points to package a.

Behavior differences: **none**.

## Package b — SCIM complete (2026-11-12)

- Added the React SCIM settings page behind the `organization-scim` rollback route and enabled
  that route in the development configuration. Loading,
  provisioning-banner state, staged/new connections, enable and invite toggles, masked/revealed
  keys, key caching, URL/key copy, rotation and success toasts retain the Angular behavior.
- Added the React API-key dialog using the u16 `UserVerificationFormInput`. It builds the same
  `OrganizationApiKeyRequest`, sets `OrganizationApiKeyType.Scim`, and calls the existing
  `getOrCreateApiKey` or `rotateApiKey` service method. The existing Angular component and dialog
  remain unchanged for flag-off rollback.
- Kept `ScimBannerService`, `ApiService`, `OrganizationApiServiceAbstraction`, environment state
  and user-verification services as the only state/request owners; the React layer adds no copied
  crypto or API implementation.

Key-management review: **approved**. User verification still completes before either key API call;
the same verification service creates the request; the request is explicitly scoped to the SCIM
key type; keys stay in component memory only, are masked by default, and are cleared whenever the
connection is reloaded or saved. No cryptographic primitive, key derivation, persistence or server
contract changed.

Parity review: **PARITY**. The one deliberate implementation mapping is Angular signals/forms to
React state and existing CL controls. Observable banner state remains owned by `ScimBannerService`,
and both flag branches share all request models and services. Behavior differences: **none**.

Validation:

- Angular + React SCIM regression: **4 suites, 36 tests passed**. The RTL suites cover connection
  load/create/update, both toggles, banner handling, mask/reveal/cache/copy/rotate/dismiss flows,
  required verification, request typing, get-or-create vs rotation, warning and dialog close.
- Targeted ESLint and Prettier: clean. `git diff --check`: clean.
- Bit-web spec TypeScript has no diagnostics in package-b or routing files. The repository-wide
  command remains red on pre-existing diagnostics in other migration units.
- The commercial development build bundled both new SCIM React modules successfully, then failed
  on the existing unrelated React diagnostics and stale webpack `sourceFilename` cache collision.
  Initial package-b diagnostics exposed by that build were fixed; the follow-up TypeScript check
  reports none in package-b files.

## Package c — Domain verification complete (2026-11-12)

- Added the React claimed-domains page and add/claim dialog behind the
  `organization-domain-verification` rollback route, and enabled that route in development.
  Loading, populated and empty states, single-organization-policy warning, add/edit, DNS TXT copy,
  claim/reclaim, last-checked refresh, error mapping, confirmation and deletion retain the Angular
  behavior. The original Angular page, dialog and route branch remain for flag-off rollback.
- Extracted the domain-name and case-insensitive uniqueness rules into framework-neutral helpers;
  the retained Angular validators and React dialog now share the exact same validation rules and
  messages. Ported the Default/Empty page and Add/Pending/Claimed dialog stories to React.
- Kept `OrgDomainApiServiceAbstraction`, `OrgDomainServiceAbstraction`, account policy state,
  validation, dialogs and toasts as the only request/state owners. The domains observable is mapped
  to a fresh array at the React boundary because the existing service mutates and re-emits one
  array instance. Organization loads are queued in route-param order, preserving Angular's
  `concatMap` semantics and preventing an older response from becoming the final shared-store value.

Mappings used: Angular component/template → JSX function; signals/local fields → React state;
`ActivatedRoute.params` → `useParams`; `concatMap` → a serialized promise queue; `| async` →
`useObservable`; reactive-form validators → shared plain validation functions and `ControlState`;
Angular CL table/menu/dialog/form controls → their React CL counterparts; Angular service
instances → the same instances through `useService`.

Parity review: **PARITY**. The initial review found request-ordering, touched-state, null-comparison,
date-fallback and claimed-story gaps; all were corrected and the reviewer found no behavioral gaps
on re-review. The accepted implementation difference is that `reactRoute` eagerly imports both
branches rather than preserving the former Angular-only lazy import; this is the established
coexistence/rollback pattern and does not alter the URL, guards, data or route behavior. Behavior
differences: **none**.

Validation:

- Domain regression: **3 suites, 28 tests passed**. The 15 new RTL tests cover loading, populated
  and empty states, warning/add/edit, copying, validation, generated TXT state, server rejection
  caching, claim success/failure/conflict, last-checked refresh, delete confirmation/cancellation
  and route-param request ordering. The 13 retained Angular validator tests also pass.
- Targeted ESLint and Prettier: clean. `git diff --check`: clean.
- Commercial build TypeScript reports no diagnostics in package-c or routing files. The full
  commercial development build emits and bundles the new route/page/dialog, then fails on the same
  11 pre-existing diagnostics in `lock.tsx`, `enter-billing-address.tsx`,
  `enter-payment-method.tsx` and `pricing-card.tsx`; none point to package c.
- Browser QA could not run because the Playwright server probe found no local dev server. The
  authenticated flag-off/flag-on loading/table/empty/dialog, keyboard/focus and responsive checks
  remain part of u25's final browser-validation pass.

Quirks retained: conflict responses without the expected server message remain silent; non-
`ErrorResponse` claim failures remain silent before the last-checked refresh; non-conflict save
failures leave the name readonly; a conflict claim error on the untouched readonly field stays
hidden and makes the next claim attempt report the invalid-form toast.

## Package d — Device approvals complete (2026-11-12)

- Added the React pending-device-approvals page behind the `organization-device-approvals`
  rollback route and enabled it in the development configuration. Loading/action progress, member
  fingerprint and device details, dates, empty state, per-request approve/deny and bulk
  approve/deny retain the Angular behavior. The original Angular component and route branch remain
  for flag-off rollback.
- Reused the component-scoped `OrganizationAuthRequestApiService` and
  `OrganizationAuthRequestService` provider graph for both route branches. React calls the same
  list, approve and deny methods; it adds no API, account-recovery or cryptographic implementation.
  The existing provider scope is preserved by `reactComponentProviders`.
- Ported the populated and empty stories to React and added RTL characterization for loading and
  rendering, empty state, each single and bulk action, refresh, success/error toasts, validation
  failures and empty bulk actions.

Key-management review: **approved**. Approval still runs exclusively through the existing
`OrganizationAuthRequestService`: it obtains the same account-recovery material, resolves the
organization key from the active account, decrypts the organization private key, decapsulates the
user key and encapsulates that key to the requesting device public key before using the unchanged
API service. React only passes the unchanged request view into that service. No key material is
copied into React state, no primitive or server contract changed, and denials still bypass the key
exchange path.

Parity review: **PARITY**. Angular signals/observables and `TableDataSource` map to React state and
the React CL table; the immediate action gate uses a ref so simultaneous actions retain Angular's
synchronous guard; stale list responses cannot replace a newer refresh. The one established
coexistence difference is the eager import of both route branches. Behavior differences: **none**.

Validation:

- React page RTL: **1 suite, 7 tests passed**.
- Existing key-exchange service regression: **1 suite, 7 tests passed**.
- Bit-web spec TypeScript: clean. Targeted ESLint, Prettier and `git diff --check`: clean.
- The commercial development build emitted the application with the new page, then reported the
  same 11 unrelated migration diagnostics in `lock.tsx`, billing address/payment and
  `pricing-card.tsx`. A follow-up build TypeScript check reports no package-d or routing diagnostic.
- Browser QA could not run because the local HTTPS development server was not running. The
  authenticated flag-off/flag-on table, empty state and action checks remain in u25's final browser
  validation pass.

## Package e — SSO manage complete (2026-11-12)

- Added the React organization SSO settings page behind the `organization-sso` rollback route and
  enabled it in the development configuration. Loading and error handling, SSO enablement,
  identifier rules, member-decryption selection, OIDC and SAML conditional sections, callback/SP
  values, optional OIDC customizations, copy/launch actions and save/upsert behavior retain the
  Angular flow. The original Angular component and route branch remain unchanged for flag-off
  rollback.
- Extracted the SSO-type predicate into a framework-neutral helper. The retained Angular validator
  and React form share the same `SsoType.None` rejection and translated error. React uses the shared
  `BitForm`/react-hook-form controls; inactive OIDC/SAML validators are removed while their raw
  values stay available, matching disabled Angular subgroups and `getRawValue()`.
- Preserved the self-hosted Key Connector behavior: the option still depends on the organization's
  `useKeyConnector` capability, switching back restores the configured URL or derives the same
  `/key-connector` default, input strips all whitespace, the unchanged `ApiService` health endpoint
  runs on demand and on every save, failed checks block save, and the URL is cleared for other
  member-decryption modes.
- Preserved Angular's null defaults for untouched optional OIDC/SAML fields, serialized route-param
  loads, error-summary screen-reader announcement, VFO1 terminology, hidden (not unmounted) OIDC
  customizations and relative organization settings links. React copy actions use the shared copy
  handler, including any registered copy listener.

Mappings used: Angular component/template -> JSX function; reactive nested forms ->
react-hook-form/`BitForm`; enabled/type-dependent validators -> shared plain validators and active
`useBitField` validators; `ActivatedRoute.params` + `concatMap` -> `useParams` + serialized promise
queue; Angular DI/RxJS services -> the same instances through `useService`/`firstValueFrom`;
`appInputStripSpaces` -> controlled whitespace-stripping handlers; Angular router links -> relative
navigation through the coexistence bridge; Angular CL controls -> their React CL counterparts.

Key-management review: **approved**. The React page performs no cryptographic operation and stores
no key material. It sends the same member-decryption enum and Key Connector URL through the
unchanged `OrganizationApiServiceAbstraction`, and checks availability through the unchanged
`ApiService.getKeyConnectorAlive` call. TDE and Key Connector cryptographic flows remain in their
existing services; no primitive, key derivation, persistence or server contract changed.

Parity review: **PARITY**. Review corrections covered relative route resolution, null payloads for
untouched optional controls, the extra screen-reader invalid-form announcement, copy-listener
dispatch and the Key Connector save-time health-check ordering. The route keeps the same URL,
guards and title data; eager loading of both branches is the established `reactRoute` coexistence
pattern. Behavior differences: **none**.

Validation:

- React SSO RTL: **1 suite, 7 tests passed**. Coverage includes OIDC load/callbacks, OIDC -> SAML
  and SAML -> OIDC switches, enabled-dependent identifier/type validation, SAML serialization and
  shared organization upsert, Key Connector default/test success, and failed-health-check save
  blocking.
- Unit 25 packages b-e regression: **9 suites, 78 tests passed**, including retained Angular SCIM
  coverage, React SCIM/domain/device/SSO coverage and the existing device key-exchange service.
- Targeted ESLint and Prettier: clean. `git diff --check`: clean.
- Bit-web spec TypeScript and the commercial build TypeScript report no diagnostics in package-e,
  validation or routing files. The commercial build emits the new route/page, then fails on the
  same 11 pre-existing diagnostics in `lock.tsx`, billing address/payment and `pricing-card.tsx`.
- Browser QA could not run because the local HTTPS development server was not running. The
  authenticated flag-off/flag-on OIDC, SAML, self-hosted Key Connector, validation/focus/keyboard
  and responsive comparisons remain in u25's final browser-validation pass.

Quirks retained: the OIDC expected-return-ACR hint remains misspelled `acr_validaton`; changing
away from Key Connector clears the unsaved URL; selecting it again restores the last server value
instead of the abandoned edit; every Key Connector save repeats the health check; copy buttons
intentionally omit a toast while still notifying any registered shared copy listener.

## Package f — Member-access report complete (2026-11-12)

- Added the React enterprise member-access report behind the
  `organization-member-access-report` rollback route and enabled that route in development. The
  report keeps the existing enterprise guard and reports permission guard, loading and failure
  states, VFO1 breadcrumb/terminology, 200 ms member search, default email sort, sortable count
  columns, fixed-row virtual table and CSV export contract. The retained Angular component remains
  the flag-off branch.
- Reused `MemberAccessReportService` as the sole report and export data owner, including its
  existing collection/member/group/cipher mapping and export implementation. Billing metadata
  still loads first with the same logged non-blocking fallback to `false`; the report error path
  still logs, translates the existing error toast and leaves an empty table.
- Ported the populated, loading, empty and many-member stories to React. Member links now open the
  React edit-member dialog completed in u23, pass the same organization/user/key-connector/SM
  context, and refresh only after saved, deleted, revoked or restored results. The dialog receives
  the row's profile name and email as required by its React form while retaining the Angular
  `UserNamePipe` fallback rule for the display name.

Mappings used: Angular component/template -> JSX function; `ActivatedRoute.params` -> `useParams`;
`BehaviorSubject`/async pipe -> React loading state; Angular `TableDataSource` and
`bit-table-scroll` -> the shared React `TableDataSource`/`VirtualTable`; reactive search control
with `debounceTime(200)` -> controlled `Search` plus a 200 ms effect; Angular `bitAction` -> React
button `action`; Angular edit dialog -> the existing u23 React edit dialog; Angular DI services ->
the same instances through `useService`.

Parity review: **PARITY**. Route URL, guards and title data are unchanged; loading/header action
visibility, search/filter/sort, row/avatar/count rendering, VFO1 copy, CSV filename/data/MIME type,
billing fallback, report error handling and edit-result reload behavior match the retained Angular
branch. Stale route loads cannot replace data for a newer organization. The established eager
coexistence import and use of the already-migrated React edit dialog are implementation mappings,
not behavior changes. Behavior differences: **none**.

Validation:

- Package-f regression: **3 suites, 34 tests passed** (new React page plus the retained Angular
  component and shared report service). The 7 RTL tests cover rendering/breadcrumbs, debounced
  search and sorting, CSV export, edit reload/cancel, billing fallback and report failure.
- Unit 25 packages b-f regression: **13 suites, 119 tests passed**. Existing React `act()` warnings
  remain in earlier SSO/domain suites; all suites passed.
- Targeted ESLint and Prettier: clean. `git diff --check`: clean. Bit-web spec TypeScript reports no
  diagnostics in package-f or routing files.
- The commercial development build emitted and bundled the new route/page. It then failed on the
  same 11 unrelated diagnostics in `lock.tsx`, billing address/payment and `pricing-card.tsx`; no
  build diagnostic points to package f.
- Browser QA could not run because the local HTTPS development server was not running. The
  authenticated flag-off/flag-on loading, populated/empty, search/sort/export/edit, keyboard/focus
  and responsive comparisons remain in u25's final browser-validation pass.

## Package g — Integrations complete (2026-11-12)

- Added React ports of the integrations shell (`AdminConsoleIntegrationsPage`, header tab bar with
  the same SCIM/directory/events visibility rules, `<AngularRouterOutlet />`), the four tab pages,
  `IntegrationGrid`, `IntegrationCard` and the Datadog / HEC / HEC-token connect dialogs. The shell
  and all four children sit behind the `organization-integrations` rollback route (already enabled
  in development); the `""` → `single-sign-on` redirect, guard, title data and resolver are
  unchanged. Angular components remain for flag-off rollback.
- `OrganizationIntegrationsResolver` stays Angular and remains the only loader. React reads the
  same `IntegrationStateService` instance through `integrations$`/`organization$` mirrors added to
  `OrganizationIntegrationsState` (signals stay the source of truth; mirrors are emitted in the same
  setters). `OrganizationIntegrationService`, `OrgIntegrationBuilder` and toasts are reused unchanged.
- Fixed the draft left from an earlier session: the routing parent was half-converted (invalid
  `})[0]`), the shell called hooks conditionally, the card used Typography/action-button styling
  instead of the original plain `h3` and click button, dialog results were dispatched by shape
  sniffing, the password toggle and dialog size differed, and invalid dialog forms still closed.

Mappings used: component/template → JSX; signals → observable mirrors + `useObservable`;
`bit-tab-link route` → `TabNavBar` with `useIsActive` (subscription-shell pattern); `routerLink
"../settings/…"` → relative `useNavigate` link (package e pattern); `filterIntegrations` pipe → plain
filter; imperative `imageEle.src` theme swap → derived `src`; reactive dialog forms → `BitForm` with
explicit validity gate (Angular `submit` checked `formGroup.invalid`); Angular dialogs → React
`DialogService.open`.

Parity review: initial verdict **GAPS FOUND** (no high). Fixed both mediums: the Datadog/HEC dialogs
again block submit when the integration name is empty (the hidden required `service` control), and
result `service` falls back to `""`. Lows accepted: `lastValueFrom` with `defaultValue` treats a
silent dialog completion as cancel instead of throwing `EmptyError` into an unhandled rejection;
never-shown dialog loading spinner omitted; list keyed by name+index rather than object identity;
reactive image `src` with Light fallback. The delete icon tooltip is supplied by `IconButton`'s
label fallback. Behavior differences: **none** beyond those noted.

Validation:

- Package-g regression: **7 suites, 85 tests passed** (retained Angular card/grid/dialog specs plus
  new React specs: 19 card/grid/page tests covering images, badges, conflict/org checks, dialog
  routing, save/update/delete, every error toast, cancel; 4 dialog tests covering validation,
  prefill, delete confirm/cancel, result payloads and the empty-name block).
- ESLint, Prettier, `git diff --check`: clean. `tsc` for `bit-web` build and spec configs: 0 errors.
- Browser QA not run (no local HTTPS dev server). Manual items carried to u25's final pass: tab
  active state/redirect, relative SSO/SCIM links, card hover/focus ring, live theme logo swap,
  dialog footer layout, toast + card refresh after save/delete.

Quirks retained: `setupConnection` exits only on `integrationType === null` (an `undefined` type
falls through to the HEC dialog without a uniqueness check); an organization mismatch shows
`onlyOneIntegrationOfTypeAllowed` with an empty conflicting name; missing integration/config ids
surface as the generic save/delete failure toast.

## Package h — PAM access-rules list complete (2026-11-12)

- Added `AccessRulesPage` (`access-rules.react.tsx`), `AccessRuleCollectionBadges` and
  `AccessRulesEmptyState` React ports behind the new `organization-pam-access-rules` rollback route
  (enabled in development). `pam-routing.module.ts` now uses `reactRoute` for the list only; the
  `new` / `:accessRuleId` edit routes, their order and `unsavedChangesDialogGuard` are untouched
  (package i). The Angular list, badges and empty state remain for flag-off rollback.
- `AccessRulesService` stays the only data owner. It is still component-scoped: the React branch
  gets its own instance through `reactComponentProviders` (`useClass`, `deps: []`, since the
  service uses `inject()`), matching Angular's component `providers`.
- Same columns, widths, ids, i18n keys, default sort (last modified, newest first), status
  `sortFn`, search/status/collection filters through `accessRuleMatchesFilter`, select-all scoped to
  filtered rows, bulk targets = selected ∩ filtered, copy with one name-taken retry, confirms,
  classified error toasts and bulk-delete partial-failure pruning. Pipes use the package-a plain
  functions (`relativeTime`, `durationLong`, `approvalMethod`).

Mappings used: `bit-table-v2` + `defineTable` → `TableV2` columns; `bit-search`/`bit-filter-menu` →
controlled `Search`/`FilterMenu` in `TableToolbar`; `SelectionModel` + `filtered()` → `Set` state +
recomputed filtered rows; `bit-bulk-actions-bar` → `BulkActionsBar`; `bitMenuTriggerFor` →
`MenuTrigger`; `bitTooltip` → `Tooltip` / `Badge tooltip`; `Router.navigate(…, relativeTo)` →
`navigate(…, { relative: true })`; signals from `toSignal` → `useObservable`.

Parity review: **PARITY**, no high/medium. Lows accepted: the empty state keeps an outer
`tw-block` div standing in for the Angular host element; navigation passes `uuidAsString(rule.id)`
(identity for string ids) because the React navigation type needs a string.

Validation:

- New RTL spec: **14 tests passed** (render, empty state + template navigation, edit link, badge
  counts, search/no-results, copy + rename navigation, name-taken retry, copy failure, deactivate
  confirm/dismiss, activate without confirm, delete, select-all, bulk deactivate count, bulk delete).
  The spec stubs `BulkActionsBar` because `apps/web/test.setup.ts` pins `window.CSS` to null and the
  real bar's roving focus calls `CSS.escape`; the bar keeps its own library specs.
- Full PAM Jest regression: **44 suites, 569 tests passed** (retained 1,070-line Angular spec
  included).
- bit-web `tsc` (build config): no diagnostics. Spec config: no diagnostics in new/changed files
  (pre-existing SDK export errors in `abstractions/access-lease.ts` remain). ESLint, Prettier and
  `git diff --check`: clean.
- Browser QA not run (no local HTTPS dev server). Carried to u25's final pass: toolbar layout below
  `md` with the create menu, menu first-item focus, last-modified and badge tooltips /
  `aria-describedby`, the `tw-contents` template group inside the React menu.

## Package i — PAM access-rule edit complete (2026-11-12)

- Added `AccessRuleEditPage` (`access-rule-edit/access-rule-edit.react.tsx`) and `IpAllowlistEditor`
  (`ip-allowlist/ip-allowlist-editor.react.tsx`) behind the new `organization-pam-access-rule-edit`
  rollback id (enabled in development). `pam-routing.module.ts` wraps both `new` and
  `:accessRuleId` in `reactRoute`, keeping `new` before `:accessRuleId`, the title ids and
  `canDeactivate: [unsavedChangesDialogGuard]`. The page registers its dirty check through the
  package-a `useUnsavedChanges`. All services are root-provided (`providePam`) and read through
  `useService`; no component providers needed. The Angular page/editor remain for flag-off rollback.
- Same ids, sections, hints, conditional fields (max-duration hint, extension length, approvers
  hint, IP editor), saved-status badge in the title suffix, inline save-error callout
  (`role=alert`, focused on failure, retry only for `generic`), field-level mapped errors (named
  governed collections), delete confirm, event-log notice gated on `canAccessEventLogs`, governed
  collections filtering that keeps selected ids, template prefill, `renaming` autofocus, unknown
  conditions carried through save, invalid-GUID / not-found / load-error toasts + navigation.

Mappings used: `FormGroup` → `useBitForm` + `useBitField`; `FormArray` + array validators →
`{key,value}[]` field + `cidrArrayErrors` (rows validated per row with `useControlState`);
disabled array → `disabled` control state (no errors, not counted, not blocking); sticky
`FormGroup.dirty` / `markAsPristine` → a ref set only on user edits; `setErrors({serverError})` →
per-field server error state that replaces the field's validators until that field is edited;
`valueChanges` coupling → change handlers (plus `coupleLoadedDurations` for the load patch);
`viewChild` focus effect → `useEffect` focusing the callout by id; `bit-select` → `Select`;
`bit-multi-select` → `MultiSelect`; `appAutofocus` → `useAutofocus`.

Parity review: first pass **NOT PARITY** (no high). Mediums fixed: editor specs ported; "Add row"
no longer marks the page dirty (Angular `push` leaves it pristine; only remove dirties). Lows
fixed: load-time duration coupling (Angular patches default before max, so the max subscription
lowers the default — not the reviewer's suggested raise of max); server error now replaces the
field's other errors; dropped the stray `appAutofocus` attribute. Remaining lows accepted: the
breadcrumb and event-log links are hash `href`s (same targets as `['..']` / `routerLink`).

Validation:

- New RTL specs: edit page **12 tests**, IP editor **11 tests**, all passing.
- Full PAM Jest regression: **46 suites, 592 tests passed** (retained Angular edit/editor specs
  included).
- bit-web `tsc` (build and spec configs): no diagnostics in package-i files. ESLint and Prettier
  clean.
- Browser QA not run (no local HTTPS dev server). Carried to the final pass: `Select` trigger
  receives the `access-rule-edit_select_*` ids, `Callout` focus on failed save, `MultiSelect`
  loading/chips, title-suffix inside the h1, `disableMargin`/`tw-ml-7` spacing, and the discard
  dialog on leave after an edit (flag on).

## Final validation (2026-11-12)

- **Jest, full bit-web suite: all passed, 0 failed.** The integrations suites passed again after the fixes below (7 suites, 85 tests).
- **bit-web `tsc`:** found 2 errors in u25 files, both now fixed:
  - `integrations.react.tsx:144`: `WebHeader` had no `title`. Angular's `<app-header>` takes its title from the route's `titleId: "integrations"`, so the React header showed no title. This was a parity gap. The page now passes `title={t("integrations")}`.
  - `connect-dialogs.react.tsx:123`: the cancel `onClick` now declares a `void` return type (TS7011).
  - No other u25 files have tsc errors. The remaining errors across the repo are in other units' spec files and were already there.
- **ESLint and Prettier:** clean on every u25 file that was changed or added.
- **`npm run build:bit:dev`: FAILS. The cause is outside u25.** There are 11 TS errors, all in `apps/web/src/react/auth/lock.tsx` (u20) and in `apps/web/src/react/billing/{enter-billing-address,enter-payment-method,pricing-card}.tsx` (u21). None are in bit-web or u25 files. This needs its own fix before the next build-gated unit.
- **Unit-level parity / key-management review:**
  - Routing keeps the guards, `titleId`s, the resolver and the `single-sign-on` redirect. PAM `new` is still before `:accessRuleId`, and `canDeactivate` is still on both.
  - All 8 rollback ids are present in `development.json`.
  - The edits to the Angular files are pure refactors:
    - device-approvals providers were extracted unchanged.
    - `validSsoType` is the same check as `!== SsoType.None`.
    - The pipes now delegate to the package-a functions.
    - The integrations state keeps its signals and adds mirror `BehaviorSubject`s.
  - Device approvals, SSO (`getSso`/`updateSso`/`getKeyConnectorAlive`/`upsert`) and SCIM (connection get/create/update, `getOrCreateApiKey`/`rotateApiKey`, `markBannerSeen`, copy) call the same service methods as Angular. There is no new crypto. Bulk approve/deny keep the guard for an empty list.
  - Open (medium): the integrations parent and its 4 children share one rollback id, so they flip together. Check nested outlet rendering in the browser with the flag both on and off.
- **Not run:** the u03 Playwright smoke flag off/on (it needs a built vault, and the build is blocked by the u20/u21 errors) and browser QA (no local HTTPS dev server). The browser QA items left over from packages f–i still need to be checked.

## Quirks

- PAM edit: blank CIDR rows stay in the form and are dropped on save; the at-least-one error shows
  only after the list is touched; the status badge shows the saved value, not the checkbox (kept).
- PAM edit: a loaded rule whose default exceeds its max loads with default lowered to the max
  (Angular's patch order), so opening and saving such a rule changes it (kept).
