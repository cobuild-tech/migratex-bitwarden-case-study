import { firstValueFrom, map } from "rxjs";

import {
  canAccessBillingTab,
  canAccessGroupsTab,
  canAccessMembersTab,
  canAccessOrgAdmin,
  canAccessReportingTab,
  canAccessSettingsTab,
  canAccessVaultTab,
  canAccessAccessRulesTab,
  canAccessRotationTab,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { ToastService } from "@bitwarden/react-components";
import { ServiceLocator, ServiceToken, WebGuard } from "@bitwarden/react-core";
import { PAM_ORG_ADMIN_ROUTE } from "@bitwarden/web-vault/app/pam/pam-org-admin-route.token";

import { activeUserOrganization, GuardTable } from "./route-helpers";
import { buildPath, requestQueryParam, routerPathname } from "./route-request";

export type OrganizationPermission = (organization: Organization) => boolean;

/**
 * `organizationPermissionsGuard(callback)` callbacks of the OSS tree, keyed by the variant half of
 * the route-tree id (`organizationPermissionsGuard:<key>`). An explicit table rather than
 * evaluated source: the web vault CSP forbids `eval` and `new Function`. The arrow-function keys
 * are the tree's recorded callback source with the parameter renamed to `o`.
 */
export const OSS_ORGANIZATION_PERMISSIONS: Readonly<Record<string, OrganizationPermission>> = {
  canAccessBillingTab,
  canAccessGroupsTab,
  canAccessMembersTab,
  canAccessOrgAdmin,
  canAccessReportingTab,
  canAccessSettingsTab,
  canAccessVaultTab,
  "o.canAccessEventLogs || o.isOwner": (o) => o.canAccessEventLogs || o.isOwner,
  "o.canAccessExport": (o) => o.canAccessExport,
  "o.canAccessImport": (o) => o.canAccessImport,
  "o.canEditPaymentMethods": (o) => o.canEditPaymentMethods,
  "o.canManagePolicies": (o) => o.canManagePolicies,
  "o.canViewBillingHistory": (o) => o.canViewBillingHistory,
  "o.isOwner": (o) => o.isOwner,
  "o.use2fa && o.isOwner": (o) => o.use2fa && o.isOwner,
};

/**
 * Port of `organizationPermissionsGuard(callback?)`: the member must belong to the organization in
 * the URL, an owner may enter a disabled one, and the callback adds the granular check.
 */
export function organizationPermissionsGuard(
  locator: ServiceLocator,
  permissionsCallback?: OrganizationPermission,
): WebGuard {
  return async ({ params, request }) => {
    const toastService = locator.get(ToastService);
    const i18nService = locator.get(I18nService);
    const syncService = locator.get(SyncService);

    // TODO: We need to fix issue once and for all.
    if ((await syncService.getLastSync()) == null) {
      await syncService.fullSync(false);
    }

    const org = await activeUserOrganization(locator, params.organizationId);

    if (org == null) {
      return "/";
    }

    if (!org.isOwner && !org.enabled) {
      toastService.showToast({
        variant: "error",
        message: i18nService.t("organizationIsDisabled"),
      });
      return "/";
    }

    if (permissionsCallback == null) {
      return true;
    }

    const hasPermissions = permissionsCallback(org);

    if (!hasPermissions) {
      // Linkable ciphers for organizations the user only has view access to (EC-203).
      const cipherId =
        requestQueryParam(request, "itemId") || requestQueryParam(request, "cipherId");
      if (cipherId) {
        return buildPath(["/vault"], { queryParams: { itemId: cipherId } });
      }

      toastService.showToast({ variant: "error", message: i18nService.t("accessDenied") });
      return canAccessOrgAdmin(org) ? buildPath(["/organizations", org.id]) : "/";
    }

    return true;
  };
}

export function organizationPermissionGuardTable(
  locator: ServiceLocator,
  permissions: Readonly<Record<string, OrganizationPermission>>,
): GuardTable {
  return {
    organizationPermissionsGuard: organizationPermissionsGuard(locator),
    ...Object.fromEntries(
      Object.entries(permissions).map(([variant, callback]) => [
        `organizationPermissionsGuard:${variant}`,
        organizationPermissionsGuard(locator, callback),
      ]),
    ),
  };
}

type OrganizationRedirect = (
  organization: Organization,
  locator: ServiceLocator,
) => string | string[] | undefined;

/** Redirect callbacks of `organizationRedirectGuard(callback)`, by function name in the tree. */
export const ORGANIZATION_REDIRECTS: Readonly<Record<string, OrganizationRedirect>> = {
  getOrganizationRoute(organization, locator) {
    if (canAccessVaultTab(organization)) {
      return "vault";
    }
    if (canAccessMembersTab(organization)) {
      return "members";
    }
    if (canAccessGroupsTab(organization)) {
      return "groups";
    }
    if (canAccessReportingTab(organization)) {
      return "reporting";
    }
    if (canAccessSettingsTab(organization)) {
      return "settings";
    }
    // Unprovided in OSS-only builds, which mount no PAM pages.
    const pamRoute = locator.getOptional(PAM_ORG_ADMIN_ROUTE as unknown as ServiceToken<string>);
    if (
      pamRoute != null &&
      (canAccessAccessRulesTab(organization) || canAccessRotationTab(organization))
    ) {
      return pamRoute;
    }
    return undefined;
  },
  getReportRoute(organization) {
    if (organization.canAccessEventLogs) {
      return "events";
    }
    if (organization.canAccessReports) {
      return "reports";
    }
    return undefined;
  },
  getSettingsRoute(organization) {
    if (organization.isOwner) {
      return "account";
    }
    if (organization.canManagePolicies) {
      return "policies";
    }
    if (organization.canAccessImport) {
      return ["tools", "import"];
    }
    if (organization.canManageSso) {
      return "sso";
    }
    if (organization.canManageScim) {
      return "scim";
    }
    if (organization.canManageDeviceApprovals) {
      return "device-approvals";
    }
    return "/";
  },
};

/**
 * Port of `organizationRedirectGuard(callback?)`: a relative redirect below the current URL, else
 * the admin console root (never the current URL itself), else `/`.
 */
export function organizationRedirectGuard(
  locator: ServiceLocator,
  customRedirect?: OrganizationRedirect,
): WebGuard {
  return async ({ params, request }) => {
    const accountService = locator.get(AccountService);
    const organizationService = locator.get(OrganizationService);

    const userId = await firstValueFrom(accountService.activeAccount$.pipe(map((a) => a?.id)));
    if (!userId) {
      return "/";
    }

    const org = await firstValueFrom(
      organizationService
        .organizations$(userId)
        .pipe(map((organizations) => organizations.find((o) => o.id === params.organizationId))),
    );
    if (!org) {
      return "/";
    }

    const pathname = routerPathname(request).replace(/\/+$/, "") || "/";

    if (customRedirect != null) {
      const redirectPath = customRedirect(org, locator);
      if (redirectPath != null) {
        // `createUrlTree([state.url, ...redirect])`: segments appended to the current path.
        return buildPath([
          pathname,
          ...(typeof redirectPath === "string" ? [redirectPath] : redirectPath),
        ]);
      }
    }

    if (canAccessOrgAdmin(org)) {
      const orgRoot = buildPath(["/organizations", org.id]);
      // The organization root mounts this guard too, so redirecting there from itself would loop.
      if (orgRoot !== pathname) {
        return orgRoot;
      }
    }

    return "/";
  };
}

export function organizationRedirectGuardTable(locator: ServiceLocator): GuardTable {
  return Object.fromEntries(
    Object.entries(ORGANIZATION_REDIRECTS).map(([name, callback]) => [
      `organizationRedirectGuard:${name}`,
      organizationRedirectGuard(locator, callback),
    ]),
  );
}
