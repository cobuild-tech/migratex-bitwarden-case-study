import { useMemo } from "react";
import { lastValueFrom } from "rxjs";

import { DialogService } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";
import {
  BulkEditCollectionAccessDialogRef,
  BulkEditCollectionAccessParams,
  BulkEditCollectionAccessResult,
} from "@bitwarden/vault/tokens/bulk-edit-collection-access-dialog.token";

import {
  BulkCollectionsDialog,
  BulkCollectionsDialogParams,
  BulkCollectionsDialogResult,
} from "./bulk-collections-dialog";
import {
  CollectionDialog,
  CollectionDialogParams,
  CollectionDialogResult,
} from "./collection-dialog";

/** `openCollectionDialog(dialogService, { data })`, resolved to the close result. */
export type CollectionDialogOpener = (
  params: CollectionDialogParams,
) => Promise<CollectionDialogResult | undefined>;

/** `openCollectionDialog(dialogService, config)` on the React dialog. */
export function openCollectionDialog(
  dialogService: Pick<DialogService, "open">,
  params: CollectionDialogParams,
) {
  return dialogService.open<CollectionDialogResult, CollectionDialogParams>(CollectionDialog, {
    data: params,
  });
}

/** `BulkCollectionsDialogComponent.open(dialogService, { data })` on the React dialog. */
export function openBulkCollectionsDialog(
  dialogService: Pick<DialogService, "open">,
  params: BulkCollectionsDialogParams,
) {
  return dialogService.open<BulkCollectionsDialogResult, BulkCollectionsDialogParams>(
    BulkCollectionsDialog,
    { data: params },
  );
}

/**
 * `BulkEditCollectionAccessWebDialogAdapter` (the `BULK_EDIT_COLLECTION_ACCESS_DIALOG` contract)
 * on the React dialog: any non-Saved close maps to Canceled.
 */
export function createBulkEditCollectionAccessAdapter(
  dialogService: Pick<DialogService, "open">,
): BulkEditCollectionAccessDialogRef {
  return {
    async open(params: BulkEditCollectionAccessParams) {
      const ref = openBulkCollectionsDialog(dialogService, params);
      const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
      return result === BulkCollectionsDialogResult.Saved
        ? BulkEditCollectionAccessResult.Saved
        : BulkEditCollectionAccessResult.Canceled;
    },
  };
}

/**
 * The collection-side dialog openers of the org vault (the `useMemberDialogs()` pattern):
 * collection add/edit/access (also the access-restricted "Edit" / "View access" flow, which opens
 * the same dialog) and the bulk collection access dialog.
 */
export function useVaultCollectionDialogs() {
  const dialogs = useService(DialogService);
  return useMemo(() => {
    const collection: CollectionDialogOpener = (params) =>
      lastValueFrom(openCollectionDialog(dialogs, params).closed, { defaultValue: undefined });
    return {
      collection,
      bulkEditCollectionAccess: createBulkEditCollectionAccessAdapter(dialogs),
    };
  }, [dialogs]);
}

export type VaultCollectionDialogs = ReturnType<typeof useVaultCollectionDialogs>;
