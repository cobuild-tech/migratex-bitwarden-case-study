import { DialogModule as CdkDialogModule } from "@angular/cdk/dialog";
import { HashLocationStrategy, LocationStrategy } from "@angular/common";
import {
  ApplicationRef,
  importProvidersFrom,
  Provider,
  runInInjectionContext,
} from "@angular/core";
import { createApplication } from "@angular/platform-browser";
import { provideAnimations } from "@angular/platform-browser/animations";
import { provideRouter, withDisabledInitialNavigation } from "@angular/router";

import { AngularInjectorLocator } from "@bitwarden/angular/react-bridge";
import { encryptedMigrationsSchedulerProvider } from "@bitwarden/angular/services/jslib-services.module";
import { DialogModule, ToastModule } from "@bitwarden/components";
import { GeneratorServicesModule } from "@bitwarden/generator-components";
import { KeyManagementUiModule } from "@bitwarden/key-management-ui";
import { ServiceContainer, ServiceLocator } from "@bitwarden/react-core";
import { BillingServicesModule } from "@bitwarden/web-vault/app/billing/services/billing-services.module";
import { UserKeyRotationModule } from "@bitwarden/web-vault/app/key-management/key-rotation/user-key-rotation.module";

/**
 * Providers that make the Angular side of the bridge agree with the container (pure, so it is
 * testable without a browser):
 * - every token the container builds itself resolves to the container's instance, so an Angular
 *   island that injects `AccountService` gets the one and only copy;
 * - decorator-injected classes the container cannot build are registered here, and Angular builds
 *   them from its own injector (their dependencies come back through the first rule).
 */
export function bridgeContainerProviders(container: ServiceContainer): Provider[] {
  const hostOwned = container.hostResolvedProviders();
  const hostOwnedTokens = new Set(hostOwned.map((d) => d.provide));
  const bridged: Provider[] = container
    .tokens()
    .filter((token) => !hostOwnedTokens.has(token))
    .map((token) => ({ provide: token, useFactory: () => container.get(token as never) }));
  return [...bridged, ...(hostOwned as Provider[])];
}

export interface HeadlessAngularHost {
  locator: ServiceLocator;
  /** Runs `create` in the host's injection context, for classes that call `inject()` in fields. */
  runInContext<T>(create: () => T): T;
  destroy(): void;
}

/**
 * Option A of u31: a headless Angular platform (no root component, no URL ownership) that supplies
 * the injector and `ApplicationRef` for the Angular islands still inside React pages (the 25
 * `AngularComponentHost` pages and the Angular `DialogService` dialogs). Its router never navigates
 * (initial navigation is disabled): React Router owns the URL. Package g/h replace the Router-bound
 * services with React Router-backed ones; u32 removes this host.
 */
export async function createHeadlessAngularHost(
  container: ServiceContainer,
): Promise<HeadlessAngularHost> {
  const app: ApplicationRef = await createApplication({
    providers: [
      provideAnimations(),
      provideRouter([], withDisabledInitialNavigation()),
      { provide: LocationStrategy, useClass: HashLocationStrategy },
      importProvidersFrom(
        CdkDialogModule,
        DialogModule,
        ToastModule.forRoot({}),
        BillingServicesModule,
        UserKeyRotationModule,
        KeyManagementUiModule,
        GeneratorServicesModule,
      ),
      encryptedMigrationsSchedulerProvider as Provider,
      ...bridgeContainerProviders(container),
    ],
  });
  return {
    locator: new AngularInjectorLocator(app.injector),
    runInContext: (create) => runInInjectionContext(app.injector, create),
    destroy: () => app.destroy(),
  };
}
