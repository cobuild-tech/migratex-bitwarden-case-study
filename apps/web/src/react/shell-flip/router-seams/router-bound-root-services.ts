import { AcceptFlowService } from "@bitwarden/angular/auth/accept-flow/accept-flow.service";
import { encryptedMigrationsSchedulerProvider } from "@bitwarden/angular/services/encrypted-migrations-scheduler.provider";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { AppRouter } from "@bitwarden/common/platform/navigation";
import { ToastService } from "@bitwarden/components/toast/toast.service";
import { DialogService } from "@bitwarden/react-components";
import { ContainerProviderInput } from "@bitwarden/react-core";
import { StateProvider } from "@bitwarden/state";
import { CoachmarkService } from "@bitwarden/vault/components/coachmark/coachmark.service";
import { OrganizationBillingClient } from "@bitwarden/web-vault/app/billing/clients/organization-billing.client";
import { UpgradeFlowService } from "@bitwarden/web-vault/app/billing/individual/upgrade/services/upgrade-flow.service";
import { BillingConstraintService } from "@bitwarden/web-vault/app/billing/members/billing-constraint/billing-constraint.service";
import { OrganizationWarningsService } from "@bitwarden/web-vault/app/billing/organizations/warnings/services/organization-warnings.service";

import { containerScope, ScopedClassProvider } from "../route-scopes/container-scope";

/**
 * `providedIn: "root"` services that navigate through `AppRouter` (React Router in this app; an
 * accept-invite link must end on the login page, not `#/`). They are built in one app-lifetime
 * container scope (see `containerScope`), so `inject()` works. Constructor-injected classes list
 * their `deps`; `inject()` classes list none.
 *
 * Already handled elsewhere: `ProductSwitcherService` and the other router seams
 * (`webRouterSeamProviders`), `RouterFocusManagerService` (the app shell's focus manager) and
 * `VaultFilterMemoryService` (route-security's React recorder).
 */
export const ROUTER_BOUND_ROOT_SERVICES: readonly ScopedClassProvider[] = [
  // Runs the encrypted-data migrations after a navigation onto a vault route (`AppRouter.navigationEnd$`).
  // `safeProvider()` types the result opaquely; it is a `{ provide, useClass, deps }` object.
  encryptedMigrationsSchedulerProvider as unknown as ScopedClassProvider,
  {
    provide: AcceptFlowService,
    useClass: AcceptFlowService,
    deps: [AuthService, AppRouter, I18nService, ToastService],
  },
  {
    provide: BillingConstraintService,
    useClass: BillingConstraintService,
    deps: [I18nService, DialogService, ToastService, AppRouter],
  },
  { provide: CoachmarkService, useClass: CoachmarkService },
  {
    provide: OrganizationWarningsService,
    useClass: OrganizationWarningsService,
    deps: [
      DialogService,
      I18nService,
      OrganizationApiServiceAbstraction,
      OrganizationBillingClient,
      PlatformUtilsService,
      AppRouter,
      AccountService,
      LogService,
      StateProvider,
    ],
  },
  { provide: UpgradeFlowService, useClass: UpgradeFlowService },
];

/** Container providers for `ROUTER_BOUND_ROOT_SERVICES`, or a commercial list of the same kind. */
export function routerBoundRootServiceProviders(
  name: string,
  services: readonly ScopedClassProvider[],
): ContainerProviderInput[] {
  return containerScope(name, services);
}

/** Stable root-provider identities shared by the container and its graph-completeness test. */
export const ROUTER_BOUND_ROOT_SERVICE_PROVIDERS = routerBoundRootServiceProviders(
  "RouterBoundRootServices",
  ROUTER_BOUND_ROOT_SERVICES,
);
