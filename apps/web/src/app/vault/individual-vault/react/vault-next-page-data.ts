import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { isGuid } from "@bitwarden/guid";
import { VaultsNavViewModel } from "@bitwarden/vault/models/vault-nav-view-model";
import {
  ALL_ITEMS_SCOPE,
  cipherInScope,
  collectionInScope,
  defaultUserCollectionId,
  hasMultipleVaults,
  organizationInScope,
  organizationNameForScope,
  OrganizationVaultPage,
  organizationVaultPage,
  scopedSharedFolderId,
  sharedFolderNameForScope,
  VaultScope,
  VaultScopeType,
} from "@bitwarden/vault/models/vault-scope";
import type { AddItemDialogData } from "@bitwarden/vault-react";

import { ItemDeepLink } from "../../utils/item-deep-link";

/**
 * Pure rules of `VaultNextComponent` (the VFO1 personal vault), copied out of its `computed`s so
 * the React page and its spec share them.
 */

/** `scopedOrganizationId`: the org of an organization vault scope. */
export function scopedOrganizationIdFor(scope: VaultScope): OrganizationId | undefined {
  return scope.type === VaultScopeType.Organization ? scope.organizationId : undefined;
}

/**
 * `scopedCollectionId`: the drilled-in shared folder, `undefined` unless it is a real collection id
 * (not the unresolved My items sentinel).
 */
export function scopedCollectionIdFor(scope: VaultScope): CollectionId | undefined {
  const collectionId = scopedSharedFolderId(scope);
  return collectionId != null && isGuid(collectionId) ? (collectionId as CollectionId) : undefined;
}

/** `defaultCollectionId` */
export function defaultCollectionIdFor(
  scope: VaultScope,
  nav: VaultsNavViewModel | undefined,
): CollectionId | undefined {
  return scope.type === VaultScopeType.Organization
    ? defaultUserCollectionId(scope.organizationId, nav)
    : undefined;
}

/** `showBreadcrumbs`: only a shared folder trails a breadcrumb. */
export function showScopeBreadcrumbs(
  scope: VaultScope,
  nav: VaultsNavViewModel | undefined,
): boolean {
  return organizationVaultPage(scope, nav) === OrganizationVaultPage.SharedFolder;
}

/** `showItemCreation`: no Import / New item on Trash and Archive. */
export function showItemCreationFor(scope: VaultScope): boolean {
  return scope.type !== VaultScopeType.Trash && scope.type !== VaultScopeType.Archive;
}

/** `canCreateCollections`: only for an organization vault or All items. */
export function canCreateCollectionsFor(
  scope: VaultScope,
  organizations: readonly Organization[],
): boolean {
  if (scope.type !== VaultScopeType.Organization && scope.type !== VaultScopeType.AllItems) {
    return false;
  }
  return organizations.some((o) => o.canCreateNewCollections && !o.isProviderUser);
}

/** `activeCiphers`: the account's active items, for the banners and onboarding. */
export function activeCiphersOf<C extends CipherViewLike>(ciphers: readonly C[]): C[] {
  return ciphers.filter((c) => cipherInScope(c, ALL_ITEMS_SCOPE));
}

/** `ciphers`: failed-to-decrypt first, then the rest, narrowed to the scope. */
export function scopedCiphersOf<C extends CipherViewLike>(
  failed: readonly C[],
  ciphers: readonly C[],
  scope: VaultScope,
): C[] {
  return [...failed, ...ciphers].filter((c) => cipherInScope(c, scope));
}

/** `scopedCollections`: narrowed to the vault, never to the folder in view. */
export function scopedCollectionsOf(
  collections: readonly CollectionView[],
  scope: VaultScope,
): CollectionView[] {
  return collections.filter((c) => collectionInScope(c, scope));
}

/** `scopedOrganizations` */
export function scopedOrganizationsOf(
  organizations: readonly Organization[],
  scope: VaultScope,
): Organization[] {
  return organizations.filter((o) => organizationInScope(o, scope));
}

/** `myVaultItemCount`: active My vault items, for the Vault chip on an org page. */
export function myVaultItemCountOf(activeCiphers: readonly CipherViewLike[]): number {
  return activeCiphers.filter((c) => c.organizationId == null).length;
}

/** The empty-state facts relayed through the table, gated by `showItemCreation`. */
export function emptyVaultFacts(
  scope: VaultScope,
  nav: VaultsNavViewModel | undefined,
  scopedCollections: readonly CollectionView[],
): { organizationName?: string; hasMultipleVaults: boolean; sharedFolderName?: string } {
  if (!showItemCreationFor(scope)) {
    return { organizationName: undefined, hasMultipleVaults: false, sharedFolderName: undefined };
  }
  return {
    organizationName: organizationNameForScope(scope, nav),
    hasMultipleVaults: hasMultipleVaults(nav),
    sharedFolderName: sharedFolderNameForScope(scope, scopedCollections),
  };
}

/** `configureBatchBar`: the `VaultBatchBarService.setConfig` argument. */
export function vaultNextBatchConfig(
  collections: CollectionView[],
  hasCiphers: boolean,
  scope: VaultScope,
) {
  const scopedCollectionId =
    scope.type === VaultScopeType.Organization ? scope.collectionId : undefined;
  return {
    isOrgVault: false,
    allCollections: collections,
    hasCiphers,
    inTrash: scope.type === VaultScopeType.Trash,
    activeCollectionId: collections.find((c) => c.id === scopedCollectionId)?.id,
  };
}

/**
 * `clearSelectionOnScopeChange`'s key: type + organization. A drill into another shared folder of
 * the same organization keeps the selection, as in Angular.
 */
export function selectionScopeKey(scope: VaultScope): string {
  return `${scope.type}:${scope.type === VaultScopeType.Organization ? scope.organizationId : ""}`;
}

/** `dispatchedDeepLink`'s value. */
export function deepLinkKey(link: ItemDeepLink): string {
  return `${link.cipherId}:${link.action}`;
}

/**
 * `openAddItemDialog(eventOrigin)`: the empty state offers only items; the toolbar adds folders
 * and (if allowed) collections.
 */
export function addItemDialogData(
  origin: "empty" | "toolbar",
  canCreateCollections: boolean,
): AddItemDialogData {
  return {
    canCreateCipher: true,
    canCreateSshKey: true,
    canCreateFolder: origin === "toolbar",
    canCreateCollection: origin === "toolbar" && canCreateCollections,
  };
}

/**
 * `addCollection`: the eligible organizations (sorted by `compare`) and the default — the scoped
 * organization if eligible, else the first. `undefined` when there is none.
 */
export function addCollectionOrganizationId(
  organizations: readonly Organization[],
  scopedOrganizationId: OrganizationId | undefined,
  compare: (a: Organization, b: Organization) => number,
): OrganizationId | undefined {
  const eligible = organizations
    .filter((o) => o.canCreateNewCollections && !o.isProviderUser)
    .sort(compare);
  if (eligible.length === 0) {
    return undefined;
  }
  return (eligible.find((o) => o.id === scopedOrganizationId)?.id ??
    eligible[0].id) as OrganizationId;
}
