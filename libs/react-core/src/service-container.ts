import { ServiceLocator, ServiceToken } from "./service-locator";

/**
 * A provider definition in the shape `safeProvider()` returns (it is a pass-through), described
 * structurally so this file never imports Angular. The same objects that feed the Angular
 * `NgModule` feed the container, so there is one provider list and one service graph.
 */
export interface ContainerProvider {
  /** An abstract class or an injection token. Compared by identity. */
  provide?: unknown;
  useClass?: new (...args: any[]) => unknown;
  useValue?: unknown;
  useFactory?: (...args: any[]) => unknown;
  useExisting?: unknown;
  deps?: unknown[];
  multi?: boolean;
  /** Marks a class whose dependencies come from Angular decorators rather than a `deps` array. */
  useAngularDecorators?: boolean;
  /** Runs when a scoped container is disposed, with the instance it built (route scopes only). */
  dispose?: (instance: unknown) => void;
}

/** `safeProvider(SomeClass)` returns the class itself. */
export type ContainerProviderInput = ContainerProvider | (new (...args: any[]) => unknown);

type Normalized = ContainerProvider & { provide: unknown };

/**
 * A plain, framework-free dependency-injection container for the React web app.
 *
 * Semantics follow Angular's module injector where the provider lists rely on them:
 * - singletons, created lazily on first `get`;
 * - a later provider for the same token replaces an earlier one (web overrides the shared list,
 *   bit overrides web), except `multi` providers, which collect in order;
 * - `useExisting` aliases share the aliased instance.
 *
 * Providers with no `deps` array and no value (`useAngularDecorators`, bare `safeProvider(Class)`)
 * depend on Angular decorators and cannot be built here. They, and any token this container does
 * not provide, resolve through `host`. During u31 the host is the headless Angular injector
 * (option A); u32 deletes it.
 */
export class ServiceContainer implements ServiceLocator {
  private readonly definitions = new Map<unknown, Normalized[]>();
  private readonly instances = new Map<unknown, unknown>();
  private readonly resolving: unknown[] = [];
  private injectionContext: (<T>(create: () => T) => T) | null = null;

  constructor(
    providers: readonly ContainerProviderInput[],
    private readonly host: ServiceLocator | null = null,
  ) {
    for (const input of providers) {
      this.register(input);
    }
  }

  /**
   * Some shared classes read their dependencies with Angular's `inject()` in field initializers
   * and declare `deps: []`. Until u32 removes them, the headless host supplies the context those
   * calls need: every class and factory is created inside it. Set once, before the first `get`.
   */
  setInjectionContext(run: <T>(create: () => T) => T): void {
    this.injectionContext = run;
  }

  /** Adds providers after construction. Later providers replace earlier ones. */
  register(input: ContainerProviderInput): void {
    const provider = normalize(input);
    const existing = this.definitions.get(provider.provide);
    if (provider.multi) {
      this.definitions.set(provider.provide, [...(existing ?? []), provider]);
    } else {
      this.definitions.set(provider.provide, [provider]);
    }
    this.instances.delete(provider.provide);
  }

  /**
   * Ends the life of a scoped container: runs each built instance's `dispose` hook, then forgets
   * the instances, so a later `get` builds fresh ones. App-level containers never call this.
   */
  dispose(): void {
    for (const [token, instance] of this.instances) {
      this.definitions.get(token)?.[0]?.dispose?.(instance);
    }
    this.instances.clear();
  }

  /** True when this container (not the host) provides the token. */
  has(token: unknown): boolean {
    return this.definitions.has(token);
  }

  /**
   * Definitions that only Angular can build (decorator-injected classes). The headless Angular host
   * registers exactly these, so the container and Angular agree on who owns each token.
   */
  hostResolvedProviders(): ContainerProvider[] {
    return [...this.definitions.values()]
      .flat()
      .filter(
        (d) => !("useValue" in d) && d.useExisting === undefined && !d.useFactory && d.deps == null,
      );
  }

  /** Every token this container provides. */
  tokens(): unknown[] {
    return [...this.definitions.keys()];
  }

  /** Tokens that have been instantiated so far. Used to check there is one instance per service. */
  instantiatedTokens(): unknown[] {
    return [...this.instances.keys()];
  }

  get<T>(token: ServiceToken<T>): T {
    return this.resolve(token as unknown, false) as T;
  }

  getOptional<T>(token: ServiceToken<T>): T | null {
    return (this.resolve(token as unknown, true) ?? null) as T | null;
  }

  private resolve(token: unknown, optional: boolean): unknown {
    const definitions = this.definitions.get(token);
    if (definitions == null) {
      return this.fromHost(token, optional);
    }

    if (this.instances.has(token)) {
      return this.instances.get(token);
    }

    if (this.resolving.includes(token)) {
      const chain = [...this.resolving, token].map(describe).join(" -> ");
      throw new Error(`Circular dependency in service container: ${chain}`);
    }

    this.resolving.push(token);
    try {
      const instance = definitions[0].multi
        ? definitions.map((definition) => this.build(definition, token, optional))
        : this.build(definitions[0], token, optional);
      this.instances.set(token, instance);
      return instance;
    } finally {
      this.resolving.pop();
    }
  }

  private build(definition: Normalized, token: unknown, optional: boolean): unknown {
    if ("useValue" in definition) {
      return definition.useValue;
    }
    if (definition.useExisting !== undefined) {
      return this.resolve(definition.useExisting, optional);
    }
    if (definition.useFactory) {
      const { useFactory } = definition;
      return this.inContext(() => useFactory(...this.resolveDeps(definition)));
    }
    if (definition.useClass && definition.deps != null) {
      const { useClass } = definition;
      return this.inContext(() => new useClass(...this.resolveDeps(definition)));
    }
    // Decorator-injected class: only Angular can supply its constructor arguments.
    return this.fromHost(token, false);
  }

  private inContext<T>(create: () => T): T {
    return this.injectionContext == null ? create() : this.injectionContext(create);
  }

  private resolveDeps(definition: Normalized): unknown[] {
    return (definition.deps ?? []).map((dep) => this.resolve(dep, false));
  }

  private fromHost(token: unknown, optional: boolean): unknown {
    if (this.host == null) {
      if (optional) {
        return null;
      }
      throw new Error(`No provider for ${describe(token)} in the service container.`);
    }
    return optional
      ? this.host.getOptional(token as ServiceToken<unknown>)
      : this.host.get(token as ServiceToken<unknown>);
  }
}

function normalize(input: ContainerProviderInput): Normalized {
  if (typeof input === "function") {
    return { provide: input, useClass: input, useAngularDecorators: true };
  }
  if (input.provide === undefined) {
    throw new Error("A container provider needs a `provide` token.");
  }
  if (
    input.useClass !== undefined &&
    input.deps == null &&
    !input.useAngularDecorators &&
    input.useFactory === undefined
  ) {
    // Same as Angular: `useClass` without `deps` relies on decorators.
    return { ...input, provide: input.provide, useAngularDecorators: true };
  }
  return input as Normalized;
}

function describe(token: unknown): string {
  if (typeof token === "function") {
    return token.name || "<anonymous class>";
  }
  const desc = (token as { _desc?: string } | null)?._desc;
  return desc ?? String(token);
}

/**
 * A locator whose target is set later. The container needs its Angular host to exist at
 * construction, and the host needs the container to bridge tokens, so one side starts deferred.
 */
export class DeferredServiceLocator implements ServiceLocator {
  private target: ServiceLocator | null = null;

  set(target: ServiceLocator | null): void {
    this.target = target;
  }

  get<T>(token: ServiceToken<T>): T {
    if (this.target == null) {
      throw new Error("The service host is not ready yet.");
    }
    return this.target.get(token);
  }

  getOptional<T>(token: ServiceToken<T>): T | null {
    return this.target == null ? null : this.target.getOptional(token);
  }
}
