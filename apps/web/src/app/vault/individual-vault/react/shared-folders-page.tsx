import { useMemo } from "react";

import { DialogService } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { SharedFolders, useBulkDeleteDialog } from "@bitwarden/vault-react";
import { SharedFoldersBreadcrumbs } from "@bitwarden/vault/react/shared-folders";
import { VaultOrganizationUserNotifications } from "@bitwarden/vault/react/my-folders";

import { createBulkEditCollectionAccessAdapter } from "../../../../react/admin-console/collections/use-vault-collection-dialogs";
import { WebHeader } from "../../../../react/web-header";

import { useCollectionWebDialog } from "./collection-web-dialog-adapter";

/**
 * `#/vault/:vaultId/shared-folders` (web `SharedFoldersComponent`): the shared page with the web
 * header and breadcrumbs, and the web dialogs its actions open (collection, bulk delete, bulk
 * edit access) — the three tokens the Angular page provides.
 */
export function SharedFoldersPage() {
  const { t } = useI18n();
  const dialogService = useService(DialogService);
  const collectionDialog = useCollectionWebDialog();
  const bulkDeleteDialog = useBulkDeleteDialog();
  const bulkEditAccessDialog = useMemo(
    () => createBulkEditCollectionAccessAdapter(dialogService),
    [dialogService],
  );
  return (
    <div className="tw-flex tw-flex-col tw-h-full tw-min-h-0">
      <VaultOrganizationUserNotifications className="tw-shrink-0" />
      <SharedFolders
        header={<WebHeader title={t("sharedFolders")} breadcrumbs={<SharedFoldersBreadcrumbs />} />}
        collectionDialog={collectionDialog}
        bulkDeleteDialog={bulkDeleteDialog}
        bulkEditAccessDialog={bulkEditAccessDialog}
      />
    </div>
  );
}
