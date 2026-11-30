# Web vault (React)

The web vault (`apps/web`, OSS) and its commercial build (`bitwarden_license/bit-web`) are React
applications. The Angular web app, its NgModules, routing modules, `AppComponent` and the
Angular↔React bridge were removed in the migration (`.migration/units/u32-cutover.md`). Browser and
desktop are still Angular and share many of the same libraries.

> **Status (2026-11-26).** The React builds still ship 137 Angular components that have not been
> ported yet (the `check-no-angular` gate reports OSS 490 / commercial 514 modules). They run on
> Angular's runtime through the service container, not through an Angular app. Package u32 l ports
> them. Until then, `apps/web/src/app/**` still contains some Angular `*.component.ts` files that
> the React build imports. Do not add new ones.

## Layout of the code

| Path                                              | What lives there                                                                                     |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `apps/web-react/src/start.tsx`                    | `startWebReact({ flavor })`: services, bootstrap, router, mount. Shared by both entries              |
| `apps/web-react/src/main.tsx`                     | OSS entry                                                                                            |
| `bitwarden_license/bit-web/src/main.tsx`          | Commercial entry; passes its `BitReactShell` (`react-shell/index.ts`)                                |
| `apps/web-react/src/router/`                      | Layout loaders, generated page registry, route sources, route-table spec                             |
| `apps/web/src/react/routes/web-routes.oss.ts`     | OSS route inventory (the source of truth for routes)                                                 |
| `bitwarden_license/bit-web/src/app/react-shell/`  | `web-routes.bit.ts`, `bit-page-registry.ts`, commercial route scopes and guards                      |
| `apps/web/src/react/shell-flip/`                  | Service container wiring, `bootstrap()`, app shell, route scopes, route security (guards)            |
| `apps/web/src/react/layouts/`                     | `FrontendLayout`, `AnonLayoutWrapper`, `UserLayout`, `OrganizationLayout`, `ReportsLayout`, side nav |
| `apps/web/src/react/<area>/`                      | Pages and dialogs by owning team (auth, billing, settings, tools, admin-console, reports, …)         |
| `apps/web/src/app/**/react/`                      | Pages that were ported next to their former Angular folder (for example the individual vault)        |
| `libs/react-core`                                 | Service locator/container, `useService`, `useObservable`, `useI18n`, navigation, route table         |
| `libs/react-components`                           | React design system (the counterpart of `libs/components`), `openDialog`, React `ToastService`       |
| `libs/vault/src/react` (`@bitwarden/vault-react`) | Shared vault UI (item dialogs, cipher form, filters, coachmarks)                                     |
| `libs/importer/src/react`                         | Import UI                                                                                            |

## How the app starts

1. **Services.** `startWebServices()` (`shell-flip/start-web-services.ts`) calls `createWebServices()`,
   which builds a `ServiceContainer` from the same `safeProvider` lists browser and desktop give
   Angular DI: the shared `jslib-providers`, then the web overrides, then the commercial layers
   (`bitSafeProviders`). There is one definition of the service graph and one instance per token.
2. **`bootstrap()`** (`shell-flip/bootstrap.ts`) runs the former `InitService` steps in the same
   order (SDK load, state migrations, i18n, theming, notifications, vault timeout, …). Nothing
   renders before it finishes. `BOOTSTRAP_TOKENS` lists what it resolves; a spec proves the
   container can build each one.
3. **Router.** `createWebRouteSources()` turns the route inventory into React Router sources and
   `createHashRouter()` builds a hash router (URLs stay `#/vault`, as before). Guards, resolvers,
   `canMatch` matchers and `canDeactivate` checks run as route loaders through the
   `WebRouteRuntime` (`shell-flip/route-security`).
4. **Mount.** `<ServicesProvider>` + `<ReactRouterNavigationProvider>` + `<App>` (the app shell:
   messages, logout, activity tracking, document title, focus management).

A guard that rejects throws `GuardRejectedError`; `ShellError` in `start.tsx` steps back to the
previous page, or to `/` on first load, which matches Angular's silent `false`.

## Routes

The route inventories are hand-edited TypeScript (`RouteTreeNode[]`, from `@bitwarden/react-core`).
They were generated once from the former Angular routing modules, so layout ids keep their
Angular-era names (`FrontendLayoutComponent`, …).

```ts
{
  path: "verify-recover-delete-org",
  reactId: "verify-recover-delete-org",   // stable id used by the smoke suite and specs
  page: "VerifyRecoverDeleteOrgPage",     // export name of the React page component
  data: { titleId: "deleteOrganization" },
  canActivate: [{ family: "unauthGuardFn" }],
}
```

| Field                                  | Meaning                                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `layout`                               | Layout id, resolved through `WEB_LAYOUT_LOADERS` (`apps/web-react/src/router/web-layouts.tsx`) |
| `page`                                 | Page export name, resolved through the generated page registry                                 |
| `canActivate` / `canMatch` / `resolve` | `{ family, args? }`; the id (`family` or `family:arg:…`) must exist in the route runtime       |
| `canDeactivate`                        | Ids of `webRouteDeactivators` factories                                                        |
| `outlet`                               | Named outlet (for example the environment selector in the anon layout)                         |
| `data`                                 | Route data (`titleId`, `pageTitle`, `pageIcon: { $icon }`, `doNotSaveUrl`, …)                  |

The commercial tree (`WEB_ROUTES_BIT`) is the OSS tree plus the licensed modules, in the old
`AppModule` order. Licensed pages must live under `bitwarden_license/`; the OSS build never imports them.

## How to …

### Add a page

1. Write the component in the owning area, for example `apps/web/src/react/settings/foo-page.tsx`,
   and export it by name (`export function FooPage()`). Names must be unique across `apps/web/src`
   and `bit-web/src`.
2. Add a node to `web-routes.oss.ts` (or `web-routes.bit.ts`) with `page: "FooPage"` and a `reactId`.
3. Regenerate the lazy registries: `node apps/web-react/scripts/generate-page-registry.js`.
   Never edit `web-page-registry.ts` / `bit-page-registry.ts` by hand.
4. If the URL is new, update the frozen URL list in `apps/web-react/src/router/web-route-table.spec.ts`
   deliberately, and add a smoke expectation (`apps/web/smoke`).

### Add a guard or resolver

Guards are plain functions over the service container (`WebGuard` in `@bitwarden/react-core`):

```ts
export const fooGuard: WebGuard = async ({ params, data }) => {
  // return true to continue, false to cancel, or a path string to redirect
};
```

Put it in the matching file under `apps/web/src/react/shell-flip/route-security/` (auth, billing,
organization permission/policy/tier, vault, feature flag, …), register its id in that folder's
`index.ts` (commercial: `bit-web/src/app/react-shell/route-security.ts`), and reference it from the
route node. `route-security-completeness.spec.ts` fails when a route names an id the runtime lacks.
Organization permission guards replaced the old `apps/web/src/app/admin-console/organizations/guards`.

### Add or use a service

- In components: `const foo = useService(FooService)`; subscribe with `useObservable(foo.bar$, initial)`.
  Lint forbids `.subscribe(` in components.
- A plain (framework-free) service: add a `safeProvider({ provide, useClass, deps })` to the web
  overrides used by `createWebServices()`, or to the shared providers when browser/desktop need it too.
  Prefer `libs/common` (no Angular) for new logic.
- An existing `@Injectable` class from a shared Angular lib: there is no Angular DI in the web app.
  `providedIn: "root"` classes that are not in the provider lists go in
  `shell-flip/root-injectable-services.ts`. Page-scoped services go in `WEB_ROUTE_SCOPES`
  (`shell-flip/route-scopes/index.ts`, commercial `react-shell/route-scopes.ts`) using
  `containerScope()` / `containerProviders()`, keyed by page id. `route-scopes.resolution.spec.ts`
  (web and bit) fails when a page's services cannot be built.
- `useService` takes class tokens. Cast an Angular `InjectionToken` with `as unknown as ServiceToken<T>`.

### Open a dialog or a toast

Use the React dialog service from `@bitwarden/react-components`: `openDialog(Component, { data })`
returns a `DialogRef`; inside the dialog use `useDialogRef()` / `useDialogData()`. Dialogs close on
lock through the same service. For toasts resolve `ToastService` from `@bitwarden/react-components`
(not `@bitwarden/components`, which is the Angular one).

### Navigate

Use the hooks from `@bitwarden/react-core`: `useNavigate`, `useParams`, `useQueryParams`,
`useRouteData`, `useRouteHref` (takes `queryParams`, merge semantics like `routerLink`), `useIsActive`.
Do not read the Angular `Router`; it only exists as a private substitute inside route scopes.

### Add a layout

Add the component under `apps/web/src/react/layouts/`, register it in `WEB_LAYOUTS`
(`libs/react-core/src/route-tree.ts`) and `WEB_LAYOUT_LOADERS`, and reference its id from `layout`.

## Builds

| Configuration                                     | Command                                                                       |
| ------------------------------------------------- | ----------------------------------------------------------------------------- |
| `oss`, `commercial` (production)                  | `NODE_OPTIONS=--max-old-space-size=8192 npx nx build web --configuration=oss` |
| `oss-dev`, `commercial-dev`                       | `npx nx build web -c commercial-dev`                                          |
| `oss-selfhost(-dev)`, `commercial-selfhost(-dev)` | same, with that configuration                                                 |
| `cloud`, `qa`, `euprd`, …                         | `npm run build:bit:<env>` in `apps/web` (sets `ENV`)                          |
| Dev server                                        | `npx nx serve web -c oss-dev` (https://localhost:8080)                        |

Use `--configuration=<name>`: `nx run web:build:oss` resolves to the npm script of that name instead.
Webpack config: `apps/web/webpack.base.js` + `apps/web-react/webpack/react-build.js`, with
`apps/web/webpack.config.js` (OSS) or `bitwarden_license/bit-web/webpack.config.js` (commercial).
TypeScript goes through `ts-loader` (type-checked); there is no Angular compiler or zone.js.
Partially compiled Angular npm bundles that are still reached go through the Babel Angular linker.
More detail: `apps/web-react/README.md`.

Rollback: there is no Angular configuration any more. Revert to the `pre-u32-cutover` tag.

## Tests

| Layer                  | Where / how                                                                                                                                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Libraries              | `npx nx test react-core`, `npx nx test react-components`, libs/vault Jest for `libs/vault/src/react`                                                                                                            |
| Web / bit-web units    | `npx jest -c apps/web/jest.config.js <path>`, `npx jest -c bitwarden_license/bit-web/jest.config.js <path>`. Run the two separately; together they exceed 10 minutes                                            |
| Services without React | `TestInjector` (`@bitwarden/web-vault/testing/test-injector`) instead of TestBed. List `providedIn: "root"` subjects, give classes with constructor params `deps`/`useFactory`, call `destroy()` in `afterEach` |
| Pages                  | React Testing Library. Page logic lives in a framework-free `*-page-store.ts` + actions class so most specs need no render. Header-rendering specs use `withWebHeaderTestServices`                              |
| Wiring                 | `route-scopes.resolution.spec.ts`, `route-security-completeness.spec.ts`, `create-web-services.spec.ts`, `web-route-table.spec.ts` (frozen URL list)                                                            |
| Legacy                 | `apps/web/angular-legacy-specs.json`: TestBed specs of the Angular components still shipped, run by a second jest-preset-angular project. Package u32 l empties and deletes it                                  |
| End to end             | `apps/web/smoke` (Playwright): logged-out suite on a built vault, logged-in suite against Vaultwarden. See its README                                                                                           |
| Angular reach          | `npx nx run web:check-no-angular` reads the build `stats.json` and prints the import chain of every Angular module                                                                                              |

Jest uses `libs/shared/jest.config.react.js` (jsdom, no zone). Assert async results with `waitFor`,
not synchronously.
