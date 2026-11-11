# Assessment: Bitwarden clients (Angular → React)

Source: upstream `dd4d858`, Angular 21.2.17, Nx 22.7, TypeScript 5.9, RxJS 7.8, zone.js 0.15, Tailwind 3.4, Jest 30, Storybook 10, Playwright 1.59, Electron 43.
Flavor: **angular-signals**. About 70% of components are standalone; the app boots from an NgModule; there are 194 `signal(` and 154 `input(` calls in web; about 63% of templates use `@if`/`@for`.

Counts come from grep and are approximate.

## Size

| Area                                                 | Components             | Specs                   | Notes                                                                            |
| ---------------------------------------------------- | ---------------------- | ----------------------- | -------------------------------------------------------------------------------- |
| apps/web                                             | 266                    | 205                     | about 81k TS lines, about 230 routes (shared with bit-web)                       |
| bitwarden_license/bit-web                            | 130                    | 101                     | about 38k TS lines; extends web through 374 `@bitwarden/web-vault/app/*` imports |
| libs/components (CL)                                 | 144 + 45 directives    | 70                      | 87 stories, Chromatic baselines                                                  |
| libs/vault, auth, tools, importer, key-management-ui | 82 / 24 / 33 / 32 / 11 | 101 / 28 / 79 / 88 / 10 | shared by web, browser and desktop                                               |
| libs/angular                                         | 27                     | 29                      | DI composition, guards, pipes, directives                                        |
| apps/browser popup / apps/desktop renderer           | 96 / 42                | 234 / 69                | phase 2, not in this plan                                                        |

## Framework-agnostic already (reuse unchanged)

These have 0 `@angular` imports: libs/common (1,039 files), state, state-internal, platform, messaging, storage-core, logging, key-management, legacy-crypto, unlock, user-core, serialization, scheduling, admin-console, managed-settings, organization-invite-link, user-crypto-management; and apps/cli.

RxJS observables are the public API of these services: `StateProvider.getActive().state$`, `AccountService.activeAccount$`, and so on.

## App setup (web)

- `apps/web/src/main.ts` calls `bootstrapModule(AppModule)` with `provideZoneChangeDetection()`. bit-web has an identical entry with its own AppModule.
- `APP_INITIALIZER` in `apps/web/src/app/core/core.module.ts:267` calls `InitService.init()` (`apps/web/src/app/core/init.service.ts`). In order, it:
  1. loads the SDK wasm
  2. runs migrations
  3. cleans up tokens
  4. auto-unlocks
  5. starts notifications
  6. initializes vault timeout
  7. initializes i18n
  8. starts event upload
  9. initializes 2FA
  10. applies the theme
  11. starts IPC
  12. starts the shared-unlock peer
  13. starts listening for task notifications
- Build: webpack with `@ngtools/webpack` for `.[jt]sx?` (`apps/web/webpack.base.js:112`) and an HtmlWebpackPlugin page per connector. Connectors in `apps/web/src/connectors/*` are already plain TS.
- `tsconfig.base.json` has `jsx: "react"` (classic runtime).

## Dependency injection

- `libs/angular/src/services/jslib-services.module.ts` (2,225 lines) holds 216 `safeProvider({provide, useClass|useFactory|useValue|useExisting, deps})` entries.
- Abstract classes are the tokens. Non-class values use `SafeInjectionToken` (19 of them in `libs/angular/src/services/injection-tokens.ts`). There is no `@Injectable` or `providedIn`.
- web overrides 63 providers in `core.module.ts`: storage (Html, Memory, WindowStorage), I18n, PlatformUtils, Environment, SDK, `*ComponentService`s.
- A precedent for building services without DI exists: `apps/cli/src/service-container/service-container.ts` (about 125 `new` calls). `bit-cli` subclasses it.

## Routing

- Hash routing, `paramsInheritanceStrategy: "always"`, named outlets (`secondary`, `environment-selector`).
- bit-web routes must register after OSS routes to win (`OrganizationsModule` comes before `WildcardRoutingModule`).

Guards:

| Kind            | Guards                                                                              |
| --------------- | ----------------------------------------------------------------------------------- |
| Auth            | auth, unauth, lock, redirect, activeAuth, tde, 2FA                                  |
| Navigation      | deepLink                                                                            |
| Organization    | organizationPermissions (30 uses), organizationRedirect, isPaidOrg, isEnterpriseOrg |
| Provider        | providerPermissions                                                                 |
| Policy          | organizationPolicy                                                                  |
| Feature flags   | canAccessFeature, plus `canMatch` switching between two import routes               |
| Billing         | premium and billing redirects                                                       |
| Secrets Manager | SM guards                                                                           |
| `canDeactivate` | unsavedSendEdits, policies, PAM                                                     |

There are only 3 resolvers.

## UI patterns

- **Styles:** Tailwind only, `tw-` prefix, preset `libs/components/tailwind.config.base.js`, colors from CSS variables. 0 SCSS, 0 `styleUrls`, 0 `::ng-deep`.
- **i18n:** runtime `messages.json` (67 locales, about 4,689 keys). The `| i18n` pipe appears about 3,200 times in templates and `i18nService.t(` about 1,400 times.
- **Dialogs:** `DialogService` (`libs/components/src/dialog/dialog.service.ts`) wraps CDK Dialog and the Drawer and closes everything on lock. About 121 dialog components use `DIALOG_DATA`, and `open` is called about 270 times.
- **Forms:** reactive forms dominate (about 133 files), with 17 custom validator files and 6 ControlValueAccessors in the apps (28 in CL).
- **Third-party UI:** @angular/cdk (overlay, portal, dialog, a11y, scrolling, drag-drop, stepper), @ng-select/ng-select, ngx-toastr, chart.js.
- **No HttpClient and no interceptors.** ApiService uses `fetch`.

## Hidden wiring that matters most

1. The `jslib-services.module.ts` provider graph and the per-app overrides.
2. `InitService` order before the first render.
3. DialogService close-on-lock, and dialogs opened from services that receive DI.
4. `bitSubmit` / `bitFormButton` depend on `FormGroupDirective`.
5. Table v2: column preferences in state, virtual scroll, router sync.
6. bit-web extension tokens: `POLICY_EDIT_REGISTER`, `PAM_ORG_ADMIN_ROUTE`.

## Risk hot spots (highest first)

1. DI graph replacement.
2. Design system: everything depends on it.
3. The dialog system.
4. Auth, lock and key flows (security-critical, router-heavy, legacy `*ngIf` syntax).
5. Very large components: `vault.component.ts` (1,732 lines), `organization-plans.component.ts` (1,530), `change-plan-dialog` (1,269 + 954 HTML), `edit-member-dialog` (800).
6. Thin end-to-end coverage: 2 web specs in `/e2e`.

## Existing React

None in the app code. The only `.tsx` file is a Storybook manager panel (`libs/storybook/src/addons/feature-flags/panel.tsx`). react 18.3.1 is pinned in the root `overrides` only, for Storybook.

## Suggested order

Leaves first: foundations and bridge, then the design system (primitives → forms → overlays → dialog → layout → table), static pages, tools, reports, settings, billing, auth, admin console, bit-web areas, vault, and the shell last. The units are in `plan.md`.
