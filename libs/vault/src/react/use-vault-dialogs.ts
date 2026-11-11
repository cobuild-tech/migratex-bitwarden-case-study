import { useMemo } from "react";

import { DialogConfig, DialogService } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";

import { useAttachmentsDialog } from "./cipher-attachments";
import {
  AddEditFolderDialogData,
  openAddEditFolderDialog,
  openBulkMoveDialog,
  openDeleteFolderDialog,
  openDeleteSharedFolderDialog,
  useAssignCollectionsDialog,
  useBulkDeleteDialog,
} from "./collection-folder-dialogs";
import { BulkMoveDialogParams, DeleteFolderDialogParams } from "./collection-folder-dialogs-data";
import { usePasswordReprompt } from "./dialogs";
import { openAddItemDialog } from "./new-item-menu";
import { AddItemDialogData } from "./new-item-menu-data";
import {
  DecryptionFailureDialogParams,
  openDecryptionFailureDialog,
  useVaultItemDialog,
  VaultItemDialogHostOptions,
} from "./vault-item-dialog";

/**
 * Every vault dialog opener in one place, with the Angular openers' params and results:
 *
 * - `item`: `VaultItemDialogComponent.open` / `openDrawer`
 * - `assignCollections`: `AssignCollectionsWebDialogAdapter.open`
 * - `bulkDelete`: `BulkDeleteDialogWebAdapter.open`
 * - `bulkMove`, `addEditFolder`, `deleteFolder`, `deleteSharedFolder`, `addItem`,
 *   `decryptionFailure`: the components' static `open(dialogService, …)`
 * - `attachments`: `AttachmentsV2Component.open`
 * - `reprompt`: the `PasswordRepromptService` contract on the React dialog
 *
 * `host` carries the client hooks the item dialog gets through DI (share button, generator).
 */
export function useVaultDialogs(host: VaultItemDialogHostOptions = {}) {
  const dialogs = useService(DialogService);
  const item = useVaultItemDialog(host);
  const assignCollections = useAssignCollectionsDialog();
  const bulkDelete = useBulkDeleteDialog();
  const attachments = useAttachmentsDialog();
  const reprompt = usePasswordReprompt();

  return useMemo(
    () => ({
      item,
      assignCollections,
      bulkDelete,
      attachments,
      reprompt,
      bulkMove: (config: DialogConfig<BulkMoveDialogParams>) => openBulkMoveDialog(dialogs, config),
      addEditFolder: (data?: AddEditFolderDialogData) => openAddEditFolderDialog(dialogs, data),
      deleteFolder: (params: DeleteFolderDialogParams) => openDeleteFolderDialog(dialogs, params),
      deleteSharedFolder: (folderName: string) => openDeleteSharedFolderDialog(dialogs, folderName),
      addItem: (data: AddItemDialogData) => openAddItemDialog(dialogs, data),
      decryptionFailure: (params: DecryptionFailureDialogParams) =>
        openDecryptionFailureDialog(dialogs, params),
    }),
    [dialogs, item, assignCollections, bulkDelete, attachments, reprompt],
  );
}

export type VaultDialogs = ReturnType<typeof useVaultDialogs>;
