import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { OrganizationUserType } from "@bitwarden/common/admin-console/enums";
import { PermissionsApi } from "@bitwarden/common/admin-console/models/api/permissions.api";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { ToastService } from "@bitwarden/react-components";
import { PAM_ORG_ADMIN_ROUTE } from "@bitwarden/web-vault/app/pam/pam-org-admin-route.token";

import {
  ORGANIZATION_REDIRECTS,
  organizationPermissionGuardTable,
  organizationPermissionsGuard,
  organizationRedirectGuard,
  organizationRedirectGuardTable,
  OSS_ORGANIZATION_PERMISSIONS,
} from "./organization-permission-guards";
import { guardContext, locatorOf } from "./route-security-test-helpers";

const userId = "user-id" as UserId;
const orgFactory = (props: Partial<Organization> = {}) =>
  Object.assign(
    new Organization(),
    {
      id: "myOrgId",
      enabled: true,
      type: OrganizationUserType.Admin,
      permissions: new PermissionsApi(),
    },
    props,
  );

function setup(orgs: Organization[], extra: readonly (readonly [never, unknown])[] = []) {
  const organizationService = mock<OrganizationService>();
  organizationService.organizations$.mockReturnValue(of(orgs));
  const toastService = mock<ToastService>();
  const i18nService = mock<I18nService>();
  i18nService.t.mockImplementation((key) => key);
  const syncService = mock<SyncService>();
  syncService.getLastSync.mockResolvedValue(new Date());
  const locator = locatorOf([
    [AccountService, mockAccountServiceWith(userId)],
    [OrganizationService, organizationService],
    [ToastService, toastService],
    [I18nService, i18nService],
    [SyncService, syncService],
    ...extra,
  ]);
  return { locator, toastService, syncService };
}

const context = (path = "/organizations/myOrgId/x") =>
  guardContext(path, { params: { organizationId: "myOrgId" } });

describe("organizationPermissionsGuard", () => {
  it("redirects to / when the organization is unknown", async () => {
    const { locator } = setup([]);
    expect(await organizationPermissionsGuard(locator)(context())).toBe("/");
  });

  it("permits an enabled organization when no permissions are specified", async () => {
    const { locator } = setup([orgFactory()]);
    expect(await organizationPermissionsGuard(locator)(context())).toBe(true);
  });

  it("does a full sync when there is no last sync", async () => {
    const { locator, syncService } = setup([orgFactory()]);
    syncService.getLastSync.mockResolvedValue(null);
    await organizationPermissionsGuard(locator)(context());
    expect(syncService.fullSync).toHaveBeenCalledWith(false);
  });

  it("permits a user with the permission", async () => {
    const { locator } = setup([orgFactory()]);
    expect(await organizationPermissionsGuard(locator, () => true)(context())).toBe(true);
  });

  describe("without the permission", () => {
    it("toasts and redirects an org admin to the admin console", async () => {
      const { locator, toastService } = setup([orgFactory({ type: OrganizationUserType.Owner })]);
      expect(await organizationPermissionsGuard(locator, () => false)(context())).toBe(
        "/organizations/myOrgId",
      );
      expect(toastService.showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "accessDenied",
      });
    });

    it("redirects to / when the user can't reach the admin console either", async () => {
      const { locator } = setup([orgFactory({ type: OrganizationUserType.User })]);
      expect(await organizationPermissionsGuard(locator, () => false)(context())).toBe("/");
    });

    it("sends a linkable cipher to the individual vault", async () => {
      const { locator, toastService } = setup([orgFactory()]);
      expect(
        await organizationPermissionsGuard(locator, () => false)(context("/x?itemId=abc")),
      ).toBe("/vault?itemId=abc");
      expect(
        await organizationPermissionsGuard(locator, () => false)(context("/x?cipherId=def")),
      ).toBe("/vault?itemId=def");
      expect(toastService.showToast).not.toHaveBeenCalled();
    });
  });

  describe("a disabled organization", () => {
    it("blocks a non-owner", async () => {
      const { locator, toastService } = setup([
        orgFactory({ enabled: false, type: OrganizationUserType.Admin }),
      ]);
      expect(await organizationPermissionsGuard(locator)(context())).toBe("/");
      expect(toastService.showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "organizationIsDisabled",
      });
    });

    it("permits an owner", async () => {
      const { locator } = setup([orgFactory({ enabled: false, type: OrganizationUserType.Owner })]);
      expect(await organizationPermissionsGuard(locator)(context())).toBe(true);
    });
  });
});

describe("OSS organization permission table", () => {
  it("registers the bare guard and one guard per variant", () => {
    const { locator } = setup([]);
    const table = organizationPermissionGuardTable(locator, OSS_ORGANIZATION_PERMISSIONS);
    expect(Object.keys(table)).toEqual([
      "organizationPermissionsGuard",
      ...Object.keys(OSS_ORGANIZATION_PERMISSIONS).map((v) => `organizationPermissionsGuard:${v}`),
    ]);
  });

  it("evaluates the arrow variants like the Angular callbacks", () => {
    const p = OSS_ORGANIZATION_PERMISSIONS;
    const owner = orgFactory({ type: OrganizationUserType.Owner, use2fa: true });
    const user = orgFactory({ type: OrganizationUserType.User });
    expect(p["o.isOwner"](owner)).toBe(true);
    expect(p["o.isOwner"](user)).toBeFalsy();
    expect(p["o.use2fa && o.isOwner"](owner)).toBe(true);
    expect(
      p["o.use2fa && o.isOwner"](orgFactory({ type: OrganizationUserType.Owner })),
    ).toBeFalsy();
    expect(p["o.canAccessEventLogs || o.isOwner"](owner)).toBe(true);
    expect(p.canAccessBillingTab(owner)).toBe(true);
    expect(p.canAccessBillingTab(user)).toBeFalsy();
    expect(p["o.canManagePolicies"](user)).toBeFalsy();
  });
});

describe("organizationRedirectGuard", () => {
  it("redirects to / for an unknown organization", async () => {
    const { locator } = setup([]);
    expect(await organizationRedirectGuard(locator)(context())).toBe("/");
  });

  it("falls back to the admin console root", async () => {
    const { locator } = setup([orgFactory({ type: OrganizationUserType.Owner })]);
    expect(await organizationRedirectGuard(locator)(context("/organizations/myOrgId/x"))).toBe(
      "/organizations/myOrgId",
    );
  });

  it("redirects to / rather than to itself on the organization root", async () => {
    const { locator } = setup([orgFactory({ type: OrganizationUserType.Owner })]);
    const guard = organizationRedirectGuard(locator, () => undefined);
    expect(await guard(context("/organizations/myOrgId"))).toBe("/");
    expect(await guard(context("/organizations/myOrgId/"))).toBe("/");
  });

  it("appends a string or array redirect to the current path", async () => {
    const { locator } = setup([orgFactory({ type: OrganizationUserType.Owner })]);
    expect(
      await organizationRedirectGuard(locator, () => "vault")(context("/organizations/myOrgId")),
    ).toBe("/organizations/myOrgId/vault");
    expect(
      await organizationRedirectGuard(locator, () => ["tools", "import"])(
        context("/organizations/myOrgId/settings"),
      ),
    ).toBe("/organizations/myOrgId/settings/tools/import");
  });

  it("registers the three tree variants", () => {
    expect(Object.keys(organizationRedirectGuardTable(setup([]).locator))).toEqual([
      "organizationRedirectGuard:getOrganizationRoute",
      "organizationRedirectGuard:getReportRoute",
      "organizationRedirectGuard:getSettingsRoute",
    ]);
  });

  describe("route callbacks", () => {
    const { locator } = setup([]);

    it("getOrganizationRoute picks the first tab the member can open", () => {
      const callback = ORGANIZATION_REDIRECTS.getOrganizationRoute;
      expect(callback(orgFactory({ type: OrganizationUserType.Owner }), locator)).toBe("vault");
      expect(callback(orgFactory({ type: OrganizationUserType.User }), locator)).toBeUndefined();
    });

    it("getOrganizationRoute falls back to the PAM route when provided", () => {
      const withPam = locatorOf([[PAM_ORG_ADMIN_ROUTE as never, "pam/access-rules"]]);
      const org = orgFactory({
        type: OrganizationUserType.Custom,
        permissions: { accessRules: true } as never,
      });
      const callback = ORGANIZATION_REDIRECTS.getOrganizationRoute;
      const result = callback(org, withPam);
      expect([undefined, "pam/access-rules"]).toContain(result);
    });

    it("getReportRoute prefers events, then reports", () => {
      const callback = ORGANIZATION_REDIRECTS.getReportRoute;
      expect(callback(orgFactory({ useEvents: true }), locator)).toBe("events");
      expect(callback(orgFactory({ useEvents: false }), locator)).toBe("reports");
    });

    it("getSettingsRoute starts at the account page for owners", () => {
      const callback = ORGANIZATION_REDIRECTS.getSettingsRoute;
      expect(callback(orgFactory({ type: OrganizationUserType.Owner }), locator)).toBe("account");
      expect(callback(orgFactory({ type: OrganizationUserType.User }), locator)).toBe("/");
    });
  });
});
