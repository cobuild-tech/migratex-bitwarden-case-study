import { mock } from "jest-mock-extended";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { BehaviorSubject, firstValueFrom, of, Subject } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CipherAuthorizationService } from "@bitwarden/common/vault/services/cipher-authorization.service";
import { DialogService, ToastService } from "@bitwarden/react-components";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";

import type { CipherFormProps } from "./cipher-form";
import { CipherFormService } from "../cipher-form/abstractions/cipher-form.service";

import { buttonNamed, buttonsNamed, renderWithServices } from "./spec-kit";
import {
  decryptionFailureKeys,
  deleteAsAdmin,
  VaultItemDialogResult,
  vaultItemDialogFlags,
  vaultItemDialogTitleKey,
} from "./vault-item-dialog-data";
import {
  DecryptionFailureDialog,
  openDecryptionFailureDialog,
  openVaultItemDialog,
  openVaultItemDrawer,
  VaultItemDialog,
  VaultItemDialogParams,
} from "./vault-item-dialog";

let formProps: CipherFormProps | null = null;

jest.mock("./cipher-form", () => ({
  CipherForm: (props: CipherFormProps) => {
    formProps = props;
    return <form id={props.formId} data-testid="cipher-form" />;
  },
}));
jest.mock("./cipher-view", () => ({
  CipherView: ({ cipher }: { cipher: CipherView }) => (
    <div data-testid="cipher-view">{cipher.id}</div>
  ),
}));
jest.mock("./vault-icon", () => ({ PremiumBadge: () => null }));

const flush = () => act(async () => {});
const isDisabled = (b: HTMLButtonElement) =>
  b.disabled || b.getAttribute("aria-disabled") === "true";

function cipher(overrides: Partial<CipherView> = {}): CipherView {
  return {
    id: "cipher-id",
    type: CipherType.Login,
    organizationId: undefined,
    collectionIds: [],
    isDeleted: false,
    isArchived: false,
    canBeArchived: false,
    partial: false,
    isUnassigned: false,
    decryptionFailure: false,
    permissions: { restore: false },
    ...overrides,
  } as unknown as CipherView;
}

describe("VaultItemDialog", () => {
  let canEdit$: BehaviorSubject<boolean>;
  let canDelete$: BehaviorSubject<boolean>;
  let hasPremium$: BehaviorSubject<boolean>;
  let userCanArchive$: BehaviorSubject<boolean>;
  let cipherService: Record<string, jest.Mock>;
  let archive: Record<string, jest.Mock | unknown>;
  let dialogs: Record<string, jest.Mock>;
  let toast: { showToast: jest.Mock };
  let events: { collect: jest.Mock };
  let api: { getCipherAdmin: jest.Mock };
  let messaging: { send: jest.Mock };
  let premium: { promptForPremium: jest.Mock; upgradeConfirmed$: Subject<boolean> };
  let decrypted: CipherView | undefined;

  const baseConfig = (overrides: Partial<CipherFormConfig> = {}) =>
    ({
      mode: "edit",
      cipherType: CipherType.Login,
      collections: [],
      organizations: [],
      admin: false,
      originalCipher: { id: "cipher-id" },
      ...overrides,
    }) as unknown as CipherFormConfig;

  beforeEach(() => {
    formProps = null;
    decrypted = cipher();
    canEdit$ = new BehaviorSubject(false);
    canDelete$ = new BehaviorSubject(false);
    hasPremium$ = new BehaviorSubject(false);
    userCanArchive$ = new BehaviorSubject(false);
    cipherService = {
      decrypt: jest.fn(async () => decrypted),
      get: jest.fn().mockResolvedValue({ id: "stored" }),
      cipherView$: jest.fn(() => of(null)),
      deleteWithServer: jest.fn().mockResolvedValue(undefined),
      softDeleteWithServer: jest.fn().mockResolvedValue(undefined),
    };
    archive = {
      userCanArchive$: jest.fn(() => userCanArchive$),
      archiveWithServer: jest.fn().mockResolvedValue({}),
      unarchiveWithServer: jest.fn().mockResolvedValue({}),
    };
    dialogs = {
      open: jest.fn(() => ({ closed: of(undefined) })),
      openDrawer: jest.fn(),
      openSimpleDialog: jest.fn().mockResolvedValue(true),
    };
    toast = { showToast: jest.fn() };
    events = { collect: jest.fn().mockResolvedValue(undefined) };
    api = { getCipherAdmin: jest.fn() };
    messaging = { send: jest.fn() };
    premium = { promptForPremium: jest.fn(), upgradeConfirmed$: new Subject<boolean>() };
  });

  const services = (): Array<[unknown, unknown]> => [
    [DialogService, dialogs],
    [ToastService, toast],
    [MessagingService, messaging],
    [LogService, { error: jest.fn() }],
    [CipherService, cipherService],
    // The form is mocked; the dialog only needs a provided `CipherFormService`.
    [CipherFormService, mock<CipherFormService>()],
    [AccountService, { activeAccount$: of({ id: "user-id" }) }],
    [BillingAccountProfileStateService, { hasPremiumFromAnySource$: () => hasPremium$ }],
    [PremiumUpgradePromptService, premium],
    [
      CipherAuthorizationService,
      { canEditCipher$: jest.fn(() => canEdit$), canDeleteCipher$: jest.fn(() => canDelete$) },
    ],
    [ApiService, api],
    [EventCollectionService, events],
    [CipherArchiveService, archive],
    [ConfigService, { getFeatureFlag$: () => of(false) }],
  ];

  async function renderDialog(
    params: Partial<VaultItemDialogParams> = {},
    host: VaultItemDialogHostOptions = {},
  ) {
    const data = {
      mode: "view",
      formConfig: baseConfig(),
      isAdminConsoleAction: false,
      ...params,
      session: { modified: false, premiumConfirmed: false },
      host,
    };
    const result = renderWithServices(<VaultItemDialog />, services(), { dialogData: data });
    await flush();
    await flush();
    return { ...result, data };
  }

  const title = () => document.querySelector("h2")?.textContent?.trim();

  describe("dialog title", () => {
    it("sets title for view mode and Login type", async () => {
      await renderDialog();
      expect(title()).toBe("viewItemHeaderLoginSentenceCase");
    });

    it("sets title for form mode (edit) and Card type", async () => {
      decrypted = cipher({ type: CipherType.Card });
      canEdit$.next(true);
      await renderDialog({ mode: "form", formConfig: baseConfig({ cipherType: CipherType.Card }) });
      expect(title()).toBe("editItemHeaderCardSentenceCase");
    });

    it("sets title for form mode (add) and Identity type", async () => {
      await renderDialog({
        mode: "form",
        formConfig: baseConfig({
          mode: "add",
          cipherType: CipherType.Identity,
          originalCipher: undefined,
        }),
      });
      expect(title()).toBe("addItemHeaderIdentity");
    });

    it("sets title for form mode (clone) and Card type", async () => {
      decrypted = cipher({ type: CipherType.Card });
      canEdit$.next(true);
      await renderDialog({
        mode: "form",
        formConfig: baseConfig({ mode: "clone", cipherType: CipherType.Card }),
      });
      expect(title()).toBe("addItemHeaderCard");
    });

    it("uses the new secure note keys with PM32009NewItemTypes", () => {
      expect(vaultItemDialogTitleKey("view", "edit", CipherType.SecureNote, true)).toBe(
        "viewItemHeaderSecureNote",
      );
      expect(vaultItemDialogTitleKey("form", "partial-edit", CipherType.SecureNote, false)).toBe(
        "editItemHeaderNoteSentenceCase",
      );
    });
  });

  describe("init", () => {
    it("collects a client-viewed event", async () => {
      await renderDialog();
      expect(events.collect).toHaveBeenCalledWith(
        EventType.Cipher_ClientViewed,
        "cipher-id",
        false,
        undefined,
      );
    });

    it("forces view mode when the cipher cannot be edited", async () => {
      const { data } = await renderDialog({ mode: "form" });
      expect(data.mode).toBe("view");
      expect(screen.getByTestId("cipher-view")).toBeTruthy();
      expect(screen.queryByTestId("cipher-form")).toBeNull();
    });

    it("opens the decryption failure dialog and closes on a decryption failure", async () => {
      decrypted = cipher({ decryptionFailure: true });
      const { close } = await renderDialog();
      expect(dialogs.open).toHaveBeenCalledWith(DecryptionFailureDialog, {
        data: { cipherIds: ["cipher-id"] },
        centerPosition: true,
      });
      expect(close).toHaveBeenCalledTimes(1);
      expect(close.mock.calls[0][0]).toBeUndefined();
    });
  });

  describe("disableEdit", () => {
    const flags = (canEdit: boolean, formMode: CipherFormConfig["mode"]) =>
      vaultItemDialogFlags({
        cipher: cipher(),
        dialogMode: "view",
        formMode,
        loadForm: false,
        formReady: false,
        canEdit,
        showRestore: false,
        isAdminConsoleAction: false,
        userCanArchive: false,
      });

    it("returns false when formConfig mode is partial-edit even if canEdit is false", () => {
      expect(flags(false, "partial-edit").disableEdit).toBe(false);
    });

    it("returns true when canEdit is false and formConfig mode is not partial-edit", () => {
      expect(flags(false, "edit").disableEdit).toBe(true);
    });

    it("returns false when canEdit is true regardless of formConfig mode", () => {
      expect(flags(true, "edit").disableEdit).toBe(false);
    });

    it("disables the Edit button when the user cannot edit", async () => {
      await renderDialog();
      expect(isDisabled(buttonNamed("edit"))).toBe(true);
    });
  });

  describe("partial-data (gated) ciphers", () => {
    it("hides Edit for a partial-data cipher even when the user could otherwise edit", async () => {
      decrypted = cipher({ partial: true } as Partial<CipherView>);
      canEdit$.next(true);
      await renderDialog();
      expect(buttonsNamed("edit")).toHaveLength(0);
    });

    it("shows Edit for the same cipher once it is no longer partial", async () => {
      canEdit$.next(true);
      await renderDialog();
      expect(isDisabled(buttonNamed("edit"))).toBe(false);
    });
  });

  describe("submit button text", () => {
    const submit = () => document.querySelector<HTMLButtonElement>("button[type=submit]");

    it("returns 'unArchiveAndSave' when user has no premium and cipher is archived", async () => {
      decrypted = cipher({ isArchived: true } as Partial<CipherView>);
      await renderDialog();
      expect(submit()?.textContent).toBe("unArchiveAndSave");
    });

    it("returns 'save' when cipher is archived and user has premium", async () => {
      hasPremium$.next(true);
      decrypted = cipher({ isArchived: true } as Partial<CipherView>);
      await renderDialog();
      expect(submit()?.textContent).toBe("save");
    });

    it("returns 'save' when cipher is not archived", async () => {
      await renderDialog();
      expect(submit()?.textContent).toBe("save");
    });

    it("is hidden while viewing", async () => {
      await renderDialog();
      expect(submit()?.hidden).toBe(true);
    });
  });

  describe("archive", () => {
    beforeEach(() => {
      userCanArchive$.next(true);
      decrypted = cipher({ canBeArchived: true } as Partial<CipherView>);
    });

    it("shows a confirmation dialog before archiving", async () => {
      await renderDialog();
      await act(async () => fireEvent.click(buttonNamed("archiveVerb")));
      expect(dialogs.openSimpleDialog).toHaveBeenCalledWith({
        title: { key: "archiveItem" },
        content: { key: "archiveItemDialogContent" },
        acceptButtonText: { key: "archiveVerb" },
        type: "info",
      });
    });

    it("calls archiveService.archiveWithServer with the cipher id and active user id", async () => {
      await renderDialog();
      await act(async () => fireEvent.click(buttonNamed("archiveVerb")));
      await flush();
      expect(archive.archiveWithServer).toHaveBeenCalledWith("cipher-id", "user-id");
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "itemArchiveToast",
      });
    });

    it("does not archive when the user cancels the confirmation", async () => {
      dialogs.openSimpleDialog.mockResolvedValue(false);
      await renderDialog();
      await act(async () => fireEvent.click(buttonNamed("archiveVerb")));
      expect(archive.archiveWithServer).not.toHaveBeenCalled();
    });

    it("shows an error toast when archiving fails", async () => {
      (archive.archiveWithServer as jest.Mock).mockRejectedValue(new Error("x"));
      await renderDialog();
      await act(async () => fireEvent.click(buttonNamed("archiveVerb")));
      await flush();
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "errorOccurred",
      });
    });
  });

  describe("unarchive", () => {
    it("calls archiveService.unarchiveWithServer with the cipher id and active user id", async () => {
      decrypted = cipher({ isArchived: true } as Partial<CipherView>);
      await renderDialog();
      await act(async () => fireEvent.click(buttonNamed("unArchive")));
      await flush();
      expect(archive.unarchiveWithServer).toHaveBeenCalledWith("cipher-id", "user-id");
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "itemUnarchivedToast",
      });
    });

    it("shows the archived chip outside the admin console", async () => {
      decrypted = cipher({ isArchived: true } as Partial<CipherView>);
      await renderDialog();
      expect(buttonsNamed("archived")).toHaveLength(1);
    });
  });

  describe("archive option flags", () => {
    const flags = (overrides: Partial<Parameters<typeof vaultItemDialogFlags>[0]> = {}) =>
      vaultItemDialogFlags({
        cipher: cipher(),
        dialogMode: "view",
        formMode: "edit",
        loadForm: false,
        formReady: false,
        canEdit: true,
        showRestore: false,
        isAdminConsoleAction: false,
        userCanArchive: true,
        ...overrides,
      });

    it("showArchiveOptions: true when not admin console and mode is view", () => {
      expect(flags().showArchiveOptions).toBe(true);
    });
    it("showArchiveOptions: false when isAdminConsoleAction is true", () => {
      expect(flags({ isAdminConsoleAction: true }).showArchiveOptions).toBe(false);
    });
    it("showArchiveOptions: false when mode is not view", () => {
      expect(flags({ dialogMode: "form" }).showArchiveOptions).toBe(false);
    });
    it("showArchiveBtn: true when user can archive and cipher canBeArchived", () => {
      const c = cipher({ canBeArchived: true } as Partial<CipherView>);
      expect(flags({ cipher: c }).showArchiveBtn).toBe(true);
    });
    it("showArchiveBtn: false when user cannot archive", () => {
      const c = cipher({ canBeArchived: true } as Partial<CipherView>);
      expect(flags({ cipher: c, userCanArchive: false }).showArchiveBtn).toBe(false);
    });
    it("showArchiveBtn: false when cipher cannot be archived", () => {
      expect(flags().showArchiveBtn).toBe(false);
    });
    it("showUnarchiveBtn: true when cipher is archived and not deleted", () => {
      const c = cipher({ isArchived: true } as Partial<CipherView>);
      expect(flags({ cipher: c }).showUnarchiveBtn).toBe(true);
    });
    it("showUnarchiveBtn: false when cipher is not archived", () => {
      expect(flags().showUnarchiveBtn).toBe(false);
    });
    it("showUnarchiveBtn: false when cipher is archived but deleted", () => {
      const c = cipher({ isArchived: true, isDeleted: true } as Partial<CipherView>);
      expect(flags({ cipher: c }).showUnarchiveBtn).toBe(false);
    });
  });

  describe("changeMode", () => {
    beforeEach(() => canEdit$.next(true));

    it("waits for form ready before switching to form, then refocuses the header", async () => {
      const { data } = await renderDialog();
      await act(async () => fireEvent.click(buttonNamed("edit")));
      expect(formProps).not.toBeNull();
      // Still in view mode until the form reports ready.
      expect(data.mode).toBe("view");
      await act(async () => formProps!.onFormReady!());
      await flush();
      expect(data.mode).toBe("form");
      expect(title()).toBe("editItemHeaderLoginSentenceCase");
      expect(document.activeElement).toBe(document.querySelector("h2"));
    });

    it("updates the url with action: edit", async () => {
      const { navigate } = await renderDialog();
      await act(async () => fireEvent.click(buttonNamed("edit")));
      await act(async () => formProps!.onFormReady!());
      await flush();
      expect(navigate).toHaveBeenCalledWith([], {
        relative: true,
        queryParams: { action: "edit", itemId: "cipher-id" },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
    });

    it("uses navigation captured by the page host", async () => {
      const pageNavigate = jest.fn().mockResolvedValue(true);
      const { navigate } = await renderDialog({}, { navigate: pageNavigate });
      await act(async () => fireEvent.click(buttonNamed("edit")));
      await act(async () => formProps!.onFormReady!());
      await flush();
      expect(pageNavigate).toHaveBeenCalledWith([], {
        relative: true,
        queryParams: { action: "edit", itemId: "cipher-id" },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
      expect(navigate).not.toHaveBeenCalled();
    });

    it("switches to view and updates the url with action: view on cancel from form", async () => {
      const { navigate, data } = await renderDialog({ mode: "form" });
      await act(async () => formProps!.onFormReady!());
      await act(async () => fireEvent.click(buttonNamed("cancel")));
      await flush();
      expect(data.mode).toBe("view");
      expect(navigate).toHaveBeenCalledWith([], {
        relative: true,
        queryParams: { action: "view", itemId: "cipher-id" },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
    });
  });

  describe("cancel", () => {
    it("closes the dialog with undefined when unmodified", async () => {
      const { close } = await renderDialog({
        mode: "form",
        formConfig: baseConfig({ mode: "add", originalCipher: undefined }),
      });
      await act(async () => fireEvent.click(buttonNamed("cancel")));
      expect(close).toHaveBeenCalledWith(undefined);
    });

    it("closes the dialog with Saved when cipher was modified", async () => {
      const { close, data } = await renderDialog({
        mode: "form",
        formConfig: baseConfig({ mode: "add", originalCipher: undefined }),
      });
      data.session.modified = true;
      await act(async () => fireEvent.click(buttonNamed("cancel")));
      expect(close).toHaveBeenCalledWith(VaultItemDialogResult.Saved);
    });

    describe("from form mode", () => {
      beforeEach(() => canEdit$.next(true));

      it("refreshes the cipher from local state and switches to view mode", async () => {
        cipherService.cipherView$.mockReturnValue(of(cipher({ id: "latest" })));
        await renderDialog({ mode: "form" });
        await act(async () => formProps!.onFormReady!());
        await act(async () => fireEvent.click(buttonNamed("cancel")));
        await flush();
        expect(cipherService.cipherView$).toHaveBeenCalledWith("user-id", "cipher-id");
        expect(screen.getByTestId("cipher-view").textContent).toBe("latest");
      });

      it("leaves the existing cipher in place when local state has no cipher", async () => {
        await renderDialog({ mode: "form" });
        await act(async () => formProps!.onFormReady!());
        await act(async () => fireEvent.click(buttonNamed("cancel")));
        await flush();
        expect(screen.getByTestId("cipher-view").textContent).toBe("cipher-id");
      });

      it("does not refresh and closes the dialog when formConfig mode is clone", async () => {
        canEdit$.next(true);
        const { close } = await renderDialog({
          mode: "form",
          formConfig: baseConfig({ mode: "clone" }),
        });
        await act(async () => formProps!.onFormReady!());
        await act(async () => fireEvent.click(buttonNamed("cancel")));
        expect(cipherService.cipherView$).not.toHaveBeenCalled();
        expect(close).toHaveBeenCalledWith(undefined);
      });
    });
  });

  describe("delete", () => {
    beforeEach(() => canDelete$.next(true));

    it("soft deletes after confirmation and closes with Deleted", async () => {
      const { close } = await renderDialog();
      await act(async () => fireEvent.click(buttonNamed("delete")));
      await flush();
      expect(dialogs.openSimpleDialog).toHaveBeenCalledWith({
        title: { key: "deleteItem" },
        content: { key: "deleteItemConfirmation" },
        type: "warning",
      });
      expect(cipherService.softDeleteWithServer).toHaveBeenCalledWith(
        "cipher-id",
        "user-id",
        false,
      );
      expect(messaging.send).toHaveBeenCalledWith("deletedCipher");
      expect(close).toHaveBeenCalledWith(VaultItemDialogResult.Deleted);
    });

    it("permanently deletes a trashed cipher", async () => {
      decrypted = cipher({ isDeleted: true } as Partial<CipherView>);
      await renderDialog();
      await act(async () => fireEvent.click(buttonNamed("delete")));
      await flush();
      expect(cipherService.deleteWithServer).toHaveBeenCalledWith("cipher-id", "user-id", false);
      expect(messaging.send).toHaveBeenCalledWith("permanentlyDeletedCipher");
    });

    it("does nothing when the confirmation is cancelled", async () => {
      dialogs.openSimpleDialog.mockResolvedValue(false);
      const { close } = await renderDialog();
      await act(async () => fireEvent.click(buttonNamed("delete")));
      expect(cipherService.softDeleteWithServer).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
    });

    it("deletes as admin for admin-console actions on manageable or unassigned items", () => {
      expect(deleteAsAdmin(true, true, false)).toBe(true);
      expect(deleteAsAdmin(true, false, true)).toBe(true);
      expect(deleteAsAdmin(true, false, false)).toBe(false);
      expect(deleteAsAdmin(false, true, true)).toBe(false);
    });

    it("disables delete when the user cannot delete", async () => {
      canDelete$.next(false);
      await renderDialog();
      expect(isDisabled(buttonNamed("delete"))).toBe(true);
    });
  });

  describe("restore", () => {
    it("shows Restore for a restorable trashed item and closes with Restored", async () => {
      decrypted = cipher({
        isDeleted: true,
        permissions: { restore: true },
      } as Partial<CipherView>);
      const restore = jest.fn().mockResolvedValue(undefined);
      const { close } = await renderDialog({ restore });
      expect(buttonsNamed("edit")).toHaveLength(0);
      await act(async () => fireEvent.click(buttonNamed("restore")));
      await flush();
      expect(restore).toHaveBeenCalledWith(decrypted);
      expect(close).toHaveBeenCalledWith(VaultItemDialogResult.Restored);
    });

    it("shows Close instead for a trashed item the user cannot restore", async () => {
      decrypted = cipher({ isDeleted: true } as Partial<CipherView>);
      await renderDialog();
      expect(buttonsNamed("restore")).toHaveLength(0);
      expect(buttonsNamed("close").length).toBeGreaterThan(0);
    });
  });

  describe("onCipherSaved", () => {
    it("updates canEdit/canDelete after creating a new item and switches to edit for later edits", async () => {
      const config = baseConfig({ mode: "add", originalCipher: undefined });
      const { data } = await renderDialog({ mode: "form", formConfig: config });
      await act(async () => formProps!.onFormReady!());
      canEdit$.next(true);
      canDelete$.next(true);
      await act(async () => formProps!.onCipherSaved!(cipher({ id: "new-id" })));
      await flush();
      expect(config.mode).toBe("edit");
      expect(config.originalCipher).toEqual({ id: "stored" });
      expect(data.mode).toBe("view");
      expect(data.session.modified).toBe(true);
      expect(isDisabled(buttonNamed("edit"))).toBe(false);
      expect(isDisabled(buttonNamed("delete"))).toBe(false);
    });

    it("reads the cipher from the admin endpoint in the admin console", async () => {
      api.getCipherAdmin.mockResolvedValue({ id: "new-id", organizationUseTotp: true });
      canEdit$.next(true);
      const config = baseConfig({ isAdminConsole: true, admin: true });
      await renderDialog({ mode: "form", formConfig: config });
      await act(async () => formProps!.onFormReady!());
      const saved = cipher({ id: "new-id" });
      await act(async () => formProps!.onCipherSaved!(saved));
      await flush();
      expect(api.getCipherAdmin).toHaveBeenCalledWith("new-id");
    });
  });

  describe("openAttachmentsDialog", () => {
    it("prompts for premium without premium", async () => {
      canEdit$.next(true);
      await renderDialog({ mode: "form" });
      await act(async () => formProps!.onFormReady!());
      renderWithServices(<>{formProps!.attachmentButton}</>, services());
      await act(async () => fireEvent.click(screen.getAllByText("attachments")[0]));
      await flush();
      expect(premium.promptForPremium).toHaveBeenCalled();
    });

    it("decrypts the admin cipher through the cipher service after an upload", async () => {
      hasPremium$.next(true);
      canEdit$.next(true);
      api.getCipherAdmin.mockResolvedValue({ id: "cipher-id" });
      dialogs.open.mockReturnValue({ closed: of({ action: "uploaded" }) });
      const patchCipher = jest.fn();
      await renderDialog({ mode: "form", formConfig: baseConfig({ admin: true }) });
      await act(async () => formProps!.onFormReady!());
      formProps!.containerRef!.current = { patchCipher } as never;
      renderWithServices(<>{formProps!.attachmentButton}</>, services());
      await act(async () => fireEvent.click(screen.getAllByText("attachments")[0]));
      await flush();
      expect(api.getCipherAdmin).toHaveBeenCalledWith("cipher-id");
      expect(cipherService.decrypt).toHaveBeenCalledTimes(2);
      expect(patchCipher).toHaveBeenCalled();
    });
  });
});

describe("openers", () => {
  const params: VaultItemDialogParams = {
    mode: "view",
    formConfig: {} as CipherFormConfig,
  };

  it("open calls dialogService.open with VaultItemDialog and maps an X close after a save", async () => {
    const closed = new Subject<unknown>();
    const dialogService = { open: jest.fn(() => ({ closed })) };
    const ref = openVaultItemDialog(dialogService as never, params);
    expect(dialogService.open).toHaveBeenCalledWith(VaultItemDialog, {
      data: expect.objectContaining({ mode: "view" }),
    });
    const data = (dialogService.open.mock.calls[0] as unknown[])[1] as {
      data: { session: { modified: boolean } };
    };
    data.data.session.modified = true;
    const result = firstValueFrom(ref.closed);
    closed.next(undefined);
    await expect(result).resolves.toBe(VaultItemDialogResult.Saved);
  });

  it("wraps the Angular bridge's getter-only closed observable without losing results", async () => {
    const closed = new Subject<VaultItemDialogResult | undefined>();
    const close = jest.fn();
    const bridgeRef = {
      close,
      get closed() {
        return closed;
      },
    };
    const dialogService = { open: jest.fn(() => bridgeRef) };

    const ref = openVaultItemDialog(dialogService as never, params);
    const result = firstValueFrom(ref.closed);
    closed.next(VaultItemDialogResult.Deleted);

    await expect(result).resolves.toBe(VaultItemDialogResult.Deleted);
    await ref.close();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("keeps the result after a confirmed premium upgrade", async () => {
    const closed = new Subject<unknown>();
    const dialogService = { open: jest.fn(() => ({ closed })) };
    const ref = openVaultItemDialog(dialogService as never, params);
    const { data } = (dialogService.open.mock.calls[0] as unknown[])[1] as {
      data: { session: { modified: boolean; premiumConfirmed: boolean } };
    };
    data.session.modified = true;
    data.session.premiumConfirmed = true;
    const result = firstValueFrom(ref.closed);
    closed.next(undefined);
    await expect(result).resolves.toBeUndefined();
  });

  it("openDrawer calls dialogService.openDrawer with VaultItemDialog", async () => {
    const dialogService = { openDrawer: jest.fn().mockResolvedValue({ closed: of("saved") }) };
    const ref = await openVaultItemDrawer(dialogService as never, params);
    expect(dialogService.openDrawer).toHaveBeenCalledWith(VaultItemDialog, expect.anything());
    expect(ref).toBeDefined();
  });

  it("openDrawer returns undefined when another drawer refuses to close", async () => {
    const dialogService = { openDrawer: jest.fn().mockResolvedValue(undefined) };
    expect(await openVaultItemDrawer(dialogService as never, params)).toBeUndefined();
  });
});

describe("DecryptionFailureDialog", () => {
  it("shows one id with singular keys and copies it", () => {
    const copy = jest.fn();
    const toast = { showToast: jest.fn() };
    const { close } = renderWithServices(
      <DecryptionFailureDialog />,
      [
        [ToastService, toast],
        [
          // spec-kit's PlatformUtilsService is replaced to observe the copy.
          (
            jest.requireActual(
              "@bitwarden/common/platform/abstractions/platform-utils.service",
            ) as {
              PlatformUtilsService: unknown;
            }
          ).PlatformUtilsService,
          { copyToClipboard: copy },
        ],
      ],
      { dialogData: { cipherIds: ["id-1"] } },
    );
    expect(screen.getByText("couldNotDecryptVaultItem")).toBeTruthy();
    expect(screen.getByText("id-1")).toBeTruthy();
    fireEvent.click(buttonNamed("copyId"));
    expect(copy).toHaveBeenCalledWith("id-1");
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "valueCopied:itemId",
    });
    fireEvent.click(buttonsNamed("close").at(-1)!);
    expect(close).toHaveBeenCalledWith(false);
  });

  it("uses plural keys and joins ids with newlines", async () => {
    const copy = jest.fn();
    const { PlatformUtilsService } = jest.requireActual(
      "@bitwarden/common/platform/abstractions/platform-utils.service",
    );
    renderWithServices(
      <DecryptionFailureDialog />,
      [
        [ToastService, { showToast: jest.fn() }],
        [PlatformUtilsService, { copyToClipboard: copy }],
      ],
      { dialogData: { cipherIds: ["a", "b"] } },
    );
    expect(screen.getByText("couldNotDecryptVaultItems")).toBeTruthy();
    fireEvent.click(buttonNamed("copyAllIds"));
    await waitFor(() => expect(copy).toHaveBeenCalledWith("a\nb"));
  });

  it("decryptionFailureKeys", () => {
    expect(decryptionFailureKeys(1)).toEqual({
      description: "couldNotDecryptVaultItem",
      label: "itemId",
      copyButton: "copyId",
    });
  });

  it("openDecryptionFailureDialog passes the ids", () => {
    const dialogService = { open: jest.fn() };
    openDecryptionFailureDialog(dialogService as never, { cipherIds: ["x" as never] });
    expect(dialogService.open).toHaveBeenCalledWith(DecryptionFailureDialog, {
      data: { cipherIds: ["x"] },
      centerPosition: true,
    });
  });
});
