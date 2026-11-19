# u26-bit-secrets-manager

Status: **done (2026-11-13)**. Packages a–k are complete; automated validation and logged-in browser QA (React vs Angular, Vaultwarden + in-memory SM stub) pass.
Depends on u11-cl-table (done) and u09-cl-dialog (done). u31 depends on this unit.

## Scope

The `#/sm` tree in `bitwarden_license/bit-web/src/app/secrets-manager`. It is reached through `app-routing.module.ts` (`deepLinkGuard()`), then `sm-routing.module.ts`.

| Path (under `sm/:organizationId`, `LayoutComponent` + `NavigationComponent` in outlet `sidebar`, `organizationEnabledGuard`) | Component                                       | Guards                                             |
| ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------- |
| `""`                                                                                                                         | `OverviewComponent`                             | —                                                  |
| `secrets`                                                                                                                    | `SecretsComponent`                              | —                                                  |
| `projects`                                                                                                                   | `ProjectsComponent`                             | —                                                  |
| `projects/:projectId/{secrets,people,machine-accounts}`                                                                      | `ProjectComponent` shell + 3 tabs               | `projectAccessGuard` on `secrets`                  |
| `machine-accounts`                                                                                                           | `ServiceAccountsComponent`                      | —                                                  |
| `machine-accounts/:serviceAccountId/{access,people,projects,events,config}`                                                  | `ServiceAccountComponent` shell + 5 tabs        | `serviceAccountAccessGuard`                        |
| `integrations`                                                                                                               | `IntegrationsComponent` + `sm-integrations-tab` | —                                                  |
| `trash`                                                                                                                      | `TrashComponent`                                | —                                                  |
| `settings/{import,export}`                                                                                                   | `SmImportComponent`, `SmExportComponent`        | `organizationPermissionsGuard(org => org.isAdmin)` |
| `organization-suspended` (sibling of the enabled group)                                                                      | `OrgSuspendedComponent`                         | —                                                  |
| `/sm`                                                                                                                        | redirect only (`canActivateSM`)                 | `authGuard`                                        |

There are no resolvers and no `canDeactivate`.

**Out of scope:** the OSS `sm-landing` / `request-sm-access` pages in `apps/web` (u12 route map) and provider pages (u27).

## Inventory (non-spec ts+html lines)

| Area                                                                                  | Lines                       | Notes                                                                                                                       |
| ------------------------------------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| shared (access-policy-selector, bulk dialogs, new-menu, lists, org-suspended, counts) | 2,930                       | `secrets-list`/`projects-list` used by 4 pages; access-policy selector is FormGroup-coupled                                 |
| service-accounts                                                                      | 3,254                       | 5 tabs, access tokens (client secret shown once, user verification), event logs (extends `BaseEventsComponent`, CSV export) |
| secrets                                                                               | 2,234                       | big secret dialog (project picker + access policies), view dialog, version history                                          |
| projects                                                                              | 1,672                       | dialog, delete dialog, detail shell + 3 tabs                                                                                |
| settings                                                                              | 850                         | import (file / paste JSON + error dialog), export (user verification, file download)                                        |
| overview                                                                              | 621                         | onboarding tasks, free-trial warning, counts                                                                                |
| integrations / trash / layout / models / guards                                       | 298 / 264 / 206 / 204 / 110 |                                                                                                                             |
| specs                                                                                 | 3,701                       | about 13 files, plus 1 story                                                                                                |

### Shared services: reused, not ported

`SecretService`, `ProjectService`, `ServiceAccountService`, `AccessService`, `AccessPolicyService`, `CountService`, `SecretVersionService` and the porting services are plain `@Injectable` classes. React reads them with `useService`, as u25 did. Each of them has a protected Subject that works as a refresh bus (`_secret`, `_project`, `_serviceAccount`, `_accessToken`, `_accessPolicy`, `_imports`). Dialogs push to it after a write, and lists re-fetch when it fires. React pages subscribe to the same public observables through `useObservable`, so the Angular and React pieces stay in step during coexistence.

### Must not break

- `openEntityEventsDialog`, `BaseEventsComponent`, `EventService` and `EventExportService` belong to u15. Reuse the React event-log pieces that u15 added.
- `openUserVerificationPrompt` belongs to u16. Reuse its React verification prompt.
- `OrgSwitcherComponent` and the web layout/header belong to u10/u13 (React `WebHeader`) and to the u31 layouts.

### Approach

- Each leaf page gets a `reactRoute({ path, reactId, react, angular, ... })` with the rollback flag. Pages go next to their originals as `*.react.tsx`, the u22/u25 convention. The Angular `LayoutComponent`/`NavigationComponent` host the pages until package k.
- Forms use react-hook-form with the u06 controls, tables use u11 and dialogs use u09 `openDialog`. Angular dialogs that are still used from Angular pages stay until the cutover.
- Crypto stays in the services, so no key-management review is needed beyond the access-token client secret display.

## Packages (leaves first): to-do list

- [x] **a. Shared dialogs and small pieces (S).** `bulk-confirmation-dialog`, `bulk-status-dialog`, `org-suspended` page, `new-menu`, `useSmRefresh` hook (subscribe to service buses), `count.service` usage. Completed 2026-11-12; details below.
- [x] **b. Shared lists (M).** `secrets-list` and `projects-list` (u11 table, bulk select, copy, row menus, events dialog via u15). Completed 2026-11-12; details below.
- [x] **c. Access-policy selector (L).** Controlled React component in place of `access-policy-selector`. Its service logic gets a framework-neutral port (same pattern as u22 `AccessSelector`), and its specs are ported. Completed 2026-11-12; details below.
- [x] **d. Secrets (L).** `secrets` page, `secret-dialog`, `secret-delete`, `secret-view-dialog`, version history (`secret-version` + dialog service; specs and story). Completed 2026-11-13; details below.
- [x] **e. Projects (M).** `projects` page, `project-dialog`, `project-delete-dialog`, `project` shell with tabs, `project-secrets`, `project-people`, `project-service-accounts`; `projectAccessGuard` stays on the route. Completed 2026-11-13; details below.
- [x] **f. Machine accounts (L).** List, dialog, delete dialog, `service-account` shell (spec), tabs: access tokens (create dialog, expiration options, one-time secret dialog, `access-list` spec), people, projects, events (u15 event table + CSV), config. Completed 2026-11-13; details below.
- [x] **g. Settings import/export (M).** File upload / pasted JSON, import error dialog, export with user verification and download; admin guard stays. Completed 2026-11-13; details below.
- [x] **h. Trash (S).** Page, hard-delete and restore dialogs. Completed 2026-11-13; details below.
- [x] **i. Integrations (S).** Page + `sm-integrations-tab`; port both specs and the routing spec. Completed 2026-11-13; details below.
- [x] **j. Overview (M).** Onboarding tasks, sections, free-trial warning, counts. Completed 2026-11-13; details below.
- [x] **k. Layout and nav (M).** React `NavigationComponent` (product switcher, org switcher, nav items with counts) and layout. If they need u31's React layouts, record it and leave them Angular. Resolved 2026-11-13: deferred to u31, so both stay Angular. Details below.
- [x] **Validation.** Automated checks completed 2026-11-13; logged-in browser QA outstanding. For each package: `angular-parity-reviewer`, `nx test bit-web`, lint. At the end: `npm run build:bit:dev`, u03 Playwright smoke with the flag off and on, and browser QA.

## Progress log

### Package a — shared dialogs and small pieces complete (2026-11-12)

Implemented:

- `shared/dialogs/bulk-dialogs.react.tsx` ports both bulk dialogs with the same required-data
  checks, translations, two-column tables, raw bulk error text and close results. The confirmation
  result keeps Angular's numeric `Continue = 0` / `Cancel = 1` contract; cancel still dismisses
  without returning `Cancel`, matching `bitDialogClose`.
- `shared/new-menu.react.tsx` resolves the active account's route organization and opens the
  existing Angular project, secret and machine-account add dialogs with the same
  `organizationId`, `OperationType.Add` and `organizationEnabled` data. Keeping these dialogs as
  the coexistence target gives packages d/e/f their rollback path until each dialog is ported.
- `shared/org-suspended.react.tsx` preserves the organization title, add menu, deactivated-org
  illustration and suspended copy. `sm-routing.module.ts` switches only this leaf through
  `reactRoute` id `sm-organization-suspended`; the original Angular component remains the flag-off
  route. The development flag enables the React leaf.
- `shared/use-sm-refresh.react.ts` turns any memoized list of the shared service-bus Observables
  into a reload key and unsubscribes every source on unmount. The existing `CountService` remains
  the shared API-backed service (no duplicate client); its organization/project/service-account
  endpoint tests remain green. Later packages pass the exact buses used by their Angular source.

Tests added (7 React scenarios):

- both bulk dialog tables/results;
- all three New-menu actions and disabled-organization data;
- suspended route content and graphic;
- multi-bus refresh and teardown.

Validation:

| Check                                | Result                                                                                                                                                                                                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused Package a Jest               | Pass: 4 suites, 7 tests                                                                                                                                                                                                                                              |
| Existing `count.service.spec.ts`     | Pass: 1 suite, 4 tests                                                                                                                                                                                                                                               |
| Full bit-web Jest                    | Pass: 121 suites, 1,467 tests                                                                                                                                                                                                                                        |
| ESLint (all Package a files + route) | Pass                                                                                                                                                                                                                                                                 |
| Prettier / `git diff --check`        | Pass                                                                                                                                                                                                                                                                 |
| bit-web TypeScript                   | Package a files compile; repository-wide `tsconfig.json` and `tsconfig.build.json` remain blocked by pre-existing errors outside u26, including `apps/web/src/react/auth/lock.tsx`, billing React files and `pricing-card.tsx`. No error points to a Package a file. |
| `nx test bit-web`                    | Not available: this workspace has no Nx project named `bit-web`; the equivalent bit-web Jest config passed in full.                                                                                                                                                  |

Parity review: **PARITY (source)**. Every original conditional/field and dialog result is present;
organization lookup still uses the active account plus route id; the route URL and parent
`authGuard` are unchanged; RxJS subscriptions clean up; the old Angular components remain for
rollback. No high/medium differences found. Quirks kept: an Add click before organization lookup
finishes can still pass undefined organization values, and invalid bulk-dialog data closes then
throws the original error. Needs manual QA at Unit 26's browser pass: visual spacing/focus of the
two dialogs and menu, plus flag-off/flag-on comparison of the suspended route.

### Package b — shared lists complete (2026-11-12)

Implemented:

- `shared/secrets-list.react.tsx` ports the virtual u11 table, name/project/date sorting, search
  filtering, filtered select-all, selection notifications, normal/trash empty states, read-only
  view behavior, decryption-error rename affordance, project/error badges, UUID/name/value copy
  actions, restore/delete bulk and row actions, and version-history feature-flag gating.
- `shared/projects-list.react.tsx` ports the u11 table and its `showMenus=false` overview mode,
  including project links, decryption-error rename, UUID copy, filtered selection, the original
  selected-write-access bulk-menu visibility rule, row actions and empty/loading states.
- `shared/use-view-events-allowed.react.ts` shares the active-account/route-organization event-log
  permission lookup. Both lists open u15's existing entity-events dialog with the original entity
  payload and preserve the original string-error toast versus logged-error behavior.
- Both components are prop-driven shared leaves. Packages d/e/f/h/j wire them when their owning
  pages move to React; the Angular lists remain live until those page cutovers, preserving rollback.

Tests added (9 React scenarios):

- secret read-only/copy/events/version-history behavior, filtered bulk selection and delete,
  trash restore/permanent delete, empty state/add, and no-selection error;
- project navigation/copy/edit/events/delete, filtered bulk selection, overview mode, and empty
  state/add.

Validation:

| Check                                    | Result                                                                                      |
| ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| Focused Package b Jest                   | Pass: 2 suites, 9 tests                                                                     |
| Full bit-web Jest                        | Pass: 123 suites, 1,476 tests                                                               |
| ESLint (all Package b source/spec files) | Pass                                                                                        |
| Prettier / `git diff --check`            | Pass                                                                                        |
| bit-web TypeScript                       | Package b source and specs compile; no Package b errors in either bit-web TypeScript config |

Parity review: **PARITY (source)**. All Angular inputs/outputs, conditionals, menu permissions,
selection resets, sort/filter behavior, empty states and event-dialog payloads are represented.
The project bulk action intentionally becomes visible when any selected project is writable and
then emits every selected project, matching Angular. The shared lists do not receive their own
route flag because they are children; their owning page packages provide the rollback boundary.
Needs manual QA at Unit 26's browser pass: virtual-list scrolling, menu positioning, badge
truncation/tooltips, checkbox indeterminate visuals and localized medium-date rendering.

### Package c — access-policy selector complete (2026-11-12)

Implemented:

- `access-policy-selector.react.tsx` is the controlled React counterpart of
  `sm-access-policy-selector`. It preserves both immediate-confirm and Add-button modes, localized
  type/name sorting, default icons, permission defaults and custom permission lists, static
  permission display, loading/empty states, touch notifications and disabled behavior.
- Readonly policies stay selected, muted and non-removable, while remaining outside the emitted
  editable value. New user/group selections carry `currentUser` / `currentUserInGroup`, preserving
  the self-access warning inputs used by packages d/e/f.
- `access-policy-selector-logic.ts` ports the organization lookup, current-user read/write check,
  secret warning and removed-policy detection without Angular imports. The existing injectable now
  delegates to that logic, keeping every Angular caller and rollback path unchanged.

Tests added (6 React scenarios):

- empty/loading states; readonly selection and sorted emission; user/group self-access metadata;
  permission changes and blur; Add-button staging; removal; static and disabled presentation.

Validation:

| Check                                              | Result                                                                                                                                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused Package c Jest                             | Pass: 2 suites, 32 tests (6 React + 26 compatibility-service tests)                                                                                                                         |
| Full bit-web Jest                                  | Pass: 124 suites, 1,482 tests                                                                                                                                                               |
| ESLint (all Package c source/spec files)           | Pass                                                                                                                                                                                        |
| Prettier / `git diff --check`                      | Pass                                                                                                                                                                                        |
| bit-web TypeScript (`tsconfig.json`, build config) | No Package c diagnostics. Both repository-wide configs remain blocked by pre-existing errors outside u26, including admin-console specs, auth lock, billing React files and `pricing-card`. |

Parity review: **PARITY (source)**. Both selector modes, row ordering, readonly policy handling,
permission editing, static permission behavior, icon defaults, disabled controls, loading/empty
presentation and service warning branches are represented. As with u22's selector, the controlled
port emits only for user actions rather than re-emitting a normalized value when `items` changes;
later owners already supply known ids, so the submitted policy requests are unchanged. The shared
selector has no route flag of its own; packages d/e/f provide the rollback boundary when they wire
it into their React owners. Needs manual QA at Unit 26's browser pass: multi-select overlay
positioning, Add-button focus/reset behavior and permission select widths in narrow dialogs.

### Package d — secrets complete (2026-11-13)

Implemented:

- `secrets.react.tsx` owns the `sm/:organizationId/secrets` leaf behind `reactRoute` id
  `sm-secrets`, with the Angular `SecretsComponent` retained as the flag-off route. It wires the
  Package b table to search, refresh-bus reloads, copy actions, add/edit/view/delete/version-history
  dialogs, and preserves the `viewEvents` query deep link for live, trashed, inaccessible and
  permanently deleted secrets.
- `secret-dialog.react.tsx` ports add/edit, writable-project selection and inline project creation,
  admin project optionality, field limits/trim requirements, organization-suspended blocking,
  Package c people/machine-account policy selectors, self-access removal confirmation, value-change
  versioning, success toasts and edit-time deletion.
- `secret-delete.react.tsx` and `secret-view-dialog.react.tsx` preserve soft-delete confirmation,
  single/bulk success messages, partial-failure status details and the read-only details view.
- `secret-version.react.tsx` ports the drawer's current and previous values, fixed-length masking,
  reveal/collapse behavior, copy, author/date metadata, write-gated restore confirmation, refresh
  after restore and load/restore error handling. A React Storybook story covers the populated
  drawer. The Angular dialog service/component remain for flag-off and Angular callers.
- `NewMenu` accepts an owner-provided secret action so React routes open the React dialog while
  other Package e/f routes continue opening the Angular rollback dialog. The handoff is explicitly
  tested to prevent both dialogs opening.

Tests added (7 React scenarios, including one coexistence regression in Package a's menu suite):

- soft-delete success and partial-failure bulk status;
- version-history load/masking/copy and confirmed restore/refresh;
- version-history drawer opening and load-error handling;
- React New-menu delegation without an Angular duplicate.

Validation:

| Check                                       | Result                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Focused Package d Jest                      | Pass: 4 suites, 10 tests                                                                                     |
| Full bit-web Jest                           | Pass: 127 suites, 1,489 tests                                                                                |
| ESLint (all Package d source/spec/story)    | Pass                                                                                                         |
| Prettier / Package d TypeScript diagnostics | Pass; no Package d diagnostics. The full config retains the previously recorded unrelated repository errors. |

Parity review: **PARITY (source)**. Route/query behavior, service-bus refresh, permissions,
project creation, access-policy conversion and warnings, dialog close results, partial delete
failures, version masking/copy/restore and disabled-organization behavior are represented. The
original Angular page and dialogs remain available with `sm-secrets` disabled. Needs manual QA at
Unit 26's browser pass: dialog focus/scrolling, policy overlays, long-value layout, drawer stacking,
and flag-off/flag-on comparison of the `viewEvents` deep link.

### Package e — projects complete (2026-11-13)

Implemented:

- `projects.react.tsx` owns the `sm/:organizationId/projects` leaf behind `reactRoute` id
  `sm-projects`, with the Angular page retained when the flag is off. It wires Package b's project
  table to search, service-bus refresh, add/edit/delete dialogs and the `viewEvents` deep link,
  including inaccessible versus permanently deleted admin behavior and read-only bulk filtering.
- `project-dialog.react.tsx` and `project-delete-dialog.react.tsx` preserve add/edit loading,
  name validation, suspended-organization blocking, create navigation, typed single/bulk delete
  confirmation, partial-failure status details and success messages. React Secrets Manager owners
  now delegate the shared Add menu's project action to the React dialog; unmigrated owners retain
  the Angular fallback.
- `project.react.tsx` ports the detail header, VFO1 breadcrumb behavior, count berries,
  write-gated People/Machine Accounts tabs and routed child outlet. The Secrets tab reuses Package
  b's list and Package d's dialogs/version history, including the read-only empty state. People and
  Machine Accounts reuse Package c's selector, preserve conversions, self-access removal warning,
  rollback on cancellation/error and inaccessible-but-selected machine accounts.
- `projects-routing.module.ts` keeps the redirect and `projectAccessGuard` on `secrets`, and uses a
  single `sm-projects` rollback flag for the list, shell and all three child pages.

Tests added (6 React scenarios, plus the existing shared-menu scenarios):

- project create/navigation, edit load/update and suspended-organization rejection;
- typed delete confirmation, successful delete and partial-failure bulk status;
- React project-menu delegation without opening the Angular dialog too.

Validation:

| Check                                  | Result                                                                                                          |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Focused Package e Jest                 | Pass: 3 suites, 10 tests                                                                                        |
| Full bit-web Jest                      | Pass: 129 suites, 1,495 tests                                                                                   |
| ESLint / Prettier / `git diff --check` | Pass on all Package e source, route and spec files                                                              |
| bit-web TypeScript (`tsconfig.json`)   | No Package e diagnostics; the full config retains the previously recorded unrelated repository/spec diagnostics |

Parity review: **PARITY (source)**. The route tree and guard, list/query behavior, project and
count refresh buses, write-access visibility, secret operations, policy conversions, self-access
warning/navigation, delete confirmation and partial-failure flow match the Angular sources. The
Angular pages and dialogs remain declared for `sm-projects` rollback. Needs manual QA at Unit 26's
browser pass: flag-off/flag-on comparison, tab/count layout, policy overlays, typed-delete focus,
read-only project empty state and `viewEvents` deep links.

### Package f — machine accounts complete (2026-11-13)

Implemented:

- `service-accounts.react.tsx` owns the machine-account list behind `reactRoute` id
  `sm-service-accounts`. It preserves search/selection, sorting, decryption-error rename, secret
  counts, event permissions and `viewEvents` deep links for live, inaccessible and deleted rows.
- React add/edit and typed-delete dialogs preserve suspended-organization blocking, create
  navigation, refresh-bus writes, success messages and partial-failure status. `NewMenu` delegates
  machine-account creation to React on migrated owners and keeps the Angular fallback elsewhere.
- `service-account.react.tsx` ports the detail shell, VFO1 breadcrumb, count berries,
  organization-gated Events tab and all children. People and Projects reuse Package c's selector,
  including self-access warnings, token-availability warning, read-only projects and error rollback.
- `access.react.tsx` ports status/expiration sorting, bulk revoke with u16 user verification,
  never/preset/custom expiration and the one-time copy-and-close client-secret dialog. The React
  events tab reuses u15 event parsing/rendering and preserves date validation, paging and CSV export.
- Routing retains `serviceAccountAccessGuard`, the redirect and every Angular component as the
  flag-off tree. Config preserves environment/ID copy actions and the linkable project list.

Tests added/retained (41 focused scenarios): React create/update/suspended and delete/failure
flows; token status and expiration sorting; Add-menu coexistence; existing shell entitlement and
access-list specs.

Validation:

| Check                                  | Result                                                              |
| -------------------------------------- | ------------------------------------------------------------------- |
| Focused Package f Jest                 | Pass: 6 suites, 41 tests                                            |
| Full bit-web Jest                      | Pass: 132 suites, 1,508 tests                                       |
| ESLint / Prettier / `git diff --check` | Pass on Package f source, specs, route and shared menu              |
| bit-web TypeScript (`tsconfig.json`)   | No Package f diagnostics; unrelated pre-existing diagnostics remain |

Parity review: **PARITY (source)**. The route/guard tree, list/deep-link behavior, dialog
contracts, refresh buses, tab entitlement/counts, policy warnings, token creation/one-time secret,
verification-gated revoke, event pagination/export and config behavior are represented. Needs
manual QA at Unit 26's browser pass: flag comparison, menus, custom-date timezone handling,
one-time-secret focus, policy overlays and event CSV download.

### Package g — settings import/export complete (2026-11-13)

Implemented:

- `sm-import.react.tsx` ports JSON file upload and pasted-content import, preserving file priority,
  trimmed pasted input, file-read fallback/error logging, empty-input toast, successful form reset
  and API error-message behavior.
- `sm-import-error-dialog.react.tsx` preserves the large validation-error dialog, including the
  source id/type/key label, raw server error message and primary close action.
- `sm-export.react.tsx` loads the active organization name, keeps the sole JSON format disabled,
  reuses u16's user-verification prompt, exports only after confirmation, downloads through the
  existing porting/file-download services and displays the success toast.
- `settings-routing.module.ts` keeps `organizationPermissionsGuard(org => org.isAdmin)` and route
  titles on both leaves. React and Angular are switched together by `reactRoute` id `sm-settings`,
  with both Angular components and their dialog retained for flag-off rollback. The development
  flag enables the React leaves.

Tests added (6 React scenarios): empty and successful pasted import, file-over-paste precedence,
structured import failures, verified export/download, cancelled verification and import-error
dialog rendering/close.

Validation:

| Check                                  | Result                                                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Focused Package g settings Jest        | Pass: 2 suites, 14 tests (6 React + 8 existing API-service tests)                                     |
| Full bit-web Jest                      | Pass: 133 suites, 1,514 tests                                                                         |
| ESLint / Prettier / `git diff --check` | Pass on Package g source, spec, route and development flag                                            |
| bit-web TypeScript (`tsconfig.json`)   | No Package g diagnostics; the full config retains the previously recorded unrelated repository errors |

Parity review: **PARITY (source)**. File-versus-paste precedence, read failures, toast/error
branches, line-error table content, form clearing, organization copy, disabled format, verification
payload, generated filename, MIME type, route metadata and admin guards match the Angular sources.
The original Angular pages/dialog remain available with `sm-settings` disabled. Needs manual QA at
Unit 26's browser pass: file picker reset/same-file reselection, long import-error rows, verification
focus return, downloaded JSON contents and flag-off/flag-on comparison.

### Package h — trash complete (2026-11-13)

Implemented:

- `trash.react.tsx` owns the `sm/:organizationId/trash` leaf behind `reactRoute` id `sm-trash`,
  with the Angular page retained when the flag is off. It preserves the warning callout, shared Add
  menu, service-bus refresh, stale-request protection and UUID copy behavior.
- The page reuses Package b's `SecretsList` in trash mode, preserving loading/empty states,
  selection, restore/permanent-delete row and bulk actions, event-log permissions and table sorting.
- `secret-hard-delete.react.tsx` and `secret-restore.react.tsx` preserve the single/bulk titles,
  prompts and button labels, the existing service calls, returned secret-id arrays, close-before-toast
  ordering and single/bulk success messages. Both dialogs retain centered positioning.
- The development route flag enables the React leaf while the original Angular page and dialogs
  remain declared as the rollback path.

Tests added (3 React scenarios): route loading plus restore/permanent-delete wiring, multi-secret
permanent deletion, and single-secret restoration.

Validation:

| Check                                  | Result                                                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Focused Package h Jest                 | Pass: 1 suite, 3 tests                                                                                |
| Full bit-web Jest                      | Pass: 134 suites, 1,517 tests                                                                         |
| ESLint / Prettier / `git diff --check` | Pass on all Package h source, spec, route, config and migration-record changes                        |
| bit-web TypeScript (`tsconfig.json`)   | No Package h diagnostics; the full config retains the previously recorded unrelated repository errors |

Parity review: **PARITY (source)**. Route ownership, refresh timing, warning and empty states,
shared-list payloads, UUID copy, centered dialogs, service calls, close results, toast selection and
operation ordering match the Angular sources. There were no original trash specs to port; the three
React characterization scenarios cover the owner and both mutations. Needs manual QA at Unit 26's
browser pass: flag-off/flag-on visual comparison, virtual-list scrolling, menu positioning, dialog
focus return and both single/bulk confirmation copy variants.

### Package i — integrations complete (2026-11-13)

Implemented:

- `integrations.react.tsx` owns the nested `sm/:organizationId/integrations` shell behind
  `reactRoute` id `sm-integrations`. It preserves the shared Add menu, Integrations/SDK tabs,
  exact hash links, translated title and routed child outlet.
- `sm-integrations-tab.react.tsx` ports the route-data-driven tab with the same description,
  integration-type filtering, tooltip key and accessible-label key. It reuses u25's React
  `IntegrationGrid`/cards and reads the same injected `IntegrationStateService` instance as the
  Angular route.
- `integrations-data.ts` is the framework-neutral catalog used by both the React shell and Angular
  rollback component, keeping all 14 names, links, light/dark images, types and badge-expiration
  values in one source of truth.
- `integrations-routing.module.ts` retains the empty-path redirect and every Angular component as
  the flag-off tree. The shell and both child tabs switch together under `sm-integrations`, which
  is enabled in development.

Tests ported (9 React scenarios plus 4 routing scenarios): page shell/state initialization/tabs,
catalog field and URL validation, Integration/SDK filtering, tooltip/aria-key forwarding, default
redirect, flag-on parent shell and both flag-on child routes.

Validation:

| Check                                  | Result                                                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Focused Package i Jest                 | Pass: 5 suites, 22 tests (9 React, 9 retained Angular, 4 routing)                                          |
| Full bit-web Jest                      | Pass: 136 suites, 1,527 tests                                                                              |
| ESLint / Prettier / `git diff --check` | Pass on all Package i source, specs, route, catalog and development flag                                   |
| bit-web TypeScript (`tsconfig.json`)   | No Package i diagnostics; the full config retains the previously recorded unrelated repository diagnostics |

Parity review: **PARITY (source)**. The nested URLs/redirect, route metadata, header/add-menu
composition, pre-outlet state initialization, catalog values/order, type filtering, descriptions,
tooltips, accessible labels and shared card behavior match the Angular sources. The shared React
grid/card was already source-reviewed in u25; Package i changes none of its behavior. The Angular
page and tab remain available when `sm-integrations` is disabled. No behavior differences were
introduced. Quirk: a React shell rerender reapplies the same catalog reference to the Angular
signal, unlike the one-shot Angular constructor; signal equality makes the repeated write a no-op.
Needs manual QA at Unit 26's browser pass: flag-off/flag-on visual comparison, tab active styling,
responsive grid columns, dark-theme SDK images and external-link focus behavior.

### Package j — overview complete (2026-11-13)

Implemented:

- `overview/overview.react.tsx` owns the `sm/:organizationId` empty-path leaf behind `reactRoute`
  id `sm-overview` (enabled in development); `OverviewComponent` stays as the flag-off rollback.
  It keeps the free-trial banner (u21 React `OrganizationFreeTrialWarning`, payment navigation
  with `launchPaymentModalAutomatically` state through the Angular `Router`), header and Add menu,
  onboarding checklist, Projects/Secrets sections with "showing N of total" + View all links, and
  the spinner.
- Refresh parity: projects re-fetch on `project$`; secrets and counts on `secret$`/`project$`;
  machine accounts on `serviceAccount$`. Each result is tagged with its organization id so a
  stale result is never combined with a new `:organizationId` (Angular's `switchMap` restart).
- `saveCompletedTasks` writes `SMOnboardingTasksService` on every view, as Angular does;
  onboarding visibility and `loading=false` are decided from the first view per organization.
- `overview/section.react.tsx` ports `sm-section` (collapsible, random `aria-controls` id).
- `apps/web/src/react/vault/onboarding.tsx` ports `app-onboarding` / `app-onboarding-task`
  (counts task children, opens only when ≤1 task is complete, decided once on mount). u30 can
  reuse it for the vault onboarding.
- Dialogs use the React ports from packages d–f. The list's New/Edit secret and header
  New > Secret match Angular's `closeAll` behavior (list: yes; header menu and onboarding: no).
  Project delete opens `ProjectDeleteDialog` directly (no bulk read-only confirmation), as the
  Angular overview does.

Shared fix: `libs/react-components` `Accordion` called `group.open()` with no `AccordionGroup`
when rendered open standalone and crashed; it now checks `group` first. The u10 accordion suites
still pass.

Tests: 4 ported onboarding scenarios (`onboarding.component.spec.ts` open-state rule) and 3 new
overview scenarios (new-org onboarding + stored flags + import link + machine-account dialog
payload; 10-newest lists with onboarding hidden; bus re-fetch and dismiss). Dropped: none
(no overview spec existed).

Validation:

| Check                                | Result                                               |
| ------------------------------------ | ---------------------------------------------------- |
| Focused Jest (overview + onboarding) | Pass: 2 suites, 7 tests                              |
| Full bit-web Jest                    | Pass: 137 suites, 1,530 tests                        |
| libs/react-components Jest           | Pass: 360 tests                                      |
| apps/web React Jest                  | Pass: 1,494 tests                                    |
| ESLint / Prettier                    | Pass on all package j files and the accordion change |
| bit-web TypeScript                   | No package j diagnostics                             |

Parity review: first pass **GAPS FOUND**; all fixed: (1) stale lists from a previous organization
could write its onboarding flags to the new one (now organization-tagged); (2) the spinner could
stick if the organization arrived after the first view (now only later emissions re-show it);
(3) header New > Secret called `closeAll` (now does not). Confirmed: `onRestoreSecrets` is inert
outside trash mode; `openSecretVersionHistory` is the package d port of
`SecretVersionDialogService.openVersionHistory`.

Quirks kept:

- A later organization emission (e.g. after a sync) sets `loading=true` and nothing clears it
  until the organization id changes, so the spinner can stick, as in Angular.
- `getRecentItems` sorts the fetched arrays in place, so the "all" arrays share that order.
- Angular passes `baseRoute="secrets"` to `sm-secrets-list`, which has no such input; dropped.
- Angular calls `saveCompletedTasks` twice per view (two `view$` subscriptions); React calls it
  once. The stored value is identical.

Not covered by tests: changing `:organizationId` while the page stays mounted (the test helper
has fixed params); covered by source review only.

Needs manual QA at Unit 26's browser pass: accordion and badge look vs `bit-accordion`, task row
`-tw-mx-4`/`first:tw-pt-0` styling on the div host, spinner layout, section toggle, free-trial
banner link.

### Package k — layout and nav deferred to u31 (2026-11-13)

Outcome: **no code change. `LayoutComponent` and `NavigationComponent` stay Angular** and move with
u31's React layouts. This is the exit the package description allows. The reasons come from the sources:

1. **`sm-layout` hosts router outlets.** Its template is `<app-layout>` with a named `sidebar`
   `<router-outlet>` plus the primary outlet. `reactRoute` only replaces a routed leaf. Named
   outlets and the layout chrome belong to u31 (plan risk "Named outlets and the OSS/bit route
   ordering"). Its only logic, removing `layout_frontend` from `body` on init, moves to the u31
   React layout.
2. **The side nav state lives in the Angular layout.** `sm-navigation` renders `<app-side-nav>`
   inside the Angular `bit-layout`. That layout reads `SideNavService` for `isOverlay()` (backdrop and
   click-to-close), push mode and `version()`. The u10 React `SideNav` keeps its state in its own
   `SideNavProvider`. If the React nav is mounted in the `sidebar` outlet, collapse, overlay,
   resize and width persistence fall out of sync with the Angular layout and header toggle. Bridging
   `SideNavService` into the React provider would be a temporary two-way sync that u31 then
   deletes.
3. **There's no React org switcher.** `<org-switcher [filter] [hideNewButton]>`
   (`apps/web/src/app/layouts/org-switcher`, 310 lines with its spec) is shared by the organization,
   provider and SM layouts. Porting it belongs with those layouts in u31, not in one SM package.

Handoff to u31 (the SM nav must keep):

- `bit-nav-logo` with `SecretsManagerLogo`, route `.` and the `secretsManager` label.
- The org switcher with filter `org.canAccessSecretsManager` and `hideNewButton`.
- Projects, Secrets and Machine accounts items with end-slot counts. The counts show only while
  `org.enabled` is true.
- Integrations always. Trash and the Settings group (Import/Export, group route `settings/import`)
  only when `org.isAdmin` is true. All routes are relative to the `sm/:organizationId` parent.
- Counts refetch logic: `org$` comes from route params → active user → `getOrganizationById`, with
  `distinctUntilChanged` on `id`. It is combined with `project$`, `secret$`, `serviceAccount$` and
  `imports$` (each `startWith(null)`), then filtered on `org?.enabled` and passed through
  `switchMap(countService.getOrganizationCounts)`.
- Quirk to keep: the counts aren't cleared when the organization becomes disabled or changes.
  The old values stay in `organizationCounts`, but the `isOrgEnabled$` gate hides them.
- Quirk to keep: `isAdmin$`/`isOrgEnabled$` are two separate subscriptions to `org$` through `async`.
  The values are the same, so a single React subscription is fine.

Tests: none were added or dropped. There is no `navigation.component.spec.ts` or
`layout.component.spec.ts`. The Angular components are unchanged, so the earlier bit-web Jest
result (137 suites, 1,530 tests) still stands.

Parity review: not applicable, because nothing was ported. The Package a–j React leaves already
render inside this Angular layout and nav, so the Unit 26 browser pass covers them.

## Final validation (2026-11-13)

| Check                                                                        | Result                                                                                                                                               |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full bit-web Jest                                                            | Pass: 1,530 tests, 0 failed                                                                                                                          |
| Jest for the files touched by the build fixes                                | Pass: apps/web lock + billing 250, libs/react-components table 41, SM selector/bulk/import 57                                                        |
| ESLint / Prettier                                                            | Clean on every file changed in this pass                                                                                                             |
| `npm run build:bit:dev` (first run)                                          | **Failed with 17 TS errors**: 6 in u26 files and 11 already-known errors in u20/u21 files (also reported in u25's final validation). All fixed below |
| `nx build web -c commercial-dev`, flag on                                    | Pass, 0 errors, 10 existing warnings                                                                                                                 |
| u03 logged-out smoke `-g u26`, flag on (React)                               | **9 passed**, 9 logged-in skipped                                                                                                                    |
| Same build with the 8 u26 ids removed from `reactRoutes` (flag off, Angular) | Build passes; smoke **9 passed**, 9 skipped. This is the rollback test                                                                               |
| `development.json` restored                                                  | Identical to the backup (`cmp`); `dist` rebuilt with flags on                                                                                        |

Build-error fixes, all type-only (no runtime change unless noted):

- u26: `sm-import-error-dialog.react.tsx`, `bulk-dialogs.react.tsx`: handlers annotated `(): void`
  (TS7011, the same fix as u25).
- u26: `access-policy-selector.react.tsx`: the loading state rendered `<Spinner size="large">`. That
  size isn't a valid `SpinnerSize`, and Angular renders `<i class="bwi bwi-spinner bwi-spin bwi-3x">`
  here, not `bit-spinner`. The React side now renders the same icon. **This is a parity fix**: the visible spinner changes to Angular's.
- Shared `libs/react-components` `TableCell` is now typed `TdHTMLAttributes` instead of `HTMLAttributes`, so
  `colSpan` type-checks. It was already forwarded to the `<td>` at runtime.
- Outside u26, done to unblock the build: in u20 `lock.tsx`, `useRef(undefined)`, the
  `"verbatim" as "text"` cast the other auth pages use, and `(): void` handlers. In u21 billing,
  `useRef(undefined)`, typed `ChangeEvent` handlers, the full `ControlState` literal (`dirty: false`,
  `requiredTrue: false`; the error still shows because `touched` is true), and `pricing-card`'s
  `BitwardenIcon` imported type-only from `@bitwarden/components`, as `subscription-cards.tsx` does.
- The build also hit webpack's stale filesystem-cache `sourceFilename` collision (u15 package 8,
  u25). The cache was moved aside to `node_modules/.cache/webpack.u26-stale` and rebuilt. Delete
  that folder once satisfied. Setting `NODE_ENV=production` does not help, because the nx
  `commercial-dev` config sets `NODE_ENV=development` itself.

Parity: every package a–j passed its `angular-parity-reviewer` pass (recorded above). Package k
ported nothing. Rollback: the 8 ids `sm-integrations`, `sm-organization-suspended`, `sm-overview`,
`sm-projects`, `sm-secrets`, `sm-service-accounts`, `sm-settings` and `sm-trash` are each
independent. Turning all of them off was tested above.

### Needs manual QA (why the unit is `needs-qa`, not `done`)

Logged-in browser QA could not run. There's no Bitwarden server here, and the repo's
Vaultwarden smoke setup has no Secrets Manager API, so every `#/sm` page needs a real or self-hosted
Bitwarden server with an SM-enabled organization. Compare flag off and flag on for:

- a: bulk confirmation/status dialogs, Add menu spacing/focus, the suspended route.
- b: virtual-list scrolling, row menus, badge truncation/tooltips, indeterminate checkbox, localized medium dates.
- c: multi-select overlay position, Add-button focus/reset, permission select widths in narrow dialogs.
- d: secret dialog focus/scroll, policy overlays, long values, drawer stacking, the `viewEvents` deep link.
- e: tab/count layout, typed-delete focus, the read-only project empty state, `viewEvents` deep links.
- f: menus, custom-date timezone handling, one-time client-secret focus, event CSV download.
- g: same-file reselection in the file picker, long import-error rows, verification focus return, exported JSON.
- h: single and bulk restore/delete copy, dialog focus return.
- i: tab active styling, responsive grid, dark-theme SDK images, external-link focus.
- j: accordion/badge look, task-row spacing, spinner, section toggle, the free-trial banner link.
- This pass: the access-policy selector's loading spinner now matches Angular's `bwi-3x` icon.

When the pass is green, set u26 to `done` in `state.json`.

## Browser QA (2026-11-13): passed

Harness: `.debug/u26-qa` (gitignored). The React build has all `reactRoutes`; the Angular baseline is the
same minus the 8 u26 ids. Both are served by Vaultwarden from the u24 seed. `scripts/sm-stub.mjs` provides an
in-memory SM API (Vaultwarden has none; the client encrypts, the stub stores ciphertext). Suites: qa1
(overview, Add menu, project/secret dialogs and lists, edit, view, versions), qa2 (machine accounts,
tokens, tabs, project detail), qa3 (trash restore/permanent delete, export, import bad/good JSON,
integrations), qa3s (disabled org → organization-suspended), qa3m (member: no Trash/Settings, settings
guard).

Fixed from QA:

- SM dialogs: name input autofocus lost behind `Dialog loading` → `shared/autofocus-input.react.tsx`.
- Shared `libs/react-components` overlay: re-attaching the same host blurred the focused item, so React
  menus opened with focus on `<body>` (u24 menus too) → focus restored on re-attach (`overlay.spec.tsx`).
- Dates: `Intl` → Angular `formatDate(..., "medium")` via `shared/medium-date.ts` (U+202F before AM/PM).
- Tab counts: shared `TabLink` `end` slot; SM shells show muted counts, including 0.
- Shared `Header` `secondary` slot (non-VFO1 markup) for "Edit project" / "Create access token".
- Token expiry: native `<select>` with required marker; custom date `required` (dev `min` omitted like Angular dev).
- Access-token create: the POST omitted `expireAt`; Angular sends `expireAt: null` for "never". Now sent.
- Access-policy selector (add-button mode): the Add button was passed as a raw `slot="inline-end"`
  child, so it fell under the field and covered the hint. Now passed through `FormField` `inlineEnd`.
- Secret delete, restore and permanent-delete confirmations used the full `Dialog` (extra header ×,
  focus on the title). Now `SimpleDialog` like Angular's `bit-simple-dialog` (warning icon, focus on the
  primary button).
- Export: File format was the custom `Select` without the required marker. Now a disabled native
  `<select>` in a `required` field, like Angular's `<select bitInput>` with `Validators.required`.

Remaining diffs are accepted (not parity defects): form-control `name` attributes; generated ids,
timestamps and trailing whitespace; the native select value format (`0: never` from Angular's `[ngValue]`);
the `-- Type to filter --` placeholder (rendered visibly in both builds, but as an `<input placeholder>` in
React, so it's not in innerText); identical `SecretsManagerImportError` for the bad-JSON case.

Quirks recorded, not reproduced or fixed:

- Angular project and machine-account Add dialogs leave focus on the Add button; React focuses the name
  input. Owner can overrule.
- After the one-time access-token dialog closes, focus goes to `<body>` in both builds (kept).
- "Attempted to synchronously unmount a root while React was already rendering" on navigate-from-dialog:
  u02 bridge issue (also u17), to be resolved at u31.
- Multi-select clear button: React "Clear all" label and icon vs Angular "×" (u07 shared component).
- Machine-account Projects tab content starts about 20px lower in React than Angular. Cosmetic; check in u31
  when the Angular layout host goes away.

### Final validation after QA fixes

| Check                                                           | Result                               |
| --------------------------------------------------------------- | ------------------------------------ |
| Full bit-web Jest (raw)                                         | Pass: 137 suites, 1,530 tests        |
| react-components dialog + form-field Jest                       | Pass: 41 tests                       |
| SM Jest after fixes                                             | Pass: 37 suites, 216 tests           |
| ESLint / Prettier on changed files                              | Clean                                |
| u03 logged-out smoke `-g u26` against the React build (flag on) | 9 passed, 9 logged-in skipped        |
| Same against the Angular baseline (8 u26 ids off): rollback     | 9 passed, 9 logged-in skipped        |
| `nx build web -c commercial-dev`                                | Pass, 0 errors, 10 existing warnings |
