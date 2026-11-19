import { BulkAction, BulkActionsBar, LayoutFooterPortal } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { VaultBatchBarService } from "../services/vault-batch-bar.service";

import { useVfo1Enabled } from "./cipher-view-sections";
import { useSignalValue } from "./use-signal-value";
import { splitBatchActions, VaultBatchOperation, vaultBatchActions } from "./vault-batch-bar-data";

export type VaultBatchBarProps = {
  /**
   * Render into the React `Layout`'s pinned footer (`LayoutFooterPortal`), the way the Angular bar
   * attaches a portal to `LayoutFooterService` so `position: fixed` escapes the scrolling `<main>`.
   * Leave off while the page sits in the Angular layout (until u31); the bar then renders in place.
   */
  inLayoutFooter?: boolean;
};

/**
 * React port of `VaultBatchActionComponent` (`bit-vault-batch-action`): the bulk actions bar over
 * the page's `VaultBatchBarService` selection. The service stays Angular; its signals are read
 * through {@link useSignalValue}.
 */
export function VaultBatchBar({ inLayoutFooter = false }: VaultBatchBarProps) {
  const { t } = useI18n();
  const service = useService(VaultBatchBarService);
  const vfo1 = useVfo1Enabled();

  const selectedCount = useSignalValue(service.selectedCount);
  const permissions = {
    canAddToFolder: useSignalValue(service.canAddToFolder),
    canAssignToCollections: useSignalValue(service.canAssignToCollections),
    canEditCollectionAccess: useSignalValue(service.canEditCollectionAccess),
    canArchive: useSignalValue(service.canArchive),
    canUnarchive: useSignalValue(service.canUnarchive),
    canRestore: useSignalValue(service.canRestore) ?? false,
    canDelete: useSignalValue(service.canDelete) ?? false,
    inTrash: useSignalValue(service.inTrash),
  };

  const run: Record<VaultBatchOperation, () => void> = {
    addToFolder: () => void service.bulkMoveToFolder(),
    assignToCollections: () => void service.bulkAssignToCollections(),
    editAccess: () => void service.bulkEditCollectionAccess(),
    archive: () => void service.bulkArchive(),
    unarchive: () => void service.bulkUnarchive(),
    restore: () => void service.bulkRestore(),
    delete: () => void service.bulkDelete(),
  };
  const toBulkAction = (descriptor: ReturnType<typeof vaultBatchActions>[number]): BulkAction => ({
    ...descriptor,
    action: run[descriptor.id],
  });

  const { primary, overflow } = splitBatchActions(vaultBatchActions(permissions, t, vfo1));
  const bar = (
    <BulkActionsBar
      selectedCount={selectedCount}
      onClear={() => service.clearSelection()}
      actions={primary.map(toBulkAction)}
      additionalActions={overflow.map(toBulkAction)}
    />
  );
  return inLayoutFooter ? <LayoutFooterPortal>{bar}</LayoutFooterPortal> : bar;
}
