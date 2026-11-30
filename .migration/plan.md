# Bitwarden web vault: Angular → React migration plan

## Context

`/Users/emman/Desktop/bitwarden-clients` (upstream at `dd4d858`) is a fork we are using to **showcase our `angular-to-react` plugin** (`/Users/emman/Desktop/cbx-plugins/angular-to-react`) on a large, real Angular codebase. No production users depend on it, and we will not merge from upstream during the migration.

Scope, as you decided:

- **Phase 1** is the web vault: `apps/web` (OSS) and `bitwarden_license/bit-web` (commercial).
- The browser popup and the desktop renderer come later. They get their own plan run that reuses the React libraries built here.
- The CLI has no Angular, so it is out of scope.

The plan follows the plugin's workflow and its state format:

- **Assess:** done. Three inventory sweeps used the `angular-inventory` agent's brief.
- **Strategy and plan:** this document.
- **Execute:** one unit per run, each checked with the `angular-parity-reviewer`.

### Inventory highlights

**App setup**

- Angular 21.2 (`angular-signals` flavor), Nx 22, webpack with `@ngtools/webpack`, and zone.js.
- About 70% of components are standalone, but the app still boots from an NgModule.
- Control flow is about 63% the new `@if`/`@for` syntax.

**Size**

- web has 266 components and about 81k lines of TypeScript; bit-web has 130 components and about 38k.
- About 230 routes. They use **hash routing** (`useHash: true`), named outlets, and `paramsInheritanceStrategy: "always"`.

**Services and dependency injection**

- The service layer has no Angular in it. `libs/common`, `libs/state`, `libs/key-management` and the other core libs have 0 `@angular` imports.
- Services are plain classes. Each has an abstract class that doubles as its injection token, and they expose RxJS observables.
- Wiring happens in `libs/angular/src/services/jslib-services.module.ts`: 216 `safeProvider({provide, useClass|useFactory, deps})` objects. `apps/web/src/app/core/core.module.ts` adds 63 web overrides.
- The CLI's `apps/cli/src/service-container/service-container.ts` builds the same services without Angular, so it shows how to do that.

**UI dependencies**

- Every screen depends on the design system in `libs/components`: 144 components, 87 stories, and Chromatic baselines. It uses CDK overlay, dialog, a11y and scrolling, plus ng-select and ngx-toastr.
- Feature UI lives in libs that all 3 apps share: vault (82 components), auth (24), tools (33), importer (32) and key-management-ui (11).

**Patterns that make this easier or harder**

- Styling is Tailwind only, with the `tw-` prefix. There are 0 SCSS files and 0 `::ng-deep`, so class strings can be copied over unchanged.
- i18n is a runtime `messages.json` lookup (`I18nService.t`, `| i18n` pipe), with about 3,200 call sites.
- There are about 121 dialog components, built on `DialogService` and `DIALOG_DATA`.
- Forms are almost all reactive forms, with 17 custom validator files.

**Tests**

- 306 Jest specs, but they are tied to Angular's TestBed.
- Only 2 Playwright end-to-end specs cover web, so the safety net is thin.

## Strategy: vertical slice (primary) + branch by abstraction (secondary)

The plugin defaults to Strangler Fig, which splits two apps by URL. That doesn't work here, for two reasons:

1. **Hash routing.** URLs look like `#/vault`. A proxy or CDN never sees the fragment, so it can't send one route to one app and another route to the other.
2. **Keys live in memory.** web keeps the decrypted user key in memory (`SECURE_STORAGE = MemoryStorageService`). Every full page load between two apps would therefore **lock the vault**.

So we use these instead:

- **Vertical slice.** React screens mount inside Angular route host components. The Angular router owns the URL until the final unit. We migrate one route group at a time, each behind a per-route flag that rolls it back.
- **Branch by abstraction for services.** React gets services through a `ServiceLocator`. At first the locator is backed by the live Angular `Injector`, so both frameworks share one service graph: one login and one copy of the in-memory keys. In the final shell unit it switches to a plain container that has no Angular.
- **Final cutover.** React Router (`createHashRouter`) takes over, and the Vite app `apps/web-react` becomes the build for both OSS and bit.

We rejected a full rewrite. With about 400 components, nothing could be shown or checked for parity until the very end.

## Target stack

Before writing code against any of these, look up the current API through Context7, following the plugin's `library-apis.md`.

| Concern                    | Choice                                                                                                                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React                      | React 19. Remove the root `overrides` pin of react 18.3.1, after confirming Storybook 10 accepts 19                                                                                                                                                           |
| Build                      | Nx + Vite: `apps/web-react` is the end-state app. During coexistence, `.tsx` files in libs compile through the existing `@ngtools/webpack` rule (`apps/web/webpack.base.js:112`). `tsconfig.base.json` currently has `jsx: "react"`; switch it to `react-jsx` |
| Services                   | Keep every libs/common service as it is. Add `useService(Token)` and `useObservable(obs$, initial)` on top of `useSyncExternalStore`, with a cached snapshot. Don't add TanStack Query: the state providers and ApiService already do the caching             |
| Routing                    | React Router v7 in data mode with a hash router. Guards become `loader` redirects, `canDeactivate` becomes `useBlocker`, named outlets become nested layouts and panels                                                                                       |
| Forms                      | react-hook-form. Port the validators as plain functions. The `bit-form-field` control contract becomes a React context                                                                                                                                        |
| Overlays and a11y          | Radix primitives (Dialog, Popover, DropdownMenu, Tooltip, Tabs, Toast) plus `@floating-ui/react`. Write an imperative `openDialog()` that returns a `DialogRef`, and keep the close-all-on-lock behavior                                                      |
| Select / multi-select      | `react-select`, styled with the existing `tw-` classes, to replace ng-select                                                                                                                                                                                  |
| Virtual scroll             | `@tanstack/react-virtual`                                                                                                                                                                                                                                     |
| i18n                       | `useI18n().t(key, ...args)` over the existing `I18nService`. Keep `messages.json`                                                                                                                                                                             |
| Tests                      | Jest (the runner the repo already uses) + `@testing-library/react`; `@storybook/react-vite` story parity checked through Chromatic; Playwright end-to-end                                                                                                     |
| Libraries kept as they are | rxjs, qrious, zxcvbn, papaparse, tabbable, and chart.js (through react-chartjs-2)                                                                                                                                                                             |

### New code locations

| Path                    | Contents                                                                                                                                     |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `libs/react-core`       | `ServiceLocator`, `ServicesProvider`, `useService`, `useObservable`, `useI18n`, and the navigation abstraction                               |
| `libs/react-components` | The React design system. It mirrors the `libs/components` folder names and `tw-` classes one to one                                          |
| `libs/*/src/react/`     | React ports that sit next to each feature lib's Angular code. The Angular versions stay, because the browser and desktop apps still use them |
| `apps/web-react`        | The Vite shell app                                                                                                                           |

## Coexistence layer

**`ReactRouteHost` (an Angular component, built in u02)**

- Creates the root once with `createRoot` in `ngAfterViewInit`.
- Re-renders on input changes (guarded with `root?.`).
- Unmounts in `ngOnDestroy`.
- Runs callbacks that change Angular state inside `NgZone.run`.
- Has a `reactRoute(path, ReactPage, ngFallback)` helper that picks the React page or the Angular component based on a `reactRoutes` dev flag in `apps/web/config/development.json`. That flag is the rollback switch.

**Locator**

- `AngularInjectorLocator` implements `ServiceLocator` by calling `injector.get(token)`. This is how React and Angular share the same service instances.

**Navigation**

- `useNavigate`, `useParams` and `useSearchParams` are adapters over the Angular `Router` and `ActivatedRoute` until the shell unit. After that, they point at React Router. Pages only ever import the adapter.

**Dialogs**

- React can open both React dialogs and Angular dialogs, and Angular can open React dialogs through a `ReactDialogHost`. This bridge is temporary.

**Styles**

- The same Tailwind preset (`libs/components/tailwind.config.base.js`) and the same `tw-theme.css`. Add `libs/react-components` and the `**/react/**` folders to the content globs in `apps/web/tailwind.config.js`.

## Route map (by group; each unit's file lists its exact paths)

| URL group (hash)                                                                                                                                             | Current owner                      | React route / unit |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- | ------------------ |
| `#/404`, `#/settings/appearance`, `#/settings/domain-rules`, `#/sm-landing`, `#/browser-extension-prompt`, `#/setup-extension`, `#/premium/checkout/success` | web                                | u12                |
| `#/tools/generator`, `#/sends`, `#/send/:id/:key`, `#/tools/export`                                                                                          | web + libs/tools                   | u13                |
| `#/tools/import`                                                                                                                                             | libs/importer                      | u14                |
| `#/reports/*`, `#/organizations/:id/reporting/*` (event logs)                                                                                                | web dirt                           | u15                |
| `#/settings/{account,security,emergency-access,sponsored-families,data-recovery}`                                                                            | web + key-management-ui            | u16                |
| `#/settings/subscription/*`, `#/settings/add-plan`                                                                                                           | web billing + pricing/subscription | u17                |
| `#/signup`, `#/finish-signup`, `#/hint`, `#/recover*`, `#/verify-email`, `#/accept-*`, `#/join/*`                                                            | libs/auth + web                    | u18                |
| `#/login*`, `#/sso`, `#/2fa`, `#/new-device-verification`, `#/admin-approval-requested`                                                                      | libs/auth                          | u19                |
| `#/lock`, `#/set-initial-password`, `#/change-password`, `#/remove-password`, `#/confirm-key-connector-domain`, `#/login-initiated`                          | key-management-ui + libs/auth      | u20                |
| `#/organizations/:id/billing/*`, `#/trial-initiation`, `#/create-organization`                                                                               | web billing                        | u21                |
| `#/organizations/:id/{groups,settings/*}` (policies included)                                                                                                | web admin-console                  | u22                |
| `#/organizations/:id/members`                                                                                                                                | web admin-console                  | u23                |
| `#/organizations/:id/vault` (collections)                                                                                                                    | web admin-console + libs/vault     | u24                |
| `#/organizations/:id/settings/{domain-verification,sso,scim,device-approvals}`, `.../integrations`, `.../pam`, member-access-report                          | bit-web                            | u25                |
| `#/sm/*`                                                                                                                                                     | bit-web                            | u26                |
| `#/providers/*`, `#/verify-recover-delete-provider`                                                                                                          | bit-web                            | u27                |
| `#/organizations/:id/access-intelligence/*`                                                                                                                  | bit-web                            | u28                |
| `#/vault`, `#/folders`                                                                                                                                       | web + libs/vault                   | u29–u30            |
| Layouts (frontend, anon, user, org, provider), the redirect guard, the wildcard route                                                                        | web                                | u31                |

## Units (leaves first, shell last)

Size: S is under 1 day, M is 1–3 days, L is 3 days or more.

| id                                 | Title                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | depends_on | Size |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---- |
| u01-scaffold                       | New Nx libs `react-core` and `react-components`, and `apps/web-react` (Vite, one empty page). Add the React, RTL and Storybook react-vite dependencies, Jest TSX support, and ESLint React rules. Prove a `.tsx` file builds inside `apps/web`                                                                                                                                                                                                                                                                                                                                                    | —          | M    |
| u02-bridge                         | `ReactRouteHost`, `reactRoute()` with the rollback flag, `AngularInjectorLocator`, `useService`/`useObservable`/`useI18n`, the navigation adapter, and a hello-world route behind the flag                                                                                                                                                                                                                                                                                                                                                                                                        | u01        | M    |
| u03-characterization-e2e           | Playwright smoke tests for every route group in the table above, run against Angular to set the baseline. Today only 2 web specs exist                                                                                                                                                                                                                                                                                                                                                                                                                                                            | u01        | M    |
| u04-cl-primitives                  | typography, icon/svg, badge(s), berry, avatar, spinner, skeleton, kbd, callout, banner, progress, status-lockup, icon-tile, card, section, container, item                                                                                                                                                                                                                                                                                                                                                                                                                                        | u01        | M    |
| u05-cl-actions                     | button, icon-button, link, async-actions (`useAsyncAction`, submit button), copy-click, chips                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | u04        | M    |
| u06-cl-forms                       | form-field context, input, checkbox, radio, switch, search, toggle-group, form-control(s), color-password, file-upload/dropzone, all wired to react-hook-form                                                                                                                                                                                                                                                                                                                                                                                                                                     | u05        | L    |
| u07-cl-select                      | select and multi-select (react-select), matching ng-select's search and keyboard behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | u06        | M    |
| u08-cl-overlays                    | tooltip, popover/spotlight, menu, toast (ToastService adapter)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | u05        | M    |
| u09-cl-dialog                      | dialog, simple-dialog, drawer, imperative `openDialog`/`DialogRef`, close-all on lock, the React↔Angular dialog bridge                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | u08, u02   | L    |
| u10-cl-layout-nav                  | tabs, breadcrumbs, stepper, accordion/disclosure, side-nav (with resize), layout, anon-layout, landing-layout, header                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | u08        | L    |
| u11-cl-table                       | table v1 and v2 (virtual scroll, sort, paginator, column preferences, selection), filter-menu, bulk-actions-bar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | u06, u08   | L    |
| u12-static-pages                   | The u12 routes in the route map                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | u02, u10   | S    |
| u13-tools-generator-send           | generator-components, send-ui, send access page, export-vault-ui                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | u09, u11   | L    |
| u14-importer                       | importer-ui flows: LastPass, 1Password, Keeper, Chrome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | u13        | L    |
| u15-reports                        | web reports and event logs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | u11        | M    |
| u16-personal-settings              | account, security, emergency access, sponsored families, the key-management settings screens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | u09        | L    |
| u17-individual-billing             | individual subscription and add-plan, plus libs/pricing and libs/subscription                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | u09        | M    |
| u18-auth-registration              | signup, finish, hint, recover, verify-email, invites                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | u10, u06   | M    |
| u19-auth-login                     | login, login-with-device, passkey, sso, 2fa, new-device verification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | u18        | L    |
| u20-lock-and-keys                  | lock, set/change password, key connector, decryption options (TDE)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | u19        | L    |
| u21-org-billing                    | org billing, trial initiation, organization-plans, change-plan dialog                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | u17        | L    |
| u22-admin-groups-policies-settings | groups, policies (`POLICY_EDIT_REGISTER` becomes a React registry), org settings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | u11, u09   | L    |
| u23-admin-members                  | members page and its dialogs (edit-member dialog, about 800 lines)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | u22        | L    |
| u24-org-vault-collections          | the collections vault and collection dialogs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | u23, u29   | L    |
| u25-bit-leaves                     | domain verification, sso, scim, device approvals, member-access report, integrations, PAM                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | u22        | L    |
| u26-bit-secrets-manager            | the whole `#/sm` tree (45 components)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | u11, u09   | L    |
| u27-bit-providers                  | provider setup, clients, members, events, billing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | u21, u23   | L    |
| u28-bit-access-intelligence        | access-intelligence (32 components, chart.js)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | u25        | L    |
| u29-vault-item-ui                  | the React port of libs/vault: cipher-view, cipher-form (every type), vault-item dialog, assign-collections, bulk dialogs, folder dialogs                                                                                                                                                                                                                                                                                                                                                                                                                                                          | u13, u11   | L    |
| u30-individual-vault               | the `#/vault` page (`vault.component.ts`, 1,732 lines), vault filters, `#/folders`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | u29        | L    |
| u31-shell-flip                     | React layouts (including the SM `sm-layout`/`sm-navigation` and the shared org switcher, deferred from u26 package k). React Router hash router owns the URLs. Guards become loaders. `InitService.init()` becomes `bootstrap()` in `main.tsx`. Add `createWebServices()`, a plain container that consumes the **same** provider objects from `jslib-services.module.ts` (moved to an Angular-free file, with the Angular-only entries filtered out) plus the web overrides from `core.module.ts`; bit layers on top, like the `bit-cli` subclass. `apps/web-react` becomes the OSS and bit build | all above  | L    |
| u32-cutover                        | Remove `@angular/*`, zone.js and AngularWebpackPlugin from the web and bit-web build paths. Remove the bridge. Keep Angular libs that browser and desktop still use. Write docs                                                                                                                                                                                                                                                                                                                                                                                                                   | u31        | M    |

## Test plan (every unit)

1. Port the area's Jest specs to RTL. Drop the specs that only check "should create" and say so in the unit file.
2. For design-system units, write React stories that reuse the Angular story args. Run Chromatic on both and compare the results.
3. Run the u03 Playwright smoke tests for the area with the flag off (Angular) and on (React). Both runs must pass.
4. Run the `angular-parity-reviewer` against the original files and fix every behavior difference, or record it as an intentional quirk.
5. Run `nx test <project>`, `nx lint`, and the web build (`npm run build:bit:dev` in `apps/web`).

## Risks and how we handle them

| Risk                                           | Handling                                                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Recreating the DI graph                        | Reuse the provider objects themselves; don't write a new container. Until u31, React only resolves through the Angular injector   |
| RxJS subscription leaks                        | `useObservable` is the only way React subscribes, and it always unsubscribes on unmount. A lint rule bans raw `.subscribe` in TSX |
| Dialog lifecycle, close on lock                | Port the close-all behavior into `openDialog`. Cover it with an end-to-end test: lock while a dialog is open                      |
| Named outlets and the OSS/bit route ordering   | Map them explicitly in u31. `oss-routing.module.spec.ts` becomes the route-table test                                             |
| Init order (SDK wasm, migrations, auto-unlock) | `bootstrap()` awaits the same steps in the same order before the first render                                                     |
| Thin end-to-end coverage                       | u03 adds the tests before any feature unit moves                                                                                  |
| Existing bugs                                  | Keep them for parity and list them as quirks in `units/<id>.md`                                                                   |

## Rollback

- Until u31, every migrated route sits behind the `reactRoutes` flag. Turning the flag off brings back the Angular component, which stays in the tree.
- Angular code is deleted only in u32. Angular libs that browser or desktop still use are never deleted in this phase.

## Plugin usage and next actions after approval

1. Install the plugin locally so its agents and command are available: `/plugin marketplace add /Users/emman/Desktop/cbx-plugins`, then `/plugin install angular-to-react@cbx-plugins`. This turn emulated `angular-inventory` with Explore agents given its exact brief.
2. In `bitwarden-clients`, create the branch `react-migration`. Write `.migration/` there:
   - `assessment.md`: the three inventories.
   - `decisions.md`: the strategy entry above, plus why Strangler Fig was rejected because of hash routing and in-memory keys.
   - `plan.md`: this plan, in the plugin's template.
   - `state.json`: `source: "angular"`, `flavor: "angular-signals"`, `strategy: "vertical-slice"`, `secondary_strategies: ["branch-by-abstraction"]`, `phase: "execute"`, `plan_approved: true`, `next_unit: "u01-scaffold"`, plus all the units.
3. Run `npm ci`. `node_modules` isn't installed yet, and the repo needs Node 24.17 or later and npm 11.
4. Run **u01-scaffold only**, validate it, write `units/u01-scaffold.md`, then stop. After that, each "continue the migration" runs the next unit.

## Verification for this plan

- `.migration/state.json` matches the plugin's state format, and `/angular-to-react:plan` recognizes it as already approved.
- After u01: `npx nx build web-react` serves an empty page; a sample `.tsx` component renders inside `npm run build:oss:watch`; `npx nx test react-core` passes.
- After u02: with the flag on, the hello-world hash route renders React and reads `AccountService.activeAccount$`, so it uses the same session as Angular. With the flag off, the Angular page comes back.

## Phase 1 status (u32 package j, 2026-11-26)

- Units u01–u31 are done. u32 packages a–j are done; l (port the 137 still-shipped Angular
  components) and k (validation, owner QA) remain. Phase 1 closes when k is `done`.
- The Angular web app, the bridge and the Angular build configurations are gone. The web vault is
  documented in `docs/web-vault-react.md`; rollback is a revert to `pre-u32-cutover`.
- Browser and desktop (phase 2) get their own plan run, starting from `.migration/phase2-handoff.md`.
- The "Rollback" section above describes the pre-u32 flag model and is historical.
