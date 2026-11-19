# Migration decisions

## 2026-11-05 — u22 package e: one two-factor template for personal and organization pages

Decision: the organization two-step login page (`OrganizationTwoFactorSetupPage`) lives next to the personal `TwoFactorSetupPage` in `react/settings/two-factor.tsx` and shares its provider list and loading hooks. `TwoFactorDuoDialog` handles organization Duo through `data.organizationId` instead of a second dialog. The route waits for package g's cutover, like groups.

Why:

- Angular's organization component extends the personal one and reuses its template; sharing the list keeps the two from drifting.
- The Angular Duo component already switches endpoints on `organizationId`, so one React dialog mirrors it.

Rejected: porting Angular's re-run of `ngOnInit` on each `organizations$` emission, which duplicates the provider row after a sync.

## 2026-11-05 — u22 package d: controlled React access selector; groups route waits for package g

Decision: `AccessSelector` is a controlled component (`value`/`onChange`/`onBlur`) in `apps/web/src/react/admin-console/access-selector`, deriving its rows from `value` + `items` instead of porting `FormSelectionList`. It emits only on user actions. One `GroupAddEditDialog` replaces both Angular group dialogs, and its data logic is a framework-neutral port of `GroupAddEditService`. The `groups` route stays Angular until package g's cutover, as planned.

Why:

- u23 (member dialog) and u24 (collection dialog) use the same selector with react-hook-form, so a controlled field is the natural contract; `FormSelectionList` exists only to keep an Angular `FormArray` in sync.
- Angular's extra emission when `items` changes only normalizes order and drops unknown ids. The group dialog never holds unknown ids and has no dirty guard, so the request is unchanged.
- The two Angular dialogs differ only in title, external ID and delete; one component keeps them from drifting.

Rejected: hosting the Angular `GroupAddEditService` through the injector. It builds Angular `FormGroup`s and is provided per component.

## 2026-11-05 — u22 package b: React policy editors keyed by Angular component, via `REACT_POLICY_EDITORS`

Decision: a React policy editor replaces the Angular _editor component_, not the definition. Editors live in a map keyed by the `BasePolicyEditComponent` subclass they port; the registry gives a definition its React editor only when the definition opens the dialog that editor ports. bit-web contributes editors through a new `REACT_POLICY_EDITORS` token that it provides in `app.module` next to its `POLICY_EDIT_REGISTER` override; the OSS build provides nothing and the page falls back to `ossReactPolicyEditors`.

Why:

- The definitions already hold every list and drawer string, callout, `display$` and `enabled()`, and bit-web overrides the register by value. Keeping them as the single source avoids a second list to keep in sync.
- Keying by component makes one `SimpleTogglePolicyComponent` entry cover nine policies, three of them bit-web's, without OSS code naming licensed policies.
- `Activate autofill` is licensed code, so its React editor must live in bit-web. The token is the same pattern bit-web already uses for the register.

Rejected:

- Keying by `PolicyType`: OSS would carry the licensed policies' editors.
- A `reactEditor` field on `BasePolicyEditDefinition`: Angular definition files would import React components until u32.

## 2026-11-04 — u18 package c: accept-emergency rollback is imported eagerly

Decision: `accept-emergency` registers through `reactRoute()` with an eagerly imported `AcceptEmergencyComponent` as its rollback, and gets `EmergencyAccessModule` through `reactProviders`.

Why: `reactRoute()` has no `loadComponent` option. The eager import adds about 140 lines to the main bundle, which is cheaper than adding a lazy-loading mode to the bridge that u32 deletes anyway. This was the recommended answer to u18 open question 4.

## 2026-11-02 — u15 closes; route-host component providers, page-scroll VirtualTable, crumb typography

Decision: Unit 15 is done. Four shared changes came out of package 8's browser QA:

- **React bridge:** `reactRoute()` gets `reactComponentProviders`. The route host creates them with `Injector.create` under its own node injector, the React counterpart of an Angular component's `providers`.
- **`VirtualTable` (u11):**
  - A `scrollLayout` mode windows rows against the layout's `.cdk-virtual-scrollable`, matching `bit-table-scroll` inside `bitScrollLayout`.
  - Rows no longer get a forced `rowSize` height.
- **`Breadcrumbs` (u10):** applies `bitTypography` h3/h6 to crumbs as Angular does.
- **Table cells:** a `TableHeaderCell` / `tableCellClasses` for `th[bitCell]`.

Why:

- Route-level providers can't see the page's `ActivatedRoute`. `RoutedVaultFilterService` then never yields an `organizationId`, so opening an item from an org report hung with no error. Angular avoids this by providing these services on the component.
- The capped inner scroll box gave long reports a nested scrollbar Angular doesn't have.
- The crumb and header-cell differences were visible on every report.

Only the u15 reports use `VirtualTable`. The crumb change affects every React page with breadcrumbs, and all `libs/react-components` (346), importer (1,869) and web React suites still pass.

Kept as parity quirks (not fixed):

- The found-callouts pass `vaultMsg` untranslated.
- The weak and exposed reports drop `subTitle`/`hasAttachments`, because Angular spreads `CipherView` into plain objects.

## 2026-11-02 — u14 closes; shared React Dialog and Select fixed during importer QA

Why: package 8's side-by-side browser QA (React build vs Angular baseline on Vaultwarden, `ImportUpgrade` off and on) found two differences in shared components that every React page uses. The React `Dialog` (u09) dropped Angular's base header/footer padding, which wins by stylesheet order, and its title used `tw-font-semibold` instead of the h3 weight. The React `Select` (u07) put the shown value in the search input's `aria-label`, hiding the form-field label from screen readers, while Angular puts it on the host. The React `Dialog` also focused its first focusable element (then the trap's first tabbable), where Angular's autofocus fallback focuses the dialog header. All three were fixed in `libs/react-components` rather than worked around in the importer, so dialogs and selects in u09–u13 now match Angular too. All React suites still pass (2,389 tests).

Also: the legacy importer's section headings render at 24px in Angular because `bitTypography` isn't active there (no TypographyModule); React copies that quirk. The VFO1 destination labels, previously listed as not ported, are now ported.

Accepted: the 2px page-title offset from the shared `WebHeader` (u13); direct vendor flows remain verified by RTL specs only until Desktop/Browser host React.

Rejected: marking u14 `needs-qa` for the Desktop/Browser-only direct flows. Every web-reachable path was compared in a browser, and those flows can't run on web under either framework.

## 2026-11-01 — u14 packages 1–4 use flat React import routes and retain bridged result dialogs

Why: the Angular upgraded importer is a nested shell (`import` + `:importType`), while `reactRoute()` deliberately owns one leaf route and does not accept children. With the `import` migration flag enabled, React therefore registers two flat routes with the same URLs; with it disabled, the original nested Angular route remains unchanged. The legacy personal and organization routes use the same rollback flag and retain their `ImportUpgrade` and permission guards.

The source picker, upgraded controls, and generic legacy form now live in `libs/importer/src/react`. Existing parser, encryption, SDK, submission, sync, policy, and metadata services remain shared through the live Angular injector. Until u14 package 5 ports the result and credential dialogs, React opens the existing Angular importer dialogs through the coexistence bridge, as u13 did for remaining Angular content.

## 2026-10-28 — u13 remains in progress after source-parity review

Why: route wiring and the full Generator slice, Sends list, public Send access, and export behavior are implemented, and focused/full automated checks pass. Generator settings and their policy constraints have now been ported. The remaining high-severity gaps are that Send add/edit still uses Angular drawers, anonymous item Sends do not yet have the full cipher viewer, and behavior-test parity outside the Generator settings remains incomplete. These are implementation gaps, not merely browser-QA gaps, so u13 stays `in-progress` and is not counted among the implemented-complete units.

## 2026-10-27 — u13 proceeds with u11/u12 browser QA outstanding

Why: the user explicitly directed the migration to continue with the thirteenth unit after reviewing progress. Units 11 and 12 have passing automated tests, lint, builds, and source-parity reviews, but remain `needs-qa` because the managed workspace rejects local HTTP listeners. Unit 13 may build on unit 11's validated code while those browser/visual checks remain recorded; this does not reclassify either earlier unit as `done`.

## 2026-10-23 — Scope: web vault first

Why: the web vault (`apps/web` + `bitwarden_license/bit-web`) is the largest Angular UI and exercises every shared lib. The browser popup (102 routes, router/view cache) and the desktop renderer (74 routes) get their own plan later and reuse `libs/react-core` and `libs/react-components`.
Out of scope: `apps/cli` (no Angular). Also out of scope: the browser background, content scripts and Lit autofill UI; the desktop main process, preload and `desktop_native`. None of them are Angular.

## 2026-10-23 — Purpose: showcase / POC

Why: this fork exists to demonstrate the angular-to-react plugin on a large real codebase. No production users depend on it. Upstream is frozen at `dd4d858`, and there is no concurrent feature work.

## 2026-10-23 — Strategy: vertical-slice (primary), branch-by-abstraction (secondary)

Why:

- web uses hash routing (`useHash: true` in `apps/web/src/app/oss-routing.module.ts`). A reverse proxy never sees `#/...`, so it can't split URLs between two apps.
- web keeps the decrypted user key in memory (`SECURE_STORAGE` is `MemoryStorageService` in `apps/web/src/app/core/core.module.ts`). A full page load between two apps would lock the vault on every hop.
- So React pages mount inside Angular route hosts (`ReactRouteHost`), and the Angular router owns the URL until u31.
- React resolves services through a `ServiceLocator`. Until u31 it is backed by the live Angular `Injector`, so there is one service graph, one session and one copy of the in-memory keys. After u31 it is backed by a plain container.
- Rollback: a per-route `reactRoutes` dev flag.

Rejected:

- Strangler Fig (two apps behind a proxy), for the two reasons above.
- Full rewrite + cutover. About 400 components and 230 routes; nothing could be shown or checked for parity until the end.

## 2026-10-23 — Target stack

Decisions:

- React 19, React Router v7 (hash router, data mode), react-hook-form, Radix primitives + `@floating-ui/react`, react-select, `@tanstack/react-virtual`.
- Jest + RTL, Storybook react-vite.
- Vite for `apps/web-react` (the end-state app).

Why:

- libs/common services already cache through the state providers and ApiService, so there is no TanStack Query and no Redux. RxJS stays, bridged with `useObservable` (`useSyncExternalStore`).
- Jest is the repo's existing runner.

Temporary pieces:

- The Angular↔React bridge (`ReactRouteHost`, `AngularInjectorLocator`, the dialog bridge, the navigation adapter) is deleted in u32.

## 2026-10-23 — u01: React 19.3.0 replaces the React 18.3.1 override

Why: the `overrides` pin existed only for Storybook's transitive React. Every Storybook addon that needs React (addon-designs, figspec, mdx-js, icons) accepts ^19, and `libs/storybook` tests still pass.

## 2026-10-23 — u01: `.tsx` is a resolvable extension in the web webpack config

Why: the coexistence strategy compiles React libs through the existing `@ngtools/webpack` rule. `resolve.extensions` was `[".ts", ".js"]`, so TSX imports failed to resolve.

## 2026-10-23 — u02: `reactRoute` takes an options object

Why: route hosts need the rest of a `Route` (guards, `data`, `title`, `canMatch`) next to the React page and its Angular fallback. Positional arguments would drop those. With no `angular` fallback and the flag off, it registers no route, which allows React-only dev routes.

## 2026-10-23 — u02: `useQueryParams` instead of `useSearchParams`

Why: pages port from Angular's `queryParams`, a plain record. Keeping that shape means no call-site changes in feature units. In u31 the adapter wraps React Router's `useSearchParams`.

## 2026-10-23 — u02: React pages resolve services from the route's injector

Why: Angular routes can declare `providers`. Resolving from the host's injector, not the root, means route-scoped services are the same instances the Angular page would get.

## 2026-10-23 — u03: Smoke baseline is logged-out only, against a stubbed server

Why: there is no Bitwarden server or test account (Docker isn't running, `.debug/credentials.txt` is empty), and you chose anonymous routes only for now. The logged-in suite is written and activates with `SMOKE_BASE_URL` and test credentials. u03 stays `needs-qa` until it has run.
Rejected for now: Vaultwarden in Docker (cheap, but no SM, providers or billing), official self-host (needs install id, key and license), and an external account.

## 2026-10-23 — u03: The suite lives in `apps/web/smoke`, not `e2e/`

Why: `e2e/README.md` reserves that package for the key-management team. The smoke suite also needs no credentials and runs against built output, so the flag-off and flag-on builds can be compared.

## 2026-10-23 — u03: Guarded routes are checked by their saved deep link

Why: logged out, a guarded route and a missing route both end on `#/login`. Only the route behind `deepLinkGuard` saves `global_router_deepLinkRedirectUrl`. The negative control (running the suite on the OSS build) failed exactly the 30 bit-web routes.

## 2026-10-23 — u04: React CL components render the Angular host tags

Why: CL and app styles select on host elements (`has-[+_bit-card]`, `[bit-layout_&]`, `[&_bit-svg]`, `bit-compact:`). Rendering the same `bit-*` tags with their host classes keeps every selector working in both frameworks while they coexist. Slots (`[slot=x]`) become named props. Attribute selectors (`bitbadge`, `bittypography`, `bit-item-content`) are rendered as attributes.
Rejected: plain `div` wrappers. Every selector that names a host tag would have to be rewritten, which is a design change.

## 2026-10-23 — u04: Callout and banner move to u05; the badge tooltip moves to u08

Why: callout and banner render a `bitIconButton` dismiss button (u05), and the badge hosts `TooltipDirective` (u08). Porting them early would mean stubbing those pieces, and the stubs would differ from the real ones.

## 2026-10-23 — u04 left as needs-qa; later CL units may build on it

Why: everything except the visual side-by-side passed (tests, types, lint, parity review, browser render). The React Storybook configuration and Chromatic comparison come next, before u12, when the first React page ships. u05 can build on u04's code in the meantime.

## 2026-10-23 — u04: Local screenshot diff replaces Chromatic for CL parity

Why: Chromatic needs a project token and an upload. A local pixelmatch diff of the two static Storybooks pairs stories by id and needs neither. It runs offline and checks the same thing: the Angular story and the React story render identically, in light and dark, plus scripted hover, focus and breakpoint states.

How:

- **Stand-ins.** CL pieces a story uses that aren't ported yet are rebuilt from the Angular story's captured DOM (`.storybook/angular-dom.json`), so the component under test sees the same neighbours.
- **Threshold.** pixelmatch uses 0.01, not the default 0.1, because the default hides the item hover tint.
- **Later CL units.** They add their stories and extend `U04_TITLES` (rename to a shared list) in `scripts/visual-diff.mjs`.

Rejected: Chromatic, which needs a token and is external; and side-by-side review by hand, which can't be repeated.

## 2026-10-23 — u04 done

Why: the needs-qa blocker was the missing visual side-by-side. It is now 166/166 snapshots and 25/25 interaction checks identical, with a negative control proving the diff detects a 4px padding change.

## 2026-10-24 — u03: Logged-in baseline runs against Vaultwarden

Why: you chose Vaultwarden through Colima. Vaultwarden 1.37.4 serves this repo's own `build:bit:selfhost:dev` output (`WEB_VAULT_FOLDER`), so the suite tests our build, not Vaultwarden's bundled vault. 1.34.x rejects this client's registration payload. TLS is required because the client refuses `http://` servers. Both login rate limits are raised because every test logs in.
Accepted gaps: no providers (6 routes skipped), and no billing or org two-factor API. Those errors are allowed only with `SMOKE_SERVER=vaultwarden`, only on the listed routes; landing and boot are still checked.

## 2026-10-24 — u03: `openRoute` caps the network-idle wait at 15 s

Why: some logged-in pages poll, so they never go network-idle and hit the 60 s test timeout intermittently. The cap doesn't loosen the check; the URL must still be stable for 1 s. The logged-out baseline is unchanged at 128/128.

## 2026-10-25 — u05: copy-click, chip-filter and chip-group move to u08

Why: copy-click shows a toast through `ToastService`, which u08 ports (its adapter). chip-filter opens a `bit-menu` and is a `ControlValueAccessor`; chip-group uses popover, tooltip and the overflow-list directives. All of those are u08 pieces, so porting them in u05 would mean stubs that differ from the real ones. u05 keeps `Chip`, `ChipAction` and the shared chip content/dismiss button.

## 2026-10-25 — u05: `ServiceLocator.getOptional` and `useOptionalService`

Why: `bitAction`/`bitSubmit` inject `ValidationService` and `LogService` with `@Optional()`, and the banner injects `ConfigService` with `{ optional: true }`. React needs the same "may be missing" lookup. `AngularInjectorLocator.getOptional` calls `injector.get(token, null)`.

## 2026-10-25 — u05: async actions without `subscribe`

Why: the repo's React lint forbids `.subscribe` in components. `useAsyncAction` and `SubmitForm` turn the handler into a promise (`lastValueFrom` for `bitAction`, which waits for completion; `firstValueFrom` for `bitSubmit`, which ends loading at the first emission). Differences, listed in the unit file: loading ends a microtask later for synchronous handlers, and an observable handler isn't unsubscribed on unmount.

## 2026-10-25 — u06 and u08 run alongside u05's visual QA

Why: you asked for u05–u10 in one go. u06 and u08 only need u05's components, which are written and pass tests, types and lint. The screenshot diff for u05 runs at the same time, as u05 did for u04. If it changes a u05 component, u06 and u08 pick that up.

## 2026-10-26 — u06 and u08 complete with browser QA recorded separately

Why: source parity review found no high-severity difference. Its medium findings were closed with search-tooltip integration, autofocus lifecycle coverage, and delayed/detached/closed popover lifecycle coverage. Unit tests, TypeScript, lint, both Storybook builds, and the commercial web build pass. The local visual-diff runner cannot bind a loopback server or launch Chromium in the managed workspace sandbox (`EPERM`), so its scripted pixel and real-browser interaction pass remains an explicit manual-QA item instead of an unreported claim.

## 2026-10-26 — u07 uses the shared React overlay instead of react-select

Why: the planned `react-select` package is not installed and package retrieval cannot complete in the managed, network-restricted workspace. The port therefore uses the already-validated u08 `ConnectedOverlay` and implements the smaller ng-select contract Bitwarden actually consumes: searchable single/multi selection, grouping, disabled options, keyboard traversal, close-on-mousedown, Escape isolation, chips, loading/empty states, and confirmation-on-close. This avoids leaving an unresolvable dependency in the repository and preserves the option and form-field APIs. Replacing the internal surface with `react-select` later remains implementation-only because the exported React contract is library-neutral.

## 2026-10-26 — u09 keeps Angular CDK as the coexistence dialog host

Why: while Angular owns the shell, React dialog content is mounted by `ReactDialogHostComponent` inside the existing `DialogService`/`DrawerService`. That preserves the live injector, drawer push-mode integration, lock closure, navigation closure, focus handling, and overlay stacking for both frameworks. The framework-neutral `ReactDialogService` and `DialogHost` implement the same contract for the final React shell without importing Angular. This follows the u08 shared-overlay decision and avoids adding a second overlay stack during coexistence.

## 2026-10-27 — u10 layout owns React drawers and shared page chrome state

Why: the u09 React dialog service must switch drawers between push, shrink, and overlay modes using the same measurements as navigation and main content. `Layout` therefore registers itself with `ReactDialogService`, renders the top drawer in its third grid column, and leaves ordinary dialogs in `DialogHost`. The same layout runtime owns pinned-footer and scroll-collapse state so u11 bulk actions and later page headers do not create competing scroll or portal owners.

## 2026-10-27 — u10 does not overclaim visual-diff coverage

Why: the React stories cover every ported surface but do not yet reproduce every Angular story id and argument matrix. Adding u10 prefixes to `PORTED_TITLES` would make the runner report false completeness and guaranteed missing-story failures. Exact pixel/interaction comparison remains explicit manual QA until the full story pairs are present and a browser-capable environment can run the local diff.

## 2026-10-27 — u11 implementation complete; held at needs-qa

Decision: Keep `u11-cl-table` as `next_unit` with status `needs-qa` after implementation, automated validation, and source parity remediation.

Why: Unit tests, lint, targeted TypeScript, Storybook, and the commercial web build pass. The managed workspace rejects the local HTTP listener needed for Playwright/Storybook interaction and side-by-side visual checks (`PermissionError: operation not permitted`). The migration completion contract requires that browser gate, so the ledger must not claim the unit is done yet.

## 2026-10-27 — u12 proceeds while u11 remains needs-qa

Why: The user explicitly asked to verify progress and work on u12. u12 depends only on the completed u02 bridge and u10 layout/navigation units, not on u11. The u11 implementation and automated checks are complete, but its browser gate remains outstanding, so u11 stays `needs-qa` rather than being overclaimed as done.

## 2026-10-27 — u12 implementation complete; static 404 is a no-op

Decision: Keep u12 at `needs-qa`, and keep u11 as `next_unit` because u13 depends on it.

Why: All u12 source-parity findings and automated gates pass, including the full web test suite and commercial build. The `404` route is already a standalone HTML artifact with no Angular runtime, so rewriting it in React would add a framework dependency rather than remove one. Browser interaction and Angular-vs-React visual comparison remain outstanding because the managed workspace rejects the required loopback listener (`PermissionError: operation not permitted`).

## 2026-11-02 — u15 starts with flat home/breach routes and Angular leaf fallback

Why: `reactRoute()` cannot own children. The `reports` rollback id therefore registers the personal home, personal breach report, and organization home as exact flat React routes before the existing Angular report trees. Unported leaves continue through those unchanged trees. This enables the first vertical slice without duplicating guards or taking ownership of the commercial Member Access leaf.

The HIBP breach description is rendered as an allowlisted React node tree. It keeps basic emphasis, paragraph, line-break, and safe HTTP(S) link markup while dropping active-content elements and unsafe protocols. API HTML is never sent directly to `dangerouslySetInnerHTML`.

## 2026-11-02 — u15 cipher reports use composition and the Angular vault-item dialog

Decision: Personal cipher reports share a `useCipherReport` controller and framework-neutral analyzer functions. The controller receives scope-specific behavior rather than reproducing `CipherReportComponent` inheritance. Until Units 29–30, cipher selection calls the existing Angular `VaultItemDialogComponent` with services from the coexistence injector.

Why: This keeps cipher sync, filtering, counts, reprompt, save/delete refresh, and virtualized presentation in one React path while reusing the established audit, strength, cipher, sync, URL, icon, and editor implementations. The same controller can accept organization scope and manageability rules in package 5 without duplicating personal algorithms. The five personal leaves are registered as exact flat `reactRoute()` entries so disabling the `reports` flag restores the untouched nested Angular routes and guards.

**Update 2026-11-07 (u29 package i):** the reports (`useCipherReport`, passkey report; personal and organization scope) now open the React `VaultItemDialog` and the React password reprompt through `useWebVaultDialogs()` (`apps/web/src/react/vault/web-vault-item-dialog.tsx`, wrapping `useVaultDialogs()` from `@bitwarden/vault-react` with the web share button and generator host). Same params (`mode: "view"`, edit form config, `isAdminConsoleAction`) and the same `VaultItemDialogResult` values, so the save/delete refresh is unchanged. The reports are the first real consumer of the u29 dialogs. Rollback: turning off the `reports` route id restores the Angular pages, which still open the Angular dialog.

## 2026-11-02 — u15 organization reports reuse the personal pages with an organization scope

Decision: The org cipher and passkey reports render the personal React pages with an `OrganizationReportScope` (org cipher source, manageability rule, admin form config) instead of separate components. The org event log is a standalone React page that reuses `EventService`, `EventExportService`, and the Angular entity-events and change-plan dialogs through the injector. Event messages are rendered through an allowlist instead of `innerHTML`.

Why: Angular's org reports are subclasses that change only the data source, `canManageCipher`, and a few template branches. A scope prop keeps one code path. `PasskeyReportService` is component-provided, so its pure logic is ported as framework-neutral functions. The org passkey manageability rule and the event-log disabled-date toast are kept as parity quirks.

## 2026-11-05 — u21 Package e: change-plan dialog as logic + view; `app-change-plan` not ported

Decision: The React change-plan dialog keeps its selection, pricing, request and restart rules in
framework-neutral `change-plan-logic.ts`, and drives the cost preview with an RxJS pipeline
(`distinctUntilChanged` on a request key + `switchMap`) instead of effects that set state. The
inline `app-change-plan` wrapper is not ported, and the draft React `ChangePlan` that opened the
dialog behind a "Select a plan" button was removed.

Why: The Angular component mixes ~40 getters with template logic; pure functions make each parity
rule testable and name its Angular source. The pipeline mirrors the Angular `resource` + signal
`equal` dedupe and the legacy `debounceTime` + `switchMap`, and satisfies the React Compiler lint
rules. `app-change-plan` wraps `<app-organization-plans>` (Package f), but its host flag
`showChangePlan` is never set to `true`, so it is unreachable; the draft wrapper also changed its
behaviour. If Package f needs an inline plan picker, it will port organization-plans directly.

## 2026-11-05 — u21 Package f: organization-plans ported for creation only

Decision: The React `OrganizationPlans` covers the creation flow (create-organization, add-plan and
the Families sponsorship inputs). The upgrade inputs (`organizationId`, `currentPlan`,
`preSelectedProductTier`), `providerId` and the trial-flow outputs are not ported. Rules live in
framework-neutral `organization-plans-logic.ts`; the cost refresh is an RxJS pipeline keyed on its
inputs. The Angular component stays for families-for-enterprise, the bit-web providers module and
the `create-organization` rollback.

Why: The only host that passes the upgrade inputs is the unreachable `app-change-plan` (Package e
decision), no template passes `providerId`, and `isInTrialFlow` is never set to `true`. Porting
those branches would add untestable code paths. Keeping the sponsorship inputs costs a few branches
and lets families-for-enterprise move onto the React component without another port. If u27 needs
provider creation, it adds the `providerId` branch (2020-plan rules, client owner email, wrapped
provider key) to the logic module.

## 2026-11-05 — u21 Package g: trial initiation keeps its own vertical stepper and Angular quirks

Decision: Trial initiation uses a dedicated React `VerticalStepper` that ports the
`app-vertical-stepper` markup and linear `CdkStepper` selection rules, not the CL `Stepper`.
`auth-input-password` stays Angular-hosted. Observable Angular quirks (always-annual billing
sub-label, login after a failed registration, SM Free initiation path, unused sponsorship URL) are
kept and documented rather than fixed.

Why: The CL stepper has different markup and lets any completed step be revisited; the trial flow
depends on the non-editable account step and the CDK interacted/completed rules. Keeping the
quirks makes the `trial-initiation` flag a pure rollback switch. Fixing them is a product change
for the Billing/Auth teams (the annual sub-label is flagged in the unit file).

## 2026-11-05 — u22 Package c: multi-step policy steps as components, services via the locator

Decision: `ReactPolicyEditor.steps` ports `PolicyStep` with static step objects: `Title`, `Body`
and `Footer` components, and a `sideEffect(ctx)` that resolves services from a `ServiceLocator`
(new `useServiceLocator()` in react-core) instead of a per-editor hook. `buildRequest` may be
async and receives the org key. The first-time auto-confirm modal on the vault page opens the React
drawer in `modal` mode through `ReactDialogBridge` when the `organization-policies` flag is on.

Why: a hook supplied by the editor would be a dynamic hook call, which the React Compiler rules
reject; static steps keep hook order fixed and let each footer/body use hooks freely. Angular
injects services into the editor component; passing the locator keeps side effects (SingleOrg
prerequisite, `EncryptService`, auto-confirm state) on the same service instances without
threading every service through the drawer. Tying the vault modal to the policies flag keeps one
rollback switch for every place the policy editors render.

## 2026-11-06 — u23 Package g: members page as store + view; progress/reinvite-failure dialogs stay Angular

Decision: The React members page keeps all state and actions in a framework-free
`MembersPageStore` (rendered via `useObservable(store.state$)`), with pure rules in
`members-page-logic.ts` and dialog openers in `useMemberDialogs()`. `MemberActionsService` is
consumed unchanged, so it keeps opening the Angular bulk progress and reinvite-failure dialogs.

Why: The page owns a mutable `TableDataSource` and long async action flows that read the latest
selection; written as component closures they break the React Compiler rules (refs/mutation
reachable from render). A store mirrors `MembersComponent` one-to-one, which also let the Angular
spec port case-by-case. `MemberActionsService` is shared with bit-web providers; giving it an
injectable dialog opener is a cross-unit change better done in u27 together with the providers
page, at which point the package-a React dialogs get wired.

## 2026-11-07 — u23 Browser QA: three shared React CL fixes

Decision: Fix in the shared React components, not in u23 files: (1) `overlayContainer()` attaches
to the latest `.cdk-overlay-container` that is not `aria-hidden`; (2) `Dialog` renders a space
between title and subtitle; (3) `Link` wraps its content in a `span` (Angular uses a `div`).

Why: (1) A React page can create its overlay container before the CDK creates its own; an open CDK
modal then `aria-hidden`s the React one, so React selects/menus opened inside the dialog were
invisible to assistive technology (role select options not exposed). (2) Angular's template
whitespace renders "Title subtitle"; React rendered "Titlesubtitle" visually and in the dialog's
accessible name, across all 16 React dialogs with a subtitle. (3) Matching Angular's `<p>` + link
markup put a `div` inside `p` (invalid; React warns). `tw-flex` keeps the layout identical.

Accepted: the React invite dialog autofocuses the Email field, as the Angular template asks
(`appAutoFocus`); in the built Angular app the dialog's focus fallback lands on Cancel instead.

## 2026-11-07 — u29 Package j: u29 owns the React web `VaultItems` table

Decision: The React port of the web `app-vault-items` table (items, cipher row, collection row)
lives in u29 as package j, under `apps/web/src/react/vault/vault-items/`. It takes the batch bar's
`SelectionModel` as a prop, emits the Angular `VaultItemEvent` shapes, and reads restricted types,
the PAM flag, quick-copy and the lease badge through services. `vault-item-copy-actions` is ported
alongside it into `@bitwarden/vault-react`, and `@bitwarden/tools-share` exports `ShareItemService`.

Why: Both u24 (org vault) and u30 (personal vault) render this table; owning it in u29 next to the
item dialogs lets u24 f/g start without a second port. The libs `vault-items-table` used by
`vault-next` stays in u30. Closes the u24 open question.

## 2026-11-11 — u29 done; QA baseline and dialog-scoped Angular services

Decision: (1) u29 is marked done with the reports and org vault browser QA green against a real
Angular baseline. Card/SSN/passport toggles move to u24 browser QA; assign-collections, bulk move,
folder dialogs and the lease badge move to u30, whose pages open them. (2) The Angular QA baseline
is a development build with `devFlags.reactRoutes` emptied through a temporary, git-ignored
`apps/web/config/local.json`, not a `NODE_ENV=production` build. (3) When a React page or dialog
replaces an Angular component, every service the Angular component received from its own
`providers` or an imported module (`CipherFormModule`'s `CipherFormService`, a page's batch-bar
services) must reach the React tree and any Angular component it embeds: through
`reactComponentProviders`, a locator override created in `runInInjectionContext`, or
`AngularComponentHost`'s `elementInjector`.

Why: (2) a production build with type errors emits nothing, so earlier "Angular" runs silently
served the leftover React build and compared React with React. (3) Two `NG0201` crashes (the item
dialog's Edit, the blank org vault page) came from component-scoped providers that the React side
looked up in the root or route injector. Unit specs mock these services, so only the browser QA
caught them.

## 2026-11-12 — u26 Package a: leaf route first; Add menu keeps Angular dialogs

Decision: `sm-organization-suspended` is the first independently switchable `#/sm` React leaf.
The React Add menu continues to open the existing Angular project, secret and machine-account
dialogs through the shared Angular `DialogService` until u26 packages d/e/f port those dialogs.
The original route/component and dialogs stay in place as rollback targets.

Why: package a can be verified without prematurely coupling three larger feature packages, while
using the same injector-owned service instances, organization state and dialog payloads as the
Angular tree.

## 2026-11-12 — u26 Package b: shared lists switch with their owning pages

Decision: The React `SecretsList` and `ProjectsList` are prop-driven child components and do not
get independent `reactRoute` flags. Packages d/e/f/h/j will consume them when each owning page is
ported. Until then the existing Angular list components remain the live implementation and the
rollback target. Both React lists reuse u15's entity-events dialog and the existing organization,
account, configuration, toast and dialog service instances.

Why: these lists render in five different page packages and are not routes themselves. Bridging a
React child into every Angular parent now would add temporary framework boundaries without making
any user-visible leaf independently switchable. Keeping the list API equivalent to the Angular
inputs/outputs lets each page cut over atomically while centralizing event-log permission parity.

## 2026-11-12 — u26 Package c: controlled policy selector; shared warning logic

Decision: `AccessPolicySelector` is a controlled React component whose selected rows derive from
`items` plus `value`; readonly items are always rendered but excluded from `onChange`. It remains
a prop-driven child with no independent route flag. Organization lookup and self-access warning
rules live in framework-neutral functions, with the existing Angular injectable delegating to
them for coexistence.

Why: packages d/e/f own the routes and forms that render the selector, so those owners are the
useful rollback boundaries. Sharing one warning implementation keeps Angular pages and their later
React replacements aligned, while retaining the injectable prevents changes to the live Angular
callers before those packages cut over.

## 2026-11-13 — u26 Package d: secrets leaf owns React dialogs

Decision: `sm-secrets` switches the complete secrets leaf as one rollback boundary. Its React page
opens React add/edit/view/delete and version-history dialogs through the dialog bridge, while the
Angular page and dialog declarations remain unchanged for flag-off rollback. The shared React Add
menu takes an optional secret action from its owning page; without one it continues opening the
Angular dialog for Packages e/f and other coexistence routes.

Why: the secret form depends on the Package b list and Package c selector, so switching the page
and its dialogs atomically avoids a second form bridge and keeps one service-bus refresh path. The
optional menu callback prevents React and Angular dialogs from opening together without forcing
unmigrated project and machine-account pages across their later package boundaries.

## 2026-11-13 — u26 Package e: one project rollback boundary, guarded child preserved

Decision: `sm-projects` switches the projects list, project shell, all three tab routes and the
React project dialogs together. The existing Angular components remain the flag-off targets, the
default child redirect is unchanged, and `projectAccessGuard` remains attached to the Secrets tab.
The shared Add menu accepts an optional project action so migrated Secrets Manager owners open the
React project dialog while owners without a callback keep the Angular coexistence fallback.

Why: the detail header and tab counts react to the same project/secret/access-policy buses as the
three children, and the People/Machine Accounts tabs depend on Package c's controlled selector.
One flag prevents a mixed shell/tab state while preserving the authorization boundary and lets the
Package b/d shared lists and dialogs be reused without another framework bridge.

## 2026-11-13 — u26 Package k: SM layout and navigation deferred to u31

Decision: `sm-layout` and `sm-navigation` stay Angular. They are ported with u31's React layouts and
React org switcher. No `reactRoute` flag is added for the `sidebar` outlet.

Why: the layout hosts the named `sidebar` and primary router outlets. The Angular `bit-layout`
reads overlay, push-mode and version state from `SideNavService`, which the u10 React
`SideNavProvider` doesn't share. The org switcher is shared with the organization and provider
layouts and has no React port. A React nav now would need a temporary `SideNavService` ↔ provider
sync that u31 would delete. The nav contract and its quirks are recorded in the u26 unit file for u31.

## 2026-11-13 — u26 closes as needs-qa; build unblocked with type-only fixes to u20/u21

Decision: u26 is `needs-qa`. Its automated validation passes: Jest, lint, the commercial-dev
build, and logged-out smoke with the flag off and on. Logged-in browser QA needs a Bitwarden server with
Secrets Manager, which Vaultwarden lacks. The 11 pre-existing TS errors in u20 `lock.tsx` and u21
billing files that blocked every bit build since u25 were fixed with type-only changes in this
pass. The shared `TableCell` is now typed with `TdHTMLAttributes`.

Why: the validation rules require a passing production build, and those errors made the build
impossible no matter which unit was being validated. None of the fixes changes runtime behavior, and the
affected suites (250 tests) still pass.

## 2026-11-13 — u26 passes browser QA and is done

Decision: u26 is `done`. Logged-in QA ran against Vaultwarden with an in-memory Secrets Manager API stub
(`.debug/u26-qa/scripts/sm-stub.mjs`), because no SM-enabled Bitwarden server is available. The stub
stores client-encrypted payloads only, so the real client crypto paths were exercised.

Shared-component changes made during QA (they affect other units):

- `libs/react-components` overlay restores focus when the same host is re-attached (fixes React menus
  opening with focus on `<body>`, including u24's).
- `TabLink` gains an `end` slot and `Header` a `secondary` slot, to match Angular markup.

Why: the stub covers every SM endpoint that the u26 pages call. Behavior that only a real server gives
(server-side permission errors, billing limits) is not covered and should be spot-checked on a staging
server before cutover (u32).

## 2026-11-13 — u27 Package i: provider layout deferred to u31; u27 closes as needs-qa

Decision: `ProvidersLayoutComponent` (side nav, permission-gated items, tax-id warning) stays Angular and
is ported with u31's React layouts. u27 is `needs-qa`: Jest, the commercial-dev build and the logged-out
smoke pass with the flags on and off. Logged-in browser QA needs a provider-capable backend.

Why: the reasons are the same as for u26 package k. The layout hosts the primary router outlet, the Angular `bit-layout` owns
`SideNavService` state that the React `SideNavProvider` doesn't share, and the tax-id banner already stays in
sync through the root `ProviderWarningsService`. The nav contract is recorded in the u27 unit file for u31.
A type-only TS7011 fix to `providers/settings/account.react.tsx` was needed for the build.

## 2026-11-19 — u31 Package a: one Angular-free route contract, flavored before the wildcard

Decision: package a uses a framework-neutral `WebRouteSource` contract in `react-core`. One canonical
inventory produces OSS or commercial React Router objects; commercial app roots precede OSS, licensed
organization children follow it, and both use the shared wildcard. Page modules are supplied by a lazy page registry, and route handles retain data,
ordered guard names, resolver names, Angular sibling order, and the environment-selector layout slot.
React Router is pinned at 7.18.4, the version available in the repository's managed package cache.

Why: importing Angular route modules into `apps/web-react` would keep Angular in the final bundle and
make u32's deletion unsafe. A typed inventory gives packages b/c/d stable attachment points while the
u03 characterization suite catches URL drift. Package a does not mount the router; package h remains
the rollback boundary.

## 2026-11-19 — u31 Package c: guards are named service adapters, not Angular closures

Decision: React Router route loaders consume stable guard and resolver ids through an Angular-free
`WebRouteSecurityService`. Guard factory arguments are encoded as `family:variant` ids, such as
`organizationPermissionsGuard:billing`; package f's container supplies the service implementation.
Each loader awaits the flattened parent-before-child chain before resolving route data. Paths and URLs
are redirects, while a boolean rejection throws `GuardRejectedError` for the shell error boundary to
keep the prior shell mounted. React pages attach async unsaved-change checks with `useCanDeactivate`.

Why: importing Angular `CanActivateFn` closures or `UrlTree` into the React build would retain
`@angular/router` through u32. The service boundary keeps one eventual service graph, preserves guard
ordering and makes closure variants auditable in the route inventory. React Router has no loader
equivalent for Angular's silent `false`, so an explicit rejection type is safer than rendering the
protected page or redirecting to the same URL in a loop.

## 2026-11-19 — u31 Package d: port leaves before their layout hosts

Decision: the nine current `environment-selector` outlet declarations share one `reactRoute()`
factory and one React page id. The legacy importer gets a React frame around its Angular child outlet;
the upgraded importer pages keep their existing fully React frames. The environment selector,
Secrets Manager request, and Families redemption pages are ordinary React leaves with Angular
fallbacks until the shell flip.

Why: package e still owns the layout hosts, so replacing the leaves first keeps the rollback boundary
per route and makes them QA-able under the live Angular injector. Sharing the outlet declaration
prevents the anonymous routes from drifting apart, while the temporary importer outlet preserves its
child-route lifetime until React Router owns that hierarchy in package h.

## 2026-11-19 — u31 Package f: container over the same providers, Angular kept as a headless host

Decision: option A. One provider list feeds both builds: `jslibSafeProviders`, `webSafeProviders`,
`webHostSeamProviders` and bit's `bitSafeProviders`. A framework-free `ServiceContainer` builds them; anything it
cannot (decorator-injected classes, `Router`, CL `DialogService`/`ToastService`) resolves through a headless
Angular host, which in turn gets every container token back through a bridge. `InitService` and `bootstrap()`
share `runWebInit()`.

Why: a second container would drift from the Angular graph and could hold a second copy of the in-memory keys. The
bridge makes the container the owner of every token it lists and Angular the owner of the rest, so there is one
instance of each. The Router-bound entries stay in a named seam file so g/h know exactly what to replace.
