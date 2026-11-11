import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { StateProvider } from "@bitwarden/common/platform/state";
import { CipherId, OrganizationId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { Cipher } from "@bitwarden/common/vault/models/domain/cipher";
import { AttachmentView } from "@bitwarden/common/vault/models/view/attachment.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CipherSdkService } from "@bitwarden/common/vault/abstractions/cipher-sdk.service";
import { DialogService, ToastService } from "@bitwarden/react-components";

import {
  AttachmentsDialog,
  CipherAttachments,
  DeleteAttachment,
  openAttachmentsDialog,
} from "./cipher-attachments";
import { attachmentUploadError, attachmentUploadErrorMessage } from "./cipher-form-login-data";
import { buttonNamed, renderWithServices } from "./spec-kit";

const t = (key: string) => key;

function attachment(id: string, fileName: string, extra: Partial<AttachmentView> = {}) {
  return Object.assign(new AttachmentView(), {
    id,
    fileName,
    sizeName: "1 KB",
    key: {},
    ...extra,
  });
}

function makeServices(options: { edit?: boolean; attachments?: AttachmentView[] } = {}) {
  const view = new CipherView();
  view.id = "cipher-id";
  view.edit = options.edit ?? true;
  view.attachments = options.attachments ?? [attachment("a1", "existing.txt")];
  const domain = { id: "cipher-id" } as unknown as Cipher;
  const cipherService = mock<CipherService>();
  cipherService.get.mockResolvedValue(domain);
  cipherService.decrypt.mockResolvedValue(view);
  const api = mock<ApiService>();
  const toast = { showToast: jest.fn() };
  const log = mock<LogService>();
  const accounts = { activeAccount$: of({ id: "user-id" }) };
  const organizations = {
    organizations$: jest.fn(() => of([{ id: "org-id", canEditAllCiphers: true }])),
  };
  const dialogs = { open: jest.fn(), openSimpleDialog: jest.fn() };
  const services: Array<[unknown, unknown]> = [
    [CipherService, cipherService],
    [ApiService, api],
    [ToastService, toast],
    [LogService, log],
    [AccountService, accounts],
    [OrganizationService, organizations],
    [DialogService, dialogs],
    [FileDownloadService, {}],
    [StateProvider, {}],
    [CipherSdkService, {}],
  ];
  return { view, domain, cipherService, api, toast, log, dialogs, services };
}

function file(name: string, size = 10) {
  const f = new File(["x"], name);
  Object.defineProperty(f, "size", { value: size });
  return f;
}

const selectFile = (f: File) =>
  fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, {
    target: { files: [f] },
  });
const submit = async () => {
  await act(async () => {
    fireEvent.submit(document.querySelector("#attachmentForm")!);
  });
};

describe("attachment data", () => {
  it("validates the selected file", () => {
    expect(attachmentUploadError(null, [])).toBe("selectFile");
    expect(attachmentUploadError(file("a", 524288001), [])).toBe("maxFileSize");
    expect(attachmentUploadError(file("a", 524288000), [])).toBeNull();
    expect(attachmentUploadError(file("dup.txt"), [attachment("1", "dup.txt")])).toBe(
      "duplicateAttachmentNameError",
    );
  });

  it("builds the error message", () => {
    expect(attachmentUploadErrorMessage("server says no", t)).toBe("server says no");
    expect(attachmentUploadErrorMessage(new Error("boom"), t)).toBe("boom");
    expect(attachmentUploadErrorMessage({}, t)).toBe("unexpectedError");
    expect(attachmentUploadErrorMessage(new Error(""), t)).toBe("unexpectedError");
  });
});

describe("CipherAttachments", () => {
  function setup(
    props: Partial<Parameters<typeof CipherAttachments>[0]> = {},
    options: Parameters<typeof makeServices>[0] = {},
  ) {
    const ctx = makeServices(options);
    const handlers = {
      onSubmitStateChange: jest.fn(),
      onUploadStarted: jest.fn(),
      onUploadSuccess: jest.fn(),
      onUploadFailed: jest.fn(),
      onRemoveSuccess: jest.fn(),
      onCloseButtonPress: jest.fn(),
    };
    renderWithServices(
      <CipherAttachments cipherId={"cipher-id" as CipherId} {...handlers} {...props} />,
      ctx.services,
    );
    return { ...ctx, ...handlers };
  }

  it("fetches the cipher view by id", async () => {
    const { cipherService } = setup();
    await waitFor(() => expect(cipherService.get).toHaveBeenCalledWith("cipher-id", "user-id"));
    await screen.findAllByText("existing.txt");
  });

  it("fetches from the admin endpoint in the admin console", async () => {
    const { api } = setup({ admin: true });
    api.getCipherAdmin.mockResolvedValue({ id: "cipher-id" } as never);
    await waitFor(() => expect(api.getCipherAdmin).toHaveBeenCalledWith("cipher-id"));
  });

  it("sets test ids for automation", async () => {
    setup();
    await screen.findAllByText("existing.txt");
    expect(document.querySelector('[data-testid="file-name"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="file-size"]')?.textContent).toBe("1 KB");
  });

  it("disables the submit button until a file is chosen", async () => {
    const { onSubmitStateChange } = setup();
    await screen.findAllByText("existing.txt");
    expect(onSubmitStateChange).toHaveBeenLastCalledWith({ loading: false, disabled: true });
    selectFile(file("new.txt"));
    expect(onSubmitStateChange).toHaveBeenLastCalledWith({ loading: false, disabled: false });
  });

  it("keeps the submit (close) button enabled when the user cannot edit", async () => {
    const { onSubmitStateChange } = setup({}, { edit: false });
    await screen.findAllByText("existing.txt");
    expect(onSubmitStateChange).toHaveBeenLastCalledWith({ loading: false, disabled: false });
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  describe("submit errors", () => {
    it("shows an error if no file is selected", async () => {
      const { toast, onUploadFailed } = setup();
      await screen.findAllByText("existing.txt");
      await submit();
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "selectFile",
      });
      expect(onUploadFailed).toHaveBeenCalled();
    });

    it("shows an error if the file is larger than 500MB", async () => {
      const { toast } = setup();
      await screen.findAllByText("existing.txt");
      selectFile(file("big.bin", 524288001));
      await submit();
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "maxFileSize",
      });
    });

    it("shows an error if the name matches an existing attachment", async () => {
      const { toast, cipherService } = setup();
      await screen.findAllByText("existing.txt");
      selectFile(file("existing.txt"));
      await submit();
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "duplicateAttachmentNameError",
      });
      expect(cipherService.saveAttachmentWithServer).not.toHaveBeenCalled();
    });

    it.each([
      [new Error("Server error"), "Server error"],
      [{}, "unexpectedError"],
      ["String error", "String error"],
    ])("shows the upload error %#", async (error, message) => {
      const { toast, cipherService, log, onUploadFailed } = setup();
      cipherService.saveAttachmentWithServer.mockRejectedValue(error);
      await screen.findAllByText("existing.txt");
      selectFile(file("new.txt"));
      await submit();
      expect(log.error).toHaveBeenCalledWith(error);
      expect(toast.showToast).toHaveBeenCalledWith({ variant: "error", message });
      expect(onUploadFailed).toHaveBeenCalled();
      expect(document.querySelector('[role="progressbar"]')).toBeNull();
    });
  });

  describe("submit success", () => {
    it("uploads with admin=false outside the admin console", async () => {
      const { cipherService, domain, toast, onUploadStarted, onUploadSuccess } = setup({
        organizationId: "org-id" as OrganizationId,
      });
      cipherService.saveAttachmentWithServer.mockResolvedValue(domain);
      await screen.findAllByText("existing.txt");
      const f = file("new.txt");
      selectFile(f);
      await submit();
      expect(onUploadStarted).toHaveBeenCalled();
      expect(cipherService.saveAttachmentWithServer).toHaveBeenCalledWith(
        domain,
        f,
        "user-id",
        false,
        expect.objectContaining({ onProgress: expect.any(Function) }),
      );
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "attachmentSaved",
      });
      expect(onUploadSuccess).toHaveBeenCalled();
      expect(cipherService.decrypt).toHaveBeenCalledTimes(2);
    });

    it("uploads with admin=true through the admin API", async () => {
      const ctx = makeServices();
      ctx.api.getCipherAdmin.mockResolvedValue({ id: "cipher-id" } as never);
      ctx.cipherService.saveAttachmentWithServer.mockResolvedValue(ctx.domain);
      renderWithServices(<CipherAttachments cipherId={"cipher-id" as CipherId} admin />, [
        ...ctx.services,
      ]);
      await screen.findAllByText("existing.txt");
      selectFile(file("new.txt"));
      await submit();
      expect(ctx.cipherService.saveAttachmentWithServer.mock.calls[0][3]).toBe(true);
    });

    it("resets the file and reports progress", async () => {
      const { cipherService, domain, onSubmitStateChange } = setup();
      let progress: ((p: number) => void) | undefined;
      let finish!: () => void;
      cipherService.saveAttachmentWithServer.mockImplementation((_c, _f, _u, _a, opts) => {
        progress = (opts as { onProgress: (p: number) => void }).onProgress;
        return new Promise((resolve) => (finish = () => resolve(domain)));
      });
      await screen.findAllByText("existing.txt");
      selectFile(file("new.txt"));
      act(() => {
        fireEvent.submit(document.querySelector("#attachmentForm")!);
      });
      await waitFor(() => expect(document.querySelector('[role="progressbar"]')).not.toBeNull());
      expect(screen.queryByText("maxFileSizeSansPunctuation")).toBeNull();
      act(() => progress?.(42));
      expect(document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe(
        "42",
      );
      await act(async () => finish());
      expect(document.querySelector('[role="progressbar"]')).toBeNull();
      expect(onSubmitStateChange).toHaveBeenLastCalledWith({ loading: false, disabled: true });
    });
  });

  it("closes instead of uploading when the user cannot edit", async () => {
    const { onCloseButtonPress, onUploadStarted } = setup({}, { edit: false });
    await screen.findAllByText("existing.txt");
    await submit();
    expect(onCloseButtonPress).toHaveBeenCalled();
    expect(onUploadStarted).not.toHaveBeenCalled();
  });

  it("removes an attachment after deletion", async () => {
    const { dialogs, cipherService, onRemoveSuccess } = setup(
      {},
      {
        attachments: [attachment("a1", "one.txt"), attachment("a2", "two.txt")],
      },
    );
    dialogs.openSimpleDialog.mockResolvedValue(true);
    await screen.findAllByText("one.txt");
    fireEvent.click(buttonNamed("deleteAttachmentName:one.txt"));
    await waitFor(() => expect(screen.queryAllByText("one.txt")).toHaveLength(0));
    expect(cipherService.deleteAttachmentWithServer).toHaveBeenCalledWith(
      "cipher-id",
      "a1",
      "user-id",
      false,
    );
    expect(screen.getAllByText("two.txt").length).toBeGreaterThan(0);
    expect(onRemoveSuccess).toHaveBeenCalled();
  });

  it("offers the key fix for an attachment without a key", async () => {
    const legacy = attachment("old", "old.txt", { key: null as never });
    const { cipherService, view, toast, onUploadSuccess } = setup({}, { attachments: [legacy] });
    cipherService.upgradeOldCipherAttachments.mockResolvedValue(view);
    await screen.findAllByText("old.txt");
    expect(document.querySelector('[title="fixEncryptionTooltip"]')).not.toBeNull();
    fireEvent.click(buttonNamed("fixEncryption"));
    await waitFor(() =>
      expect(cipherService.upgradeOldCipherAttachments).toHaveBeenCalledWith(
        view,
        "user-id",
        "old",
      ),
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "attachmentUpdated",
    });
    expect(onUploadSuccess).toHaveBeenCalled();
  });

  it("shows decryption failures with a delete action and no download", async () => {
    setup({}, { attachments: [attachment("bad", "x", { hasDecryptionError: true } as never)] });
    await screen.findAllByText("errorCannotDecrypt");
    expect(document.querySelector('[aria-label="deleteAttachmentName:x"]')).not.toBeNull();
    expect(document.querySelector('[aria-label^="downloadAttachmentName"]')).toBeNull();
  });
});

describe("DeleteAttachment", () => {
  function setup(confirm: boolean) {
    const ctx = makeServices();
    ctx.dialogs.openSimpleDialog.mockResolvedValue(confirm);
    const onDeletionSuccess = jest.fn();
    renderWithServices(
      <DeleteAttachment
        cipherId="cipher-id"
        attachment={attachment("a1", "file.txt")}
        admin
        onDeletionSuccess={onDeletionSuccess}
      />,
      ctx.services,
    );
    return { ...ctx, onDeletionSuccess };
  }

  it("renders the delete button", () => {
    setup(true);
    expect(buttonNamed("deleteAttachmentName:file.txt")).toBeTruthy();
  });

  it("does not delete when the user cancels", async () => {
    const { cipherService, dialogs } = setup(false);
    fireEvent.click(buttonNamed("deleteAttachmentName:file.txt"));
    await waitFor(() => expect(dialogs.openSimpleDialog).toHaveBeenCalled());
    expect(cipherService.deleteAttachmentWithServer).not.toHaveBeenCalled();
  });

  it("deletes the attachment and shows a toast", async () => {
    const { cipherService, dialogs, toast, onDeletionSuccess } = setup(true);
    fireEvent.click(buttonNamed("deleteAttachmentName:file.txt"));
    await waitFor(() => expect(onDeletionSuccess).toHaveBeenCalled());
    expect(dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "deleteAttachment" },
      content: { key: "permanentlyDeleteAttachmentConfirmation" },
      type: "warning",
    });
    expect(cipherService.deleteAttachmentWithServer).toHaveBeenCalledWith(
      "cipher-id",
      "a1",
      "user-id",
      true,
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "deletedAttachment",
    });
  });

  it("logs a failed deletion", async () => {
    const { cipherService, log, onDeletionSuccess } = setup(true);
    cipherService.deleteAttachmentWithServer.mockRejectedValue(new Error("no"));
    fireEvent.click(buttonNamed("deleteAttachmentName:file.txt"));
    await waitFor(() => expect(log.error).toHaveBeenCalled());
    expect(onDeletionSuccess).not.toHaveBeenCalled();
  });
});

describe("AttachmentsDialog", () => {
  function setup(params: Record<string, unknown> = {}) {
    const ctx = makeServices();
    const utils = renderWithServices(<AttachmentsDialog />, ctx.services, {
      dialogData: { cipherId: "cipher-id", organizationId: "org-id", ...params },
    });
    return { ...ctx, ...utils };
  }

  it("shows Upload when the cipher can be edited and Close otherwise", async () => {
    setup({ canEditCipher: true });
    expect(await screen.findAllByText("upload")).toBeTruthy();
  });

  it("shows Close when the cipher cannot be edited", async () => {
    setup();
    expect(await screen.findAllByText("close")).toBeTruthy();
  });

  it("closes with 'uploaded' after a successful upload and locks closing meanwhile", async () => {
    const { cipherService, domain, close, setDisableClose } = setup({ canEditCipher: true });
    cipherService.saveAttachmentWithServer.mockResolvedValue(domain);
    await screen.findAllByText("existing.txt");
    selectFile(file("new.txt"));
    await submit();
    expect(setDisableClose).toHaveBeenCalledWith(true);
    expect(setDisableClose).toHaveBeenLastCalledWith(false);
    expect(close).toHaveBeenCalledWith({ action: "uploaded" });
  });

  it("closes with 'removed' after a removal", async () => {
    const { dialogs, close } = setup();
    dialogs.openSimpleDialog.mockResolvedValue(true);
    await screen.findAllByText("existing.txt");
    fireEvent.click(buttonNamed("deleteAttachmentName:existing.txt"));
    await waitFor(() => expect(close).toHaveBeenCalledWith({ action: "removed" }));
  });

  it("closes with 'closed' when the user cannot edit", async () => {
    const ctx = makeServices({ edit: false });
    const { close } = renderWithServices(<AttachmentsDialog />, ctx.services, {
      dialogData: { cipherId: "cipher-id" },
    });
    await screen.findAllByText("existing.txt");
    await submit();
    expect(close).toHaveBeenCalledWith({ action: "closed" });
  });

  it("re-enables closing after a failed upload", async () => {
    const { setDisableClose, close } = setup({ canEditCipher: true });
    await screen.findAllByText("existing.txt");
    await submit();
    expect(setDisableClose).toHaveBeenLastCalledWith(false);
    expect(close).not.toHaveBeenCalled();
  });

  it("opens with the params as data", () => {
    const dialogs = { open: jest.fn() };
    const params = { cipherId: "c" as CipherId };
    openAttachmentsDialog(dialogs, params);
    expect(dialogs.open).toHaveBeenCalledWith(AttachmentsDialog, { data: params });
  });
});
