import { mock } from "jest-mock-extended";
import { of, Subject } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { EventType } from "@bitwarden/common/dirt/event-logs";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { AttachmentDialogResult } from "@bitwarden/vault";
import { PasswordReprompt, VaultItemDialogResult } from "@bitwarden/vault-react";

import { VaultPageActions, VaultPageActionsDeps } from "./vault-page-actions";
import { ActiveFilterLike } from "./vault-page-data";
import { VaultPageViewModel } from "./vault-page-store";

const USER = "user-1" as UserId;
const flush = () => new Promise((r) => setTimeout(r, 0));

function cipher(extra: Partial<CipherView> = {}): CipherView {
  return Object.assign(new CipherView(), {
    id: "cipher-1",
    type: CipherType.Login,
    reprompt: 0,
    edit: true,
    viewPassword: true,
    ...extra,
  });
}

const org = (id: string, overrides: Partial<Organization> = {}) =>
  ({
    id,
    name: id,
    enabled: true,
    canCreateNewCollections: true,
    isProviderUser: false,
    ...overrides,
  }) as Organization;

function vm(overrides: Partial<VaultPageViewModel> = {}): VaultPageViewModel {
  return {
    filter: {},
    canAccessPremium: true,
    allCollections: [],
    allOrganizations: [],
    ciphers: [],
    collections: [],
    selectedCollection: undefined,
    canCreateCollections: false,
    isEmpty: false,
    ...overrides,
  };
}

function setup(state: { activeFilter?: ActiveFilterLike; vm?: VaultPageViewModel } = {}) {
  const current = { activeFilter: state.activeFilter ?? {}, vm: state.vm ?? vm() };
  const theCipher = cipher();
  const reprompt = mock<PasswordReprompt>();
  reprompt.showPasswordPrompt.mockResolvedValue(true);
  reprompt.passwordRepromptCheck.mockResolvedValue(true);
  reprompt.protectedFields.mockReturnValue(["TOTP", "Password"]);

  const itemClosed = {
    closed: of(VaultItemDialogResult.Saved as VaultItemDialogResult | undefined),
  };
  const deps = {
    userId$: of(USER),
    organizations$: of(current.vm.allOrganizations),
    state: () => current,
    refresh: jest.fn(),
    navigate: jest.fn().mockResolvedValue(true),
    navigateTo: jest.fn().mockResolvedValue(true),
    dialogService: {
      open: jest.fn().mockReturnValue({ closed: of(undefined) }),
      openSimpleDialog: jest.fn().mockResolvedValue(true),
    },
    openItemDialog: jest.fn().mockReturnValue(itemClosed),
    openAttachments: jest.fn().mockReturnValue({ closed: of(undefined) }),
    reprompt,
    formConfigService: {
      buildConfig: jest.fn(async (mode, cipherId, cipherType) => ({
        mode,
        cipherType,
        originalCipher: cipherId ? theCipher : undefined,
      })) as never,
    },
    cipherService: {
      get: jest.fn().mockResolvedValue(theCipher),
      cipherViews$: jest.fn(),
      cipherView$: jest.fn(),
      getFullCipherView: jest.fn(),
      updateWithServer: jest.fn(),
      restoreWithServer: jest.fn(),
      restoreManyWithServer: jest.fn(),
      deleteWithServer: jest.fn(),
      softDeleteWithServer: jest.fn(),
    },
    cipherArchiveService: {
      archiveWithServer: jest.fn(),
      unarchiveWithServer: jest.fn(),
    },
    collectionService: { upsert: jest.fn(), delete: jest.fn() },
    filteredCollections$: of([]),
    apiService: { deleteCollection: jest.fn() },
    syncService: { fullSync: jest.fn() },
    totpService: { getCode$: jest.fn().mockReturnValue(of({ code: "123456" })) },
    eventCollectionService: { collect: jest.fn() },
    platformUtils: { copyToClipboard: jest.fn() },
    messaging: { send: jest.fn() },
    premiumUpgradePrompt: { promptForPremium: jest.fn() },
    toast: { showToast: jest.fn() },
    i18n: { t: jest.fn((key: string, ...args: unknown[]) => [key, ...args].join(" ")) },
    log: { error: jest.fn() },
    vfo1: () => false,
  } satisfies VaultPageActionsDeps;

  return { actions: new VaultPageActions(deps), deps, current, theCipher, itemClosed };
}

describe("VaultPageActions", () => {
  describe("view / edit / clone", () => {
    it.each([
      ["view", "view", "edit"],
      ["edit", "form", "edit"],
      ["clone", "form", "clone"],
    ])("%s opens the item dialog (%s, form %s)", async (action, mode, formMode) => {
      const { actions, deps } = setup();
      if (action === "view") {
        await actions.viewCipherById("cipher-1");
      } else if (action === "edit") {
        await actions.editCipherId("cipher-1");
      } else {
        await actions.cloneCipherById("cipher-1");
      }
      const params = deps.openItemDialog.mock.lastCall![0];
      expect(params.mode).toBe(mode);
      expect(params.formConfig.mode).toBe(formMode);
    });

    it("views from local state (originalCipher) and opens partial-edit without edit rights", async () => {
      const { actions, deps, theCipher } = setup();
      await actions.viewCipherById("cipher-1");
      expect(deps.openItemDialog.mock.lastCall![0].formConfig.originalCipher).toBe(theCipher);

      theCipher.edit = false;
      await actions.viewCipherById("cipher-1");
      expect(deps.openItemDialog.mock.lastCall![0].formConfig.mode).toBe("partial-edit");
    });

    it("refreshes on Saved and clears the params with focus back on the row", async () => {
      const { actions, deps } = setup();
      await actions.editCipherId("cipher-1");
      expect(deps.refresh).toHaveBeenCalled();
      expect(deps.navigate).toHaveBeenCalledWith(
        { cipherId: null, itemId: null, action: null },
        { replaceUrl: true, focusAfterNav: "#cipher-btn-cipher-1" },
      );
      expect(actions.hasOpenDialog).toBe(false);
    });

    it("tracks the open dialog and returns early on PremiumUpgrade", async () => {
      const { actions, deps } = setup();
      const closed = new Subject<VaultItemDialogResult>();
      deps.openItemDialog.mockReturnValueOnce({ closed });
      const done = actions.editCipherId("cipher-1");
      await flush();
      expect(actions.hasOpenDialog).toBe(true);
      closed.next(VaultItemDialogResult.PremiumUpgrade);
      closed.complete();
      await done;
      expect(actions.hasOpenDialog).toBe(false);
      expect(deps.navigate).not.toHaveBeenCalled();
    });

    it("prompts for the password when the cipher requires reprompt", async () => {
      const { actions, deps, theCipher } = setup();
      theCipher.reprompt = 1;
      await actions.editCipherId("cipher-1");
      expect(deps.reprompt.showPasswordPrompt).toHaveBeenCalled();
      expect(deps.openItemDialog).toHaveBeenCalled();
    });

    it("resets the params when the user fails reprompt", async () => {
      const { actions, deps, theCipher } = setup();
      theCipher.reprompt = 1;
      deps.reprompt.showPasswordPrompt.mockResolvedValueOnce(false);
      await actions.viewCipherById("cipher-1");
      expect(deps.openItemDialog).not.toHaveBeenCalled();
      expect(deps.navigate.mock.calls[0][0]).toEqual({
        cipherId: null,
        itemId: null,
        action: null,
      });
    });

    it("reports an unknown cipher", async () => {
      const { actions, deps } = setup();
      deps.cipherService.get.mockResolvedValue(undefined);
      await actions.viewCipherById("nope");
      expect(deps.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "unknownCipher",
      });
      expect(deps.navigate).toHaveBeenCalledWith({ itemId: null, cipherId: null });
    });

    it("dispatches editCipher and clone events", async () => {
      const { actions, deps } = setup();
      await actions.onEvent({ type: "editCipher", item: cipher() } as never);
      await actions.onEvent({ type: "clone", item: cipher() } as never);
      expect(deps.openItemDialog).toHaveBeenCalledTimes(2);
      expect(deps.openItemDialog.mock.lastCall![0].formConfig.mode).toBe("clone");
    });

    it("asks before cloning a cipher with a passkey", async () => {
      const { actions, deps } = setup();
      deps.dialogService.openSimpleDialog.mockResolvedValue(false);
      const withPasskey = cipher({
        login: { fido2Credentials: [{}], hasFido2Credentials: true } as never,
      });
      expect(await actions.cloneCipher(withPasskey)).toBe(false);
      expect(deps.openItemDialog).not.toHaveBeenCalled();
    });
  });

  describe("addCipher", () => {
    it("opens the dialog when the target org is enabled", async () => {
      const { actions, deps } = setup({
        activeFilter: { organizationId: "org-1", folderId: "f1" },
        vm: vm({ allOrganizations: [org("org-1")] }),
      });
      await actions.addCipher(CipherType.Card);
      const params = deps.openItemDialog.mock.lastCall![0];
      expect(params.mode).toBe("form");
      expect(params.formConfig.initialValues).toEqual({
        organizationId: "org-1",
        collectionIds: [null],
        folderId: "f1",
      });
    });

    it("opens the dialog for the individual vault", async () => {
      const { actions, deps } = setup({ activeFilter: { organizationId: "MyVault" } });
      await actions.addCipher();
      expect(deps.openItemDialog).toHaveBeenCalled();
    });

    it("does not open the dialog when the target org is suspended", async () => {
      const { actions, deps } = setup({
        activeFilter: { organizationId: "org-1" },
        vm: vm({ allOrganizations: [org("org-1", { enabled: false })] }),
      });
      await actions.addCipher();
      expect(deps.openItemDialog).not.toHaveBeenCalled();
    });
  });

  describe("addCollection", () => {
    const orgs = [org("org-1"), org("org-2")];
    it.each([
      [{ organizationId: "org-2" }, orgs, "org-2"],
      [{ organizationId: "MyVault" }, orgs, "org-1"],
      [{ organizationId: null }, orgs, "org-1"],
      [
        { organizationId: "org-2" },
        [org("org-1"), org("org-2", { canCreateNewCollections: false })],
        "org-1",
      ],
    ])("filter %j defaults the dialog org", async (activeFilter, allOrganizations, expected) => {
      const { actions, deps } = setup({ activeFilter, vm: vm({ allOrganizations }) });
      await actions.addCollection();
      const config = deps.dialogService.open.mock.lastCall![1];
      expect(config.data).toMatchObject({
        organizationId: expected,
        showOrgSelector: true,
        limitNestedCollections: true,
      });
    });
  });

  describe("delete / restore", () => {
    it("soft-deletes after confirming", async () => {
      const { actions, deps } = setup();
      await actions.deleteCipher(cipher());
      expect(deps.cipherService.softDeleteWithServer).toHaveBeenCalledWith("cipher-1", USER);
      expect(deps.toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "deletedItem",
      });
      expect(deps.refresh).toHaveBeenCalled();
    });

    it("permanently deletes a trashed cipher", async () => {
      const { actions, deps } = setup();
      await actions.deleteCipher(cipher({ deletedDate: new Date() }));
      expect(deps.cipherService.deleteWithServer).toHaveBeenCalledWith("cipher-1", USER);
    });

    it("refuses without edit permission", async () => {
      const { actions, deps } = setup();
      await actions.deleteCipher(cipher({ edit: false }));
      expect(deps.dialogService.openSimpleDialog).not.toHaveBeenCalled();
      expect(deps.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "missingPermissions",
      });
    });

    it("does nothing when the delete is declined", async () => {
      const { actions, deps } = setup();
      deps.dialogService.openSimpleDialog.mockResolvedValue(false);
      await actions.deleteCipher(cipher());
      expect(deps.cipherService.softDeleteWithServer).not.toHaveBeenCalled();
    });

    it("opens the bulk delete dialog for several items, permanent in trash", async () => {
      const { actions, deps } = setup({ vm: vm({ filter: { type: "trash" } }) });
      await actions.onEvent({
        type: "delete",
        items: [{ cipher: cipher() }, { cipher: cipher({ id: "cipher-2" }) }],
      } as never);
      expect(deps.dialogService.open.mock.lastCall![1].data).toMatchObject({
        permanent: true,
        cipherIds: ["cipher-1", "cipher-2"],
      });
    });

    it("restores a trashed cipher only", async () => {
      const { actions, deps } = setup();
      await actions.restore(cipher());
      expect(deps.cipherService.restoreWithServer).not.toHaveBeenCalled();
      await actions.restore(cipher({ deletedDate: new Date() }));
      expect(deps.cipherService.restoreWithServer).toHaveBeenCalledWith("cipher-1", USER);
    });

    it("bulk restores with the plural toast", async () => {
      const { actions, deps } = setup();
      await actions.onEvent({
        type: "restore",
        items: [cipher({ deletedDate: new Date() }), cipher({ id: "c2", deletedDate: new Date() })],
      } as never);
      expect(deps.cipherService.restoreManyWithServer).toHaveBeenCalledWith(
        ["cipher-1", "c2"],
        USER,
      );
      expect(deps.toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "restoredItems",
      });
    });
  });

  describe("archive", () => {
    it("archives after confirming", async () => {
      const { actions, deps } = setup();
      await actions.onEvent({ type: "archive", items: [cipher()] } as never);
      expect(deps.cipherArchiveService.archiveWithServer).toHaveBeenCalledWith("cipher-1", USER);
      expect(deps.toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "itemArchiveToast",
      });
    });

    it("toasts an error when archiving fails", async () => {
      const { actions, deps } = setup();
      deps.cipherArchiveService.archiveWithServer.mockRejectedValue(new Error("x"));
      await actions.archive(cipher());
      expect(deps.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "errorOccurred",
      });
    });

    it("unarchives in bulk", async () => {
      const { actions, deps } = setup();
      await actions.onEvent({
        type: "unarchive",
        items: [cipher(), cipher({ id: "c2" })],
      } as never);
      expect(deps.cipherArchiveService.unarchiveWithServer).toHaveBeenCalledWith(
        ["cipher-1", "c2"],
        USER,
      );
    });
  });

  describe("copy", () => {
    it("copies the username without an event", async () => {
      const { actions, deps } = setup();
      await actions.copy(cipher({ login: { username: "me" } as never }), "username");
      expect(deps.platformUtils.copyToClipboard).toHaveBeenCalledWith("me", { window });
      expect(deps.eventCollectionService.collect).not.toHaveBeenCalled();
    });

    it("copies the TOTP code and collects the hidden-field event", async () => {
      const { actions, deps } = setup();
      await actions.copy(cipher({ login: { totp: "secret" } as never }), "totp");
      expect(deps.platformUtils.copyToClipboard).toHaveBeenCalledWith("123456", { window });
      expect(deps.eventCollectionService.collect).toHaveBeenCalledWith(
        EventType.Cipher_ClientCopiedHiddenField,
        "cipher-1",
      );
    });

    it("stops when the reprompt for a protected field fails", async () => {
      const { actions, deps } = setup();
      deps.reprompt.showPasswordPrompt.mockResolvedValue(false);
      await actions.copy(cipher({ reprompt: 1, login: { password: "p" } as never }), "password");
      expect(deps.platformUtils.copyToClipboard).not.toHaveBeenCalled();
    });

    it("shows an error for an empty value", async () => {
      const { actions, deps } = setup();
      await actions.copy(cipher({ login: { username: "" } as never }), "username");
      expect(deps.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "unexpectedError",
      });
    });
  });

  describe("attachments", () => {
    it("prompts for premium on a personal item without premium", async () => {
      const { actions, deps } = setup({ vm: vm({ canAccessPremium: false }) });
      await actions.editCipherAttachments(cipher());
      expect(deps.premiumUpgradePrompt.promptForPremium).toHaveBeenCalled();
      expect(deps.openAttachments).not.toHaveBeenCalled();
    });

    it("sends upgradeOrganization for an org without storage", async () => {
      const { actions, deps } = setup({
        vm: vm({ allOrganizations: [org("org-1", { maxStorageGb: 0 })] }),
      });
      await actions.editCipherAttachments(cipher({ organizationId: "org-1" }));
      expect(deps.messaging.send).toHaveBeenCalledWith("upgradeOrganization", {
        organizationId: "org-1",
      });
    });

    it("opens the dialog and refreshes after an upload", async () => {
      const { actions, deps } = setup();
      deps.openAttachments.mockReturnValue({
        closed: of({ action: AttachmentDialogResult.Uploaded }),
      });
      await actions.editCipherAttachments(cipher());
      expect(deps.openAttachments).toHaveBeenCalledWith({
        cipherId: "cipher-1" as CipherId,
        organizationId: undefined,
        canEditCipher: true,
      });
      expect(deps.refresh).toHaveBeenCalled();
    });
  });

  it("toggles favorite on the server", async () => {
    const { actions, deps } = setup();
    const full = cipher({ favorite: false });
    deps.cipherService.getFullCipherView.mockResolvedValue(full);
    await actions.onEvent({ type: "toggleFavorite", item: cipher() } as never);
    expect(deps.cipherService.updateWithServer).toHaveBeenCalledWith(
      expect.objectContaining({ favorite: true }),
      USER,
    );
    expect(deps.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "itemAddedToFavorites",
    });
  });

  it("navigates to premium", async () => {
    const { actions, deps } = setup();
    await actions.navigateToGetPremium();
    expect(deps.navigateTo).toHaveBeenCalledWith(["/settings/subscription/premium"]);
  });
});
