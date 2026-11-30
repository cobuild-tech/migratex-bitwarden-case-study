# u31-shell-flip

Status: **done** (2026-11-25). Packages a–i are complete. Logged-out browser QA passes on both builds (131/131 React, 131/131 Angular) and the full Jest suites pass; the logged-in harnesses, coachmark tour and production CSP/connector checks were performed by the owner on 2026-11-25.
Depends on: u01–u30 (all done). Blocks: u32-cutover.

## Goal

React owns the app. A React Router **hash router** owns the URLs, React layouts render the chrome,
guards become loaders, and `bootstrap()` in `main.tsx` replaces `InitService.init()` + `AppComponent`.
React resolves services from `createWebServices()`, a plain container built from the **same** provider
objects as `jslib-services.module.ts` + `core.module.ts` (bit layers on top). Angular code stays in the
tree (deleted in u32), and the Angular build stays shippable the whole time.

## What exists today (survey, 2026-11-19)

| Area                      | Size                                                                                                                                                                                                                                                                                             | Notes                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Routing modules           | 42 files with route arrays; `oss-routing.module.ts` 1,297 lines; bit `app-routing.module.ts` 46                                                                                                                                                                                                  | 103 `reactRoute()` ids, all on in `development.json`; production builds always serve Angular (u02) |
| Guards in route configs   | 25 kinds. Most used: `unauthGuardFn` 19, `organizationPermissionsGuard` 17, `authGuard` 14, `hasPremiumGuard` 10, `deepLinkGuard` 9, vault scope/filter guards 4+4+2                                                                                                                             | Plus `canAccessFeature`, `featureFlaggedRoute` splits                                              |
| Other route features      | 4 `resolve:`, 14 named `outlet:`, 14 `canDeactivate`                                                                                                                                                                                                                                             | The outlets are `environment-selector` on anon routes                                              |
| Layouts still Angular     | Frontend, AnonLayoutWrapper, User/Web layout + `web-side-nav` + product switcher + org switcher, Organization layout, Reports layout, Providers layout (u27 handoff), SM `sm-layout`/`sm-navigation` (u26 handoff)                                                                               | ~1,860 lines in `apps/web/src/app/layouts` alone                                                   |
| Routes with no React page | `TwoFactorAuthComponent` (one route; React `two-factor-auth.tsx` exists), `EnvironmentSelectorComponent` (outlet, ×10), `RequestSMAccessComponent`, `ImportShellWebComponent`, `FamiliesForEnterpriseSetupComponent`                                                                             |                                                                                                    |
| Angular islands in React  | 25 files use `AngularComponentHost`; ~27 React files open Angular `DialogService` dialogs; 10 use `useService(Router/ActivatedRoute)`                                                                                                                                                            | They need a live Angular injector                                                                  |
| App shell                 | `AppComponent` 311 lines: broadcaster messages (logout, lockVault, authBlocked, syncCompleted, upgradeOrganization, emailVerificationRequired, showToast, convertAccountToKeyConnector, org status/collection setting sync), logout cleanup, device-trust toasts, router focus manager, language |                                                                                                    |
| Bootstrap                 | `InitService` 112 lines (SDK load, migrations, token cleanup, auto-unlock, vault timeout, i18n, events, 2FA, IPC, shared unlock, invite cleanup); `main.ts` 12                                                                                                                                   |                                                                                                    |
| DI                        | `jslib-services.module.ts` 2,225 lines; `core.module.ts` 63 `safeProvider`s                                                                                                                                                                                                                      |                                                                                                    |
| `apps/web-react`          | Vite scaffold only (`ScaffoldSmoke`)                                                                                                                                                                                                                                                             |                                                                                                    |

## Decision (taken for package f: option A)

**Angular islands during u31.** The 25 `AngularComponentHost` pages, the Angular dialogs, and the Angular
`Router`/`ActivatedRoute` reads all need an Angular injector.

- **(Recommended) A:** keep a headless Angular platform in u31 (bootstrapped without the router, providing
  the injector and `ApplicationRef` for islands). `ServiceLocator` reads the plain container first and falls
  back to the injector. u32 ports or removes the remaining islands, then drops Angular.
- **B:** port every island before the flip. u31 grows by about 25 components plus the dialogs.

## Packages (leaves first)

- [x] **a. Route table (L).** Generate one React Router route table (`createHashRouter`) from the Angular
      configs: paths, order, `pathMatch`, redirects, wildcards, the `data` (titles, `doNotSaveUrl`, `MY_ITEMS_ROUTE_DATA`,
      `vaultFilterScope`), the OSS → bit merge order, and the 14 named `environment-selector` outlets mapped to a layout
      slot. Lazy chunks become `lazy()`. `oss-routing.module.spec.ts` becomes the route-table test: every Angular URL
      resolves to the same page, guard chain and data. Not mounted yet.
- [x] **b. Navigation adapters onto React Router (M).** `useNavigate`, `useParams`, `useQueryParams` (wraps
      `useSearchParams`, keeping the plain-record shape), `useRouteHref`, `routerLinkActive` subset/exact matching,
      `queryParamsHandling: "preserve"`, the route `data` handle (replaces the page `ActivatedRoute` reads, e.g.
      `useVaultScope`). One implementation per adapter, chosen by the host (Angular or React Router), so feature code doesn't change.
- [x] **c. Guards → loaders (L).** Port the 25 guards as loader functions over services (`redirect()` for UrlTree
      results). Keep the evaluation order (parent before child, array order). Include `featureFlaggedRoute` /
      `canAccessFeature` splits, `deepLinkGuard` URL saving, `redirectGuard`, and the 14 `canDeactivate` as
      `useBlocker`. The 4 resolvers become loader data. Port each guard's spec.
- [x] **d. Leftover leaf pages (M).** React `EnvironmentSelector` (the outlet), `RequestSMAccess`,
      `FamiliesForEnterpriseSetup`, the `ImportShellWeb` wrapper, and wiring the existing React `two-factor-auth.tsx`
      on the one route still pointing at Angular. Each gets a `reactRoute()` id + QA under the current Angular router first.
- [x] **e. Layouts (L).** React `FrontendLayout`, `AnonLayoutWrapper` (title/subtitle/icon from route data),
      `UserLayout`/`WebLayout` + `WebSideNav` + `ProductSwitcher` + `OrgSwitcher`, `OrganizationLayout`,
      `ReportsLayout`, `ProvidersLayout` (u27 handoff: logo, clients item and disabled icon, Manage/Billing/Settings
      gates, tax-id banner), `SmLayout`/`SmNavigation` (u26 handoff: counts gated on `org.enabled`, the stale-counts
      quirk, admin gates). Carried from u30: vault nav coachmark anchors (`vaultList`, `sharedFolders`), the nav-group
      open rule while the tour runs, `VaultBatchBar` `inLayoutFooter` on, and the u10 restored-scroll flag. These can
      first ship as React pages inside Angular layout hosts, then become route elements in g.
- [x] **f. Services container + bootstrap (L).** Move the provider list out of `jslib-services.module.ts` into an
      Angular-free file and filter out Angular-only entries. Write `createWebServices()` with the web overrides from
      `core.module.ts` and the bit layer (like `bit-cli`). Write `bootstrap()`, which runs `InitService.init()`'s steps
      in the same order. Back `ServiceLocator` with the container (plus option A's injector fallback). Check that
      there's one instance per service (one session, one copy of the in-memory keys).
- [x] **g. App shell (M).** React `App`: the broadcaster message switch (all 11 cases), logout cleanup order,
      device-trust toast listeners, router focus manager, language/theme, `layout_frontend` body class, toasts,
      title service. Port `app.component` behaviour specs.
- [x] **h. Flip and build (XL, split 2026-11-19 after a gap survey).** Original scope: mount the router in
      `apps/web-react` (`main.tsx`) for OSS and bit; dev and prod config, service worker / connectors
      (`duo-redirect`, `sso`, `webauthn`, `redirect` entry points), CSP. Choosing the Angular or React build is the
      rollback switch. Remove the per-route `reactRoutes` dev-flag dependency on the React build.
      Bundler decided: **existing webpack** (reuse `webpack.base.js`; swap the entry to a React `main.tsx`).
      The survey found that A–G left three prerequisites undone, so h is split:
  - [x] **h1. Close the gaps (L).** Done 2026-11-19, see "Package h1 completion" below.
    - h1a. Route table is flat: `createWebRouteSources` puts every path under one `frontend-layout` and carries no
      layout nesting (`FrontendLayout` 2, `AnonLayoutWrapper` 3, `UserLayout` 2, `OrganizationLayout` 2, `Layout` 1,
      `ProvidersLayout` 1 in the Angular routes), no per-route data (`pageIcon`, `pageTitle`, `pageSubtitle`,
      `titleId`, ...) and no `outlet: "secondary"` slot. Re-derive it from the Angular routes (155 `reactRoute()`
      calls in 24 files; AST scan in the h1 notes) so layouts become route elements.
    - h1b. No page registry: `loadPage(pageId)` has no implementation. 130 route ids need `{ Component }` modules.
    - h1c. `reactProviders` / `reactComponentProviders` on 29 routes are Angular providers; each needs a container
      equivalent or a documented island.
    - h1d. `WebRouteSecurityService` is only an interface (package c said f would supply it). Implement the 32 guard
      families and 4 resolvers over the container, port the guard specs, and implement the `useCanDeactivate`
      adapters named in the table (`unsavedSendEditsGuard`, `policiesDeactivateGuard`, `unsavedChangesDialogGuard`).
    - h1e. Replace the Router-bound seams from the package f handoff (`EnvironmentService`, `LoginComponentService`,
      `PremiumUpgradePromptService`, `RouterService`, `ProductSwitcherService`, `WebEnvironmentService.setEnvironment`)
      with React Router-backed versions.
  - **h1a progress (2026-11-19).** Parsing the Angular route files was rejected: routes are merged through
    `RouterModule.forChild` import order, `loadChildren` NgModules and spreads that no static read resolves. Instead
    `apps/web/src/app/web-route-tree.spec.ts` dumps the live OSS router config (every `reactRoute()` switched on,
    lazy NgModules resolved through `ROUTES`, icons named from `@bitwarden/assets/svg`) to
    `apps/web/src/app/web-route-tree.oss.json`: 189 nodes, 115 React page nodes (76 ids, 98 page names). The spec
    fails when the file is stale (`UPDATE_WEB_ROUTE_TREE=1` regenerates). Passes, eslint and prettier clean.
    **Update (later 2026-11-19).** Added the commercial dump (`bitwarden_license/bit-web/src/app/web-route-tree.spec.ts`
    → `web-route-tree.bit.json`: 280 nodes, 164 React page nodes, 146 page names, same module order as bit's
    `AppModule`). Guards, `canMatch`, `canDeactivate` and resolvers are now recorded by family and arguments
    (`web-route-tree-guards.ts` tags the 15 factory modules; permission callbacks keep their source). 3 anonymous
    `canMatch` entries remain per tree (the ImportUpgrade flag split). The tagging import must stay first in each
    spec, or the factories dump as `anonymous` (the spec then fails on the committed file). The five
    `organizationReport(Page, tag)` routes record `wraps`. All 97 other page names resolve to exactly one export under
    `apps/web/src` (so the registry can import them as `@bitwarden/web-vault/...`). `apps/web-react` Jest now lists
    `json` in `moduleFileExtensions`.
    **Finding: the hand-written `web-route-inventory.ts` is incomplete.** Against the trees it lacks about 35 real
    routes (providers manage/billing/settings children, `sm/:organizationId/projects/:projectId/*`, machine-account
    children, SM integrations/organization-suspended, org integrations leaves, `pam/access-rules/new|:accessRuleId`,
    `tools/import/:importType`, the org report leaves) and has wrong param names (`:organizationId` vs `:vaultId`,
    `:emergencyAccessId` vs `:id`, `:inviteCode` vs `:inviteLinkCode`). Its 12 specs pass but only prove the 131 u03
    hashes. The route table must be generated from the trees, not extended by hand.
    Still open for h1a:
    - convert the JSON into `WebRouteSource` (layouts as route elements, `outlet: "secondary"` slot);
    - `canMatch` has no React Router equivalent (fall through to the next sibling): the ImportUpgrade split,
      `isSelfHosted` and `canMatch$` need an explicit loader-level choice;
    - Angular-only leaves remain in the dump (`ReportsHome`, report components, `FreeBitwardenFamilies`, `Events`,
      `DeviceManagement`, `TwoFactorAuth`). The report ones are Angular routes shadowed by earlier `reactRoute()`
      entries (first match wins in Angular, specificity wins in React Router), so the converter must drop shadowed
      duplicates; the others need a check for a missing React port;
    - the bit tree (`AppRoutingModule` and the licensed organization/provider/SM/PAM modules) is not dumped yet;
    - guard ids are still the hand-written ones in `web-route-inventory.ts`; the dump only records counts.
  - [x] **h2. Mount (M).** Done 2026-11-19, see "Package h2 completion" below. `main.tsx`: `startWebServices()`, `createWebRouter()`, `ReactAppProviders` with
        `ReactRouterNavigationProvider`, `App` as root; flip the `reactRoutes` dependency off in the React build.
  - [x] **h3. Build (L).** Done 2026-11-19, see "Package h3 completion" below. Webpack config for the React entry (OSS + bit), connectors, service worker, CSP, dev/prod
        config, and the Angular/React rollback switch.
- [x] **i. Validation (M). Done 2026-11-25.** u03 smoke on all route groups (Angular vs React build). The logged-in QA harnesses
      from u17–u30 run against the flipped build. Parity reviewer on the shell, layouts and guards. Run the coachmark
      tour by hand (open from u30). Re-run the `nx build web -c commercial-dev` failure seen in u30 on a clean checkout.

Order: a, b, d in parallel → c (needs a, b) → e (needs b) → f → g → h → i.

## Package a completion — 2026-11-19

- Added the Angular-free `WebRouteSource` → React Router conversion in `@bitwarden/react-core` and
  the OSS/commercial route inventory in `apps/web-react`. Commercial app roots precede OSS, licensed
  organization children follow OSS, and both share one final wildcard, matching bit-web import order.
- Preserved sibling order, `pathMatch`, redirects (including parameter interpolation), splats,
  route data, resolver names and parent-before-child guard metadata in typed route handles. The
  VFO1 `MY_ITEMS_ROUTE_DATA`/`vaultFilterScope` values are present on their route contracts.
- Named `environment-selector` routes no longer participate in primary matching; they are exposed
  through the owning layout handle's slot. Pages are registry-backed React Router `lazy()` entries,
  so package d can add the remaining leaves without rewriting the table.
- Added the pinned React Router 7 dependency and a `web-react` Jest target. The inventory test checks
  all 131 u03-characterized Angular hashes, representative parameterized OSS/bit routes, redirects,
  bit exclusion from OSS and wildcard behavior.
- Validation: `nx test react-core --runInBand` (22), `nx test web-react --runInBand` (9), both lints,
  `tsc -p apps/web-react/tsconfig.json --noEmit`, and `nx build web-react` pass. The standalone
  `react-core` build still hits its pre-existing `rootDir` error through `I18nService`; its tests,
  lint, and the consuming Vite build are green.

## Package b completion — 2026-11-19

- Extended the shared `Navigation` host contract with hash-href generation and inherited route data.
  Angular's adapter now supplies both from `Router`/`ActivatedRoute`; `ReactRouterNavigationProvider`
  supplies the same hooks from React Router without changing feature-page call sites.
- React Router navigation preserves the Angular command-array contract, route-hierarchy-relative
  navigation, `replaceUrl`, `focusAfterNav`, and `queryParamsHandling` (`merge`/`preserve`). Plain
  record params/query params, subset/exact `routerLinkActive` matching, and stable hook functions are
  retained.
- Moved `useRouteHref` onto the host adapter and moved `useVaultScope` from direct `ActivatedRoute`
  reads to `useRouteData()`. This removes the two Angular navigation leaks package b targeted while
  keeping the current Angular-hosted build operational.
- Validation: `nx test react-core --runInBand` (24), `nx test angular --runInBand` (448), and
  `nx test vault --runInBand` (2,777) pass; all three affected lints pass. The web-react TypeScript
  check and production Vite build pass (with the existing browser-external `path.normalize` warning).

## Package c completion — 2026-11-19

- Added the framework-neutral guard/resolver runtime in `@bitwarden/react-core`. Flattened guard
  chains execute sequentially in parent-before-child/array order, string and URL outcomes become
  React Router redirects, `false` fails closed, and resolvers run only after every guard passes.
- Replaced the package-a placeholder guard metadata with the route-specific OSS/commercial
  contracts: feature-flag and policy variants, organization/provider permissions, paid/enterprise
  gates, Secrets Manager access, vault scope/filter gates, premium gates and redirect guards.
  Closure arguments are stable `family:variant` ids rather than Angular function instances.
- Added the Angular-free `WebRouteSecurityService` boundary. Package f supplies it from the shared
  service container; all guard families and the four resolver families are registered now, without
  importing Angular route modules into `apps/web-react`.
- Added `useCanDeactivate`, which holds React Router transitions while synchronous or async checks
  complete. The sends, organization policies and PAM unsaved-change contracts are retained on route
  handles for their React pages to attach.
- Validation: `nx test react-core --runInBand` (29), `nx test web-react --runInBand` (12), both
  lints, `tsc -p apps/web-react/tsconfig.json --noEmit`, and `nx build web-react` pass. The build has
  the existing browser-external `path.normalize` warning.

## Package d completion — 2026-11-19

- Added React leaves for the anonymous-layout environment selector, the Secrets Manager access
  request, and the Families-for-Enterprise redemption flow. Region links preserve the current hash;
  the access request retains enabled-organization filtering and create-organization redirect; the
  sponsorship page retains token prevalidation, existing/create vault paths, cleanup on failed new
  vault redemption, VFO1 copy, breadcrumbs and server-safe logging.
- Added a React frame for the legacy importer children: React header and progress UI surround the
  existing Angular child outlet during the bridge. The already-ported `TwoFactorAuthPage` remains the
  page served by the `2fa` route.
- All nine `environment-selector` named-outlet leaves plus `request-sm-access`, the legacy import
  shell, and `setup/families-for-enterprise` now use `reactRoute()` with Angular fallbacks. Their ids
  are enabled in development for QA under the current Angular router.
- Validation: the focused Package d suite passes (4), focused lint passes, the complete web Jest
  target passes (319 suites / 4,965 tests before the four Package d tests were added), the web-react
  route inventory passes (12), and the OSS development build passes. Package d files have no errors
  in the web TypeScript check; the repository-wide command still reports pre-existing migration
  errors in unrelated files.

## Package e completion — 2026-11-19

- Added React layouts in `apps/web/src/react/layouts/` (web) and bit-web: `FrontendLayout`,
  `AnonLayoutWrapper` (route data, then `AnonLayoutWrapperDataService` pushes; a navigation drops them),
  `UserLayout`, `OrganizationLayout`, `ReportsLayout`, `WebSideNav`, `ProductSwitcher`, `OrgSwitcher`,
  `providers-layout.react.tsx` (u27 handoff) and `sm-layout.react.tsx` (`SmLayout`/`SmNavigation`, u26 handoff).
- Nav structure lives in pure, tested models (`layout-models.ts`) that mirror each template's gates; the old
  scaffold in `apps/web-react` was replaced (it had the disabled-provider item, provider Manage/Billing/Settings
  gates and the org reporting/billing gates wrong).
- Carried from u30: coachmark anchors (`monitorSecurity`, `importData` split by nav open/closed), Tools group
  forced open on the import step, `VaultNavSection` in the nav. The u10 restored-scroll flag is only set by the
  browser popup, never by web, so `Layout`'s default `false` is correct. `VaultBatchBar` `inLayoutFooter`
  must still be switched on by the page once it renders under `LayoutShell` (g).
- Added `ariaLabel` to `NavItem`/`NavGroup` (the org switcher needs it).
- Layouts take `children` as the outlet; it defaults to `AngularRouterOutlet`. Package g passes `<Outlet />`
  and fills `AnonLayoutWrapper`'s `environmentSelector` slot from the route handle.
- Still hosted from Angular (no React port): PAM user/org nav slots, `VaultManageNav`, free-families nav item,
  account menu, upgrade callout/nav button, tax-id warning. They do not collapse with the React side nav.
- `ProductSwitcherService` still reads the Angular `Router`; f/g must replace that before the router flip.
- Parity review: no high findings. Fixed: Send/payment-history defaults, invite-link callout once per mount,
  org switcher repeat close, `undefined` in anon overrides, anon wrapper no longer touches `layout_frontend`.
- Open for QA: `useRouteData()` emission vs `NavigationEnd` in the anon wrapper, `tw-mt-auto` bottom block in
  the side nav, coachmark spotlight/extra anchor `<div>`, product switcher menu-open background and
  focus-after-nav, warning icon a11y (`role=img` vs `aria-hidden`).
- Validation: web layouts Jest 65 tests, bit-web SM layout 7, `react-components` layout-nav 11; eslint and
  tsc (web, bit-web) clean for the new files. Not run: browser QA, full web Jest.

## Package f completion — 2026-11-19

Decision taken: option A (headless Angular host), the recommended one. Recorded in `decisions.md`.

- Shared providers moved to `libs/angular/src/services/jslib-providers.ts` (212 of 216 entries, no
  `@angular/*` import). Left in `jslib-services.module.ts`: `ModalService`, `LOCALE_ID`, `ErrorHandler`, the
  `APP_INITIALIZER` entry, and the encrypted-migrations scheduler (it takes the Angular `Router`; it is exported
  as `encryptedMigrationsSchedulerProvider`). `Injector` look-ups became `LazyServiceResolver`; Angular binds it
  to `Injector`, the container binds it to itself.
- Web providers moved to `apps/web/src/app/core/web-providers.ts` (57 entries). `web-host-seams.ts` holds the 4
  that need the Angular `Router` (`EnvironmentService`, `LoginComponentService`, `PremiumUpgradePromptService`,
  `RouterService`). `core.module.ts` keeps `InitService` and its `APP_INITIALIZER`. Bit's list is
  `bit-providers.ts`, read by both `AppModule` and `createBitWebServices()`.
- `ServiceContainer` + `DeferredServiceLocator` in `@bitwarden/react-core`: lazy singletons, last-wins overrides,
  `multi`, `useExisting`, cycle errors. Decorator-injected classes and tokens it does not provide go to the host.
- `createWebServices()` (OSS + layers), `createBitWebServices()`, `bootstrap()`, `startWebServices()` and
  `createHeadlessAngularHost()` in `apps/web/src/react/shell-flip/`. The host bridges every container token
  into Angular (one instance of each) and registers the decorator-injected classes; its router never navigates.
- `bootstrap()` and `InitService` now share `runWebInit()` (`web-init.ts`), so the step order cannot drift. The
  order is kept: scheduler first, then the init steps.
- Validation: `react-core` Jest 37, `libs/angular` services Jest 37, web `core` + `shell-flip` Jest 46; eslint
  clean on touched files; tsc clean on touched files (pre-existing errors elsewhere only). A spec checks every
  provider dependency resolves in the container or is a named host token, and that the bridge never loops back.
- **Not run:** a browser. Nothing mounts `startWebServices()` yet (that is h), so the real headless
  `createApplication` boot and the island/dialog paths are unverified.
- Handoff to g/h: (1) `Router`-bound services (the 4 seams, `ProductSwitcherService`, `WebEnvironmentService.setEnvironment`
  reads `router.url`) see Angular's idle router, not the React URL; replace them with React Router-backed ones
  before the flip. (2) Other feature NgModule providers beyond `BillingServicesModule`, `UserKeyRotationModule`,
  `KeyManagementUiModule`, `GeneratorServicesModule` may exist; the h build must surface any as "no provider".
  (3) `jslib-providers.ts` still imports classes that carry `@Injectable`; u32 removes those decorators.
  (4) `ActionsService` is listed twice in the shared list (pre-existing, last wins).

## Package g completion — 2026-11-19

- Added the React shell in `apps/web/src/react/shell-flip/app-shell/`. `App` is the root route element
  (`<Outlet />` plus `ToastContainer`); it replaces `AppComponent` once h mounts it. Nothing mounts it yet.
- `handleAppMessage` ports the broadcaster switch case for case: `authBlocked`, `logout`, `lockVault`,
  `lockedUrl`/`syncStarted` (no-ops), `syncCompleted`, `upgradeOrganization`, `emailVerificationRequired`,
  `showToast`, `convertAccountToKeyConnector`, `syncOrganizationStatusChanged`,
  `syncOrganizationCollectionSettingChanged`. Navigation goes through `useNavigate()` (root-relative, as
  `router.navigate([...])` was).
- `logOut` keeps the order: loading state and `layout_frontend`, upload events, start waiting for
  `LoggedOut` (5 s timeout), clear keys/ciphers/folders/biometrics, `logout` state events, then
  `authService.logOut` whose callback cleans state, tokens, account, switches account to null, waits for the
  status, redirects, and reloads the process. The loading state and body class are deliberately not reset.
- `ActivityTracker` ports `recordActivity` (250 ms throttle, 10-minute idle disconnect, reconnect on the next
  activity). It uses `addEventListener` with cleanup instead of overwriting `window.on*`, so other handlers survive.
- Device-trust toast listeners (`useObservable`), `DocumentLangSetter.start()`, and a React Router
  `useRouterFocusManager` (skips the first navigation, honours `state.focusAfterNav` false/selector, defers to
  an autofocus element in `<main>`).
- `useDocumentTitle` ports the tab-title logic that lived in `RouterService`'s constructor (route `title` /
  `titleId`, `| Bitwarden Web Vault`, or Secrets Manager under `/sm/`). The dead `previousUrl` tracking was not ported.
- `AppLoadingState` is generated from `app.component.html` (the stray `` `; `` text after the left illustration
  in the Angular template was not carried over; `index.html` has none).
- `layout_frontend` outside logout stays with the layouts (`FrontendLayout`), as in package e.
- Validation: shell-flip Jest 44 (32 new: messages 17, logout 3, activity 4, App 8), eslint clean, tsc clean on
  the new files. **Not run:** a browser, since nothing mounts `App`; the `ProductSwitcherService` and four
  Router-bound seams from the package f handoff are still open and belong to h.

## Package h1 completion — 2026-11-19

Verified against the code and specs on a clean `npm ci`; the h1a–h1e notes above predate it and their "still open" lists are closed.

- **h1a route table.** `routeTreeToSources` builds the nested table from `web-route-tree.oss.json` and `web-route-tree.bit.json`
  (layouts as route elements, route data revived with real icons, named outlets as slots on the declaring route, Angular
  `canMatch` siblings as match groups, shadowed Angular-only duplicates dropped, `DeviceManagementComponent` as an island).
  `web-route-table.spec.ts` covers URL parity, OSS/bit separation, nesting, guard order, slots and match groups.
- **h1b page registry.** `web-page-registry.ts` is generated (`scripts/generate-page-registry.js`) with a lazy loader per page
  id; `createPageLoader` also resolves `organizationReport(Page, tag)` wrappers and the match-group host.
- **h1c providers.** `route-scopes` (`RouteScope`, `angular-route-scope`) give each page its scoped services; a completeness
  spec covers the 29 routes.
- **h1d guards.** `route-security` has the guard, matcher, resolver and deactivator families with specs and a completeness
  spec that fails on any unregistered id or any anonymous guard in either tree.
- **h1e seams.** `router-seams` has the React Router-backed `WebRouterRef`, seams and product switcher.
- **Validation.** `web-react` 8, `react-core` 37, `apps/web` shell-flip + route-tree 248, bit-web route-tree 1, all pass;
  `tsc -p apps/web-react` and eslint on the touched trees are clean.
- **Not done here:** no browser check; h2 (mount) and h3 (build) are untouched.

## Package h2 completion — 2026-11-19

- `startWebReact({ flavor })` in `apps/web-react/src/start.tsx` is the one mount path. `apps/web-react/src/main.tsx` calls it
  with `oss`; `bitwarden_license/bit-web/src/main.tsx` calls it with `bit` and `bitReactShell` (commercial tree, loaders,
  service layers, runtime, scopes, deactivators). The `bit` flavor throws without its shell.
- Order: `startWebServices()` (container, headless Angular host, `bootstrap()`) finishes before the first render; the route
  table is built from the committed route-tree JSON; `createHashRouter` wraps it under a root route with
  `ReactRouterNavigationProvider` + `App`; `WebRouterRef.bind(router)` hands the router to the URL-bound seams; the tree
  renders under `ServicesProvider` + `RouterProvider`. A rejected guard (`GuardRejectedError`) steps back to the previous page.
- The React build does not read the `reactRoutes` dev flag: routes come from the committed tree (the dump spec forces the flag on
  only to record it). The flag stays in `development.json` for the Angular build until u32.
- Added `apps/web-react/src/start.spec.tsx` (3 tests: bit without shell throws; oss starts services, binds the router, renders;
  bit passes its service layers) and the Fetch API polyfill in `apps/web-react/test.setup.ts`.
- Validation: `web-react` 11 tests pass, `tsc` on `apps/web-react` and `bit-web/tsconfig.react.json` clean, eslint on
  `apps/web-react/src` clean. `tsc -p apps/web-react/tsconfig.spec.json` shows 2 errors that exist without this change
  (`test.setup.ts:4`, `ui/common/setup-jest.ts:13`). **Not run:** the app in a browser; webpack build is h3.

## Package h3 completion — 2026-11-19

- **Build targets** (in `apps/web/project.json`, all on the existing webpack base through `apps/web-react/webpack/react-build.js`):
  `oss-react`, `oss-react-dev`, `commercial-react`, `commercial-react-dev`, and the four `*-selfhost-react[-dev]` variants,
  plus matching `serve` targets for the dev ones. The entry is the React `main.tsx` (OSS: `apps/web-react/src/main.tsx`;
  commercial: `bitwarden_license/bit-web/src/main.tsx` through `webpack.react.config.js`, with the commercial SDK alias).
  The shared base is unchanged, so WASM/SDK, env config, locales, assets, the connector pages and the dev CSP headers are the
  same as the Angular build. The web vault has no service worker; the manifest is copied as before. The Angular plugin stays
  on for the Angular libs and islands until u32.
- **Rollback switch.** Pick the configuration: `nx build web -c oss` (Angular) or `-c oss-react` (React), and likewise
  `commercial` / `commercial-react`, `oss-selfhost` / `oss-selfhost-react`, with `-dev` for local. Ship the Angular
  configuration again to roll back; nothing else changes.
- **Verified:** `oss-react-dev`, `oss-react` and `commercial-react` build (exit 0; the dev build reports 274 warnings, all from
  Angular library and component sources). Output has the React `#root`, the `layout_frontend` body class, lazy page chunks,
  and the duo-redirect, sso, webauthn (plus fallback and mobile), redirect and proxy-cookie-redirect connector pages.
  Served statically, `index.html#/login` renders the login page, with the migrators and bootstrap running.
- **Memory:** run `nx` with `NODE_OPTIONS=--max-old-space-size=10240` (the `.npmrc` heap setting applies only to npm scripts);
  the default heap ran out of memory on the first build.
- **Not verified:** the self-host and `commercial-react-dev` builds, a prod build in a browser, login against a backend,
  and a CSP check on a deployed build (all part of i).
- **Open nit:** React Router logs `No HydrateFallback element provided` on first load; add one to the root route if the blank
  flash matters.

## Package i automated validation — 2026-11-19

The code and non-browser validation are complete. The unit is `needs-qa`, not `done`, because the managed runner denies both
local listener creation and browser process startup. Chromium fails before page creation with a macOS Mach-port permission
error; Firefox and WebKit also abort before page creation. This is an infrastructure failure, not a route assertion failure.

### Changes found by validation

- `startWebReact()` now marks `#root` with `data-app-shell="react"` after services and the router initialize. The u03 harness
  accepts that marker or Angular's retained `router-outlet`, so the static React loading shell cannot be mistaken for a
  booted app. The mount spec covers the marker.
- The u03 harness can serve a built vault through Playwright request routing with `SMOKE_STATIC_ROUTING=1`; its discovery
  selector now records test ids under either `app-root` or `#root`. Normal local-server and deployed-vault modes are unchanged.
- The React two-factor authenticator no longer gets its `window.QRious` type only by compiling the retired Angular component.
  The constructor is typed at the React use site; script loading, QR contents, error handling and timing are unchanged.

### Automated results

| Check                                                                              | Result                                                                                                  |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Full web Jest (React shell/layout/guard/route-tree plus retained Angular coverage) | **351 suites / 5,278 tests passed**                                                                     |
| `react-core` Jest                                                                  | **8 suites / 37 tests passed**                                                                          |
| `web-react` Jest                                                                   | **2 suites / 11 tests passed**                                                                          |
| Focused React two-factor Jest                                                      | **1 suite / 8 tests passed**                                                                            |
| React app + smoke TypeScript                                                       | **pass** (`apps/web-react/tsconfig.json`, `apps/web/smoke/tsconfig.json`)                               |
| ESLint on Package i source and harness files; Prettier; `git diff --check`         | **pass**                                                                                                |
| React builds                                                                       | **pass:** `commercial-react-dev`, `commercial-react`, `oss-selfhost-react`, `commercial-selfhost-react` |
| Angular rollback / u30 regression build                                            | **pass:** `commercial-dev` on the current source tree                                                    |

The production builds retain the shared assets, connector pages, WASM/SDK aliases and build-time CSP configuration. The
self-host OSS and commercial variants that h3 left open both compile successfully.

### Parity review: shell, layouts and guards

**Verdict: PARITY by source and automated coverage; browser confirmation pending.** No high or medium source difference was
found. The root message switch, logout order, initialization order, document title/language, focus rules, activity teardown,
route hierarchy, route data, named environment-selector slot, guard/matcher/resolver registry and deactivators are covered by
the passing suites and completeness tests. The intentional low differences already recorded in Packages e/g remain: DOM
listeners are cleaned up rather than overwriting `window.on*`, dead `previousUrl` state was omitted, and the stray template
text after the loading illustration was not reproduced. Angular islands and dialogs intentionally remain on the shared
headless host until u32.

### Needs manual QA before `done`

- Run the 131-route u03 logged-out suite against both `commercial-dev` and `commercial-react-dev`; compare URL, deep link,
  heading, title, errors, keyboard and focus behavior.
- Run the u17–u30 logged-in harnesses against the flipped build with test account, organization and provider ids; include
  Secrets Manager, provider and access-intelligence stub backends used by those units.
- Run the u30 coachmark tours (new-user and VFO1), including collapsed/open navigation anchors, spotlight placement and
  forced group expansion.
- Open a production deployment to verify CSP and connector returns, then exercise the Angular rollback build once in a
  browser. These checks need credentials/deployed services that are not present in this workspace.

## Package i browser validation — 2026-11-25

First run of the u03 logged-out suite in a real browser (Chromium, macOS, local HTTPS server). The
Angular build (`commercial-dev`) passed 131/131. The React build (`commercial-react-dev`) passed
**36/131** on its first run. The failures were real defects that the jsdom suites and the source
parity review could not see. All of them are fixed, each with a regression spec.

### Defects found and fixed

1. **Guard rejection on a first page load left the vault.** `ShellError` answered a rejected guard
   with `navigate(-1)`, which on a fresh tab leaves the site (`about:blank`). It was also the root
   route's `errorElement`, so a rejection unmounted the `App` shell and its message listener.
   Now the boundary sits on a pathless child of `Root` (the shell stays mounted), and with no in-app
   history it goes to `/` (where Angular's `authBlocked` handler sends the user).
   `apps/web-react/src/start.tsx`.
2. **zone.js reported every guard rejection as an unhandled error.** The loaders compile to zone's
   `Promise`, which flags a rejection before React Router's native `await` reaches it. Loaders now
   mark their promise handled (`withHandledRejection`), including match-group loaders.
   `libs/react-core/src/route-loaders.ts`, `route-table.tsx`.
3. **Redirects ran after their parents' guards.** Angular applies every `redirectTo` before any guard,
   so guards and `deepLinkGuard` see the final URL (`/tools` saves `/tools/generator`). React Router
   ran the guard loaders alongside the redirect. `webRouteDataStrategy` now applies a matched redirect
   alone, and redirect routes no longer carry guards. 11 routes.
4. **Relative redirects resolved against `/`.** `redirectTo: ''` on `risk-insights` went to `/`. The
   target is now resolved against the parent route's URL (`resolveRedirectTarget`); prefix redirects
   keep the unconsumed segments, `**` consumes them.
5. **Redirects pushed history entries.** Combined with (1) a rejected guard behind a redirect stepped
   back onto the redirect and looped. Angular's redirects don't add entries; they now use `replace()`.
6. **Resolver results were missing from route data.** Angular merges them into `data`; the React
   navigation adapter only read `handle.data`, so the trial pages lost their resolved `pageTitle`.
7. **Page pushes to `AnonLayoutWrapperDataService` were lost.** It is a plain `Subject`; React runs a
   page's mount effect before the layout's subscription. The wrapper now subscribes in the layout
   phase (`useLayoutObservable`, new in react-core).
8. **The headless Angular router followed the URL.** `withDisabledInitialNavigation()` still calls
   `setUpLocationChangeListener()`. With no routes, each hash change failed (NG04002) and the router
   then reset the URL to `/`. The host now detaches that listener (`detachRouterLocationListener`; a
   private field, guarded by a spec that fails if Angular renames it).
9. **Root services still used the headless router.** `providedIn: "root"` services that inject
   `Router` got the real Angular router: their navigations rewrote the hash behind React Router
   (accept-invite links ended on `#/`). Now built on the React Router-backed `Router` in one
   app-lifetime scope (`ROUTER_BOUND_ROOT_SERVICES`): `AcceptFlowService`, `BillingConstraintService`,
   `CoachmarkService`, `InviteLinkCalloutService`, `OrganizationWarningsService`, `UpgradeFlowService`;
   bit adds `ProviderWarningsService`.
10. **Encrypted-data migrations would never run.** `EncryptedMigrationsSchedulerService` runs them
    after a `NavigationEnd` onto a vault route; the headless router never emits one. It is now built on
    the React Router-backed `Router`, whose `events` map React Router navigations to `NavigationEnd`.
11. **Vault filter memory never recorded.** `VaultFilterMemoryService` records on Angular's
    `NavigationEnd`; the React restore guard read memory that nothing wrote. A React recorder
    (`useVaultFilterMemoryRecorder`, mounted in `Root`) now writes after each navigation, sharing one
    write chain with the guard's reads (`route-security/vault-filter-memory.ts`).

### Intentional differences (recorded in `route-manifest.ts` under `react`, applied to `*-react*` builds)

- `#/recover` now lands on `#/recover-2fa` ("Recover account two-step login"). Angular resolved the
  relative redirect among the frontend layout's children only, found nothing and fell through to
  login: a broken link. Matching it on purpose would ship the bug.
- `#/confirm-key-connector-domain` boots. The page still throws without an account (same error), but
  the React shell has already rendered, so the app no longer hangs on the Angular boot spinner.

### Results — 2026-11-25

| Check | Result |
| --- | --- |
| u03 logged-out smoke, `commercial-react-dev` | **131/131** (first run: 36/131) |
| u03 logged-out smoke, `commercial-dev` (Angular rollback build) | **131/131** |
| Jest: web / bit-web / vault / react-core / web-react | **5,289 / 1,868 / 2,777 / 44 / 13 passed** |
| ESLint on every changed file; `git diff --check` | **pass** |

### Owner QA — 2026-11-25

The logged-in harnesses (u17–u30), the u30 coachmark tours, and the production CSP, connector
(SSO, Duo, WebAuthn) and provider-route checks were performed by the owner, who reported them
complete. Their results are not recorded in this file.

### Smoke support added

`route-manifest.ts` accepts a per-route `react` override with a required `why`; `expectationsFor()`
applies it only to React builds, so the Angular baseline is unchanged.

## Risks

- Guard order and async timing: Angular runs `canActivate` in parallel per level, but redirects resolve by
  priority. Loaders run in parallel across levels. Characterize with specs before porting.
- Hash-URL compatibility: saved deep links, `returnUrl`, SSO/Duo/WebAuthn connector redirects, email links.
- Singleton drift between the Angular injector and the plain container (with option A) if a service ends up in both.
- Named outlets have no React Router equivalent; they become a layout slot driven by route `handle`.

## Rollback

Until h, nothing changes for users: everything is behind the current Angular router and `reactRoutes`. After h,
ship the Angular build again (it stays buildable until u32).
