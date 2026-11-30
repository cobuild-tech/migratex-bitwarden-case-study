import { DestroyRef, EnvironmentInjector, Injector, runInInjectionContext } from "@angular/core";
import { ActivatedRoute, convertToParamMap, NavigationEnd, Params, Router } from "@angular/router";
import { distinctUntilChanged, map, Observable, of, take } from "rxjs";

import { ContainerProviderInput, ServiceContainer } from "@bitwarden/react-core";
import {
  WebNavigationExtras,
  WebRouterRef,
} from "@bitwarden/web-vault/react/shell-flip/router-seams/web-router-ref";

/**
 * Helpers that build the React route scopes (`RouteScope`) which replace Angular's route-level
 * `providers`/`reactProviders` and a component's own `providers` (`reactComponentProviders`):
 * - plain container providers (`useClass` + `deps`, `useFactory`, `useValue`): see
 *   {@link containerProviders};
 * - classes written for Angular DI (`inject()` fields or constructor parameters): see
 *   {@link containerScope}. They are built by the container in an injection context, so no Angular
 *   compiler output (`ɵfac`/`ɵprov`) and no Angular injector per scope is needed. The only
 *   substitution is the router: `Router` and `ActivatedRoute` are views over `WebRouterRef`
 *   (React Router), so the original classes run unchanged.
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

/** A tracked `DestroyRef` for one scope; `destroy()` runs when the scope's container is disposed. */
export class ContainerDestroyRef extends DestroyRef {
  private callbacks = new Set<() => void>();
  private done = false;

  get destroyed(): boolean {
    return this.done;
  }

  onDestroy(callback: () => void): () => void {
    this.callbacks.add(callback);
    return () => this.callbacks.delete(callback);
  }

  destroy(): void {
    if (this.done) {
      return;
    }
    this.done = true;
    const callbacks = [...this.callbacks];
    this.callbacks.clear();
    callbacks.forEach((callback) => callback());
  }
}

/**
 * The injection context a scoped class is built in: `inject(Token)` resolves the scope's
 * substitutes (React Router-backed `Router` / `ActivatedRoute`, the scope's `DestroyRef`), then the
 * container. Only Angular's own runtime tokens (for example the change-detection scheduler that
 * `effect()` and `toObservable()` need) fall through to the container's Angular environment.
 */
class ScopeInjector extends Injector {
  constructor(
    private readonly container: ServiceContainer,
    private readonly substitutes: ReadonlyMap<unknown, unknown>,
  ) {
    super();
  }

  override get<T>(token: unknown, notFoundValue?: unknown, options?: unknown): T {
    if (token === Injector) {
      return this as unknown as T;
    }
    const substitute = this.substitutes.get(token);
    if (substitute !== undefined) {
      return this.container.get(substitute as never) as T;
    }
    if (this.container.provides(token)) {
      return this.container.get(token as never) as T;
    }
    if (!this.container.provides(EnvironmentInjector)) {
      if (notFoundValue !== undefined && notFoundValue !== Injector.THROW_IF_NOT_FOUND) {
        return notFoundValue as T;
      }
      throw new Error(`No provider for ${describeToken(token)} in the service container.`);
    }
    const angular = this.container.get(EnvironmentInjector);
    return angular.get(token as never, notFoundValue as never, options as never) as T;
  }
}

function describeToken(token: unknown): string {
  if (typeof token === "function") {
    return token.name;
  }
  return (token as { _desc?: string } | null)?._desc ?? String(token);
}

/** A class built in a scope: constructor `deps` in order, `[]` (or omitted) for `inject()` classes. */
export interface ScopedClassProvider {
  provide: unknown;
  useClass: new (...args: any[]) => unknown;
  deps?: readonly unknown[];
}

/**
 * Builds a component- or route-level provider list (Angular `providers` / `reactComponentProviders`)
 * as container providers. Every class is constructed with `new` inside a {@link ScopeInjector}
 * context, so classes that use `inject()` and classes with constructor `deps` both run unchanged,
 * without Angular's compiler-generated factories or an Angular injector per scope.
 *
 * `Router` and `ActivatedRoute` (as `deps` or `inject()`) are views over `WebRouterRef`, one pair per
 * scope; `DestroyRef` is the scope's own, destroyed when the scope is disposed, after every scoped
 * instance's `ngOnDestroy`. These substitutes are private to the scope: React code that calls
 * `useService(Router)` does not see them.
 *
 * @param name for diagnostics.
 */
export function containerScope(
  name: string,
  providers: readonly ScopedClassProvider[],
): ContainerProviderInput[] {
  const kit = scopeKit(name);
  return [...kit.providers, ...providers.map(kit.build)];
}

/** The private substitutes of one scope and the builder for its classes. */
function scopeKit(name: string) {
  const routerToken = { _desc: `${name}: Router` };
  const activatedRouteToken = { _desc: `${name}: ActivatedRoute` };
  const destroyRefToken = { _desc: `${name}: DestroyRef` };
  const substitutes = new Map<unknown, unknown>([
    [Router, routerToken],
    [ActivatedRoute, activatedRouteToken],
    [DestroyRef, destroyRefToken],
  ]);
  const substitute = (dep: unknown) => substitutes.get(dep) ?? dep;

  const providers: ContainerProviderInput[] = [
    { provide: routerToken, useFactory: routerFromRef, deps: [WebRouterRef] },
    { provide: activatedRouteToken, useFactory: activatedRouteFromRef, deps: [WebRouterRef] },
    {
      provide: destroyRefToken,
      useFactory: () => new ContainerDestroyRef(),
      deps: [],
      dispose: (ref: unknown) => (ref as ContainerDestroyRef).destroy(),
    },
  ];
  const build = ({
    provide,
    useClass,
    deps = [],
  }: ScopedClassProvider): ContainerProviderInput => ({
    provide,
    useFactory: (container: ServiceContainer, ...args: unknown[]) =>
      runInInjectionContext(new ScopeInjector(container, substitutes), () => new useClass(...args)),
    deps: [ServiceContainer, ...deps.map(substitute)],
    // Angular's injector called `ngOnDestroy` on the services it built.
    dispose: (instance: unknown) =>
      (instance as { ngOnDestroy?: () => void } | null)?.ngOnDestroy?.(),
  });
  return { providers, build };
}

/**
 * Normalizes `safeProvider()` objects for the container, as Angular reads them: a constructor
 * provider (`{ provide: Class, deps }` with no `use*`) means `useClass: Class`. Class providers are
 * built like {@link containerScope} classes (in an injection context, so `takeUntilDestroyed()` and
 * `inject()` work, with `ngOnDestroy` on dispose); factory, value and alias providers pass through.
 *
 * @param name for diagnostics.
 */
export function containerProviders(
  providers: readonly unknown[],
  name = "providers",
): ContainerProviderInput[] {
  const kit = scopeKit(name);
  const normalized = providers.map((p) => {
    const provider = p as {
      provide?: new (...args: any[]) => unknown;
      useClass?: new (...args: any[]) => unknown;
      useFactory?: unknown;
      useValue?: unknown;
      useExisting?: unknown;
      deps?: unknown[];
    };
    const useClass =
      provider.useClass ??
      (provider.provide != null &&
      typeof provider.provide === "function" &&
      provider.useFactory === undefined &&
      provider.useExisting === undefined &&
      !("useValue" in provider)
        ? provider.provide
        : undefined);
    if (useClass === undefined) {
      return provider as ContainerProviderInput;
    }
    if (provider.deps == null) {
      throw new Error(
        `Provider for ${describeToken(provider.provide)} must declare explicit deps (use [] for none).`,
      );
    }
    return kit.build({ provide: provider.provide, useClass, deps: provider.deps });
  });
  return [...kit.providers, ...normalized];
}
