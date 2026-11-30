import { firstValueFrom, switchMap } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import {
  CollectionAdminView,
  Unassigned,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { SimpleDialogOptions } from "@bitwarden/components/dialog/simple-dialog/types";
import { All, RoutedVaultFilterModel } from "@bitwarden/vault/models/routed-vault-filter.model";

/**
 * Framework-free rules of the org vault `VaultHeaderComponent` (`app-org-vault-header`).
 * Each function mirrors one `computed` or handler of the Angular component.
 */

type Translate = (key: string, ...args: unknown[]) => string;

/** `Vfo1TerminologyService.iconClass("bwi-collection-shared")`. */
export const collectionIcon = (vfo1: boolean) =>
  vfo1 ? "bwi-shared-folder" : "bwi-collection-shared";

/** `Vfo1TerminologyService.collectionQueryParams`. */
export function collectionQueryParams(
  collectionId: string | null | undefined,
  vfo1: boolean,
): { collectionId: string | null; sharedFolderId: string | null } {
  const value = collectionId ?? null;
  return vfo1
    ? { sharedFolderId: value, collectionId: null }
    : { collectionId: value, sharedFolderId: null };
}

/** Query params of the org-root breadcrumb (both collection keys cleared). */
export const orgRootQueryParams = (
  organizationId: string,
): { organizationId: string; collectionId: null; sharedFolderId: null } => ({
  organizationId,
  collectionId: null,
  sharedFolderId: null,
});

/** `title` computed. */
export function headerTitle(
  t: Translate,
  vfo1: boolean,
  filter: RoutedVaultFilterModel,
  organization: Organization,
  collection: TreeNode<CollectionAdminView> | undefined,
): string {
  const collectionsKey = vfo1 ? "sharedFolders" : "collections";
  if (collection != null) {
    return collection.node.name;
  }
  if (filter.collectionId === Unassigned) {
    return t("unassigned");
  }
  const orgName = organization.name;
  if (vfo1 || !orgName) {
    return t(collectionsKey);
  }
  return `${orgName} ${t(collectionsKey).toLowerCase()}`;
}

/** `icon` computed. */
export const headerIcon = (filter: RoutedVaultFilterModel, vfo1: boolean) =>
  filter.collectionId !== undefined ? collectionIcon(vfo1) : undefined;

/** `showBreadcrumbs` computed. */
export const showBreadcrumbs = (filter: RoutedVaultFilterModel) =>
  filter.collectionId !== undefined && filter.collectionId !== All;

/** `collections` computed: ancestors from the root, excluding the selected collection. */
export function breadcrumbCollections(
  collection: TreeNode<CollectionAdminView> | undefined,
): CollectionAdminView[] {
  if (collection == undefined) {
    return [];
  }
  const nodes: TreeNode<CollectionAdminView>[] = [collection];
  let current = collection;
  while (current.parent != undefined) {
    current = current.parent;
    nodes.push(current);
  }
  return nodes
    .slice(1)
    .reverse()
    .map((treeNode) => treeNode.node);
}

// `collection` is null for a collectionId that is not in the tree (ServiceUtils returns null).
// Angular only reads these inside `@if (collection() != null && …)`; React calls them on every
// render, so null must behave like undefined.
export const canEditCollection = (
  collection: TreeNode<CollectionAdminView> | null | undefined,
  organization: Organization,
) => (collection == null ? false : collection.node.canEdit(organization));

export const canDeleteCollection = (
  collection: TreeNode<CollectionAdminView> | null | undefined,
  organization: Organization,
) => (collection == null ? false : collection.node.canDelete(organization));

export const canViewCollectionInfo = (
  collection: TreeNode<CollectionAdminView> | null | undefined,
  organization: Organization,
) => collection?.node.canViewCollectionInfo(organization) ?? false;

export const canCreateCollection = (organization: Organization | undefined) =>
  organization?.canCreateNewCollections;

export function canCreateCipher(organization: Organization | undefined): boolean {
  if (organization && !organization.enabled) {
    return false;
  }
  if (organization?.isProviderUser && !organization?.isMember) {
    return false;
  }
  return true;
}

export const isOrganizationSuspended = (organization: Organization | undefined) =>
  !!organization && !organization.enabled;

/** Provider users who are not members get the search box in the header. */
export const showHeaderSearch = (organization: Organization) =>
  organization.isProviderUser && !organization.isMember;

/** The "New" menu is hidden in trash and on the Unassigned pseudo-collection. */
export const showNewMenu = (filter: RoutedVaultFilterModel) =>
  filter.type !== "trash" && filter.collectionId !== Unassigned;

/** Whether a Free org already has `maxCollections` collections (`handleAddCollection`). */
export async function reachedFreeOrgCollectionLimit(
  organization: Organization,
  accountService: AccountService,
  collectionAdminService: CollectionAdminService,
): Promise<boolean> {
  if (organization.productTierType !== ProductTierType.Free) {
    return false;
  }
  const collections = await firstValueFrom(
    accountService.activeAccount$.pipe(
      getUserId,
      switchMap((userId) => collectionAdminService.collectionAdminViews$(organization.id, userId)),
    ),
  );
  return collections.length === organization.maxCollections;
}

/** `showFreeOrgUpgradeDialog` options. */
export function freeOrgUpgradeDialogOptions(
  t: Translate,
  vfo1: boolean,
  organization: Organization,
): SimpleDialogOptions {
  const contentKey = organization.canEditSubscription
    ? vfo1
      ? "freeOrgMaxSharedFolderReachedManageBilling"
      : "freeOrgMaxCollectionReachedManageBilling"
    : vfo1
      ? "freeOrgMaxSharedFolderReachedNoManageBilling"
      : "freeOrgMaxCollectionReachedNoManageBilling";
  const options: SimpleDialogOptions = {
    title: t("upgradeOrganization"),
    content: t(contentKey, organization.maxCollections),
    type: "primary",
  };
  if (organization.canEditSubscription) {
    options.acceptButtonText = t("upgrade");
  } else {
    options.acceptButtonText = t("ok");
    options.cancelButtonText = null; // hide secondary btn
  }
  return options;
}
