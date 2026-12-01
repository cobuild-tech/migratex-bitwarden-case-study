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
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService as I18nServiceAbstraction } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { AppActivatedRoute, AppRouter } from "@bitwarden/common/platform/navigation";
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
import { WebEnvironmentService } from "@bitwarden/web-vault/app/platform/web-environment.service";

import { WebAppActivatedRoute, WebAppRouter } from "./web-app-router";
import { WebRouterRef } from "./web-router-ref";

/**
 * The router seams of the React web app: `WebRouterRef` (bound to React Router in `start.tsx`), the
 * `AppRouter` / `AppActivatedRoute` contract over it, and the web services that take the router.
 */
export const webRouterSeamProviders: SafeProvider[] = [
  safeProvider({ provide: WebRouterRef, useFactory: () => new WebRouterRef(), deps: [] }),
  safeProvider({ provide: AppRouter, useClass: WebAppRouter, deps: [WebRouterRef] }),
  safeProvider({
    provide: AppActivatedRoute,
    useClass: WebAppActivatedRoute,
    deps: [WebRouterRef],
  }),
  safeProvider({
    provide: RouterService,
    useClass: RouterService,
    deps: [AppRouter, StateProvider],
  }),
  safeProvider({
    provide: EnvironmentService,
    useClass: WebEnvironmentService,
    deps: [WINDOW, StateProvider, AccountService, ENV_ADDITIONAL_REGIONS, AppRouter, ENV_URLS],
  }),
  safeProvider({
    provide: LoginComponentService,
    useClass: WebLoginComponentService,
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
      AppRouter,
      ToastService,
      I18nServiceAbstraction,
    ],
  }),
  safeProvider({
    provide: PremiumUpgradePromptService,
    useClass: WebVaultPremiumUpgradePromptService,
    deps: [
      DialogService,
      AccountService,
      SyncService,
      BillingAccountProfileStateService,
      PlatformUtilsService,
      AppRouter,
    ],
  }),
  safeProvider({
    provide: ProductSwitcherService,
    useClass: ProductSwitcherService,
    deps: [
      OrganizationService,
      ProviderService,
      AppActivatedRoute,
      AppRouter,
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
