import {
  DeactivatedOrg,
  EmptyTrash,
  FavoritesIcon,
  ItemTypes,
  NoResults,
} from "@bitwarden/assets/svg";
import type { BitSvg } from "@bitwarden/assets/svg";
import { CollectionView, Unassigned } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { getFlatCollectionTree } from "@bitwarden/common/admin-console/utils";
import { EventType } from "@bitwarden/common/dirt/event-logs";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import { CipherRepromptType } from "@bitwarden/common/vault/enums/cipher-reprompt-type";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { ServiceUtils } from "@bitwarden/common/vault/service-utils";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { VaultItem } from "@bitwarden/vault/components/vault-item";
import { All, RoutedVaultFilterModel } from "@bitwarden/vault/models/routed-vault-filter.model";

/**
 * Pure rules copied out of the legacy personal vault `VaultComponent` (`#/vault`, `VFO1Foundation`
 * off), so the React page and its specs share them.
 */

export type VaultQueryParams = Readonly<Record<string, string | undefined>>;

/** Allows backwards compatibility with old links that used the original `cipherId` param. */
export const getCipherIdFromParams = (params: VaultQueryParams): string | undefined =>
  params["itemId"] || params["cipherId"];

/** The subset of the bridge's `VaultFilter` model the actions read. */
export type ActiveFilterLike = {
  organizationId?: string | null;
  collectionId?: string | null;
  folderId?: string | null;
  cipherType?: number | null;
  isFavorites?: boolean;
  isDeleted?: boolean;
  isArchived?: boolean;
  selectedCollectionNode?: { node?: CollectionView } | null;
};

export type VaultEmptyState = {
  title: string;
  description: string;
  icon: BitSvg;
  /** `showAddCipherBtn`. */
  showAddCipherBtn: boolean;
};

const TYPE_EMPTY_STATES: Readonly<Record<string, Omit<VaultEmptyState, "showAddCipherBtn">>> =
  Object.freeze({
    trash: { title: "noItemsInTrash", description: "noItemsInTrashDesc", icon: EmptyTrash },
    favorites: { title: "emptyFavorites", description: "emptyFavoritesDesc", icon: FavoritesIcon },
    archive: { title: "noItemsInArchive", description: "noItemsInArchiveDesc", icon: ItemTypes },
  });

/**
 * `emptyState$`. Angular sets `showAddCipherBtn` as a side effect and leaves it untouched on the
 * search branch; here the search branch takes the same value the non-search branch would.
 */
export function vaultEmptyState(
  searchText: string | undefined,
  filter: RoutedVaultFilterModel | undefined,
  organizations: readonly Pick<Organization, "id" | "enabled">[],
): VaultEmptyState {
  const selectedOrg = organizations.find((org) => org.id === filter?.organizationId);
  if (selectedOrg && !selectedOrg.enabled) {
    return {
      title: "organizationIsSuspended",
      description: "organizationIsSuspendedDesc",
      icon: DeactivatedOrg,
      showAddCipherBtn: false,
    };
  }

  const typeState = filter?.type ? TYPE_EMPTY_STATES[filter.type] : undefined;
  const showAddCipherBtn = typeState == null;

  if (searchText) {
    return {
      title: "noSearchResults",
      description: "clearFiltersOrTryAnother",
      icon: NoResults,
      showAddCipherBtn,
    };
  }
  if (typeState) {
    return { ...typeState, showAddCipherBtn };
  }
  return {
    title: "noItemsInVault",
    description: "emptyVaultDescription",
    icon: ItemTypes,
    showAddCipherBtn,
  };
}

/** `canCreateCollections`: any org the user can create collections in, not as a provider. */
export function canCreateCollections(
  organizations: readonly Pick<Organization, "canCreateNewCollections" | "isProviderUser">[],
): boolean {
  return organizations.some((o) => o.canCreateNewCollections && !o.isProviderUser);
}

/** `organizationId` of the active filter, or `null` for My vault / no org. */
export function filterOrganizationId(filter: { organizationId?: string | null }): string | null {
  return filter.organizationId !== "MyVault" && filter.organizationId != null
    ? filter.organizationId
    : null;
}

/** `addCipherOrganizationId()`: the selected collection's org, else the routed filter's org. */
export function addCipherOrganizationId(
  selectedCollection: TreeNode<CollectionView> | undefined,
  filter: RoutedVaultFilterModel,
): OrganizationId | null {
  if (selectedCollection?.node.organizationId) {
    return selectedCollection.node.organizationId as OrganizationId;
  }
  return filterOrganizationId(filter) as OrganizationId | null;
}

/** `canCreateCipher`: `false` only when the target org is suspended. */
export function canCreateCipherIn(
  organizations: readonly Pick<Organization, "id" | "enabled">[],
  organizationId: string | null,
): boolean {
  const organization = organizations.find((o) => o.id === organizationId);
  return !organization || organization.enabled;
}

/** The collection id `addCipher` pre-selects (`AllCollections` and none map to `null`). */
export function addCipherCollectionId(filter: ActiveFilterLike): string | null {
  return filter.collectionId !== "AllCollections" && filter.collectionId != null
    ? filter.collectionId
    : null;
}

/**
 * `addCollection`'s default organization: the active filter's org (or the filtered collection's
 * org) when eligible, else the first eligible org. `eligible` is already sorted by name.
 */
export function defaultCollectionOrganizationId(
  eligible: readonly Pick<Organization, "id">[],
  filter: ActiveFilterLike,
  allCollections: readonly Pick<CollectionView, "id" | "organizationId">[],
): OrganizationId | undefined {
  let orgId = filterOrganizationId(filter);
  if (!orgId && filter.collectionId != null) {
    orgId = allCollections.find((c) => c.id === filter.collectionId)?.organizationId ?? null;
  }
  return (eligible.find((o) => o.id === orgId)?.id ?? eligible[0]?.id) as
    OrganizationId | undefined;
}

/** Orgs a new collection can go to (`canCreateNewCollections`, not provider). */
export function collectionEligibleOrganizations<
  O extends Pick<Organization, "canCreateNewCollections" | "isProviderUser">,
>(organizations: readonly O[]): O[] {
  return organizations.filter((o) => o.canCreateNewCollections && !o.isProviderUser);
}

/**
 * The collection nodes `collections$` lists for a filter (before search): none outside a
 * collection filter or in Unassigned; the org's top-level nodes or all of them for All; the
 * selected node's children otherwise.
 */
export function collectionNodesForFilter(
  nested: TreeNode<CollectionView>[],
  filter: RoutedVaultFilterModel,
): TreeNode<CollectionView>[] {
  if (filter.collectionId === undefined || filter.collectionId === Unassigned) {
    return [];
  }
  if (filter.organizationId !== undefined && filter.collectionId === All) {
    return nested.filter((c) => c.node.organizationId === filter.organizationId);
  }
  if (filter.collectionId === All) {
    return nested;
  }
  return ServiceUtils.getTreeNodeObjectFromList(nested, filter.collectionId)?.children ?? [];
}

/** `SearchPipe.transform(flat, text, name, id)`: case-insensitive substring, 2+ characters. */
export function searchCollections(
  nodes: TreeNode<CollectionView>[],
  searchText: string,
): CollectionView[] {
  const flat: CollectionView[] = getFlatCollectionTree(nodes);
  if (flat.length === 0) {
    return [];
  }
  if (searchText == null || searchText.length < 2) {
    return flat;
  }
  const needle = searchText.trim().toLowerCase();
  return flat.filter(
    (c) =>
      (c.name ?? "").toString().toLowerCase().includes(needle) ||
      (c.id ?? "").toString().toLowerCase().includes(needle),
  );
}

/** `selectedCollection$`. */
export function selectedCollectionFor(
  nested: TreeNode<CollectionView>[],
  filter: RoutedVaultFilterModel,
): TreeNode<CollectionView> | undefined {
  if (
    filter.collectionId === undefined ||
    filter.collectionId === All ||
    filter.collectionId === Unassigned
  ) {
    return undefined;
  }
  return ServiceUtils.getTreeNodeObjectFromList(nested, filter.collectionId) ?? undefined;
}

/** `handleDeleteEvent`'s split of the selected rows. */
export function splitDeleteItems<C extends CipherViewLike>(
  items: VaultItem<C>[],
): { ciphers: C[]; collections: CollectionView[] } {
  return {
    ciphers: items
      .filter((i) => i.collection === undefined && i.cipher !== undefined)
      .map((i) => i.cipher as C),
    collections: items
      .filter((i) => i.collection !== undefined)
      .map((i) => i.collection as CollectionView),
  };
}

/** `bulkAssignToCollections`: the filter's org, else the first org cipher's. */
export function assignOrganizationId(
  filter: ActiveFilterLike,
  ciphers: readonly CipherViewLike[],
): string | undefined {
  return (
    filter.organizationId ||
    (ciphers.find((c) => !!c.organizationId)?.organizationId as string | undefined) ||
    undefined
  );
}

/** Collections offered by the assign dialog: the org's, none for My vault. */
export function assignableCollections(
  orgId: string | undefined,
  organizations: readonly Pick<Organization, "id">[],
  allCollections: CollectionView[],
): CollectionView[] {
  if (!orgId || orgId === "MyVault") {
    return [];
  }
  const organization = organizations.find((o) => o.id === orgId);
  return allCollections.filter((c) => c.organizationId === organization?.id);
}

/** `repromptCipher`'s gate: no prompt when no cipher has reprompt on. */
export function needsReprompt(ciphers: readonly Pick<CipherViewLike, "reprompt">[]): boolean {
  return ciphers.some((c) => c.reprompt !== CipherRepromptType.None);
}

/** Single restore toast. */
export function restoreToastKey(cipher: CipherViewLike): string {
  return CipherViewLikeUtils.isArchived(cipher) ? "archivedItemRestored" : "restoredItem";
}

/** Bulk restore toast: any non-archived item → `restoredItems`. */
export function bulkRestoreToastKey(ciphers: readonly CipherViewLike[]): string {
  return ciphers.some((c) => !CipherViewLikeUtils.isArchived(c))
    ? "restoredItems"
    : "archivedItemsRestored";
}

export type CopyField = "username" | "password" | "totp";

/** `copy()`: the reprompt field name, the toast label key and the event to collect. */
export const COPY_FIELDS: Readonly<
  Record<CopyField, { aType: string; typeI18nKey: string; event?: EventType }>
> = Object.freeze({
  username: { aType: "Username", typeI18nKey: "username" },
  password: {
    aType: "Password",
    typeI18nKey: "password",
    event: EventType.Cipher_ClientCopiedPassword,
  },
  totp: {
    aType: "TOTP",
    typeI18nKey: "verificationCodeTotp",
    event: EventType.Cipher_ClientCopiedHiddenField,
  },
});

/** The cipher form's `initialValues` for `addCipher`. */
export function addCipherInitialValues(
  filter: ActiveFilterLike,
  organizationId: string | null,
  collectionId: string | null,
) {
  return {
    organizationId: organizationId as OrganizationId,
    collectionIds: [collectionId as CollectionId],
    folderId: filter.folderId ?? undefined,
  };
}

/** `configureRouterFocusToCipher`: the focus selector to restore after a dialog route change. */
export function focusAfterNavFor(cipherId?: string): string | undefined {
  return cipherId ? `#cipher-btn-${cipherId}` : undefined;
}

/** After deleting the collection in view, navigate to its parent (or the root). */
export function collectionAfterDelete(
  selected: TreeNode<CollectionView> | undefined,
  deletedId: string | undefined,
): { navigateAway: boolean; parentId: string | null } {
  return {
    navigateAway: selected != null && selected.node.id === deletedId,
    parentId: (selected?.parent?.node.id as string | undefined) ?? null,
  };
}
