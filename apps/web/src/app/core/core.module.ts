// FIXME: Update this file to be type safe and remove this and next line
// @ts-strict-ignore
// FIXME: Update this file to be type safe and remove this and next line
// @ts-strict-ignore
import { CommonModule } from "@angular/common";
import { APP_INITIALIZER, NgModule, Optional, SkipSelf } from "@angular/core";
import { SafeProvider, safeProvider } from "@bitwarden/angular/platform/utils/safe-provider";
import { SafeInjectionToken } from "@bitwarden/angular/services/injection-tokens";
import { JslibServicesModule } from "@bitwarden/angular/services/jslib-services.module";
import { GeneratorServicesModule } from "@bitwarden/generator-components";
import { KeyManagementUiModule } from "@bitwarden/key-management-ui";
import { InitService } from "./init.service";
import { webHostSeamProviders } from "./web-host-seams";
import { webSafeProviders } from "./web-providers";

const angularOnlySafeProviders: SafeProvider[] = [
  safeProvider(InitService),
  safeProvider({
    provide: APP_INITIALIZER as SafeInjectionToken<() => void>,
    useFactory: (initService: InitService) => initService.init(),
    deps: [InitService],
    multi: true,
  }),
];

@NgModule({
  declarations: [],
  imports: [CommonModule, JslibServicesModule, KeyManagementUiModule, GeneratorServicesModule],
  // Do not register your dependency here! Add it to `web-providers.ts` using the safeProvider helper
  providers: [...webSafeProviders, ...webHostSeamProviders, ...angularOnlySafeProviders],
})
export class CoreModule {
  constructor(@Optional() @SkipSelf() parentModule?: CoreModule) {
    if (parentModule) {
      throw new Error("CoreModule is already loaded. Import it in the AppModule only");
    }
  }
}
