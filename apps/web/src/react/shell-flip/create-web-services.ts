import { jslibSafeProviders } from "@bitwarden/angular/services/jslib-providers";
import { LazyServiceResolver } from "@bitwarden/angular/services/lazy-service-resolver";
import { ContainerProviderInput, ServiceContainer, ServiceLocator } from "@bitwarden/react-core";
import { webSafeProviders } from "@bitwarden/web-vault/app/core";

import { webRouterSeamProviders } from "./router-seams/web-router-seams";

export interface CreateWebServicesOptions {
  /**
   * Resolves what the container does not provide: decorator-injected classes and Angular-runtime
   * tokens (`Router`, `DialogService`, `ToastService`). During u31 this is the headless Angular
   * injector (option A). u32 removes it.
   */
  host?: ServiceLocator | null;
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
  const container = new ServiceContainer(
    [
      ...(jslibSafeProviders as unknown as ContainerProviderInput[]),
      ...(webSafeProviders as unknown as ContainerProviderInput[]),
      ...(webRouterSeamProviders as unknown as ContainerProviderInput[]),
      ...(options.layers ?? []).flat(),
    ],
    options.host ?? null,
  );
  // `Injector` stand-in for the lazy look-ups in the shared list.
  container.register({ provide: LazyServiceResolver, useValue: container });
  return container;
}
