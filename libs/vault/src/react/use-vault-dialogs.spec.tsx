import { lastValueFrom, of } from "rxjs";

import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { CipherId } from "@bitwarden/common/types/guid";
import { CipherRepromptType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { DialogService, ToastService } from "@bitwarden/react-components";

import { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";
import { BulkDeleteService } from "../services/bulk-delete.service";

import { AttachmentsDialog } from "./cipher-attachments";
import {
  AddEditFolderDialog,
  AssignCollectionsDialog,
  BulkMoveDialog,
  DeleteFolderDialog,
  DeleteSharedFolderDialog,
} from "./collection-folder-dialogs";
import { CollectionAssignmentResult } from "./collection-folder-dialogs-data";
import { PasswordRepromptDialog } from "./dialogs";
import { AddItemDialog } from "./new-item-menu";
import { renderWithServices } from "./spec-kit";
import { useVaultDialogs, VaultDialogs } from "./use-vault-dialogs";
import { DecryptionFailureDialog, VaultItemDialog } from "./vault-item-dialog";
import { VaultItemDialogResult } from "./vault-item-dialog-data";

function setup({ masterPassword = true, closed = of(undefined as unknown) } = {}) {
  const open = jest.fn(() => ({ closed }));
  const openDrawer = jest.fn(async () => ({ closed }));
  let dialogs!: VaultDialogs;
  const renderShareButton = jest.fn();
  function Probe() {
    dialogs = useVaultDialogs({ renderShareButton });
    return null;
  }
  renderWithServices(<Probe />, [
    [DialogService, { open, openDrawer, openSimpleDialog: jest.fn() }],
    [ToastService, { showToast: jest.fn() }],
    [BulkDeleteService, {}],
    [ConfigService, { getFeatureFlag$: () => of(false) }],
    [UserVerificationService, { hasMasterPassword: async () => masterPassword }],
  ]);
  return { dialogs, open, openDrawer, renderShareButton };
}

const lastOpen = (open: jest.Mock) => open.mock.calls[open.mock.calls.length - 1];

describe("useVaultDialogs", () => {
  it("opens the item dialog and drawer with the params and the host", async () => {
    const { dialogs, open, openDrawer, renderShareButton } = setup({
      closed: of(VaultItemDialogResult.Saved),
    });
    const params = { mode: "view" as const, formConfig: {} as CipherFormConfig };

    const ref = dialogs.item.open(params);
    expect(open).toHaveBeenCalledWith(VaultItemDialog, {
      data: expect.objectContaining({
        ...params,
        host: expect.objectContaining({ renderShareButton }),
        session: { modified: false, premiumConfirmed: false },
      }),
    });
    await expect(lastValueFrom(ref.closed)).resolves.toBe(VaultItemDialogResult.Saved);

    await dialogs.item.openDrawer({ ...params, isAdminConsoleAction: true });
    expect(lastOpen(openDrawer)[1].data.isAdminConsoleAction).toBe(true);
  });

  it("maps a non-Saved assign close to Canceled (web adapter)", async () => {
    const { dialogs, open } = setup({ closed: of(undefined) });
    await expect(dialogs.assignCollections.open({} as never)).resolves.toBe(
      CollectionAssignmentResult.Canceled,
    );
    expect(lastOpen(open)[0]).toBe(AssignCollectionsDialog);
  });

  it("opens each static dialog with the Angular open() data", () => {
    const { dialogs, open } = setup();
    const cases: Array<[() => unknown, unknown, unknown]> = [
      [() => dialogs.bulkMove({ data: { cipherIds: [] } }), BulkMoveDialog, { cipherIds: [] }],
      [
        () => dialogs.addEditFolder({ hideDelete: true }),
        AddEditFolderDialog,
        { hideDelete: true },
      ],
      [() => dialogs.deleteFolder({ count: 2 }), DeleteFolderDialog, { count: 2 }],
      [
        () => dialogs.deleteSharedFolder("Shared"),
        DeleteSharedFolderDialog,
        { folderName: "Shared" },
      ],
      [
        () => dialogs.decryptionFailure({ cipherIds: ["c" as CipherId] }),
        DecryptionFailureDialog,
        { cipherIds: ["c"] },
      ],
      [
        () => dialogs.attachments.open({ cipherId: "c" as CipherId }),
        AttachmentsDialog,
        { cipherId: "c" },
      ],
      [() => dialogs.addItem({} as never), AddItemDialog, {}],
    ];
    for (const [run, component, data] of cases) {
      run();
      expect(lastOpen(open)[0]).toBe(component);
      expect(lastOpen(open)[1].data).toEqual(data);
    }
  });

  it("reprompts through the React dialog only when the user has a master password", async () => {
    const withPassword = setup({ closed: of(true) });
    const cipher = { reprompt: CipherRepromptType.Password } as CipherView;
    await expect(withPassword.dialogs.reprompt.passwordRepromptCheck(cipher)).resolves.toBe(true);
    expect(lastOpen(withPassword.open)[0]).toBe(PasswordRepromptDialog);

    const without = setup({ masterPassword: false });
    await expect(without.dialogs.reprompt.showPasswordPrompt()).resolves.toBe(true);
    expect(without.open).not.toHaveBeenCalled();
  });
});
