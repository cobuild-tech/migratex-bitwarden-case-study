import { Injector, StaticProvider } from "@angular/core";
import { ActivatedRoute, convertToParamMap, NavigationEnd, Params, Router } from "@angular/router";
import { distinctUntilChanged, map, Observable, of, take } from "rxjs";

import { ContainerProviderInput } from "@bitwarden/react-core";
import {
  WebNavigationExtras,
  WebRouterRef,
} from "@bitwarden/web-vault/react/shell-flip/router-seams/web-router-ref";

/**
 * Helpers that build the React route scopes (`RouteScope`) which replace Angular's route-level
 * `providers`/`reactProviders` and a component's own `providers` (`reactComponentProviders`).
 *
 * Two kinds of provider exist:
 * - plain container providers (`useClass` + `deps`, `useFactory`, `useValue`): see
 *   {@link containerProviders};
 * - `@Injectable()` classes that Angular builds with `inject()`/constructor parameters. The
 *   container cannot build these, so {@link angularRouteScope} hosts them in one Angular child
 *   injector per scope mount, exactly as Angular's `ReactRouteHostComponent` hosts
 *   `reactComponentProviders`. The only substitution is the router: `Router` and `ActivatedRoute`
 *   in that injector are views over `WebRouterRef` (React Router), so the original classes run
 *   unchanged with identical behaviour. Everything else resolves through the headless Angular host,
 *   whose root injector forwards container tokens to the one service container.
 */

// --- Router substitution ---------------------------------------------------------------------

function splitUrl(url: string): { path: string; query: string; fragment: string | null } {
  const hashIndex = url.indexOf("#");
  const beforeHash = hashIndex < 0 ? url : url.slice(0, hashIndex);
  const fragment = hashIndex < 0 ? null : url.slice(hashIndex + 1);
  const queryIndex = beforeHash.indexOf("?");
  return {
    path: queryIndex < 0 ? beforeHash : beforeHash.slice(0, queryIndex),
    query: queryIndex < 0 ? "" : beforeHash.slice(queryIndex + 1),
    fragment,
  };
}

function parseQuery(query: string): Params {
  const params: Params = {};
  for (const pair of query.split("&")) {
    if (pair === "") {
      continue;
    }
    const eq = pair.indexOf("=");
    const key = decodeURIComponent((eq < 0 ? pair : pair.slice(0, eq)).replace(/\+/g, " "));
    const value = eq < 0 ? "" : decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, " "));
    const existing = params[key];
    if (existing === undefined) {
      params[key] = value;
    } else {
      params[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
    }
  }
  return params;
}

function sameRecord(a: Params, b: Params): boolean {
  const aKeys = Object.keys(a);
  return (
    aKeys.length === Object.keys(b).length &&
    aKeys.every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]))
  );
}

function currentValue<T>(source: Observable<T>): T {
  let value!: T;
  source.pipe(take(1)).subscribe((v) => (value = v));
  return value;
}

/**
 * The url Angular's `router.navigate(commands, extras)` would reach, for navigations without
 * `relativeTo`. Unlike `commandsToUrl` in `WebRouterRef` this keeps the current path when
 * `commands` is empty (the `navigate([], { queryParams, queryParamsHandling: "merge" })` idiom the
 * vault services use) and lets a `null` query param remove a merged key.
 */
export function buildNavigationUrl(
  currentUrl: string,
  commands: readonly unknown[],
  extras: WebNavigationExtras = {},
): string {
  const current = splitUrl(currentUrl);
  const segments: string[] = [];
  for (const command of commands) {
    if (command == null || typeof command === "object") {
      continue;
    }
    for (const part of String(command).split("/")) {
      if (part !== "") {
        segments.push(encodeURIComponent(part));
      }
    }
  }
  const path = commands.length === 0 ? current.path || "/" : "/" + segments.join("/");

  const query = new Map<string, unknown>();
  const handling = extras.queryParamsHandling ?? "";
  if (handling === "merge" || handling === "preserve") {
    for (const [key, value] of Object.entries(parseQuery(current.query))) {
      query.set(key, value);
    }
  }
  if (handling !== "preserve") {
    for (const [key, value] of Object.entries(extras.queryParams ?? {})) {
      if (value == null) {
        query.delete(key);
      } else {
        query.set(key, value);
      }
    }
  }
  const search = [...query.entries()]
    .flatMap(([key, value]) =>
      (Array.isArray(value) ? value : [value]).map(
        (v) => `${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`,
      ),
    )
    .join("&");

  return path + (search ? "?" + search : "") + (extras.fragment ? "#" + extras.fragment : "");
}

/**
 * An `ActivatedRoute` over `WebRouterRef`: merged route params and the query string of the
 * current url. Covers what the vault/report services read (`paramMap`, `queryParamMap`, `params`,
 * `queryParams`, `fragment`, `snapshot`).
 */
export function activatedRouteFromRef(ref: WebRouterRef): ActivatedRoute {
  // One emission per url change, with params read at that moment (the ref updates params first).
  const state$ = ref.url$.pipe(
    map((url) => ({ url, params: currentValue(ref.params$) as Params })),
  );
  const params$ = state$.pipe(
    map((s) => s.params),
    distinctUntilChanged(sameRecord),
  );
  const queryParams$ = state$.pipe(
    map((s) => parseQuery(splitUrl(s.url).query)),
    distinctUntilChanged(sameRecord),
  );
  const fragment$ = state$.pipe(
    map((s) => splitUrl(s.url).fragment),
    distinctUntilChanged(),
  );
  const route = {
    params: params$,
    queryParams: queryParams$,
    fragment: fragment$,
    paramMap: params$.pipe(map(convertToParamMap)),
    queryParamMap: queryParams$.pipe(map(convertToParamMap)),
    data: of({}),
    url: of([]),
    parent: null as null,
    firstChild: null as null,
    children: [] as unknown[],
    pathFromRoot: [] as unknown[],
    get snapshot() {
      const params = currentValue(params$);
      const queryParams = currentValue(queryParams$);
      return {
        params,
        queryParams,
        fragment: currentValue(fragment$),
        paramMap: convertToParamMap(params),
        queryParamMap: convertToParamMap(queryParams),
        data: {},
        url: [] as unknown[],
      };
    },
  };
  return route as unknown as ActivatedRoute;
}

/**
 * A `Router` over `WebRouterRef`. Only what the scoped services use: `url`, `events` (a
 * `NavigationEnd` per completed navigation), `navigate`, `navigateByUrl`.
 */
export function routerFromRef(ref: WebRouterRef): Router {
  const router = {
    get url() {
      return ref.url;
    },
    events: ref.navigationEnd$.pipe(map((e) => new NavigationEnd(0, e.url, e.url))),
    getCurrentNavigation: (): null => null,
    navigate: (commands: unknown[], extras: WebNavigationExtras = {}) =>
      ref.navigateByUrl(buildNavigationUrl(ref.url, commands, extras), {
        replaceUrl: extras.replaceUrl,
        state: extras.state,
      }),
    navigateByUrl: (url: string | { toString(): string }, extras?: WebNavigationExtras) =>
      ref.navigateByUrl(String(url), extras),
  };
  return router as unknown as Router;
}

// --- Scope builders --------------------------------------------------------------------------

/** Container token for the Angular child injector of one scope mount. */
const scopeInjectorToken = (name: string) => ({ _desc: `AngularRouteScope(${name})` });

/**
 * Hosts Angular-built services in one child injector per scope mount, the React counterpart of a
 * component's own `providers` (their `Router`/`ActivatedRoute` are the React Router views above).
 * Every provided token is exposed on the container, so `useService(Token)` and other scoped
 * container providers see the scope's instance. Instances live until the page unmounts; then the
 * child injector is destroyed (`RouteScope` disposes its container).
 *
 * @param name for diagnostics.
 * @param providers Angular providers (`{ provide, useClass }` or class), as the route listed them.
 */
export function angularRouteScope(
  name: string,
  providers: readonly StaticProvider[],
): ContainerProviderInput[] {
  const scopeToken = scopeInjectorToken(name);
  const tokens = providers.map((p) => (p as { provide: unknown }).provide);
  return [
    {
      provide: scopeToken,
      useFactory: (host: Injector, ref: WebRouterRef) =>
        Injector.create({
          parent: host,
          name: `AngularRouteScope(${name})`,
          providers: [
            { provide: Router, useValue: routerFromRef(ref) },
            { provide: ActivatedRoute, useValue: activatedRouteFromRef(ref) },
            ...providers,
          ],
        }),
      deps: [Injector, WebRouterRef],
      // Runs the scoped services' `ngOnDestroy`/`DestroyRef` callbacks when the page unmounts.
      dispose: (scope: unknown) => (scope as { destroy?: () => void }).destroy?.(),
    },
    ...tokens.map((token) => ({
      provide: token,
      useFactory: (scope: Injector) => scope.get(token as never),
      deps: [scopeToken],
    })),
  ];
}

/**
 * Normalizes `safeProvider()` objects for the container: a constructor provider
 * (`{ provide: Class, deps }` with no `use*`) means `useClass: Class`, as in Angular.
 */
export function containerProviders(providers: readonly unknown[]): ContainerProviderInput[] {
  return providers.map((p) => {
    const provider = p as {
      provide?: new (...args: any[]) => unknown;
      useClass?: unknown;
      useFactory?: unknown;
      useValue?: unknown;
      useExisting?: unknown;
      deps?: unknown[];
    };
    if (
      provider.provide != null &&
      typeof provider.provide === "function" &&
      provider.useClass === undefined &&
      provider.useFactory === undefined &&
      provider.useExisting === undefined &&
      !("useValue" in provider)
    ) {
      return { ...provider, useClass: provider.provide } as ContainerProviderInput;
    }
    return provider as ContainerProviderInput;
  });
}
