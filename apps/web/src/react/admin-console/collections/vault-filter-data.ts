import { combineLatest, distinctUntilChanged, map, Observable, shareReplay, switchMap } from "rxjs";

import { Unassigned } from "@bitwarden/common/admin-console/models/collections";
import { uuidAsString } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { ServiceUtils } from "@bitwarden/common/vault/service-utils";
import { RestrictedCipherType } from "@bitwarden/common/vault/services/restricted-item-types.service";
import { CipherViewLikeUtils } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { VaultFilterService as VaultFilterServiceAbstraction } from "@bitwarden/vault/abstractions/vault-filter.service";
import {
  All,
  isRoutedVaultFilterItemType,
  RoutedVaultFilterItemType,
} from "@bitwarden/vault/models/routed-vault-filter.model";
import { VaultFilterType } from "@bitwarden/vault/models/vault-filter-section.type";
import {
  CipherStatus,
  CipherTypeFilter,
  CollectionFilter,
} from "@bitwarden/vault/models/vault-filter.type";

import { ACRoutedVaultFilterModel } from "../../../app/admin-console/organizations/collections/models/ac-routed-vault-filter.model";

/**
 * Framework-free pieces of the org vault filter (`VaultFilterComponent` under
 * `admin-console/organizations/collections/vault-filter`).
 */

export const ALL_ITEMS_ID = "AllItems";
export const ALL_COLLECTIONS_ID = "AllCollections";
export const TRASH_ID = "trash";

/** Types the org vault never lists (`buildAllFilters` excludes favorites). */
export const ORG_EXCLUDED_TYPES: CipherStatus[] = ["favorites"];

/**
 * `addTypeFilter`'s restriction rule. A restricted type stays visible only when an org that
 * allows it has a non-deleted cipher of that type in this org.
 */
export function restrictedTypesForUser(
  restricted: RestrictedCipherType[],
  ciphers: CipherView[] | null | undefined,
  organizationId: string | undefined,
): CipherType[] {
  return restricted
    .filter((r) => {
      if (r.allowViewOrgIds.length === 0) {
        return true;
      }
      return !ciphers?.some((c) => {
        if (c.deletedDate || CipherViewLikeUtils.getType(c) !== r.cipherType) {
          return false;
        }
        if (!c.organizationId) {
          return false;
        }
        if (organizationId && c.organizationId !== organizationId) {
          return false;
        }
        return r.allowViewOrgIds.includes(uuidAsString(c.organizationId));
      });
    })
    .map((r) => r.cipherType);
}

/** The type section tree (`addTypeFilter`): "All items" head with the allowed types. */
export function typeFilterTree$(
  vaultFilterService: VaultFilterServiceAbstraction,
  restricted$: Observable<RestrictedCipherType[]>,
  ciphers$: Observable<CipherView[]>,
  organizationId: string | undefined,
  excludeTypes: CipherStatus[] = ORG_EXCLUDED_TYPES,
): Observable<TreeNode<CipherTypeFilter>> {
  const allFilter: CipherTypeFilter = { id: ALL_ITEMS_ID, name: "allItems", type: "all" };
  return combineLatest([restricted$, ciphers$, vaultFilterService.cipherTypeFilters$]).pipe(
    map(([restricted, ciphers, cipherTypeFilters]) => {
      const toExclude: CipherStatus[] = [
        ...excludeTypes,
        ...restrictedTypesForUser(restricted, ciphers, organizationId),
      ];
      return cipherTypeFilters.filter((f) => !toExclude.includes(f.type));
    }),
    switchMap((allowed) => vaultFilterService.buildTypeTree(allFilter, allowed)),
    distinctUntilChanged(),
    shareReplay({ bufferSize: 1, refCount: true }),
  );
}

/** The collection section tree (`addCollectionFilter`). Only its single child is shown. */
export function collectionFilterTree$(
  vaultFilterService: VaultFilterServiceAbstraction,
  vfo1: boolean,
): Observable<TreeNode<CollectionFilter>> {
  const icon = vfo1 ? "bwi-shared-folder" : "bwi-collection-shared";
  return vaultFilterService.buildTypeTree(
    { id: ALL_COLLECTIONS_ID, name: vfo1 ? "sharedFolders" : "collections", type: "all", icon },
    [
      {
        id: ALL_COLLECTIONS_ID,
        name: vfo1 ? "Shared folders" : "Collections",
        type: "all",
        icon,
      },
    ],
  ) as Observable<TreeNode<CollectionFilter>>;
}

/** The trash section tree (`addTrashFilter`). Only its single child is shown. */
export function trashFilterTree$(
  vaultFilterService: VaultFilterServiceAbstraction,
  trashLabel: string,
): Observable<TreeNode<CipherTypeFilter>> {
  return vaultFilterService.buildTypeTree(
    { id: "headTrash", name: "HeadTrash", type: "trash", icon: "bwi-trash" },
    [{ id: TRASH_ID, name: trashLabel, type: "trash", icon: "bwi-trash" }],
  );
}

const PLACEHOLDER_BY_TYPE: Partial<Record<RoutedVaultFilterItemType, string>> = {
  login: "searchLogin",
  card: "searchCard",
  bankAccount: "searchBankAccount",
  identity: "searchIdentity",
  note: "searchSecureNote",
  sshKey: "searchSshKey",
  passport: "searchPassport",
  driversLicense: "searchDriversLicense",
};

/**
 * `searchPlaceholder`, read from the routed filter instead of the legacy tree nodes. With no type,
 * a collection node is always selected (a named one, Unassigned, or All collections).
 */
export function searchPlaceholderKey(filter: ACRoutedVaultFilterModel, vfo1: boolean): string {
  if (filter.type === "trash") {
    return "searchTrash";
  }
  const byType = filter.type ? PLACEHOLDER_BY_TYPE[filter.type] : undefined;
  if (byType) {
    return byType;
  }
  // With no type, the bridge selects a collection node: the named one or, when none is named,
  // "All collections" (routed-vault-filter-bridge.service.ts), so the collection key applies.
  if (filter.type === undefined) {
    return vfo1 ? "searchSharedFolder" : "searchCollection";
  }
  return "searchVault";
}

/**
 * `VaultFilterSectionComponent.isNodeSelected` for the org vault. The routed type id equals the
 * type node id; "All items" is `type=all`. The Collections node is active when the bridge
 * (`createLegacyFilterForAdminConsole`) finds a `selectedCollectionNode`: "All collections" when
 * neither collection nor type is set, Unassigned, or a collection that is in the tree. An unknown
 * collectionId selects nothing.
 */
export function isFilterNodeSelected(
  nodeId: string,
  filter: ACRoutedVaultFilterModel,
  collectionTree?: TreeNode<VaultFilterType>,
): boolean {
  if (nodeId === ALL_COLLECTIONS_ID) {
    if (filter.collectionId === undefined) {
      return filter.type === undefined;
    }
    if (collectionTree === undefined) {
      return filter.type === undefined;
    }
    const id = filter.collectionId === Unassigned ? null : filter.collectionId;
    return ServiceUtils.getTreeNodeObject(collectionTree, id as string) != null;
  }
  if (nodeId === ALL_ITEMS_ID) {
    return filter.type === All;
  }
  return filter.type === nodeId;
}

/**
 * The query params the Angular `RoutedVaultFilterBridge` setters produce for a click on a node in
 * the org vault (path org id), merged into the URL like `RoutedVaultFilterService.createRoute`.
 * Type and trash nodes set `type` and clear the collection; the Collections node clears both.
 */
export function filterNodeQueryParams(
  nodeId: string,
  vfo1: boolean,
): Record<string, string | null> {
  let type: RoutedVaultFilterItemType | null = null;
  if (nodeId === ALL_ITEMS_ID) {
    type = All;
  } else if (isRoutedVaultFilterItemType(nodeId)) {
    type = nodeId;
  }
  return {
    ...(vfo1
      ? { sharedFolderId: null, collectionId: null }
      : { collectionId: null, sharedFolderId: null }),
    folderId: null,
    ...(vfo1 ? { vaultId: null, organizationId: null } : { organizationId: null, vaultId: null }),
    type,
  };
}
