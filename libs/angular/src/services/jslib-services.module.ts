// FIXME: Update this file to be type safe and remove this and next line
// @ts-strict-ignore
import { APP_INITIALIZER, ErrorHandler, Injector, LOCALE_ID, NgModule } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";

import { I18nService as I18nServiceAbstraction } from "@bitwarden/common/platform/abstractions/i18n.service";
import { AppActivatedRoute, AppRouter } from "@bitwarden/common/platform/navigation";
import {
  FlightRecorderLogRecorderService,
  FlightRecorderService,
} from "@bitwarden/logging-angular";
import { SafeInjectionToken } from "@bitwarden/ui-common";

import { EncryptedMigrationsSchedulerService } from "../key-management/encrypted-migration/encrypted-migrations-scheduler.service.abstraction";
import {
  AngularAppActivatedRoute,
  AngularAppRouter,
} from "../platform/navigation/angular-app-router";
import { LoggingErrorHandler } from "../platform/services/logging-error-handler";
import { safeProvider, SafeProvider } from "../platform/utils/safe-provider";

import { encryptedMigrationsSchedulerProvider } from "./encrypted-migrations-scheduler.provider";
import { jslibSafeProviders } from "./jslib-providers";
import { LazyServiceResolver } from "./lazy-service-resolver";
import { ModalService } from "./modal.service";

/**
 * Angular-only providers. Everything else lives in `jslib-providers.ts` so React can share it.
 * Do not register your dependency here unless it needs Angular's runtime.
 */
const angularOnlySafeProviders: SafeProvider[] = [
  safeProvider({ provide: LazyServiceResolver, useExisting: Injector }),
  safeProvider({
    provide: FlightRecorderService,
    useClass: FlightRecorderService,
    deps: [],
  }),
  safeProvider({
    provide: FlightRecorderLogRecorderService,
    useClass: FlightRecorderLogRecorderService,
    deps: [],
  }),
  safeProvider(ModalService),
  // The framework-free router contract that shared services inject, over Angular's router.
  safeProvider({ provide: AppRouter, useClass: AngularAppRouter, deps: [Router] }),
  safeProvider({
    provide: AppActivatedRoute,
    useClass: AngularAppActivatedRoute,
    deps: [ActivatedRoute],
  }),
  safeProvider({
    provide: LOCALE_ID as SafeInjectionToken<string>,
    useFactory: (i18nService: I18nServiceAbstraction) => i18nService.translationLocale,
    deps: [I18nServiceAbstraction],
  }),
  safeProvider({
    provide: ErrorHandler,
    useClass: LoggingErrorHandler,
    deps: [],
  }),
  safeProvider({
    provide: APP_INITIALIZER as SafeInjectionToken<() => Promise<void>>,
    useFactory: (encryptedMigrationsScheduler: EncryptedMigrationsSchedulerService) => () => {},
    deps: [EncryptedMigrationsSchedulerService],
    multi: true,
  }),
  encryptedMigrationsSchedulerProvider,
];

@NgModule({
  declarations: [],
  providers: [...jslibSafeProviders, ...angularOnlySafeProviders],
})
export class JslibServicesModule {}
