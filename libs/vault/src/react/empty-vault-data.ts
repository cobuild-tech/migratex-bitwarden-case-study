import {
  BitSvg,
  BusinessWelcome,
  EmptyTrash,
  SearchFolder,
  VaultIcon as VaultSvg,
} from "@bitwarden/assets/svg";

import {
  VAULT_FILTER_KEYS,
  VaultItemsTableFilters,
} from "../components/vault-items-table/vault-items-table-filter-keys";
import { VaultScope, VaultScopeType } from "../models/vault-scope";

/** The empty states of `vault-empty-vault`, copied out of `EmptyVaultComponent`. */
export const EMPTY_VAULT_STATE = {
  noSearchMatches: "noSearchMatches",
  noFilterMatches: "noFilterMatches",
  emptyPersonalVault: "emptyPersonalVault",
  emptyOrgVault: "emptyOrgVault",
  emptySharedFolder: "emptySharedFolder",
  emptyMultipleVaults: "emptyMultipleVaults",
  emptyTrash: "emptyTrash",
  emptyArchive: "emptyArchive",
  emptyMyItems: "emptyMyItems",
} as const;
export type EmptyVaultState = (typeof EMPTY_VAULT_STATE)[keyof typeof EMPTY_VAULT_STATE];

/** States that show the host's "add item" content (`[slot=empty-add-item]`). */
export const ADD_ITEM_EMPTY_STATES: readonly EmptyVaultState[] = [
  EMPTY_VAULT_STATE.emptyPersonalVault,
  EMPTY_VAULT_STATE.emptyOrgVault,
  EMPTY_VAULT_STATE.emptyMultipleVaults,
  EMPTY_VAULT_STATE.emptySharedFolder,
  EMPTY_VAULT_STATE.emptyMyItems,
];

/** `EmptyVaultComponent`'s inputs. */
export type EmptyVaultInputs = {
  /** Whether the vault has any items at all, ignoring search and filters. */
  hasItems: boolean;
  filterValues?: VaultItemsTableFilters;
  scope?: VaultScope;
  organizationName?: string;
  defaultCollectionId?: string;
  hasMultipleVaults?: boolean;
  sharedFolderName?: string;
};

export type EmptyVaultProperties = {
  key: EmptyVaultState;
  icon?: BitSvg;
  /** Already localized. */
  title?: string;
  /** Already localized. */
  description?: string;
};

type Translate = (key: string, ...args: (string | undefined)[]) => string;

/** `emptyVaultState` computed: which empty state applies, or `null` for none. */
export function emptyVaultState({
  hasItems,
  filterValues = {},
  scope,
  organizationName,
  defaultCollectionId,
  hasMultipleVaults = false,
  sharedFolderName,
}: EmptyVaultInputs): EmptyVaultState | null {
  const search = filterValues[VAULT_FILTER_KEYS.search];
  if (hasItems && search) {
    return EMPTY_VAULT_STATE.noSearchMatches;
  }
  if (hasItems && !search && Object.values(filterValues).filter(Boolean).length > 0) {
    return EMPTY_VAULT_STATE.noFilterMatches;
  }
  if (!scope) {
    return null;
  }
  switch (scope.type) {
    case VaultScopeType.Trash:
      return EMPTY_VAULT_STATE.emptyTrash;
    case VaultScopeType.Archive:
      return EMPTY_VAULT_STATE.emptyArchive;
    case VaultScopeType.MyVault:
      return EMPTY_VAULT_STATE.emptyPersonalVault;
    case VaultScopeType.Organization: {
      const isDefaultCollection =
        defaultCollectionId != null && scope.collectionId === defaultCollectionId;
      if (isDefaultCollection) {
        return EMPTY_VAULT_STATE.emptyMyItems;
      }
      return sharedFolderName
        ? EMPTY_VAULT_STATE.emptySharedFolder
        : EMPTY_VAULT_STATE.emptyOrgVault;
    }
    case VaultScopeType.AllItems:
      if (hasMultipleVaults) {
        return EMPTY_VAULT_STATE.emptyMultipleVaults;
      }
      return organizationName ? EMPTY_VAULT_STATE.emptyOrgVault : null;
  }
  return null;
}

/** `emptyStateProperties` computed: icon and localized copy for the current state. */
export function emptyVaultProperties(
  inputs: EmptyVaultInputs,
  t: Translate,
): EmptyVaultProperties | null {
  const key = emptyVaultState(inputs);
  const { organizationName, sharedFolderName, filterValues = {} } = inputs;
  switch (key) {
    case null:
      return null;
    case EMPTY_VAULT_STATE.emptyPersonalVault:
      return {
        key,
        icon: VaultSvg,
        title: t("noItemsInMyVault"),
        description: t("emptyVaultsDescription"),
      };
    case EMPTY_VAULT_STATE.emptyMultipleVaults:
      return {
        key,
        icon: VaultSvg,
        title: t("noItemsInVaults"),
        description: t("emptyVaultsDescription"),
      };
    case EMPTY_VAULT_STATE.emptyOrgVault:
      return {
        key,
        icon: BusinessWelcome,
        title: t("noItemsInOrganizationVault", organizationName),
        description: t("emptyVaultsDescription"),
      };
    case EMPTY_VAULT_STATE.emptyMyItems:
      return {
        key,
        title: t("emptyMyItems"),
        description: t("emptyMyItemsDescription", organizationName),
      };
    case EMPTY_VAULT_STATE.emptySharedFolder:
      return {
        key,
        icon: BusinessWelcome,
        title: t("noItemsInSharedFolder", sharedFolderName),
        description: t("emptySharedFolderDescription", organizationName),
      };
    case EMPTY_VAULT_STATE.emptyTrash:
      return {
        key,
        icon: EmptyTrash,
        title: t("noItemsInTrash"),
        description: t("noItemsInTrashDescription"),
      };
    case EMPTY_VAULT_STATE.emptyArchive:
      return {
        key,
        icon: VaultSvg,
        title: t("noItemsInArchive"),
        description: t("noItemsInArchiveDesc"),
      };
    case EMPTY_VAULT_STATE.noFilterMatches:
      return { key, icon: SearchFolder, title: t("noItemsMatchSelectedFilters") };
    case EMPTY_VAULT_STATE.noSearchMatches:
      return {
        key,
        icon: SearchFolder,
        title: t("noItemsMatchSearchTerm", filterValues[VAULT_FILTER_KEYS.search] as string),
      };
  }
}
