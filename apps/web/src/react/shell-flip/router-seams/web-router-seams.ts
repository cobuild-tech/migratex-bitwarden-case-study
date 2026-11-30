import { SafeProvider, safeProvider } from "@bitwarden/angular/platform/utils/safe-provider";
import { ENV_ADDITIONAL_REGIONS, WINDOW } from "@bitwarden/angular/services/injection-tokens";
import { LoginComponentService } from "@bitwarden/auth/angular/login/login-component.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  InternalPolicyService,
  PolicyService,
} from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import {
  EnvironmentService,
  Urls,
} from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService as I18nServiceAbstraction } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { StateProvider } from "@bitwarden/common/platform/state";
import { SyncService } from "@bitwarden/common/platform/sync/sync.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { DialogService } from "@bitwarden/components/dialog/dialog.contract";
import { ToastService } from "@bitwarden/components/toast/toast.service";
import { PasswordGenerationServiceAbstraction } from "@bitwarden/generator-legacy";
// eslint-disable-next-line no-restricted-imports
import { CryptoFunctionService } from "@bitwarden/legacy-crypto";
import { WebLoginComponentService } from "@bitwarden/web-vault/app/auth/core/services/login/web-login-component.service";
import { WebVaultPremiumUpgradePromptService } from "@bitwarden/web-vault/app/billing/services/web-premium-upgrade-prompt.service";
// eslint-disable-next-line no-restricted-imports
import { ENV_URLS } from "@bitwarden/web-vault/app/core/injection-tokens";
// eslint-disable-next-line no-restricted-imports
import { RouterService } from "@bitwarden/web-vault/app/core/router.service";
import { ProductSwitcherService } from "@bitwarden/web-vault/app/layouts/product-switcher/shared/product-switcher.service";
import {
  WebEnvironmentService,
  WebRegionConfig,
} from "@bitwarden/web-vault/app/platform/web-environment.service";

import { angularRouterShim } from "./angular-router-shim";
import { WebRouterProductSwitcherService } from "./web-router-product-switcher.service";
import { WebRouterRef } from "./web-router-ref";

/** `WebEnvironmentService` whose `setEnvironment` reads the React Router url. */
export class WebRouterEnvironmentService extends WebEnvironmentService {
  constructor(
    win: Window,
    stateProvider: StateProvider,
    accountService: AccountService,
    additionalRegionConfigs: WebRegionConfig[],
    routerRef: WebRouterRef,
    envUrls: Urls,
  ) {
    super(
      win,
      stateProvider,
      accountService,
      additionalRegionConfigs,
      angularRouterShim(routerRef),
      envUrls,
    );
  }
}

/** `RouterService` on `WebRouterRef`: deep-link state and previous-url tracking. */
export class WebRouterRouterService extends RouterService {
  constructor(
    routerRef: WebRouterRef,
    stateProvider: StateProvider,
    i18nService: I18nServiceAbstraction,
  ) {
    // Tab titles are set by React's `useDocumentTitle`, so no ActivatedRoute or Title is needed:
    // the base class only touches them inside its `NavigationEnd` handler, which never fires here.
    super(angularRouterShim(routerRef), null as never, null as never, stateProvider, i18nService);
    // Same as the Angular service: remember every landed url as the previous url.
    routerRef.navigationEnd$.subscribe((e) => this.setPreviousUrl(e.url));
  }
}

/** `WebLoginComponentService` whose SSO redirects navigate through React Router. */
export class WebRouterLoginComponentService extends WebLoginComponentService {
  constructor(
    organizationInviteService: OrganizationInviteService,
    logService: LogService,
    policyService: InternalPolicyService,
    routerService: RouterService,
    cryptoFunctionService: CryptoFunctionService,
    environmentService: EnvironmentService,
    passwordGenerationService: PasswordGenerationServiceAbstraction,
    platformUtilsService: PlatformUtilsService,
    ssoLoginService: SsoLoginServiceAbstraction,
    routerRef: WebRouterRef,
    toastService: ToastService,
    i18nService: I18nServiceAbstraction,
  ) {
    super(
      organizationInviteService,
      logService,
      policyService,
      routerService,
      cryptoFunctionService,
      environmentService,
      passwordGenerationService,
      platformUtilsService,
      ssoLoginService,
      angularRouterShim(routerRef),
      toastService,
      i18nService,
    );
  }
}

/** `WebVaultPremiumUpgradePromptService` whose subscription redirects use React Router. */
export class WebRouterPremiumUpgradePromptService extends WebVaultPremiumUpgradePromptService {
  constructor(
    dialogService: DialogService,
    accountService: AccountService,
    syncService: SyncService,
    billingAccountProfileStateService: BillingAccountProfileStateService,
    platformUtilsService: PlatformUtilsService,
    routerRef: WebRouterRef,
  ) {
    super(
      dialogService,
      accountService,
      syncService,
      billingAccountProfileStateService,
      platformUtilsService,
      angularRouterShim(routerRef),
    );
  }
}

/**
 * Replacements for `webHostSeamProviders` (apps/web/src/app/core/web-host-seams.ts) that run on
 * `WebRouterRef` instead of the Angular `Router`, plus the ref itself and the product switcher.
 */
export const webRouterSeamProviders: SafeProvider[] = [
  safeProvider({ provide: WebRouterRef, useFactory: () => new WebRouterRef(), deps: [] }),
  safeProvider({
    provide: RouterService,
    useClass: WebRouterRouterService,
    deps: [WebRouterRef, StateProvider, I18nServiceAbstraction],
  }),
  safeProvider({
    provide: EnvironmentService,
    useClass: WebRouterEnvironmentService,
    deps: [WINDOW, StateProvider, AccountService, ENV_ADDITIONAL_REGIONS, WebRouterRef, ENV_URLS],
  }),
  safeProvider({
    provide: LoginComponentService,
    useClass: WebRouterLoginComponentService,
    deps: [
      OrganizationInviteService,
      LogService,
      InternalPolicyService,
      RouterService,
      CryptoFunctionService,
      EnvironmentService,
      PasswordGenerationServiceAbstraction,
      PlatformUtilsService,
      SsoLoginServiceAbstraction,
      WebRouterRef,
      ToastService,
      I18nServiceAbstraction,
    ],
  }),
  safeProvider({
    provide: PremiumUpgradePromptService,
    useClass: WebRouterPremiumUpgradePromptService,
    deps: [
      DialogService,
      AccountService,
      SyncService,
      BillingAccountProfileStateService,
      PlatformUtilsService,
      WebRouterRef,
    ],
  }),
  safeProvider({
    provide: ProductSwitcherService,
    // The Angular class has private members, so the structural twin is cast to its token's type.
    useClass: WebRouterProductSwitcherService as unknown as new (
      ...args: ConstructorParameters<typeof WebRouterProductSwitcherService>
    ) => ProductSwitcherService,
    deps: [
      OrganizationService,
      ProviderService,
      WebRouterRef,
      SyncService,
      AccountService,
      PlatformUtilsService,
      PolicyService,
      I18nServiceAbstraction,
      BillingAccountProfileStateService,
      ConfigService,
    ],
  }),
];
