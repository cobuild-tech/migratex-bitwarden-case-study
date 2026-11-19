import { BitSvg, NoFolders, NoResults, SearchFolder, VaultIcon } from "@bitwarden/assets/svg";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { getNestedCollectionTree } from "@bitwarden/common/admin-console/utils/collection-utils";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { ServiceUtils } from "@bitwarden/common/vault/service-utils";

import {
  SHARED_FOLDER_PERMISSIONS,
  SharedFolderPermission,
  isSharedFolderPermission,
  sharedFolderPermissionOrder,
} from "../components/shared-folders/shared-folder-permission";
import { SharedFolderRow } from "../components/shared-folders/shared-folder-rows";
import {
  parseVaultScope,
  scopedSharedFolderId,
  VaultScope,
  vaultScopeCommands,
  VaultScopeType,
} from "../models/vault-scope";
import { sharedFolderName } from "../utils/shared-folder-name";

// ---------------------------------------------------------------------------------------------
// Shared folders page (`vault-shared-folders`)
// ---------------------------------------------------------------------------------------------

/** `queryParam="sharedFolders"`: the table's URL namespace. */
export const SHARED_FOLDERS_QUERY_PARAM = "sharedFolders";

/** `SHARED_FOLDERS_COLUMNS`, in display order. */
export const SHARED_FOLDERS_COLUMN_KEYS = Object.freeze([
  "name",
  "permissions",
  "items",
  "options",
] as const);

/** `SharedFoldersTableFilters`. */
export type SharedFoldersFilterValues = {
  search?: string;
  permissions?: SharedFolderPermission[];
  pinned?: boolean;
};

/**
 * `injectVaultOrganizationId`: the organization the `:vaultId` segment names, or `undefined` for a
 * segment that names no organization vault.
 */
export function vaultOrganizationId(
  vaultId: string | null | undefined,
): OrganizationId | undefined {
  const scope = parseVaultScope(vaultId);
  return scope?.type === VaultScopeType.Organization ? scope.organizationId : undefined;
}

/**
 * URL-restored values arrive as strings: a lone permission as a scalar, the toggle as `"true"`.
 * Unknown permissions are dropped.
 */
export function normalizeSharedFoldersFilterValues(
  values: Record<string, unknown>,
): SharedFoldersFilterValues {
  const next: SharedFoldersFilterValues = {};
  if ("search" in values) {
    next.search = values.search == null ? undefined : String(values.search);
  }
  if ("permissions" in values) {
    const raw = values.permissions;
    const list = raw == null ? [] : Array.isArray(raw) ? raw : [raw];
    next.permissions = list.filter(isSharedFolderPermission);
  }
  if ("pinned" in values) {
    next.pinned = values.pinned === true || values.pinned === "true" || undefined;
  }
  return next;
}

/** `matchesSearch`: a case-insensitive substring of the name; blank matches everything. */
export function matchesSharedFolderSearch(row: SharedFolderRow, search: string | undefined) {
  const term = search?.trim().toLowerCase();
  return !term || row.name.toLowerCase().includes(term);
}

/** The table filter: search, any chosen permission, and (while on) pinned only. */
export function matchesSharedFolderFilters(
  row: SharedFolderRow,
  values: SharedFoldersFilterValues,
  pinnedIds: ReadonlySet<string>,
): boolean {
  return (
    matchesSharedFolderSearch(row, values.search) &&
    (!values.permissions?.length || values.permissions.includes(row.permissions)) &&
    (!values.pinned || pinnedIds.has(row.id))
  );
}

/** The permissions the chip offers: those the rows carry, in display order. */
export function sharedFolderPermissionOptions(
  rows: readonly SharedFolderRow[],
): SharedFolderPermission[] {
  const present = new Set(rows.map((row) => row.permissions));
  return SHARED_FOLDER_PERMISSIONS.filter((permission) => present.has(permission));
}

/** `sortByPermission`: by display order, not by the raw (untranslated) value. */
export function compareSharedFolderPermissions(a: SharedFolderRow, b: SharedFolderRow): number {
  return sharedFolderPermissionOrder(a.permissions) - sharedFolderPermissionOrder(b.permissions);
}

/** Whether any chip (not the search) is active — the empty state's Clear all. */
export function hasActiveSharedFolderChips(values: SharedFoldersFilterValues): boolean {
  return (values.permissions?.length ?? 0) > 0 || values.pinned === true;
}

export type SharedFoldersEmptyState = {
  titleKey: string;
  descriptionKey: string;
  icon: BitSvg;
};

/** "Filtered down to nothing" vs. "no shared folders yet". */
export function sharedFoldersEmptyState(hasRows: boolean): SharedFoldersEmptyState {
  return hasRows
    ? { titleKey: "noMatchingItems", descriptionKey: "clearFiltersOrTryAnother", icon: NoResults }
    : {
        titleKey: "noSharedFoldersAdded",
        descriptionKey: "noSharedFoldersAddedDescription",
        icon: NoFolders,
      };
}

export type SharedFoldersBulkState = {
  showEditAccess: boolean;
  showDelete: boolean;
  /** Row checkboxes only while some bulk action applies. */
  selectionOn: boolean;
  editAccessDisabled: boolean;
  deleteDisabled: boolean;
};

/** The bulk bar: each action only if the client has its dialog and some row allows it. */
export function sharedFoldersBulkState(input: {
  rows: readonly SharedFolderRow[];
  selected: readonly SharedFolderRow[];
  hasBulkEditAccessDialog: boolean;
  hasBulkDeleteDialog: boolean;
}): SharedFoldersBulkState {
  const showEditAccess = input.hasBulkEditAccessDialog && input.rows.some((row) => row.canEdit);
  const showDelete = input.hasBulkDeleteDialog && input.rows.some((row) => row.canDelete);
  return {
    showEditAccess,
    showDelete,
    selectionOn: showEditAccess || showDelete,
    editAccessDisabled: input.selected.some((row) => !row.canEdit),
    deleteDisabled: input.selected.some((row) => !row.canDelete),
  };
}

/** The Name link: this organization's vault, drilled into the folder. */
export function sharedFolderRowCommands(row: SharedFolderRow): string[] {
  return vaultScopeCommands({
    type: VaultScopeType.Organization,
    organizationId: row.organizationId,
    collectionId: row.id,
  });
}

/**
 * `reconcileSelection`: the rows to re-select after the data re-emitted, by id, or `null` when the
 * selection already points at these exact objects (nothing to do).
 */
export function reconciledSelection<R extends { id: string }>(
  selected: readonly R[],
  rows: readonly R[],
): R[] | null {
  if (selected.length === 0) {
    return null;
  }
  const ids = new Set(selected.map((row) => row.id));
  const current = rows.filter((row) => ids.has(row.id));
  if (current.length === selected.length && current.every((row) => selected.includes(row))) {
    return null;
  }
  return current;
}

// ---------------------------------------------------------------------------------------------
// Shared folder card grid (`vault-shared-folder-card-grid`)
// ---------------------------------------------------------------------------------------------

export const CARD_GRID_MAX_COLUMNS = 3;
export const CARD_GRID_VISIBLE_ROWS = 3;
export const CARD_GRID_MIN_CARD_WIDTH = 240;
export const CARD_GRID_GAP = 12;
export const CARD_GRID_TEMPLATE_COLUMNS =
  "repeat(auto-fill, minmax(min(100%, max(240px, (100% - 1.5rem) / 3)), 1fr))";

/** Sentinel for the count, so the translated sentence can be split around it. */
export const CARD_GRID_COUNT_TOKEN = "￼";

/** How many columns `auto-fill` resolves to at `width` px (widest until measured). */
export function cardGridColumns(width: number): number {
  if (width === 0) {
    return CARD_GRID_MAX_COLUMNS;
  }
  const fit = Math.floor((width + CARD_GRID_GAP) / (CARD_GRID_MIN_CARD_WIDTH + CARD_GRID_GAP));
  return Math.min(Math.max(fit, 1), CARD_GRID_MAX_COLUMNS);
}

export type SharedFolderCard = {
  id: string;
  name: string;
  commands: string[];
  nestedSharedFolders: number;
};

export type SharedFolderCardGridModel = {
  /** The folder in view's own name, titling the grid. Empty when there is none. */
  parentName: string;
  cards: SharedFolderCard[];
};

/**
 * The direct children of the shared folder the scope drilled into, as cards. Nothing for a scope
 * naming no folder, or a folder the collections don't hold.
 */
export function sharedFolderCardGrid(
  collections: CollectionView[],
  scope: VaultScope,
): SharedFolderCardGridModel {
  const collectionId = scopedSharedFolderId(scope);
  if (collectionId == null) {
    return { parentName: "", cards: [] };
  }
  const tree = getNestedCollectionTree(collections);
  // Predates strict null checks: a miss comes back as `null`.
  const node = ServiceUtils.getTreeNodeObjectFromList(tree, collectionId) ?? undefined;
  if (node == null) {
    return { parentName: "", cards: [] };
  }
  return {
    parentName: node.node ? sharedFolderName(node.node) : "",
    cards: (node.children ?? []).map(({ node: child, children }) => ({
      id: child.id,
      name: sharedFolderName(child),
      commands: vaultScopeCommands(
        scope.type === VaultScopeType.Organization ? { ...scope, collectionId: child.id } : scope,
      ),
      nestedSharedFolders: children.length,
    })),
  };
}

/** `countSegments`: the translated count sentence split around the number. */
export function cardGridCountSegments(
  count: number,
  t: (key: string, ...args: Array<string | number | undefined>) => string,
): { before: string; count: number; after: string } {
  const sentence = t(
    count === 1 ? "sharedFolderSingular" : "sharedFolderCount",
    CARD_GRID_COUNT_TOKEN,
  );
  const [before, after = ""] = sentence.split(CARD_GRID_COUNT_TOKEN);
  return { before, count, after };
}

/** The `nestedSharedFolderSingular` / `nestedSharedFolderCount` subtitle, or `undefined`. */
export function nestedSharedFolderLabel(
  count: number,
  t: (key: string, ...args: Array<string | number | undefined>) => string,
): string | undefined {
  if (count <= 0) {
    return undefined;
  }
  return count === 1 ? t("nestedSharedFolderSingular") : t("nestedSharedFolderCount", count);
}

// ---------------------------------------------------------------------------------------------
// My folders (`vault-my-folders`, `vault-empty-folders`)
// ---------------------------------------------------------------------------------------------

export const EMPTY_FOLDERS_STATE = Object.freeze({
  noSearchMatches: "noSearchMatches",
  emptyFolders: "emptyFolders",
} as const);
export type EmptyFoldersState = (typeof EMPTY_FOLDERS_STATE)[keyof typeof EMPTY_FOLDERS_STATE];

/** `emptyFoldersState`. */
export function emptyFoldersState(
  hasItems: boolean,
  search: string | undefined,
): EmptyFoldersState | null {
  if (hasItems && search) {
    return EMPTY_FOLDERS_STATE.noSearchMatches;
  }
  if (!hasItems) {
    return EMPTY_FOLDERS_STATE.emptyFolders;
  }
  return null;
}

export type EmptyFoldersProperties = {
  key: EmptyFoldersState;
  icon: BitSvg;
  title: string;
  description?: string;
};

/** `emptyStateProperties`. */
export function emptyFoldersProperties(
  state: EmptyFoldersState | null,
  search: string | undefined,
  t: (key: string, ...args: Array<string | number | undefined>) => string,
): EmptyFoldersProperties | null {
  switch (state) {
    case EMPTY_FOLDERS_STATE.noSearchMatches:
      return {
        key: state,
        icon: SearchFolder,
        title: t("noItemsMatchSearchTerm", search),
      };
    case EMPTY_FOLDERS_STATE.emptyFolders:
      return {
        key: state,
        icon: VaultIcon,
        title: t("youHaveNoFoldersV2"),
        description: t("emptyFoldersDescriptionV2"),
      };
    default:
      return null;
  }
}

/** The My folders search: case-insensitive substring of the raw name (no trim, as Angular). */
export function matchesFolderSearch(row: { name: string }, search: string | undefined): boolean {
  return !search || row.name.toLowerCase().includes(search.toLowerCase());
}
