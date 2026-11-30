import { BitwardenIcon } from "@bitwarden/components/shared/icon";

import { vfo1IconClass } from "./collection-folder-dialogs-data";

/** When the total number of available actions exceeds this, split into primary + overflow. */
export const PRIMARY_ACTION_THRESHOLD = 3;
/** Number of actions shown as primary buttons before the rest move to the overflow menu. */
export const PRIMARY_ACTION_COUNT = 2;

/** The bulk operations `VaultBatchBarService` runs; each action's id. */
export type VaultBatchOperation =
  | "addToFolder"
  | "assignToCollections"
  | "editAccess"
  | "archive"
  | "unarchive"
  | "restore"
  | "delete";

/** What the selection may do: the service's `can*` signals and `inTrash`. */
export type VaultBatchPermissions = {
  canAddToFolder: boolean;
  canAssignToCollections: boolean;
  canEditCollectionAccess: boolean;
  canArchive: boolean;
  canUnarchive: boolean;
  canRestore: boolean;
  canDelete: boolean;
  inTrash: boolean;
};

export type VaultBatchActionDescriptor = {
  id: VaultBatchOperation;
  icon: BitwardenIcon;
  label: string;
};

/** `VaultBatchActionComponent.visibleActions`: the permitted actions, in the component's order. */
export function vaultBatchActions(
  permissions: VaultBatchPermissions,
  t: (key: string) => string,
  vfo1: boolean,
): VaultBatchActionDescriptor[] {
  const actions: VaultBatchActionDescriptor[] = [];
  if (permissions.canAddToFolder) {
    actions.push({ id: "addToFolder", icon: "bwi-folder", label: t("addToFolder") });
  }
  if (permissions.canAssignToCollections) {
    actions.push({
      id: "assignToCollections",
      icon: vfo1IconClass("bwi-collection", vfo1) as BitwardenIcon,
      label: vfo1 ? t("addToSharedFolder") : t("assignToCollections"),
    });
  }
  if (permissions.canEditCollectionAccess) {
    actions.push({ id: "editAccess", icon: "bwi-users", label: t("editAccess") });
  }
  if (permissions.canArchive) {
    actions.push({ id: "archive", icon: "bwi-archive", label: t("archiveVerb") });
  }
  if (permissions.canUnarchive) {
    actions.push({ id: "unarchive", icon: "bwi-unarchive", label: t("unArchive") });
  }
  if (permissions.canRestore) {
    actions.push({ id: "restore", icon: "bwi-undo", label: t("restore") });
  }
  if (permissions.canDelete) {
    actions.push({
      id: "delete",
      icon: "bwi-trash",
      label: t(permissions.inTrash ? "permanentlyDelete" : "delete"),
    });
  }
  return actions;
}

/**
 * `primaryActions` / `overflowActions`: past {@link PRIMARY_ACTION_THRESHOLD} actions, the first
 * {@link PRIMARY_ACTION_COUNT} stay buttons and the rest move to the overflow menu.
 */
export function splitBatchActions<T>(all: readonly T[]): { primary: T[]; overflow: T[] } {
  return all.length > PRIMARY_ACTION_THRESHOLD
    ? { primary: all.slice(0, PRIMARY_ACTION_COUNT), overflow: all.slice(PRIMARY_ACTION_COUNT) }
    : { primary: [...all], overflow: [] };
}
