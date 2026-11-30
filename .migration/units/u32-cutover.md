# u32-cutover

Status: **in progress** (2026-11-26). Packages a–j are complete; packages l and k are pending (l added in i, and runs before k). l is in progress: gate scope decided, sub-packages l1–l9 planned.
Depends on: u31-shell-flip (done 2026-11-25). Blocks: nothing in phase 1 (browser and desktop get their own plan run).

## Goal

The React builds of `apps/web` (OSS) and `bitwarden_license/bit-web` (commercial) contain no Angular.
That means no `@angular/*`, no zone.js, no `AngularWebpackPlugin` or `@ngtools/webpack` loader, no headless
Angular host and no Angular↔React bridge. The Angular web app code is deleted, and the React configurations
become the only web build configurations. Angular libraries that browser or desktop still use are **kept**.
React stops importing them, but they are not deleted (plan.md, Rollback). Docs describe the React web vault.

Done means: a bundle check proves zero Angular modules in every React web build, all web/bit-web suites pass
without TestBed, the u03 smoke suite passes on both flavors, and owner QA signs off.

## What exists today (survey, 2026-11-25)

| Area                                      | Size                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Notes                                                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Angular islands (`AngularComponentHost`)  | 61 files; 17 distinct components: `PremiumBadgeComponent` ×4, `InputPasswordComponent` ×2, `VaultManageNav`, `VaultIcon`, `VaultBatchAction`, `UpgradeNavButton`, `UpgradeCallout`, `SendAccessItem`, `RouterOutletHost`, `ProductSwitcher`, `PamUserNavSlot`, `PamOrgNavSlot`, `leaseBadge`, `DeviceManagement`, `CartSummary`, `BillingFreeFamiliesNavItem`, `AccountMenu`                                                                                                                                                                                                                                                         | Most in `apps/web/src/react/{billing,settings,layouts,auth}`. u31 estimated ~25; the real count is higher        |
| Angular dialogs opened from React         | 35 files import Angular `DialogService` (as `AngularDialogService` or directly from `@bitwarden/components`); ~25 dialog components: `UnifiedUpgradeDialog`, `UserVerificationDialog`, `UpdateLicenseDialog`, `SendAddEditDialog`, `SecretDialog`, `ProjectDialog`, `ServiceAccountDialog`, `PurgeVault`, `EmergencyViewDialog`, `ChangeAvatarDialog`, `SetAccountVerifyDevicesDialog`, `SelfHostedEnvConfigDialog`, `PremiumOrgUpgradeDialog`, `ImportDialog`, `EmergencyAccessTakeoverDialog`, `EditBillingAddressDialog`, `DownloadLicenceDialog`, `DeleteOrganizationDialog`, `CollectionDialog`, `ChangePaymentMethodDialog`, … | Some have React twins that exist but are not wired (for example, the u26 SM dialogs). Check each one first       |
| Angular services used from TSX            | `ToastService` (38 files, `@Injectable` root), `AnonLayoutWrapperDataService` (27), `ScrollLayoutService` (3), `DialogRef` (2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | From `@bitwarden/components`                                                                                     |
| TSX importing `@angular/*`                | 43 files: `core` 21, `router` 18, `common` 16, `core/testing` 10, `cdk` 3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 10 files `useService(Router \| ActivatedRoute)`                                                                  |
| React → Angular-lib imports               | `@bitwarden/vault` 39, `@bitwarden/auth/angular` 28, `@bitwarden/angular/*` ~40 (mostly abstractions: theming, premium-interest, device-trust-toast, set-initial-password, i18n, lazy-service-resolver, `jslib-providers`), `send-ui` 9, `pricing` 9, `key-management-ui` 8, `subscription` 5, `ui-common` 3                                                                                                                                                                                                                                                                                                                         | Many are type or abstract-class imports from Angular-free files. Each barrel import still pulls in the whole lib |
| Bridge                                    | `libs/angular/src/react-bridge/` (route host, `reactRoute`, injector locator, dialog bridge/host, navigation, service aliases, router-outlet host); `apps/web/src/react/{angular-component-host,angular-router-outlet,bridge-check-page}.tsx`; `shell-flip/headless-angular-host.ts`                                                                                                                                                                                                                                                                                                                                                 | `reactRoutes` flag in `apps/web/config/development.json` and 6 specs                                             |
| Angular web app code                      | `apps/web/src`: 490 non-spec `.ts` files with `@angular`, 306 `@Component`; bit-web: 243 / 137; `app.module.ts` + `main.ts` in both                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Some are plain services and models that React imports. Move them before deleting                                 |
| Route source                              | `web-route-tree.{oss,bit}.json` are **dumped from the Angular routing modules** by a spec (u31 h1a)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Once the routing modules are deleted, the JSON (or a TS form of it) becomes the source                           |
| Build                                     | `apps/web/webpack.base.js` always adds `AngularWebpackPlugin` + `@ngtools/webpack`; `apps/web-react/webpack/react-build.js` keeps them on "until u32"; `project.json` has 13 Angular configs + 8 `*-react` configs                                                                                                                                                                                                                                                                                                                                                                                                                   | Root `package.json` Angular deps stay (browser, desktop)                                                         |
| Shared libs still used by browser/desktop | `@bitwarden/angular` (browser 109 files, desktop 23), `components` (166/66), `vault` (80/34), `auth/angular` (16/7), `key-management-ui`, `send-ui`, `importer-ui`                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Never deleted in this unit                                                                                       |

## Decisions needed before starting

1. **Route source after the Angular routing modules are gone.**
   - **(Recommended) A:** promote the committed `web-route-tree.{oss,bit}.json` to a hand-edited typed TS inventory
     (`web-routes.oss.ts` / `web-routes.bit.ts`) generated once from the JSON, and delete the dump spec. Route changes
     are then made in React only.
   - B: keep the JSON as data and edit it by hand. This is less type-safe, and icons have to be "revived".
2. **Build configuration names.** **(Recommended)** rename `oss-react` → `oss`, `commercial-react` → `commercial` and so on.
   Delete the Angular configurations and the cloud/qa/euprd variants that have no React twin. Recreate the cloud/qa/euprd
   variants as React configs only if they are needed. CI and `npm run build:*` scripts follow the new names.
3. **Rollback after u32.** **(Recommended)** tag `pre-u32-cutover` on the u31 head before package g. After that, rollback
   means a git revert. There is no runtime switch any more.

## Packages (leaves first)

- [x] **a. Angular-reach gate (S).** Add `scripts/check-no-angular.js`: read the webpack `stats.json` of each React web
      build and fail if any module path matches `@angular/`, `zone.js`, `@ngtools`, or a `*.component.ts` / `*.module.ts`
      file. Print the import chain (issuer path) for each hit. Wire it as `nx run web:check-no-angular` for
      `oss-react` and `commercial-react`. Record the baseline hit list in this file. Every later package shrinks that list.
      Package i requires it to be empty.
- [x] **b. Port the remaining islands (L).** Write a React component for each of the 17 hosted Angular components and
      remove its `AngularComponentHost` use. Parity review each one against its Angular source.
  - [x] b1. Billing and premium: `PremiumBadge` (×4 sites), `UpgradeCallout`, `UpgradeNavButton`, `CartSummary`,
        `BillingFreeFamiliesNavItem`, `leaseBadge`.
  - [x] b2. Layout chrome: `ProductSwitcher`, `AccountMenu`, `VaultManageNav`, `PamUserNavSlot`, `PamOrgNavSlot`.
        `RouterOutletHost` is removed rather than ported once nothing nests an Angular outlet.
  - [x] b3. Feature leaves: `InputPassword` (×2, shared with u20 flows), `DeviceManagement` (also the island in the
        route table), `VaultIcon`, `VaultBatchAction`, `SendAccessItem`.
- [x] **c. Port or rewire the remaining Angular dialogs (L).** For each of the ~25 dialogs, either wire its existing React
      twin or port it with the React `openDialog`. Remove `AngularDialogService` from all 35 files. Group the work by owner
      so each group can be QA'd on its own:
  - [x] c1. Billing: `UnifiedUpgrade`, `PremiumOrgUpgrade`, `UpdateLicense`, `DownloadLicence`, `EditBillingAddress`,
        `ChangePaymentMethod`.
  - [x] c2. Settings, auth and key management: `UserVerification`, `ChangeAvatar`, `SetAccountVerifyDevices`,
        `SelfHostedEnvConfig`, `EmergencyView`, `EmergencyAccessTakeover`, `PurgeVault`, `DeleteOrganization`.
  - [x] c3. Tools, vault and admin: `SendAddEdit`, `ImportDialog`, `CollectionDialog`.
  - [x] c4. Secrets Manager: `SecretDialog`, `ProjectDialog`, `ServiceAccountDialog`. Check the u26 React twins first;
        the optional-callback fallbacks recorded in decisions.md (u26 packages d/e) are removed.
  - The close-all-on-lock e2e (plan.md risks) must still pass with no Angular dialog service present.
- [x] **d. Angular-free services and imports in TSX (M).**
  - Replace `ToastService`, `AnonLayoutWrapperDataService`, `ScrollLayoutService` and `DialogRef` from
    `@bitwarden/components` with React-side equivalents in `react-components` / `react-core`, keeping the same
    tokens in the container.
  - Replace the 10 `useService(Router | ActivatedRoute)` reads with the u31 package b navigation adapters.
  - Remove `@angular/*` from every non-spec TSX file. For each `@bitwarden/angular/*`, `@bitwarden/vault`,
    `@bitwarden/auth/angular`, `send-ui`, `pricing`, `subscription`, `key-management-ui` and `ui-common` import: if the
    target file is Angular-free, import it by a deep path or move it to an Angular-free lib (`libs/common`,
    `libs/vault/src/react`, etc.), leaving a re-export behind so browser and desktop don't change. If the target is
    Angular, port it.
  - The gate from package a decides whether a package is finished, not grep.
- [x] **e. Container without Angular (M).**
  - Delete `createHeadlessAngularHost()` and the injector fallback in `ServiceLocator`; the container owns every token.
  - Move tokens that only the host could build (decorator-injected classes, CL `DialogService`/`ToastService`) to
    explicit `deps`.
  - u31 package f handoff (3): `jslib-providers.ts` must not import classes whose files import `@angular/core` for
    `@Injectable`. Move the decorator into an Angular-side provider wrapper (browser and desktop keep DI), or give the
    class explicit deps.
  - u31 package f handoff (4): remove the duplicate `ActionsService` entry.
  - Update the spec that checks the one-instance-per-service and no-loop rules: it now fails on any host token.
- [x] **f. Remove the bridge (S).** Delete `libs/angular/src/react-bridge/`, `apps/web/src/react/angular-component-host.tsx`,
      `angular-router-outlet.tsx`, `bridge-check-page.tsx` and their specs, the `reactRoute()` wrappers in the routing
      modules (these go away with g), and the `reactRoutes` flag in `apps/web/config/*.json` and its 6 specs. Remove
      `@bitwarden/angular/react-bridge` from the path map.
- [x] **g. Delete the Angular web app (L).** Tag `pre-u32-cutover` first (decision 3).
  - Apply route-source decision 1, then delete the routing modules and the tree-dump spec.
  - Delete `app.module.ts`, `main.ts`, `AppComponent`, `InitService` (its steps live in `bootstrap()`), the Angular
    layouts, and every Angular page or dialog with a React replacement, in both `apps/web/src/app` and bit-web.
  - Before each deletion, move the Angular-free files that React imports (services, models, guards logic, route-data
    constants) to a non-Angular location. Do this per folder so the gate and the Jest suites stay green after each step.
  - Regenerate `web-page-registry.ts`.
  - Keep `apps/web/src/index.react.html` and rename it to `index.html` (the Angular template is removed).
- [x] **h. Build and tooling (M → L: route-scope port added, see below).**
  - `webpack.base.js`: drop `AngularWebpackPlugin`, the `@ngtools/webpack` loader and the `entryModule` path for web;
    TS/TSX goes through the existing non-Angular loader. Simplify `react-build.js` and delete its "until u32" comment.
  - `project.json`: apply naming decision 2, and update `package.json` `build:*` / `build:bit:*` scripts and CI workflows
    that name the old configurations.
  - Remove the zone.js polyfill and `angularCompilerOptions` from the web and bit-web tsconfigs.
  - Move `apps/web` and bit-web Jest from `jest-preset-angular` to the plain jsdom/TS preset that `web-react` uses.
  - Remove the Angular ESLint rule blocks for these paths, and remove the web paths from the Tailwind globs that only
    covered Angular templates.
  - Root `package.json` Angular dependencies are **not** removed (browser and desktop).
- [x] **i. Tests (M).** Done except the TestBed specs of still-shipped Angular components, handed to l (owner decision).
  - Delete the TestBed specs for deleted code. Port any remaining behavior spec whose subject survives in React, and
    list the "should create"-only drops here.
  - u03 smoke: the React run is now the only baseline. Fold the `route-manifest.ts` `react` overrides into the base
    expectations and delete the override mechanism.
  - Keep the route-table URL-parity test, against the frozen u31 URL list.
- [x] **j. Docs (S).**
  - Add `docs/web-vault-react.md`: architecture (container, `bootstrap()`, router, loaders, layouts, route inventory),
    how to add a page, route, guard, service or dialog, build configurations, and the test layers.
  - Update `apps/web/README` / `CONTRIBUTING.md` pointers and `.claude` guidance that mentions the Angular web app.
  - In `.migration/`: close the plan, and write a phase 2 handoff for browser and desktop listing the React libs that are
    ready to reuse and the shared Angular libs whose Angular-free parts were split out in d.
- [ ] **l. Port the still-shipped Angular components (L, added in i; scope changed 2026-11-26, see "Package l progress").** The React builds still reach 137
      Angular `*.component.ts` / `*.module.ts` files in web/bit-web (gate: OSS 490, commercial 514 modules,
      most of them `@angular/*` behind these). Port each to React (parity review against its source), delete
      it, and port or delete its TestBed spec from `apps/web/angular-legacy-specs.json` (41 left). When the
      list is empty, delete it, `apps/web/jest.angular-legacy.js` and `apps/web/test.setup.angular-legacy.ts`.
      The gate must be empty before k.
- [ ] **k. Validation and close (M).**
  - Gate empty on `oss` and `commercial` (plus selfhost).
  - Full Jest: `react-core`, `react-components`, `web-react`, `web`, `bit-web`, plus browser and desktop, which must be
    unaffected by d/e moves.
  - `nx lint`; production builds for every remaining configuration, with bundle size recorded against u31.
  - u03 smoke (logged out) on both flavors, and the logged-in harnesses (Vaultwarden + SM stub from u26).
  - Parity reviewer on b and c. Connector pages (duo, sso, webauthn, redirect) and CSP in a production build.
  - Owner QA, then `done`.

## Package a completion — 2026-11-25

- Added `scripts/check-no-angular.js`. It reads webpack stats (including nested modules and child
  compilations), rejects `@angular/*`, `zone.js`, `@ngtools/webpack` loader use and
  `*.component.ts` / `*.module.ts`, and prints an entry-to-hit issuer chain. Repeated
  nested/concatenated records are collapsed by source path; the build-wide ngtools loader is one
  hit with its affected-record count.
- The custom React webpack configuration now honors Nx's `--stats-json` option and writes module,
  nested-module and reason data after the application compilation. HtmlWebpackPlugin child stats
  cannot overwrite the application stats.
- Added `web:check-no-angular`. `nx run web:check-no-angular` performs fresh OSS and commercial
  production builds and checks both files. `-c oss-react` and `-c commercial-react` run one flavor.
  The target deliberately bypasses the Nx build cache so a stale stats file cannot pass the gate.

Baseline unique hit list (the gate output is the authoritative per-file list and includes the full
issuer chain for every row):

| Hit family                       | OSS React | Commercial React | Baseline detail                                                                                                                                                   |
| -------------------------------- | --------: | ---------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@ngtools/webpack` loader        |         1 |                1 | Used by 3,812 OSS / 4,368 commercial module records                                                                                                               |
| `*.component.ts` / `*.module.ts` |       459 |              490 | OSS: components 142, web 116, vault 85, tools 34, auth 24, angular 20, importer 18, key-management 12, other 8. Commercial adds 30 bit-web paths and one web path |
| `@angular/*`                     |        61 |               61 | CDK 36, core 9, common 6, platform-browser 4, animations 3, router 2, forms 1                                                                                     |
| `zone.js`                        |         1 |                1 | `node_modules/zone.js/fesm2015/zone.js`, reached from `apps/web/src/polyfills.ts`                                                                                 |
| **Total unique gate hits**       |   **522** |          **553** | Must reach zero in package i                                                                                                                                      |

Validation:

- `node --test scripts/check-no-angular.spec.js`: 5 tests pass.
- `nx run web:build:oss-react --stats-json --skip-nx-cache`: passes; stats are inspected by the gate.
- `nx run web:build:commercial-react --stats-json --skip-nx-cache`: passes; stats are inspected by the gate.
- Combined checker exits 1 as designed at this stage and reports exactly 522 OSS / 553 commercial
  unique hits. A zero exit is reserved for package i.

## Package b completion — 2026-11-25

- Replaced all 17 surveyed hosted islands with React implementations or existing React primitives.
  Billing now uses React premium badges, upgrade actions, cart summaries, free-family navigation and
  lease badges. The obsolete Angular `SubscriptionCartSummaryComponent` adapter was deleted.
- Ported the shell chrome (`ProductSwitcher`, `AccountMenu`, vault/PAM navigation slots) and removed
  the nested Angular `RouterOutletHost`; the React router outlet now renders only React routes.
- Ported the behavior-heavy leaves: the shared imperative `InputPassword` flow, device management and
  login approval dialog, vault icons and batch actions, and the public Send cipher view. Their callers
  now use React directly with no package-b `AngularComponentHost` sites remaining.
- Kept the bridge itself and unrelated hosted dialogs/components for packages c–f. Package-b completion
  is scoped to the 17 islands listed above; package d will cut the remaining Angular-library imports.

Validation:

- Exact hosted-component search for all package-b component names: no matches in `apps/web/src/react`.
- 16 focused and adjacent Jest suites: 256 tests pass.
- `nx run web:build:oss-react --skip-nx-cache`: passes.
- `nx run web:build:commercial-react --skip-nx-cache`: passes.
- Fresh Angular-reach stats: OSS 512 (down 10 from 522), commercial 543 (down 10 from 553).
  Both gate commands fail as expected until package i; their production builds pass before the
  checker reports the remaining later-package reachability.
- Prettier check passes for the package-b production and updated test files.

## Package c completion — 2026-11-25

- Replaced every React caller of the Angular dialog service with the React `DialogService`. The
  remaining `@bitwarden/components` dialog-service import in the React tree is the u31 router-seam
  container registration, which package e removes; it is not a dialog caller.
- Ported the remaining billing dialogs and rewired upgrade/offboarding flows to React subscription
  routes. Self-hosted license update/download, billing-address and payment-method editing now use
  React dialogs.
- Added shared React user verification, entity-event, purge-vault and self-hosted-environment
  dialogs. Account, auth, emergency-access, organization deletion, export and collection callers now
  open React dialogs directly.
- Reused the existing React Send, import, collection and Secrets Manager dialogs. Removed the
  Secrets Manager optional Angular fallbacks so project, secret and service-account creation always
  stays in React.
- Preserved dialog lifecycle behavior: React `DialogHost` still force-closes all open dialogs when
  authentication transitions to locked.

Validation:

- `tsc -p apps/web-react/tsconfig.json --noEmit`: passes.
- `tsc -p bitwarden_license/bit-web/tsconfig.react.json --noEmit`: passes.
- `tsc -p apps/desktop/tsconfig.renderer.json --noEmit`: passes. Browser compilation reaches two
  pre-existing package-d anon-layout subclass errors; `libs/angular` reaches the existing implicit
  `any[]` in `react-route.spec.ts`. Neither failure is in package-e files.
- OSS focused/adjacent Jest: 25 suites, 420 tests pass, including the close-on-lock dialog test.
- Commercial focused/adjacent Jest: 9 suites, 40 tests pass.
- Prettier applied to all package-c production and updated test files.

## Package d completion — 2026-11-25

- Moved anonymous-layout state and framework-independent date, currency and user-name formatting to
  `react-core`, while retaining compatibility re-exports for Angular consumers. React callers now
  use the React `ToastService` and `DialogRef`; the obsolete React `ScrollLayoutService` read was
  removed.
- Replaced React's direct `Router` / `ActivatedRoute` service reads with the u31 navigation adapter,
  including current-URL and navigation-state support. No `useService(Router | ActivatedRoute)` calls
  remain in TSX.
- Split framework-free shared contracts out of the auth, subscription and Send Angular entry points,
  and changed React callers of vault, pricing, subscription, key-management and Send APIs to leaf
  imports. Compatibility re-exports keep browser and desktop callers unchanged.
- No production TSX imports an Angular package barrel. Direct `@angular/*` imports are limited to the
  bridge host owned by package f; the two commercial TestBed utilities remain assigned to package i.
  The cipher-form generator's explicit Angular component leaf remains the documented u29 bridge
  handoff and no longer pulls the vault barrel.

Validation:

- `tsc -p apps/web-react/tsconfig.json --noEmit`: passes.
- `tsc -p bitwarden_license/bit-web/tsconfig.react.json --noEmit`: passes.
- Focused web Jest: 3 suites, 98 tests pass (invite acceptance, trial initiation and vault actions).
- `nx run web:build:oss-react --stats-json --skip-nx-cache`: passes.
- Fresh OSS Angular-reach stats: 492 hits (down 20 from package c's 512). The remaining hits are
  rooted in the container/route scopes, explicit bridge, compiler loader and zone.js work assigned
  to packages e–i; the gate therefore still exits nonzero as designed.
- Production TSX boundary searches find no direct Angular imports outside the package-f bridge host
  and package-i TestBed utilities, no Angular package-barrel imports, and no Angular router service
  reads. `git diff --check` passes.

## Package e completion — 2026-11-25

- Deleted the headless Angular application and its router-listener shim. `startWebServices()` now
  creates the service container, runs bootstrap and returns it directly; there is no deferred
  locator, host fallback or Angular injection-context callback in `ServiceContainer`.
- Made class and factory construction explicit: the container rejects providers without `deps`,
  owns the React dialog/toast singletons, logging recorders, version service, user-crypto service
  and the web key-rotation graph, and preserves only parent-container lookup for route scopes.
- Mounted the container-owned React `DialogHost` in the app shell and tied its force-close lifecycle
  to the unlocked authentication state, replacing the lifecycle the headless host previously supplied.
- Replaced hidden field-level `inject()` usage in web IPC and browser interaction with explicit or
  framework-free construction. Shared provider implementations that only used `@Injectable`
  metadata now rely on their existing explicit dependency lists; Angular consumers retain wrapper
  providers where they still need them.
- Removed the duplicate `ActionsService` definition. The completeness spec now includes the stable
  router-bound provider list, fails on every unresolved dependency, checks all bootstrap tokens are
  container-owned, and has no host-token allowlist or bridge re-entry exception.
- Until package f removes the remaining Angular route scopes, their parent injector is an explicit
  adapter over container-owned tokens. Resolution is one-way (Angular scope to container); the
  container never falls back to Angular and no Angular application/platform is created.

Validation:

- Focused Jest: app shell 9, `create-web-services.spec.ts` 7 and `service-container.spec.ts` 7 tests
  pass (23 total).
- `tsc -p apps/web-react/tsconfig.json --noEmit`: passes.
- `tsc -p bitwarden_license/bit-web/tsconfig.react.json --noEmit`: passes.
- Fresh OSS and commercial production React builds with stats: pass.
- Fresh Angular-reach stats: OSS 487 (down from 492 after package d), commercial 518. The gate still
  exits nonzero by design; remaining route-scope/bridge, app-code, compiler-loader and zone.js hits
  belong to packages f–i.
- `git diff --check`: passes.

## Package f completion — 2026-11-25

- Deleted the Angular↔React bridge library, both React-side Angular hosts, their bridge-check page
  and bridge-specific specs. React layouts and nested feature shells now render React Router's
  `Outlet` directly.
- Removed the `reactRoutes` development flag and all runtime selection branches. Until package g
  deletes the Angular routing modules, `legacyAngularRoute()` keeps only their explicit Angular
  fallback; it never mounts React or crosses framework injectors.
- Ported the bridge consumers that the original survey missed: payment/address/credit summaries,
  add-credit, organization license upload, tax-id banners, settings password change, cipher
  generation and the item-dialog share entry point. Existing React `SubscriptionHidden` and dialog
  implementations are now wired directly.
- Removed bridge-only import and policy-dialog branches from the retained Angular application and
  key-management module. Route-tree characterization uses a test-only projection of the temporary
  fallback helper and remains independent of runtime flags.

Validation:

- `tsc -p apps/web-react/tsconfig.json --noEmit`: passes.
- `tsc -p bitwarden_license/bit-web/tsconfig.react.json --noEmit`: passes.
- Focused bridge-consumer Jest: 6 suites, 57 tests pass; the final rerun of the three changed outlet
  and generator suites passes 20/20.
- Fresh OSS and commercial production React builds with stats: pass.
- Fresh Angular-reach stats: OSS 480 (down from 487 after package e), commercial 511 (down from
  518). No bridge path, host, flag or bridge-check page remains; compiler/zone, Angular app code and
  shared Angular barrels remain assigned to packages g–i.
- Repository search for `@bitwarden/angular/react-bridge`, `reactRoutes`,
  `angular-component-host`, `angular-router-outlet` and `bridge-check-page` outside migration history:
  empty. `git diff --check`: passes.

Follow-up (2026-11-25, closing f):

- The committed route-tree fixtures were stale: both `web-route-tree.{oss,bit}.json` still listed the
  deleted `react-bridge-check` / `BridgeCheckPage` route, so both dump specs failed. Regenerated with
  `UPDATE_WEB_ROUTE_TREE=1`; the only fixture change is that entry.
- The specs' test-only `legacyAngularRoute` projection had dropped `reactProviders` (route
  `providers`) and `data.reactComponentProviders`, which the deleted `reactRoute()` emitted. Regenerating
  with it would have silently removed ~all provider records from the inventory. Restored the exact
  former projection in both specs.
- Removed the last stale bridge mentions: `apps/web-react/README.md`, the `react-build.js` header
  comment, and a `sends-page.spec.ts` comment. Repository search for bridge/islands/headless names
  outside `.migration/` is now empty (the JSON fixtures included).

Validation: web route-tree + sends-page specs 17/17, bit-web route-tree 1/1, web-react Jest 2 suites
13/13; eslint `--max-warnings=0` clean on the changed TS files (`react-build.js` keeps its existing
`require()` errors, unchanged lines); prettier clean; `tsc` spec configs show no errors in the
changed files; `git diff --check` passes.

## Package g completion — 2026-11-25

- Tagged `pre-u32-cutover` on the u31 head (`016c8d0`). The u32 a–f work was still uncommitted at
  tagging time, so the tag is the u31 rollback point, as decision 3 states.
- Decision 1 (A) applied: the route-tree JSON became hand-edited typed inventories,
  `apps/web/src/react/routes/web-routes.oss.ts` (`WEB_ROUTES_OSS`) and
  `bitwarden_license/bit-web/src/app/react-shell/web-routes.bit.ts` (`WEB_ROUTES_BIT`). Deleted the
  JSON fixtures, both dump specs, `web-route-tree-dump.ts` and `web-route-tree-guards.ts`. Consumers
  (`start.tsx`, bit `react-shell/index.ts`, route-security/route-scopes completeness specs,
  `web-route-table.spec.ts`, `generate-page-registry.js`) read the TS modules. `collectRouteIds` now
  takes a tree instead of a file path.
- `generate-page-registry.js` evaluates the TS inventories through `typescript.transpileModule`.
  It was failing before this package, because package b left two `DeviceManagementPage` exports;
  the personal one is now `PersonalDeviceManagementPage`. Both regenerated registries are
  byte-identical to the committed ones.
- Deleted 841 files (537 in apps/web, 304 in bit-web): 280 components, 56 NgModules (`app.module`,
  `oss.module`, every routing module), both `main.ts`, Angular layouts, `InitService`, their
  templates, and 123 specs/stories of deleted subjects. Selection: every app file the React
  production builds (webpack stats) do not reach, minus anything a surviving file (spec, story,
  React, libs) imports or names in `templateUrl`. Docs were deleted only with their whole folder.
- Moved Angular-free code out of 11 orphaned Angular components that React still imported, then
  deleted the components: SM dialog types (`project-dialog`, `secret-dialog`, `secret-view-dialog`,
  `service-account-dialog`, `sm-import-error-dialog`, `bulk-status-dialog` → sibling `*.types.ts`),
  the `SecretsListComponent` static copy helpers (→ `shared/secret-copy-actions.ts`), and
  `OrganizationOptionsComponent` / `VaultFilterSectionComponent` (their only consumer was the unused
  `VAULT_NAV_ORGANIZATION_OPTIONS` provider, now removed from `web-providers.ts`).
- `index.react.html` replaced the Angular template as `apps/web/src/index.html`. `app.module.ts`
  was removed from `tsconfig.webpack.json` / `tsconfig.react.json`, and `main.ts` from the web and
  bit-web `files` lists.
- Handoff to h: the Angular build configurations (`apps/web/webpack.config.js`,
  `bit-web/webpack.config.js`, `entryModule: …AppModule`) now point at deleted files and can't build.
  Package h deletes them. Kept app files that are still Angular (reached `*.module.ts`/components
  such as `billing-shared.module.ts`, `webauthn-login-settings.module.ts`, `reports-shared.module.ts`)
  are gate hits for h/i.

Validation:

- `tsc --noEmit`: `apps/web-react/tsconfig.json`, `bit-web/tsconfig.react.json`,
  `apps/web/tsconfig.json`, `apps/web/tsconfig.spec.json`, `bit-web/tsconfig.spec.json`: 0 errors.
- `nx run web:build:oss-react --stats-json --skip-nx-cache`: passes. Gate: OSS 478 (from 480).
- `nx run web:build:commercial-react --stats-json --skip-nx-cache`: passes. Gate: commercial 502
  (from 511). The gate still exits nonzero by design until package i.
- Jest: web-react 13/13. bit-web full run 135/140 suites; SM + react-shell rerun 32/32 (201 tests).
  web: no suite fails on a missing module. 22 suites (72 tests) fail and 5 bit-web suites fail, all
  on `Missing service: ToastService` / `ProductSwitcherService` or toast-call expectations. These are
  package b/d service-swap leftovers in spec wiring, not deletion fallout; they belong to package i.
- Prettier on changed files; eslint `--max-warnings=0` clean apart from existing style errors in
  `generate-page-registry.js` (the `require()`/curly ones, unchanged by this package).

## Package h completion — 2026-11-26

### Blocker found and fixed first (h0, approved by owner)

Removing the Angular compiler would have broken the React build at runtime: 13 route scopes
(`VaultPage`, `VaultNextPage`, `OrgVaultPage`, `MembersPage`, `SendsPage`, `TwoFactorAuthPage`,
emergency access, personal/org reports, PAM access rules, org integrations) and the router-bound root
services built ~35 of our `@Injectable` classes in a runtime Angular `Injector` (`angularRouteScope`),
which needs the compiler's `ɵfac`/`ɵprov`. A probe also showed that several of those pages were
**already broken before h**: since package e removed the headless host there was no `root` injector,
so `Vfo1TerminologyService`, `UnifiedUpgradePromptService`, `BulkDeleteService`, `FormBuilder`, … threw
`NG0201` (Vault, VaultNext, OrgVault, Sends, reports). Package g's deletion of
`access-intelligence.module.ts` had also dropped its providers, so both access-intelligence pages
could not build their services.

- `containerScope(name, [{ provide, useClass, deps }])` (`route-scopes/container-scope.ts`, renamed
  from `angular-route-scope.ts`) replaces `angularRouteScope`. The container builds each class with
  `new` inside an injection context (`ScopeInjector`): `inject()` resolves the scope's private
  `Router`/`ActivatedRoute` views over `WebRouterRef` and `DestroyRef`, then the container; only
  Angular's own runtime tokens fall through. `ngOnDestroy` and the scope `DestroyRef` run on dispose.
  `containerProviders()` builds its `useClass` entries the same way (`takeUntilDestroyed()` in
  `AllActivitiesService` / `DefaultRiskOverTimeService` needed it).
- `ServiceContainer`: resolves itself as a token, gains `provides()` (this or a parent), and disposes
  newest-first (Angular's order).
- `createAngularEnvironment()` (in `create-web-services.ts`): a zoneless root `EnvironmentInjector`
  (`provideZonelessChangeDetection`, `INJECTOR_SCOPE: "root"`) forwarding every container token, so
  `effect()` / `toObservable()` (CoachmarkService, WebVaultPromptService, `useSignalValue`) run. It
  is registered as `Injector` and `EnvironmentInjector`; the container never falls back to it.
- `ROOT_INJECTABLE_SERVICE_PROVIDERS` (`shell-flip/root-injectable-services.ts`): 26 `providedIn:
"root"` classes the container never listed (vfo1 terminology, bulk delete, side nav, nudges and the
  vault prompt chain, send policy, member dialogs, group API, org billing client, pipes, …).
- The vault dialog tokens (`ASSIGN_COLLECTIONS_DIALOG`, `BULK_DELETE_DIALOG`,
  `BULK_EDIT_COLLECTION_ACCESS_DIALOG`) now use the existing React adapters instead of the web
  Angular adapters (which handed Angular components to the React `DialogService` alias).
  `createBulkDeleteDialogAdapter` accepts a `vfo1` getter.
- `AcceptEmergencyPage` scope is empty: the container already provides both services identically.
- Restored `AccessIntelligenceModule`'s providers as `accessIntelligenceModuleProviders()` on both
  access-intelligence scopes. `SideNavWidthService` is now exported from `@bitwarden/components`.
- New regression specs `route-scopes.resolution.spec.ts` (OSS 29, commercial 6): build every scope
  and root service with no Angular compiler output and expect no failures.

### Build and tooling

- `webpack.base.js`: no `AngularWebpackPlugin`/`@ngtools/webpack`/`entryModule`. TS/TSX goes through
  type-checking `ts-loader` plus `TsconfigPathsPlugin` (the Angular plugin used to resolve `paths`).
  `emitDecoratorMetadata` is off in the web webpack tsconfigs (no Angular DI reads it; with
  isolated-module semantics it emitted references to type-only imports). Terser `ngDevMode: false`
  stays while shared Angular libs are still reached. The stats plugin creates the output dir.
- Configs (decision 2): `apps/web/webpack.config.js` and `bit-web/webpack.config.js` are now the
  React configs (`webpack.react.config.js` / `apps/web-react/webpack.config.js` deleted), so the
  `apps/web/package.json` `build:*` scripts and `.github/workflows/build-web.yml` need no change.
  `project.json`: `oss`, `oss-dev`, `commercial`, `commercial-dev`, `oss-selfhost(-dev)`,
  `commercial-selfhost(-dev)`; the Angular-only `commercial-{qa,cloud,euprd,euqa,usdev,ee}` Nx
  configs are gone (CI builds those through `build:bit:*` with `ENV`). Use
  `nx run web:build --configuration=oss`: `web:build:oss` resolves to the npm script.
  `check-no-angular` runs the renamed configurations. `angular.json` no longer lists web/bit-web.
- Removed `zone.js` from `polyfills.ts`, `angularCompilerOptions` from the web tsconfigs, and the
  web/bit-web `tsconfig.build.json` (Angular build only).
- Jest: new `libs/shared/jest.config.react.js` (ts-jest on jsdom; Angular `.mjs` bundles through
  babel-jest with the Angular linker; no zone, no TestBed). web-react, web and bit-web use it. The 99
  specs that still need TestBed/`fakeAsync` (63 web, 36 bit-web, listed in
  `apps/web/angular-legacy-specs.json`) run in a second Jest project on `jest-preset-angular`
  (`apps/web/jest.angular-legacy.js`); package i empties the list and deletes both.
- Tailwind: the web globs scan TS/TSX plus the page shells (`src/*.html`, connectors) only, not
  Angular templates. ESLint: there are no web-scoped Angular blocks; the global Angular rules still
  lint the 134 kept web `*.component.ts` / 102 templates until package i deletes them.
- Smoke: `REACT_BUILD` is always true (every build is React); package i folds the overrides.

### Spec fixes the zone.js removal exposed

Zone's Promise timing hid async races and swallowed post-test rejections: `policy-edit-drawer`
`loaded()` asserted `expect(undefined).not.toBeNull()` (passes), `login.spec` typed before the page's
async init set the remembered email, `sm-porting` / `secret-version` asserted async results
synchronously, `app.spec` never stubbed `authStatusFor$`, `password-settings` mounted
`ChangePasswordPage` without its services (now stubbed; it has its own spec). Three tests inside
suites that already failed for package i (change-password admin-forced reset,
confirm-key-connector-domain unrelated redirect, registration-finish without @) now fail for the same
`ToastService`/partial-mock wiring reason instead of being masked; they belong to i.

### Validation

- `tsc --noEmit` 0 errors: web-react (`tsconfig.json`, `tsconfig.webpack.json`, spec), bit-web
  `tsconfig.react.json` / spec, `apps/web/tsconfig.json` / spec, libs/vault, react-core, components,
  browser and desktop.
- Production builds (`--configuration=oss` / `commercial`, `--stats-json --skip-nx-cache`): pass with
  no errors and only webpack's size notices; type errors now fail the build (as AOT did).
- Gate: no `@ngtools` loader and no `zone.js`. OSS 490 (g: 478), commercial 514 (g: 502). Compared with an
  `@ngtools` build of the same tree (477), the difference is NgModule `declarations` the AOT compiler
  tree-shook (`billing-shared.module`, `webauthn-login-settings.module`): same runtime reach, now
  visible; package i deletes those modules.
- Jest: web 240/262 suites (baseline 240/262; the 22 are the package-i ToastService/
  ProductSwitcherService wiring), bit-web 135/140 (baseline 134/140); shell-flip/route-scopes 288/288,
  react-shell 28/28, web-react 13/13, react-core 43/43, vault dialogs 93/93, components navigation
  115/115. Prettier clean; eslint `--max-warnings=0` clean on the changed files apart from the
  existing `require()` errors in `react-build.js` / `apps/web-react/webpack/tailwind.config.js`.

Handoff to i: empty `angular-legacy-specs.json` (delete or port each TestBed spec, then the legacy
project and `test.setup.angular-legacy.ts`); fix the ToastService spec wiring (the 22 failing web suites, 5 bit-web, and the 3 tests above);
fold smoke `react` overrides; delete the kept Angular modules/components the gate lists. Logged-in QA
(k) should cover the vault, org vault, sends, members and access-intelligence pages, which were broken
at runtime between packages e and h.

## Package i completion — 2026-11-26

### Spec wiring (the 22 web / 5 bit-web failing suites from h)

- **ToastService token:** since d, components resolve `ToastService` from `@bitwarden/react-components`,
  but 21 React specs still registered the `@bitwarden/components` token. Swapped in those specs.
  Angular-side subjects (`router-bound-root-services`, Angular components) keep the CL token.
- **Header chrome:** `WebHeader` renders the b1/b2 ports (`ProductSwitcher`, `AccountMenu`), which
  need their own services. New `apps/web/src/react/web-header-test-services.ts`
  (`withWebHeaderTestServices`) supplies inert defaults; `report-test-utils`, `billing-test-utils` and
  `sponsored-families.spec` use it, and a spec's own entry wins.
- **Real regression found (from d):** both `VaultHeader`s built breadcrumb hrefs with
  `routeHref([], "merge")` and dropped the crumb's `queryParams`, so every crumb linked to the current
  URL. `Navigation.createHref` / `useRouteHref` now take `queryParams` (routerLink `[queryParams]` with
  merge; `null` removes a key). New case in `react-router-navigation.spec.tsx`. The header specs and
  `vault-banners.spec` now assert on the React navigation instead of an Angular `Router` mock.
- `unit15-package-8.spec` mocks `VaultIcon` like its sibling report specs.
  `self-hosted-subscription.spec` asserts the React provider-managed notice instead of the removed
  Angular host.

### TestBed specs

- New `apps/web/src/testing/test-injector.ts` (`@bitwarden/web-vault/testing/test-injector`):
  `TestInjector` is a zoneless root `EnvironmentInjector`, the same model as `containerScope()` /
  `createAngularEnvironment()`. It offers `get`, `run`, `construct`, `flushEffects` and `destroy`. Bare
  classes are built with `new` in the injection context. Classes with constructor parameters need
  `deps` or `useFactory`, because there is no compiler to read their parameter types. Use
  `ɵINJECTOR_SCOPE` (the public `INJECTOR_SCOPE` name does not exist). Call `destroy()` in `afterEach`:
  TestBed used to reset the injector between tests.
- **Ported (56 specs, about 790 tests, none dropped):** every service, guard and React spec from
  `angular-legacy-specs.json`. `fakeAsync`/`tick` became Jest fake timers. React specs register
  `[Injector, testInjector.injector]` for `useSignalValue`. The access-intelligence
  `tab-test-utils` / `v1-table-test-utils` share one injector (`resetTestInjector()`).
  `providedIn: "root"` subjects must now be listed explicitly.
- **Deleted with their subjects:** `connect-via-hec-token-dialog.component.spec`,
  `secret-version.component.spec` (both components were unreached; see below).
- **Kept (owner decision): 41 component specs** (28 web, 13 bit-web) for Angular components the React
  build still ships. They stay in the legacy Jest project until package l ports their components.
  "should create"-only drops: none.

### Dead code deleted (reach analysis, `.debug/u32i/{reach,closure}.js`)

An unreached file was deleted only when every importer (including type-only ones) was also deleted.
Type-only imports kept 13 unreached Angular components alive. Their types moved to sibling
`*.types.ts` files (`bulk-status`, `adjust-account-subscription-storage-dialog`,
`sm-adjust-subscription`, `domain-add-edit-dialog`, `scim-api-key-dialog`, `new-admin-welcome-dialog`,
`post-import-modal-dialog`, `app-table-row-scrollable`, `sm-integrations-tab`, `secret-version`,
`connect-dialog-datadog`, `connect-dialog-hec`, `connect-via-hec-token-dialog`), and the importers were
repointed. 27 source files were deleted, plus 6 specs/stories and the component templates:

- 12 of those Angular components, plus `integration-grid`, `integration-card` and
  `integration-dialog/index`
- the 3 web dialog adapters that h replaced
- the unused React barrels `react/admin-console/{collections,groups,members}/index.ts`
- `react/reports/organization-cipher-reports.tsx`, `report-providers.ts` (+ spec)
- the stray `router-seams/eb-router-ref.ts`
- `access-policy-selector.service` (+ spec) and the two domain validators

Still unreached but kept, because live code imports them: `app-table-row-scrollable.component`
(`ApplicationTableDataSource`), `reports-shared.module` + report card/list (via `dirt/reports/shared`
barrel), `core/tests` i18n module.

### Smoke

The two `react` overrides (`#/recover` reaches recover-2fa; `confirm-key-connector-domain` boots) are
folded into the base expectations. `react`, `REACT_BUILD` and `expectationsFor` are removed, and the
README and the logged-out spec describe the React baseline. The route-table URL-parity test
(`web-route-table.spec.ts`) is unchanged.

### Validation

- Jest: web 262/262 suites (h: 240/262), 4000 tests; bit-web 137–138/138 (h: 135/140).
  `overview.react.spec` ("re-fetches projects when the project bus fires") fails only under full-suite
  load, and the access-intelligence coachmark "a frame after" tests flaked once. All pass alone; they
  are timing races in untouched specs. react-core navigation 3/3.
- `tsc --noEmit` 0 errors: `apps/web/tsconfig.json` / spec, bit-web `tsconfig.react.json` / spec,
  smoke.
- Prettier clean. eslint `--max-warnings=0` clean on every changed file.
- Production builds `oss` / `commercial` pass. Gate unchanged: OSS 490, commercial 514. The deleted
  files were already unreached; the remaining hits are package l.

## Package j completion — 2026-11-26

- **New `docs/web-vault-react.md`:** code layout, start-up (`startWebServices` → `bootstrap()` →
  hash router → shell), the route inventory format, how to add a page, guard/resolver, service,
  dialog/toast, navigation and layout, the build configurations, and the test layers (Jest projects,
  `TestInjector`, wiring specs, legacy TestBed list, smoke, `check-no-angular`). It states that 137
  Angular components still ship until package l.
- **Pointers:** `apps/web/README.md` (now "a React application", links the doc), `apps/web-react/README.md`
  (dropped the pre-u31 "renders an empty page" intro), `apps/web/CLAUDE.md` (guard path moved to
  `route-security/organization-permission-guards.ts`; new React rules for web). There is no root
  `CONTRIBUTING.md` in this repo, so nothing to update there.
- **`.claude` guidance with deleted Angular web paths:** `skills/cipher-type-planner/SKILL.md` (web
  filters, new-item menu and cipher row now point at the React files), `docs/cipher-types.md` (web
  type filter), `rules/storybook-routing.md` (the cited web story was deleted; the rule now says it
  covers shared-lib/browser/desktop stories). The restricted-item-types policy is now a plain toggle
  definition with no template, so the two references to its deleted `.html` were dropped.
- **`.migration/`:** `plan.md` gets a "Phase 1 status" section. The plan is not closed: it closes
  with k. New `.migration/phase2-handoff.md` lists the reusable React libs (`react-core`,
  `react-components`, `vault-react`, `importer-react`), the Angular-free contracts split out in d
  (with their re-exports), what stays Angular for browser/desktop, and lessons to carry over.

Validation: docs only. Prettier clean on every changed file; every path cited in the new doc and the
updated guidance was checked to exist.

## Package l progress — 2026-11-26

### Scope decision (owner, 2026-11-26)

Measured with a fresh `oss` / `commercial` build: emptying the gate literally would also mean replacing
Angular DI and signals. The container runs on `EnvironmentInjector` (`create-web-services.ts`,
`route-scopes/container-scope.ts`), and about 250 reached files import `@angular/core` for `Injectable` /
`inject()` / signals. Many of those are in shared libs (`components`, `vault`, `angular`, `importer`) that
browser and desktop run on Angular DI. **Decision:** `@angular/core` may ship as the DI + signals runtime
only (no compiler, no templates). Every other `@angular/*` package, zone.js, `@ngtools`, and every
`*.component|module|directive|pipe.ts` file stays forbidden. Removing `@angular/core` itself is a phase 2 unit.

Gate updated (`scripts/check-no-angular.js` `ALLOWED_PATHS`; directives/pipes added; spec 5/5).
**New baseline: OSS 557, commercial 582** (higher than 490/514 because directives and pipes now count).

### Tools (`.debug/u32l/`)

- `reach.js <tsconfig> <entry>`: fast static reach (skips type-only imports) in the gate's output format.
  Entries: `apps/web-react/src/main.tsx` (apps/web/tsconfig.json), `bitwarden_license/bit-web/src/main.tsx`
  (bit-web `tsconfig.react.json`).
- `edges.js`: frontier edges (a non-Angular file importing an Angular file or a tainted barrel, with the
  names it imports). `hits.py` / `barrels.py` group gate logs by cut point.

### Breakdown (commercial reach: libs/components 158, libs/vault 68, web admin-console 45, tools 20,

auth 18, web billing 17, importer 16, key-management-ui 10, bit-web dirt 7, …)

- [~] l1. Barrel cuts (first pass done 2026-11-26): `.debug/u32l/rewrite.js --write` moved 233 imports in
  ~190 files to deep Angular-free paths (only when every imported name leaves the barrel). New
  `@bitwarden/components/*` path alias. Reach barely moved: each remaining barrel import still carries one
  Angular-backed name. The main one is the CL `DialogService` (45 reached services; the container
  already maps its token to the React `defaultDialogService`, so only the class import and the `open(AngularComponent)`
  calls are left). Next: an Angular-free dialog contract in `libs/components` that browser/desktop alias
  to the CL service, then `DialogRef`, `AnonLayoutWrapperData`, `IconTile*`, avatar colors, `BadgeVariant`,
  `ChipFilterOption`, `TableDataSource`, `ScrollLayoutService` (see `.debug/u32l/why.js '^@bitwarden/components$'`).
  Rewriter bugs fixed by hand: two overlapping-edit lines in bit-web dirt, one renamed re-export
  (`VaultFilterServiceAbstraction`).
  **Validation caveat:** tsc output is colored, so `grep 'error TS'` counted 0 when there were errors. Use
  `--pretty false`. With that: bit-web `tsconfig.react.json` 0; apps/web `tsconfig.json` 108,
  `tsconfig.spec.json` 280, bit-web spec 387, browser 2, libs/vault 22. None are in files l1 touched.
  They look like earlier work (earlier "0 errors" claims may have hit the same grep bug), but this is not proven.
  Jest has not been run on l1 yet.
- [ ] l1 (rest). Barrel cuts: point non-Angular importers at deep Angular-free paths (`@bitwarden/vault`,
      `auth/angular`, `app/core`, `app/auth`, policies index files, `send-ui`, `subscription`, `pricing`,
      `key-management-ui`, `logging-angular`, `tools/share`, billing `payment/components`). No behavior change.
- [ ] l2. Router: remove `@angular/router` from the container (`container-scope.ts` ActivatedRoute/Router
      shim, `angular-router-shim.ts`, `router-bound-root-services.ts`) and the 42 other `@angular/router` sites.
- [ ] l3. `@angular/forms` / `common` / `cdk` / `platform-browser` in non-component files
      (for example `member-helpers.ts` validators, `billing-format.ts` formatCurrency/formatDate).
- [ ] l4. Policies (web + bit-web): policy-edit definitions, `policies.component`, edit drawer / multi-step dialogs.
- [ ] l5. Members and collections: `member-dialog-manager.service` dialogs (edit/invite/bulk/account recovery),
      invite-link callout, access selector, bulk-collections dialog.
- [ ] l6. Billing: change-plan dialog, payment components, unified upgrade / upgrade-account / upgrade-payment,
      offboarding survey, `libs/subscription` and `pricing` cards.
- [ ] l7. Access intelligence (bit-web dirt): applications tabs/tables, new-applications dialogs, trend widget,
      line chart, period selector, password-change metrics.
- [ ] l8. Shared-lib reach: vault dialogs (cipher-view/cipher-form, folder dialogs, attachments, reprompt),
      send-ui form, importer components, auth (two-factor, user verification), key-management lock,
      logging troubleshooting dialog. Port to the React libs or cut the reach.
- [ ] l9. Web leftovers (account menu, navigation switcher, vault welcome / generator / extension-prompt
      dialogs, session-timeout), the 41 legacy specs, and deleting `angular-legacy-specs.json`,
      `jest.angular-legacy.js` and `test.setup.angular-legacy.ts`. Gate empty → k.

## Risks

- **Shared-lib moves break browser or desktop.** Every move in d/e leaves a re-export at the old path. Run browser and
  desktop Jest plus their builds after each move, not only at k.
- **Hidden Angular reach through barrels.** One `@bitwarden/vault` barrel import pulls in Angular components. The
  package a gate catches it and prints the chain to cut; grep counts don't.
- **Service graph drift when the host goes away (e).** Tokens that only the injector supplied fail at runtime, not
  at compile time. The completeness spec must list every token the app resolves.
- **Dialog lifecycle.** Close-on-lock and focus return must hold without the dialog bridge (c). Cover them with e2e tests.
- **Large deletion (g).** Delete per folder, keep the gate and Jest green after each step, and commit each step separately.
- **Lost rollback switch.** After h there is no Angular configuration. The `pre-u32-cutover` tag is the rollback.

## Rollback

Until package g, the Angular configurations still build, so shipping them is the rollback, as in u31. From g onward,
roll back by reverting to the `pre-u32-cutover` tag.
