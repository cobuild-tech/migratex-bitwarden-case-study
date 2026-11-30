import {
  ApplicationRef,
  createEnvironmentInjector,
  EnvironmentInjector,
  Injector,
  Provider,
  ProviderToken,
  provideZonelessChangeDetection,
  runInInjectionContext,
  Type,
  ɵINJECTOR_SCOPE as INJECTOR_SCOPE,
} from "@angular/core";

/**
 * Spec helper for the Angular-decorated classes the React web vault still runs (services, guards,
 * stores) without TestBed, zone.js or the Angular compiler: the same model the app uses in
 * production (`containerScope()` / `createAngularEnvironment()`).
 *
 * - Specs list providers as in `TestBed.configureTestingModule`. A bare class (or `useClass`
 *   without `deps`) is built with `new` inside the injection context, so field `inject()` calls
 *   resolve; a class with constructor parameters needs `useFactory` / `deps` (there is no compiler
 *   to read its parameter types).
 * - The injector is a zoneless root environment, so `effect()`, `toObservable()` and `DestroyRef`
 *   work; {@link TestInjector.flushEffects} replaces `TestBed.tick()` / `flushEffects()`.
 * - Use Jest fake timers instead of `fakeAsync` / `tick`.
 */
export class TestInjector {
  readonly injector: EnvironmentInjector;

  constructor(providers: Array<Provider | Type<unknown>> = []) {
    const parent = Injector.create({ providers: [], name: "TestInjectorParent" });
    this.injector = createEnvironmentInjector(
      [
        provideZonelessChangeDetection(),
        { provide: INJECTOR_SCOPE, useValue: "root" },
        ...providers.map(normalizeProvider),
      ],
      parent as EnvironmentInjector,
      "TestInjector",
    );
  }

  /** `TestBed.inject` equivalent. */
  get<T>(token: ProviderToken<T>): T {
    return this.injector.get(token);
  }

  /** Runs `fn` in this injector's injection context (`TestBed.runInInjectionContext`). */
  run<T>(fn: () => T): T {
    return runInInjectionContext(this.injector, fn);
  }

  /** `new type(...args)` in the injection context, for classes the spec builds itself. */
  construct<T, A extends unknown[]>(type: new (...args: A) => T, ...args: A): T {
    return this.run(() => new type(...args));
  }

  /** Runs pending root `effect()`s (`TestBed.tick()`). */
  flushEffects(): void {
    this.injector.get(ApplicationRef).tick();
  }

  /** Destroys the injector: `DestroyRef` callbacks and `ngOnDestroy` run. */
  destroy(): void {
    if (!this.injector.destroyed) {
      this.injector.destroy();
    }
  }
}

function normalizeProvider(provider: Provider | Type<unknown>): Provider {
  if (typeof provider === "function") {
    return { provide: provider, useFactory: classFactory(provider) };
  }
  if (
    provider != null &&
    !Array.isArray(provider) &&
    "useClass" in provider &&
    !("deps" in provider && provider.deps)
  ) {
    const { useClass, provide, multi } = provider;
    return { provide, multi, useFactory: classFactory(useClass) };
  }
  return provider;
}

function classFactory(type: Type<unknown>): () => unknown {
  if (type.length > 0) {
    throw new Error(
      `TestInjector: ${type.name} takes constructor parameters; provide it with useFactory or deps.`,
    );
  }
  return () => new type();
}
