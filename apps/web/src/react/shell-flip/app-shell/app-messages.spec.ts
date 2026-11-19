import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { InternalOrganizationServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { UserId } from "@bitwarden/common/types/guid";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { LockService, LockSource } from "@bitwarden/unlock";

import { AppMessageDeps, handleAppMessage } from "./app-messages";

const userId = "user-1" as UserId;

function setup() {
  const accountService = mock<AccountService>();
  (accountService as any).activeAccount$ = of({ id: userId });
  const deps = {
    navigate: jest.fn().mockResolvedValue(true),
    logOut: jest.fn().mockResolvedValue(undefined),
    accountService,
    lockService: mock<LockService>(),
    configService: mock<ConfigService>(),
    dialogService: mock<DialogService>(),
    platformUtilsService: mock<PlatformUtilsService>(),
    toastService: mock<ToastService>(),
    organizationService: mock<InternalOrganizationServiceAbstraction>(),
  } satisfies AppMessageDeps;
  return deps;
}

describe("handleAppMessage", () => {
  it("authBlocked navigates to the root", async () => {
    const deps = setup();
    await handleAppMessage({ command: "authBlocked" }, deps);
    expect(deps.navigate).toHaveBeenCalledWith(["/"]);
  });

  it("logout passes the redirect flag through (undefined keeps the default)", async () => {
    const deps = setup();
    await handleAppMessage({ command: "logout", redirect: false }, deps);
    expect(deps.logOut).toHaveBeenCalledWith(false);
    await handleAppMessage({ command: "logout" }, deps);
    expect(deps.logOut).toHaveBeenLastCalledWith(undefined);
  });

  it("lockVault locks the active user manually", async () => {
    const deps = setup();
    await handleAppMessage({ command: "lockVault" }, deps);
    expect(deps.lockService.lock).toHaveBeenCalledWith(userId, LockSource.Manual);
  });

  it.each(["lockedUrl", "syncStarted", "somethingElse"])("%s does nothing", async (command) => {
    const deps = setup();
    await handleAppMessage({ command }, deps);
    expect(deps.navigate).not.toHaveBeenCalled();
    expect(deps.logOut).not.toHaveBeenCalled();
    expect(deps.configService.ensureConfigFetched).not.toHaveBeenCalled();
  });

  it("syncCompleted refetches config only when the sync succeeded", async () => {
    const deps = setup();
    await handleAppMessage({ command: "syncCompleted", successfully: false }, deps);
    expect(deps.configService.ensureConfigFetched).not.toHaveBeenCalled();
    await handleAppMessage({ command: "syncCompleted", successfully: true }, deps);
    expect(deps.configService.ensureConfigFetched).toHaveBeenCalledTimes(1);
  });

  describe("upgradeOrganization", () => {
    it("navigates to the subscription page when confirmed", async () => {
      const deps = setup();
      deps.dialogService.openSimpleDialog.mockResolvedValue(true);
      await handleAppMessage({ command: "upgradeOrganization", organizationId: "org-1" }, deps);
      expect(deps.dialogService.openSimpleDialog).toHaveBeenCalledWith({
        title: { key: "upgradeOrganization" },
        content: { key: "upgradeOrganizationDesc" },
        acceptButtonText: { key: "upgradeOrganization" },
        type: "info",
      });
      expect(deps.navigate).toHaveBeenCalledWith([
        "organizations",
        "org-1",
        "billing",
        "subscription",
      ]);
    });

    it("stays put when dismissed", async () => {
      const deps = setup();
      deps.dialogService.openSimpleDialog.mockResolvedValue(false);
      await handleAppMessage({ command: "upgradeOrganization", organizationId: "org-1" }, deps);
      expect(deps.navigate).not.toHaveBeenCalled();
    });
  });

  describe("emailVerificationRequired", () => {
    it("opens the help page when the user chooses to learn more", async () => {
      const deps = setup();
      deps.dialogService.openSimpleDialog.mockResolvedValue(true);
      await handleAppMessage({ command: "emailVerificationRequired" }, deps);
      expect(deps.dialogService.openSimpleDialog).toHaveBeenCalledWith({
        title: { key: "emailVerificationRequired" },
        content: { key: "emailVerificationRequiredDesc" },
        acceptButtonText: { key: "learnMore" },
        type: "info",
      });
      expect(deps.platformUtilsService.launchUri).toHaveBeenCalledWith(
        "https://bitwarden.com/help/create-bitwarden-account/",
      );
    });

    it("does not open anything when dismissed", async () => {
      const deps = setup();
      deps.dialogService.openSimpleDialog.mockResolvedValue(false);
      await handleAppMessage({ command: "emailVerificationRequired" }, deps);
      expect(deps.platformUtilsService.launchUri).not.toHaveBeenCalled();
    });
  });

  it("showToast forwards the legacy toast message", async () => {
    const deps = setup();
    const message = { command: "showToast", type: "success", title: "t", text: "x" };
    await handleAppMessage(message, deps);
    expect(deps.toastService._showToast).toHaveBeenCalledWith(message);
  });

  it("convertAccountToKeyConnector goes to remove-password", async () => {
    const deps = setup();
    await handleAppMessage({ command: "convertAccountToKeyConnector" }, deps);
    expect(deps.navigate).toHaveBeenCalledWith(["/remove-password"]);
  });

  describe("organization sync messages", () => {
    const org = { id: "org-1", enabled: true, limitCollectionCreation: false };

    it("syncOrganizationStatusChanged upserts the organization with the new status", async () => {
      const deps = setup();
      deps.organizationService.organizations$.mockReturnValue(of([org as any]));
      await handleAppMessage(
        { command: "syncOrganizationStatusChanged", organizationId: "org-1", enabled: false },
        deps,
      );
      expect(deps.organizationService.upsert).toHaveBeenCalledWith(
        { ...org, enabled: false },
        userId,
      );
    });

    it("syncOrganizationCollectionSettingChanged upserts both limits", async () => {
      const deps = setup();
      deps.organizationService.organizations$.mockReturnValue(of([org as any]));
      await handleAppMessage(
        {
          command: "syncOrganizationCollectionSettingChanged",
          organizationId: "org-1",
          limitCollectionCreation: true,
          limitCollectionDeletion: true,
        },
        deps,
      );
      expect(deps.organizationService.upsert).toHaveBeenCalledWith(
        { ...org, limitCollectionCreation: true, limitCollectionDeletion: true },
        userId,
      );
    });

    it("ignores an organization the user does not have", async () => {
      const deps = setup();
      deps.organizationService.organizations$.mockReturnValue(of([org as any]));
      await handleAppMessage(
        { command: "syncOrganizationStatusChanged", organizationId: "other", enabled: false },
        deps,
      );
      expect(deps.organizationService.upsert).not.toHaveBeenCalled();
    });
  });
});
