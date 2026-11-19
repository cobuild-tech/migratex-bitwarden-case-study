import * as path from "path";

import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { OrganizationUserType } from "@bitwarden/common/admin-console/enums";
import { PermissionsApi } from "@bitwarden/common/admin-console/models/api/permissions.api";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { webRouteDeactivators } from "@bitwarden/web-vault/react/shell-flip/route-security";
import {
  collectRouteIds,
  guardContext,
  locatorOf,
} from "@bitwarden/web-vault/react/shell-flip/route-security/route-security-test-helpers";

import { registerUnsavedChangesHandler } from "../pam/unsaved-changes-handler";
import { ProjectService } from "../secrets-manager/projects/project.service";
import { ServiceAccountService } from "../secrets-manager/service-accounts/service-account.service";

import {
  bitRouteDeactivators,
  BIT_ORGANIZATION_PERMISSIONS,
  canActivateSM,
  createBitRouteRuntime,
  organizationEnabledGuard,
  projectAccessGuard,
  providerPermissionsGuard,
  serviceAccountAccessGuard,
} from "./route-security";

const userId = "user-id" as UserId;
const orgFactory = (props: Partial<Organization> = {}) =>
  Object.assign(
    new Organization(),
    {
      id: "org1" as OrganizationId,
      enabled: true,
      type: OrganizationUserType.Admin,
      permissions: new PermissionsApi(),
    },
    props,
  );

describe("commercial route security completeness", () => {
  const ids = collectRouteIds(path.join(__dirname, "../web-route-tree.bit.json"));
  const runtime = createBitRouteRuntime(locatorOf([]));

  it("registers every guard id", () => {
    expect(ids.guards.size).toBeGreaterThan(60);
    expect([...ids.guards].filter((id) => runtime.guards[id] == null)).toEqual([]);
  });

  it("registers every matcher id", () => {
    expect([...ids.matchers].filter((id) => runtime.matchers?.[id] == null)).toEqual([]);
  });

  it("registers every resolver id, including OrganizationIntegrationsResolver", () => {
    expect(ids.resolvers.has("OrganizationIntegrationsResolver")).toBe(true);
    expect([...ids.resolvers].filter((id) => runtime.resolvers?.[id] == null)).toEqual([]);
  });

  it("registers every deactivator id", () => {
    expect(ids.deactivators.has("unsavedChangesDialogGuard")).toBe(true);
    expect([...ids.deactivators].filter((id) => bitRouteDeactivators[id] == null)).toEqual([]);
  });

  it("keeps the OSS deactivators", () => {
    for (const id of Object.keys(webRouteDeactivators)) {
      expect(bitRouteDeactivators[id]).toBe(webRouteDeactivators[id]);
    }
  });
});

describe("commercial organization permissions", () => {
  it("evaluates the SM and integrations callbacks", () => {
    const admin = orgFactory();
    const user = orgFactory({ type: OrganizationUserType.User });
    expect(BIT_ORGANIZATION_PERMISSIONS["o.isAdmin"](admin)).toBe(true);
    expect(BIT_ORGANIZATION_PERMISSIONS["o.isAdmin"](user)).toBeFalsy();
    expect(BIT_ORGANIZATION_PERMISSIONS["o.canManageSso"](user)).toBeFalsy();
  });
});

describe("providerPermissionsGuard", () => {
  const setup = (provider: Partial<Provider> | undefined) => {
    const providerService = mock<ProviderService>();
    providerService.get$.mockReturnValue(of(provider as Provider));
    const toastService = mock<ToastService>();
    const i18nService = mock<I18nService>();
    i18nService.t.mockImplementation((key) => key);
    const locator = locatorOf([
      [AccountService, mockAccountServiceWith(userId)],
      [ProviderService, providerService],
      [ToastService, toastService],
      [I18nService, i18nService],
    ]);
    return { locator, toastService };
  };
  const context = guardContext("/providers/p1/manage", { params: { providerId: "p1" } });

  it("redirects to / for an unknown provider", async () => {
    expect(await providerPermissionsGuard(setup(undefined).locator)(context)).toBe("/");
  });

  it("blocks a non-admin of a disabled provider", async () => {
    const { locator, toastService } = setup({ id: "p1", enabled: false, isProviderAdmin: false });
    expect(await providerPermissionsGuard(locator)(context)).toBe("/");
    expect(toastService.showToast).toHaveBeenCalledWith({
      variant: "error",
      message: "providerIsDisabled",
    });
  });

  it("permits without a callback, or with a satisfied one", async () => {
    const { locator } = setup({ id: "p1", enabled: true, isProviderAdmin: true });
    expect(await providerPermissionsGuard(locator)(context)).toBe(true);
    expect(await providerPermissionsGuard(locator, (p) => p.isProviderAdmin)(context)).toBe(true);
  });

  it("toasts and redirects to the provider when the permission is missing", async () => {
    const { locator, toastService } = setup({ id: "p1", enabled: true, isProviderAdmin: false });
    expect(await providerPermissionsGuard(locator, (p) => p.isProviderAdmin)(context)).toBe(
      "/providers/p1",
    );
    expect(toastService.showToast).toHaveBeenCalledWith({
      variant: "error",
      message: "accessDenied",
    });
  });
});

describe("Secrets Manager guards", () => {
  const syncService = mock<SyncService>();
  const setupOrgs = (orgs: Organization[]) => {
    const organizationService = mock<OrganizationService>();
    organizationService.organizations$.mockReturnValue(of(orgs));
    syncService.getLastSync.mockResolvedValue(new Date());
    return locatorOf([
      [AccountService, mockAccountServiceWith(userId)],
      [OrganizationService, organizationService],
      [SyncService, syncService],
    ]);
  };
  const context = guardContext("/sm/org1", { params: { organizationId: "org1" } });

  it("canActivateSM goes to the first SM organization, else the vault", async () => {
    const sm = orgFactory({
      id: "org2" as OrganizationId,
      useSecretsManager: true,
      accessSecretsManager: true,
    });
    expect(await canActivateSM(setupOrgs([orgFactory(), sm]))(context)).toBe("/sm/org2");
    expect(await canActivateSM(setupOrgs([orgFactory()]))(context)).toBe("/vault");
  });

  it("organizationEnabledGuard redirects missing, non-SM and suspended organizations", async () => {
    const sm = { useSecretsManager: true, accessSecretsManager: true };
    expect(await organizationEnabledGuard(setupOrgs([]))(context)).toBe("/");
    expect(await organizationEnabledGuard(setupOrgs([orgFactory()]))(context)).toBe("/");
    expect(
      await organizationEnabledGuard(setupOrgs([orgFactory({ ...sm, enabled: false })]))(context),
    ).toBe("/sm/org1/organization-suspended");
    expect(await organizationEnabledGuard(setupOrgs([orgFactory(sm)]))(context)).toBe(true);
  });

  describe("projectAccessGuard", () => {
    const setup = (result: "found" | "missing" | "error") => {
      const projectService = mock<ProjectService>();
      if (result === "error") {
        projectService.getByProjectId.mockRejectedValue(new Error("403"));
      } else {
        projectService.getByProjectId.mockResolvedValue(
          (result === "found" ? { id: "p" } : null) as never,
        );
      }
      const toastService = mock<ToastService>();
      const i18nService = mock<I18nService>();
      i18nService.t.mockImplementation((key) => key);
      const locator = locatorOf([
        [ProjectService, projectService],
        [ToastService, toastService],
        [I18nService, i18nService],
      ]);
      return { guard: projectAccessGuard(locator), toastService };
    };
    const ctx = guardContext("/sm/org1/projects/p", {
      params: { organizationId: "org1", projectId: "p" },
    });

    it("allows an accessible project", async () => {
      expect(await setup("found").guard(ctx)).toBe(true);
    });

    it("redirects to the projects list, with a toast only on error", async () => {
      const missing = setup("missing");
      expect(await missing.guard(ctx)).toBe("/sm/org1/projects");
      expect(missing.toastService.showToast).not.toHaveBeenCalled();
      const failed = setup("error");
      expect(await failed.guard(ctx)).toBe("/sm/org1/projects");
      expect(failed.toastService.showToast).toHaveBeenCalled();
    });
  });

  describe("serviceAccountAccessGuard", () => {
    const setup = (result: "found" | "missing" | "error") => {
      const serviceAccountService = mock<ServiceAccountService>();
      if (result === "error") {
        serviceAccountService.getByServiceAccountId.mockRejectedValue(new Error("403"));
      } else {
        serviceAccountService.getByServiceAccountId.mockResolvedValue(
          (result === "found" ? { id: "s" } : null) as never,
        );
      }
      const toastService = mock<ToastService>();
      const i18nService = mock<I18nService>();
      i18nService.t.mockImplementation((key) => key);
      const locator = locatorOf([
        [ServiceAccountService, serviceAccountService],
        [ToastService, toastService],
        [I18nService, i18nService],
      ]);
      return { guard: serviceAccountAccessGuard(locator), toastService };
    };
    const ctx = guardContext("/sm/org1/machine-accounts/s", {
      params: { organizationId: "org1", serviceAccountId: "s" },
    });

    it("allows an accessible machine account", async () => {
      expect(await setup("found").guard(ctx)).toBe(true);
    });

    it("redirects to the machine accounts list, with a toast only on error", async () => {
      const missing = setup("missing");
      expect(await missing.guard(ctx)).toBe("/sm/org1/machine-accounts");
      expect(missing.toastService.showToast).not.toHaveBeenCalled();
      const failed = setup("error");
      expect(await failed.guard(ctx)).toBe("/sm/org1/machine-accounts");
      expect(failed.toastService.showToast).toHaveBeenCalled();
    });
  });
});

describe("unsavedChangesDialogGuard", () => {
  const setup = (status: AuthenticationStatus, confirmed = true) => {
    const authService = mock<AuthService>();
    authService.activeAccountStatus$ = of(status);
    const dialogService = mock<DialogService>();
    dialogService.openSimpleDialog.mockResolvedValue(confirmed);
    const guard = bitRouteDeactivators.unsavedChangesDialogGuard(
      locatorOf([
        [AuthService, authService],
        [DialogService, dialogService],
      ]),
    );
    return { guard, dialogService };
  };

  it("lets a locked user leave without asking", async () => {
    const { guard, dialogService } = setup(AuthenticationStatus.Locked);
    const unregister = registerUnsavedChangesHandler(() => true);
    expect(await guard()).toBe(true);
    expect(dialogService.openSimpleDialog).not.toHaveBeenCalled();
    unregister();
  });

  it("lets the user leave when the page has no unsaved changes", async () => {
    const { guard, dialogService } = setup(AuthenticationStatus.Unlocked);
    expect(await guard()).toBe(true);
    const unregister = registerUnsavedChangesHandler(() => false);
    expect(await guard()).toBe(true);
    expect(dialogService.openSimpleDialog).not.toHaveBeenCalled();
    unregister();
  });

  it("asks with the discard dialog and returns the answer", async () => {
    const { guard, dialogService } = setup(AuthenticationStatus.Unlocked, false);
    const unregister = registerUnsavedChangesHandler(() => true);
    expect(await guard()).toBe(false);
    expect(dialogService.openSimpleDialog).toHaveBeenCalledWith(
      expect.objectContaining({ title: { key: "discardEditsTitle" }, type: "danger" }),
    );
    unregister();
  });

  it("merges dialog overrides from the page", async () => {
    const { guard, dialogService } = setup(AuthenticationStatus.Unlocked);
    const unregister = registerUnsavedChangesHandler(() => ({ title: { key: "custom" } }));
    await guard();
    expect(dialogService.openSimpleDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        title: { key: "custom" },
        content: { key: "discardEditsConfirmation" },
      }),
    );
    unregister();
  });
});
