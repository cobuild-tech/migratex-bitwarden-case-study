import { useMemo } from "react";
import { firstValueFrom, lastValueFrom } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { DialogService } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";
import { CollectionDialogOpenParams } from "@bitwarden/vault/tokens/collection-dialog.token";
import {
  CollectionDialogOutcome,
  CollectionDialogRef,
  CollectionDialogTab,
} from "@bitwarden/vault/tokens/collection-dialog.token";

import {
  CollectionDialogAction,
  CollectionDialogTabType,
} from "../../../../react/admin-console/collections/collection-dialog";
import { openCollectionDialog } from "../../../../react/admin-console/collections/use-vault-collection-dialogs";

const TABS: Readonly<Record<CollectionDialogTab, CollectionDialogTabType>> = Object.freeze({
  [CollectionDialogTab.Info]: CollectionDialogTabType.Info,
  [CollectionDialogTab.Access]: CollectionDialogTabType.Access,
});

type CollectionWebDialogDeps = {
  dialogService: Pick<DialogService, "open">;
  accountService: Pick<AccountService, "activeAccount$">;
  collectionService: Pick<CollectionService, "delete">;
};

/**
 * `CollectionWebDialogAdapter` (the `COLLECTION_DIALOG` contract) on the u24 React collection
 * dialog. A save needs no write-back (`CollectionAdminService` already reconciled the collections);
 * a delete is removed from `CollectionService` here.
 */
export function createCollectionWebDialogAdapter(
  deps: CollectionWebDialogDeps,
): CollectionDialogRef {
  return {
    async open(params: CollectionDialogOpenParams) {
      const ref = openCollectionDialog(deps.dialogService, {
        organizationId: params.organizationId,
        collectionId: params.collectionId,
        initialTab: params.initialTab == null ? undefined : TABS[params.initialTab],
        limitNestedCollections: true,
      });
      const result = await lastValueFrom(ref.closed, { defaultValue: undefined });

      if (result?.action === CollectionDialogAction.Saved) {
        return CollectionDialogOutcome.Saved;
      }
      if (result?.action === CollectionDialogAction.Deleted && result.collection != null) {
        const userId = await firstValueFrom(deps.accountService.activeAccount$.pipe(getUserId));
        await deps.collectionService.delete([result.collection.id as CollectionView["id"]], userId);
        return CollectionDialogOutcome.Deleted;
      }
      return CollectionDialogOutcome.Canceled;
    },
  };
}

export function useCollectionWebDialog(): CollectionDialogRef {
  const dialogService = useService(DialogService);
  const accountService = useService(AccountService);
  const collectionService = useService(CollectionService);
  return useMemo(
    () => createCollectionWebDialogAdapter({ dialogService, accountService, collectionService }),
    [dialogService, accountService, collectionService],
  );
}
