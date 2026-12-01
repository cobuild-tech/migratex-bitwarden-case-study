import { DestroyRef, EnvironmentInjector, Injector, runInInjectionContext } from "@angular/core";

import { ContainerProviderInput, ServiceContainer } from "@bitwarden/react-core";

/**
 * Helpers that build the React route scopes (`RouteScope`) which replace Angular's route-level
 * `providers`/`reactProviders` and a component's own `providers` (`reactComponentProviders`):
 * - plain container providers (`useClass` + `deps`, `useFactory`, `useValue`): see
 *   {@link containerProviders};
 * - classes written for Angular DI (`inject()` fields or constructor parameters): see
 *   {@link containerScope}. They are built by the container in an injection context, so no Angular
 *   compiler output (`ɵfac`/`ɵprov`) and no Angular injector per scope is needed. The router
 *   (`AppRouter` / `AppActivatedRoute`) comes from the root container like any other service.
 */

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
 * substitutes (the scope's `DestroyRef`), then the container. Only Angular's own runtime tokens (for example the change-detection scheduler that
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
 * `DestroyRef` (as `deps` or `inject()`) is the scope's own, destroyed when the scope is disposed,
 * after every scoped instance's `ngOnDestroy`. It is private to the scope's classes.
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
  const destroyRefToken = { _desc: `${name}: DestroyRef` };
  const substitutes = new Map<unknown, unknown>([[DestroyRef, destroyRefToken]]);
  const substitute = (dep: unknown) => substitutes.get(dep) ?? dep;

  const providers: ContainerProviderInput[] = [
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
