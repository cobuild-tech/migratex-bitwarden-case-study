import {
  createEnvironmentInjector,
  EnvironmentInjector,
  Injector,
  provideZonelessChangeDetection,
  ɵINJECTOR_SCOPE as INJECTOR_SCOPE,
} from "@angular/core";

import { jslibSafeProviders } from "@bitwarden/angular/services/jslib-providers";
import { LazyServiceResolver } from "@bitwarden/angular/services/lazy-service-resolver";
import { ContainerProviderInput, ServiceContainer } from "@bitwarden/react-core";

// Deep path: the `app/core` barrel also exports the Angular `CoreModule`.
// eslint-disable-next-line no-restricted-imports
import { webSafeProviders } from "../../app/core/web-providers";

import { reactContainerProviders } from "./react-container-providers";
import { ROOT_INJECTABLE_SERVICE_PROVIDERS } from "./root-injectable-services";
import { ROUTER_BOUND_ROOT_SERVICE_PROVIDERS } from "./router-seams/router-bound-root-services";
import { webRouterSeamProviders } from "./router-seams/web-router-seams";

export interface CreateWebServicesOptions {
  /** Layers applied after the OSS list, in order. Commercial passes its own providers here. */
  layers?: readonly (readonly ContainerProviderInput[])[];
}

/**
 * The React web app's service container. It consumes the very provider objects the Angular
 * `JslibServicesModule` and `CoreModule` use (shared list, then web overrides, then any layer),
 * so there is one definition of the service graph. It does not call Angular's injector for
 * anything it provides itself.
 */
export function createWebServices(options: CreateWebServicesOptions = {}): ServiceContainer {
  const container = new ServiceContainer([
    ...(jslibSafeProviders as unknown as ContainerProviderInput[]),
    ...(webSafeProviders as unknown as ContainerProviderInput[]),
    ...reactContainerProviders,
    ...(webRouterSeamProviders as unknown as ContainerProviderInput[]),
    ...ROOT_INJECTABLE_SERVICE_PROVIDERS,
    ...ROUTER_BOUND_ROOT_SERVICE_PROVIDERS,
    ...(options.layers ?? []).flat(),
  ]);
  // `Injector` stand-in for the lazy look-ups in the shared list.
  container.register({ provide: LazyServiceResolver, useValue: container });
  container.register({
    provide: EnvironmentInjector,
    useValue: createAngularEnvironment(container),
  });
  container.register({ provide: Injector, useExisting: EnvironmentInjector });
  return container;
}

/**
 * Angular's runtime (not its compiler) for the shared Angular libraries that React code still runs:
 * signals with `effect()` / `toObservable()`, and `runInInjectionContext()`. It is a zoneless root
 * environment, so Angular's own `providedIn: "root"` services (the effect and change-detection
 * schedulers) resolve; every container token is forwarded to the container. The container never
 * falls back to it. Our own classes must be container providers: without the Angular compiler they
 * have no `ɵprov` factory for this injector to use.
 */
function createAngularEnvironment(container: ServiceContainer): EnvironmentInjector {
  const forwarded = Injector.create({
    name: "ReactServiceContainer",
    providers: container.tokens().map((token) => ({
      provide: token,
      useFactory: () => container.get(token as never),
    })),
  }) as EnvironmentInjector;
  return createEnvironmentInjector(
    [provideZonelessChangeDetection(), { provide: INJECTOR_SCOPE, useValue: "root" }],
    forwarded,
    "ReactAngularEnvironment",
  );
}
