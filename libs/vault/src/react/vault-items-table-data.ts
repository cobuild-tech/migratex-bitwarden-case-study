import type { ComponentProps } from "react";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { getNestedCollectionTree } from "@bitwarden/common/admin-console/utils/collection-utils";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { CipherType } from "@bitwarden/common/vault/enums";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { DIALOG_CIPHER_MENU_ITEMS } from "@bitwarden/common/vault/types/cipher-menu-items";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { getNestedFolderTree } from "@bitwarden/common/vault/utils/folder-utils";
import type {
  ChipGroupItem,
  FilterOptionNode,
  Icon,
  IconTileOptions,
} from "@bitwarden/react-components";

type BitwardenIcon = ComponentProps<typeof Icon>["name"];

import {
  VAULT_FILTER_KEYS,
  type VaultItemsTableFilters,
} from "../components/vault-items-table/vault-items-table-filter-keys";
import { orgIconTile, personalIconTile } from "../models/vault-icon-tile";
import { VaultScope, VaultScopeType } from "../models/vault-scope";
import { sharedFolderName } from "../utils/shared-folder-name";
import {
  idString,
  matchesFavorite,
  matchesFolder,
  matchesMyItems,
  matchesSharedFolder,
  matchesType,
  matchesVault,
  MY_VAULT,
  NO_FOLDER,
} from "../utils/vault-filter-predicates";

export { VAULT_FILTER_KEYS, type VaultItemsTableFilters, MY_VAULT, NO_FOLDER };

/** The `queryParam` namespace shared by every filter chip in the vault table. */
export const VAULT_FILTER_NAMESPACE = "vault";

/** Upper bound on selected rows, matching the legacy `vault-items.component` cap. */
export const MAX_SELECTION_COUNT = 500;

/** Every column the table declares, in display order. */
export const VAULT_COLUMNS = Object.freeze([
  "name",
  "vault",
  "sharedFolders",
  "myFolders",
  "actions",
] as const);

export type VaultItemsTableColumn = (typeof VAULT_COLUMNS)[number];

/** The `filterValues` key reserved for the toolbar search. */
export const SEARCH_FILTER_KEY = "search";

/** Every cipher type the Type chip offers by default, in new item dialog order. */
export const ALL_CIPHER_TYPES: CipherType[] = DIALOG_CIPHER_MENU_ITEMS.map((item) => item.type);

const CIPHER_TYPE_LABELS = new Map<CipherType, string>(
  DIALOG_CIPHER_MENU_ITEMS.map((item) => [item.type, item.labelKey]),
);

/** The i18n key for a cipher type's Type chip option. */
export const cipherTypeLabel = (type: CipherType): string => CIPHER_TYPE_LABELS.get(type) ?? "";

/** Stable empty list for a row with no memberships. */
export const EMPTY_CHIPS: ChipGroupItem[] = [];

export function chipItem(id: string, label: string, startIcon: BitwardenIcon): ChipGroupItem {
  return { id, label, variant: "subtle", startIcon };
}

/** Indexes named entities by id, widened to plain strings, skipping any that lack one. */
export function nameMap(items: readonly { id?: unknown; name: string }[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of items) {
    const id = idString(item.id);
    if (id) {
      map.set(id, item.name);
    }
  }
  return map;
}

/** Each collection's own name, without its parent path. */
export function collectionNameMap(collections: readonly CollectionView[]): Map<string, string> {
  return nameMap(
    collections.map((collection) => ({ id: collection.id, name: sharedFolderName(collection) })),
  );
}

/** Tile per organization id, shared by the Vault column and the Vault filter options. */
export function organizationTileMap(
  organizations: readonly Organization[],
): Map<string, IconTileOptions> {
  const tiles = new Map<string, IconTileOptions>();
  for (const organization of organizations) {
    const id = idString(organization.id);
    if (id) {
      tiles.set(id, orgIconTile(organization.productTierType) as IconTileOptions);
    }
  }
  return tiles;
}

/** The owning vault's display name: the organization's name, or "My vault". */
export function vaultName(
  cipher: CipherViewLike,
  organizationNames: ReadonlyMap<string, string>,
  t: (key: string) => string,
): string {
  const organizationId = idString(cipher.organizationId);
  if (!organizationId) {
    return t("myVault");
  }
  return organizationNames.get(organizationId) ?? t("organization");
}

/** The owning vault's icon tile; an unknown organization falls back to the business tile. */
export function vaultIconTile(
  cipher: CipherViewLike,
  organizationTiles: ReadonlyMap<string, IconTileOptions>,
  avatarColor: string | undefined,
): IconTileOptions {
  const organizationId = idString(cipher.organizationId);
  if (!organizationId) {
    return personalIconTile(avatarColor ?? "brand") as IconTileOptions;
  }
  return (
    organizationTiles.get(organizationId) ??
    (orgIconTile(ProductTierType.Enterprise) as IconTileOptions)
  );
}

/** The collections this cipher belongs to, as chips ordered by name; unknown ids are dropped. */
export function sharedFolderChips(
  cipher: CipherViewLike,
  collectionNames: ReadonlyMap<string, string>,
): ChipGroupItem[] {
  const chips = (cipher.collectionIds ?? [])
    .flatMap((collectionId) => {
      const id = idString(collectionId);
      const label = id ? collectionNames.get(id) : undefined;
      return id && label ? [chipItem(id, label, "bwi-shared-folder")] : [];
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  return chips.length ? chips : EMPTY_CHIPS;
}

/** This cipher's folder as a single-entry chip list. */
export function folderChips(
  cipher: CipherViewLike,
  folderNames: ReadonlyMap<string, string>,
): ChipGroupItem[] {
  const id = idString(cipher.folderId);
  const label = id ? folderNames.get(id) : undefined;
  return id && label ? [chipItem(id, label, "bwi-folder")] : EMPTY_CHIPS;
}

/**
 * Orders by first name, sorting rows with no memberships after named ones. Equal first names
 * return `0` so the name order underneath decides.
 */
export function compareChips(a: readonly ChipGroupItem[], b: readonly ChipGroupItem[]): number {
  const first = a.at(0)?.label;
  const second = b.at(0)?.label;
  if (!first && !second) {
    return 0;
  }
  if (!first) {
    return 1;
  }
  if (!second) {
    return -1;
  }
  return first.localeCompare(second);
}

/** The rows ordered by name — the table's implicit secondary sort. */
export function sortByName<C extends CipherViewLike>(ciphers: readonly C[]): C[] {
  return [...ciphers].sort((a, b) => a.name.localeCompare(b.name));
}

/** The Type chip's options: `cipherTypes` narrowed to the types present, in `cipherTypes` order. */
export function availableCipherTypes(
  ciphers: readonly CipherViewLike[],
  cipherTypes: readonly CipherType[],
): CipherType[] {
  const present = new Set(ciphers.map((cipher) => CipherViewLikeUtils.getType(cipher)));
  return cipherTypes.filter((type) => present.has(type));
}

export type VaultChipInputs = {
  ciphers: readonly CipherViewLike[];
  organizations: readonly Organization[];
  collections: readonly CollectionView[];
  folders: readonly FolderView[];
  scope?: VaultScope;
  scopedOrganizationId?: string;
  orgRequiresDataOwnership: boolean;
  myVaultItemCount: number;
  defaultCollectionId?: string;
};

/** Which chips and columns show, and which chips are disabled. Mirrors the component's computeds. */
export function vaultChipState(input: VaultChipInputs) {
  const { ciphers, organizations, collections, folders, scope } = input;
  const hasPersonalCiphers = ciphers.some((cipher) => !idString(cipher.organizationId));
  const canHaveEmptyPersonalVault =
    !ciphers.filter((cipher) => !cipher.organizationId).length &&
    !input.scopedOrganizationId &&
    !input.orgRequiresDataOwnership;
  const myVaultInRows = hasPersonalCiphers || canHaveEmptyPersonalVault;
  const myVaultOutsideScope =
    scope?.type === VaultScopeType.Organization &&
    input.orgRequiresDataOwnership &&
    input.myVaultItemCount > 0;
  const showMyVaultOption = myVaultInRows || myVaultOutsideScope;
  const sortedOrganizations = organizations
    .filter((organization) => organization.enabled)
    .sort((a, b) => a.name.localeCompare(b.name));
  const spans = (orgs: readonly Organization[], includesMyVault: boolean) =>
    orgs.length > 1 || (includesMyVault && orgs.length === 1);

  return {
    myVaultOutsideScope,
    showMyVaultOption,
    /** Overrides the My vault option's row count, which can't see items outside the rows. */
    myVaultOptionCount: myVaultOutsideScope ? input.myVaultItemCount : undefined,
    sortedOrganizations,
    showVaults: spans(sortedOrganizations, showMyVaultOption),
    showVaultColumn: spans(organizations, myVaultInRows),
    showSharedFolders: organizations.length > 0,
    showMyItems:
      scope?.type === VaultScopeType.Organization &&
      scope.collectionId == null &&
      input.defaultCollectionId != null,
    noFavorites: !ciphers.some((cipher) => cipher.favorite),
    noFolders: folders.length === 0,
    noMyItems: !ciphers.some((cipher) => matchesMyItems(cipher, true, input.defaultCollectionId)),
    noSharedFolderOptions:
      ciphers.every((cipher) => cipher.organizationId == null) || !collections.length,
    /** Matches the filter menu's own search threshold (10, exclusive). */
    groupSharedFolders: collections.length > 10,
  };
}

/** Columns to render: Vault and Shared folders drop out when they'd say nothing. */
export function visibleColumns(
  displayed: readonly VaultItemsTableColumn[],
  showVaultColumn: boolean,
  showSharedFolders: boolean,
): VaultItemsTableColumn[] {
  return displayed.filter(
    (column) =>
      (column !== "vault" || showVaultColumn) && (column !== "sharedFolders" || showSharedFolders),
  );
}

/** The shared folder tree, top level re-sorted into one global alphabetical list. */
export function buildNestedSharedFolders(
  sharedFolders: readonly CollectionView[],
): FilterOptionNode<string>[] {
  const toNode = (node: TreeNode<CollectionView>): FilterOptionNode<string> => ({
    value: node.node.id,
    label: sharedFolderName(node.node),
    options: node.children.map(toNode),
  });
  return getNestedCollectionTree([...sharedFolders])
    .map(toNode)
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** The My folders tree. */
export function buildNestedFolders(folders: readonly FolderView[]): FilterOptionNode<string>[] {
  const toNode = (node: TreeNode<FolderView>): FilterOptionNode<string> => ({
    value: node.node.id,
    label: node.node.name,
    options: node.children.map(toNode),
  });
  return getNestedFolderTree([...folders]).map(toNode);
}

/** My folders options with "None" pinned first. */
export function nestedFolderOptions(
  folders: readonly FolderView[],
  t: (key: string) => string,
): FilterOptionNode<string>[] {
  return [
    { value: NO_FOLDER, label: t("noneFolder"), options: [] },
    ...buildNestedFolders(folders),
  ];
}

export type SharedFolderGroup = {
  organizationId: string;
  name: string;
  collections: FilterOptionNode<string>[];
};

/** Shared folders grouped by owning organization, groups and members sorted by name. */
export function groupedSharedFolders(
  collections: readonly CollectionView[],
  organizationNames: ReadonlyMap<string, string>,
  t: (key: string) => string,
): SharedFolderGroup[] {
  const groups = new Map<
    string,
    { organizationId: string; name: string; collections: CollectionView[] }
  >();
  for (const collection of collections) {
    const organizationId = idString(collection.organizationId) ?? "";
    let group = groups.get(organizationId);
    if (!group) {
      group = {
        organizationId,
        name: organizationNames.get(organizationId) ?? t("organization"),
        collections: [],
      };
      groups.set(organizationId, group);
    }
    group.collections.push(collection);
  }
  return [...groups.values()]
    .map((group) => ({ ...group, collections: buildNestedSharedFolders(group.collections) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** As section nodes for the filter menu's `options`. */
export function sharedFolderSections(groups: readonly SharedFolderGroup[]): FilterOptionNode[] {
  return groups.map((group) => ({
    label: group.name,
    section: true,
    collapsible: true,
    options: group.collections,
  }));
}

/** The chip-filter part of the table's single predicate (search is matched separately). */
export function matchesChipFilters(
  cipher: CipherViewLike,
  values: VaultItemsTableFilters,
  defaultCollectionId: string | undefined,
): boolean {
  return (
    matchesType(cipher, values.type) &&
    matchesFavorite(cipher, values.favorites) &&
    matchesVault(cipher, values.vault) &&
    matchesMyItems(cipher, values.myItems, defaultCollectionId) &&
    matchesSharedFolder(cipher, values.sharedFolder) &&
    matchesFolder(cipher, values.folder)
  );
}

const MULTI_KEYS = [
  VAULT_FILTER_KEYS.vault,
  VAULT_FILTER_KEYS.sharedFolder,
  VAULT_FILTER_KEYS.folder,
] as const;

/**
 * Normalizes restored or seeded values: a URL with one value for a multi-select chip restores as a
 * scalar, which the chip and predicate need as a one-element array.
 */
export function normalizeFilterValues(
  values: Readonly<Record<string, unknown>>,
): VaultItemsTableFilters {
  const next: Record<string, unknown> = { ...values };
  for (const key of MULTI_KEYS) {
    const value = next[key];
    if (value != null && !Array.isArray(value)) {
      next[key] = [String(value)];
    } else if (Array.isArray(value)) {
      next[key] = value.map(String);
    }
  }
  return next as VaultItemsTableFilters;
}

const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "label",
  "select",
  "textarea",
  "[role='button']",
  "[role='menuitem']",
  "[role='checkbox']",
].join(",");

/**
 * Whether a click on a data cell should run the item action: plain primary clicks only, not on an
 * interactive descendant, and not finishing a text selection.
 */
export function isCellActivation(event: {
  button: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
}): boolean {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
    return false;
  }
  const target = event.target as HTMLElement | null;
  if (target?.closest?.(INTERACTIVE_SELECTOR) != null) {
    return false;
  }
  const selection = typeof window === "undefined" ? null : window.getSelection();
  if (selection != null && !selection.isCollapsed && selection.toString().trim().length > 0) {
    return false;
  }
  return true;
}

/**
 * Grid track for the actions column: collapsed is Launch + Copy + trigger (160px), expanded is
 * Launch + three copy buttons + trigger (240px). See the Angular column for the budget.
 */
export function actionsColumnWidth(presentation: "collapsed" | "expanded"): string {
  return presentation === "expanded" ? "240px" : "160px";
}
