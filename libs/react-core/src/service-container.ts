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
 * Class and factory providers must declare `deps`, including an empty array. This makes the graph
 * complete and auditable without decorator metadata or a framework injector fallback.
 *
 * `ServiceContainer` itself is a token: it resolves to the container that builds the provider, so a
 * factory can look tokens up lazily in its own scope.
 */
export class ServiceContainer implements ServiceLocator {
  private readonly definitions = new Map<unknown, Normalized[]>();
  private readonly instances = new Map<unknown, unknown>();
  private readonly resolving: unknown[] = [];

  constructor(
    providers: readonly ContainerProviderInput[],
    private readonly parent: ServiceLocator | null = null,
  ) {
    for (const input of providers) {
      this.register(input);
    }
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
    // Newest first: an instance is disposed before the instances it was built from.
    for (const [token, instance] of [...this.instances].reverse()) {
      this.definitions.get(token)?.[0]?.dispose?.(instance);
    }
    this.instances.clear();
  }

  /** True when this container (not the host) provides the token. */
  has(token: unknown): boolean {
    return this.definitions.has(token);
  }

  /** True when this container or one of its parent containers provides the token. */
  provides(token: unknown): boolean {
    return (
      token === ServiceContainer ||
      this.definitions.has(token) ||
      (this.parent instanceof ServiceContainer && this.parent.provides(token))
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
    if (token === ServiceContainer) {
      return this;
    }
    const definitions = this.definitions.get(token);
    if (definitions == null) {
      if (this.parent != null) {
        return optional
          ? this.parent.getOptional(token as ServiceToken<unknown>)
          : this.parent.get(token as ServiceToken<unknown>);
      }
      if (optional) {
        return null;
      }
      throw new Error(`No provider for ${describe(token)} in the service container.`);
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
      const factory = definition.useFactory;
      return factory(...this.resolveDeps(definition));
    }
    if (definition.useClass) {
      const { useClass } = definition;
      return new useClass(...this.resolveDeps(definition));
    }
    throw new Error(`Provider for ${describe(token)} has no construction strategy.`);
  }

  private resolveDeps(definition: Normalized): unknown[] {
    return (definition.deps ?? []).map((dep) => this.resolve(dep, false));
  }
}

function normalize(input: ContainerProviderInput): Normalized {
  if (typeof input === "function") {
    throw new Error(
      `Provider for ${describe(input)} must declare explicit deps; use { provide, useClass, deps }.`,
    );
  }
  if (input.provide === undefined) {
    throw new Error("A container provider needs a `provide` token.");
  }
  if ((input.useClass !== undefined || input.useFactory !== undefined) && input.deps == null) {
    throw new Error(
      `Provider for ${describe(input.provide)} must declare explicit deps (use [] for none).`,
    );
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
