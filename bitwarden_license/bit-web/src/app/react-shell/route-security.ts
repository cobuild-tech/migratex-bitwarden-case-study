import { firstValueFrom, switchMap } from "rxjs";

import { OrganizationIntegrationService } from "@bitwarden/bit-common/dirt/organization-integrations/services/organization-integration-service";
import { IntegrationStateService } from "@bitwarden/bit-common/dirt/organization-integrations/shared/integration-state.service";
import {
  canAccessAccessIntelligence,
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService, ToastService } from "@bitwarden/react-components";
import {
  CanDeactivate,
  ServiceLocator,
  WebGuard,
  WebResolver,
  WebRouteRuntime,
} from "@bitwarden/react-core";
import { buildPath } from "@bitwarden/web-vault/react/shell-flip/route-security/route-request";
import {
  createWebGuards,
  createWebResolvers,
  organizationPermissionGuardTable,
} from "@bitwarden/web-vault/react/shell-flip/route-security";
import { createWebMatchers } from "@bitwarden/web-vault/react/shell-flip/route-security/matchers";
import { featureFlagGuardTable } from "@bitwarden/web-vault/react/shell-flip/route-security/feature-flag-guards";
import { isEnterpriseOrgGuard } from "@bitwarden/web-vault/react/shell-flip/route-security/organization-tier-guards";
import { OSS_ORGANIZATION_PERMISSIONS } from "@bitwarden/web-vault/react/shell-flip/route-security/organization-permission-guards";
import { webRouteDeactivators } from "@bitwarden/web-vault/react/shell-flip/route-security/deactivators";
import type {
  DeactivatorFactory,
  OrganizationPermission,
} from "@bitwarden/web-vault/react/shell-flip/route-security";

import { OrganizationIntegrationsResolver } from "../dirt/organization-integrations/organization-integrations.resolver";
import { unsavedChangesHandler } from "../pam/unsaved-changes-handler";
import type { UnsavedChanges } from "../pam/unsaved-changes-handler";
import { ProjectService } from "../secrets-manager/projects/project.service";
import { ServiceAccountService } from "../secrets-manager/service-accounts/service-account.service";

/** Organization permission callbacks only the commercial tree uses, by the id's variant half. */
export const BIT_ORGANIZATION_PERMISSIONS: Readonly<Record<string, OrganizationPermission>> = {
  canAccessAccessIntelligence,
  "o.canAccessIntegrations": (o) => o.canAccessIntegrations,
  "o.canAccessReports": (o) => o.canAccessReports,
  "o.canManageAccessRules": (o) => o.canManageAccessRules,
  "o.canManageDeviceApprovals": (o) => o.canManageDeviceApprovals,
  "o.canManageDomainVerification": (o) => o.canManageDomainVerification,
  "o.canManageScim": (o) => o.canManageScim,
  "o.canManageSso": (o) => o.canManageSso,
  "o.isAdmin": (o) => o.isAdmin,
};

/** Provider permission callbacks, by the variant half of `providerPermissionsGuard:<variant>`. */
export const PROVIDER_PERMISSIONS: Readonly<Record<string, (provider: Provider) => boolean>> = {
  "o.canAccessEventLogs": (o) => o.canAccessEventLogs,
  "o.canManageUsers": (o) => o.canManageUsers,
  "o.isProviderAdmin": (o) => o.isProviderAdmin,
};

/** Port of `providerPermissionsGuard(callback?)`. */
export function providerPermissionsGuard(
  locator: ServiceLocator,
  permissionsCallback?: (provider: Provider) => boolean,
): WebGuard {
  return async ({ params }) => {
    const providerService = locator.get(ProviderService);
    const i18nService = locator.get(I18nService);
    const toastService = locator.get(ToastService);
    const accountService = locator.get(AccountService);

    const provider = await firstValueFrom(
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => providerService.get$(params.providerId as string, userId)),
      ),
    );
    if (provider == null) {
      return "/";
    }

    if (!provider.isProviderAdmin && !provider.enabled) {
      toastService.showToast({ variant: "error", message: i18nService.t("providerIsDisabled") });
      return "/";
    }

    const hasSpecifiedPermissions = permissionsCallback == null || permissionsCallback(provider);

    if (!hasSpecifiedPermissions) {
      toastService.showToast({ variant: "error", message: i18nService.t("accessDenied") });
      return buildPath(["/providers", provider.id]);
    }

    return true;
  };
}

/** Port of `canActivateSM`: the root `/sm` goes to the first organization with Secrets Manager. */
export function canActivateSM(locator: ServiceLocator): WebGuard {
  return async () => {
    const syncService = locator.get(SyncService);
    const orgService = locator.get(OrganizationService);
    const accountService = locator.get(AccountService);

    /** Workaround to avoid service initialization race condition. */
    if ((await syncService.getLastSync()) == null) {
      await syncService.fullSync(false);
    }

    const userId = await firstValueFrom(getUserId(accountService.activeAccount$));
    const orgs = await firstValueFrom(orgService.organizations$(userId));
    const smOrg = orgs.find((o) => o.canAccessSecretsManager);
    return smOrg ? buildPath(["/sm", smOrg.id]) : "/vault";
  };
}

/** Port of `organizationEnabledGuard`. */
export function organizationEnabledGuard(locator: ServiceLocator): WebGuard {
  return async ({ params }) => {
    const syncService = locator.get(SyncService);
    const orgService = locator.get(OrganizationService);
    const accountService = locator.get(AccountService);

    if ((await syncService.getLastSync()) == null) {
      await syncService.fullSync(false);
    }

    const userId = await firstValueFrom(getUserId(accountService.activeAccount$));
    const org = await firstValueFrom(
      orgService.organizations$(userId).pipe(getOrganizationById(params.organizationId as string)),
    );
    if (org == null || !org.canAccessSecretsManager) {
      return "/";
    }

    if (!org.enabled) {
      return buildPath(["/sm", org.id, "organization-suspended"]);
    }

    return true;
  };
}

/** Port of `projectAccessGuard`: no access to the project returns to the projects list. */
export function projectAccessGuard(locator: ServiceLocator): WebGuard {
  return async ({ params }) => {
    const projectService = locator.get(ProjectService);
    const toastService = locator.get(ToastService);
    const i18nService = locator.get(I18nService);
    const projects = buildPath(["/sm", params.organizationId as string, "projects"]);

    try {
      const project = await projectService.getByProjectId(params.projectId as string, true);
      if (project) {
        return true;
      }
    } catch {
      toastService.showToast({
        variant: "error",
        message: i18nService.t("notFound", i18nService.t("project")),
      });
    }
    return projects;
  };
}

/** Port of `serviceAccountAccessGuard`. */
export function serviceAccountAccessGuard(locator: ServiceLocator): WebGuard {
  return async ({ params }) => {
    const serviceAccountService = locator.get(ServiceAccountService);
    const toastService = locator.get(ToastService);
    const i18nService = locator.get(I18nService);
    const machineAccounts = buildPath(["/sm", params.organizationId as string, "machine-accounts"]);

    try {
      const serviceAccount = await serviceAccountService.getByServiceAccountId(
        params.serviceAccountId as string,
        params.organizationId as string,
      );
      if (serviceAccount) {
        return true;
      }
    } catch {
      toastService.showToast({
        variant: "error",
        message: i18nService.t("notFound", i18nService.t("machineAccount")),
      });
    }
    return machineAccounts;
  };
}

type OrganizationIntegrationsRoute = Parameters<OrganizationIntegrationsResolver["resolve"]>[0];

/**
 * `OrganizationIntegrationsResolver` (an Angular `Resolve` class, registered under that exact id):
 * the class holds the integration catalogue and flag handling, so it is built over the container
 * and only its `organizationId` param read is supplied.
 */
export function organizationIntegrationsResolver(locator: ServiceLocator): WebResolver {
  return ({ params }) => {
    const resolver = new OrganizationIntegrationsResolver(
      locator.get(OrganizationService),
      locator.get(AccountService),
      locator.get(ConfigService),
      locator.get(OrganizationIntegrationService),
      locator.get(IntegrationStateService),
    );
    const route = {
      paramMap: { get: (key: string) => params[key] ?? null },
    } as unknown as OrganizationIntegrationsRoute;
    return resolver.resolve(route);
  };
}

const discardDialog = Object.freeze({
  title: { key: "discardEditsTitle" },
  content: { key: "discardEditsConfirmation" },
  acceptButtonText: { key: "discardEdits" },
  cancelButtonText: { key: "backToEditing" },
  type: "danger",
  hideIcon: true,
} as const);

/**
 * Port of `unsavedChangesDialogGuard` (PAM pages): a discard dialog when the mounted page reports
 * unsaved changes. Lock and logout always win.
 */
export function unsavedChangesDialogGuard(locator: ServiceLocator): CanDeactivate {
  return async () => {
    const status = await firstValueFrom(locator.get(AuthService).activeAccountStatus$);
    if (status !== AuthenticationStatus.Unlocked) {
      return true;
    }

    const changes: UnsavedChanges = unsavedChangesHandler()?.() ?? false;
    if (changes === false) {
      return true;
    }

    const overrides = changes === true ? {} : changes;
    return await locator.get(DialogService).openSimpleDialog({ ...discardDialog, ...overrides });
  };
}

/** Deactivators of the commercial tree: the OSS ones plus the PAM unsaved-changes dialog. */
export const bitRouteDeactivators: Readonly<Record<string, DeactivatorFactory>> = {
  ...webRouteDeactivators,
  unsavedChangesDialogGuard,
};

/** The route security runtime for the commercial route tree: OSS ids plus the commercial-only ones. */
export function createBitRouteRuntime(locator: ServiceLocator): WebRouteRuntime {
  const ossGuards = createWebGuards(locator);
  return {
    guards: {
      ...ossGuards,
      ...organizationPermissionGuardTable(locator, {
        ...OSS_ORGANIZATION_PERMISSIONS,
        ...BIT_ORGANIZATION_PERMISSIONS,
      }),
      ...featureFlagGuardTable(locator, ["canAccessFeature:pm-37044-pam-v-0"]),
      canActivateSM: canActivateSM(locator),
      isEnterpriseOrgGuard: isEnterpriseOrgGuard(locator),
      organizationEnabledGuard: organizationEnabledGuard(locator),
      projectAccessGuard: projectAccessGuard(locator),
      providerPermissionsGuard: providerPermissionsGuard(locator),
      ...Object.fromEntries(
        Object.entries(PROVIDER_PERMISSIONS).map(([variant, callback]) => [
          `providerPermissionsGuard:${variant}`,
          providerPermissionsGuard(locator, callback),
        ]),
      ),
      serviceAccountAccessGuard: serviceAccountAccessGuard(locator),
    },
    resolvers: {
      ...createWebResolvers(locator),
      OrganizationIntegrationsResolver: organizationIntegrationsResolver(locator),
    },
    matchers: createWebMatchers(locator),
  };
}
