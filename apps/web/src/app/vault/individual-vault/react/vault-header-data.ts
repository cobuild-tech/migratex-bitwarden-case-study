import { firstValueFrom, switchMap } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import {
  CollectionTypes,
  CollectionView,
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
 * Framework-free rules of the personal vault `VaultHeaderComponent` (`app-vault-header`).
 * Each function mirrors one getter or handler of the Angular component.
 */

type Translate = (key: string, ...args: unknown[]) => string;
type Collection = TreeNode<CollectionView> | null | undefined;

/** `Vfo1TerminologyService.iconClass`. */
export function vfo1Icon(icon: string, vfo1: boolean): string {
  return vfo1 && (icon === "bwi-collection-shared" || icon === "bwi-collection")
    ? "bwi-shared-folder"
    : icon;
}

/** `activeOrganizationId`: from the collection, else from the filter. */
export function activeOrganizationId(
  filter: RoutedVaultFilterModel | undefined,
  collection: Collection,
): string | undefined {
  if (collection != undefined) {
    return collection.node.organizationId;
  }
  return filter?.organizationId;
}

/** `activeOrganization`. */
export function activeOrganization(
  organizations: Organization[] | undefined,
  filter: RoutedVaultFilterModel | undefined,
  collection: Collection,
): Organization | undefined {
  const id = activeOrganizationId(filter, collection);
  return organizations?.find((org) => org.id === id);
}

/** `organizationBreadcrumbQueryParams`: the VFO1 flag stores the org as `vaultId`. */
export function organizationBreadcrumbQueryParams(
  organizationId: string | undefined,
  vfo1: boolean,
): Record<string, string | null> {
  const id = organizationId ?? null;
  return {
    ...(vfo1 ? { vaultId: id, organizationId: null } : { organizationId: id, vaultId: null }),
    collectionId: All,
  };
}

/** `showBreadcrumbs`. */
export const showBreadcrumbs = (filter: RoutedVaultFilterModel | undefined) =>
  filter?.collectionId !== undefined && filter.collectionId !== All;

/** `title`. */
export function headerTitle(
  t: Translate,
  filter: RoutedVaultFilterModel | undefined,
  organizations: Organization[] | undefined,
  collection: Collection,
): string {
  if (filter === undefined) {
    return "";
  }
  if (filter.collectionId === Unassigned) {
    return t("unassigned");
  }
  if (collection) {
    return collection.node.name;
  }
  if (filter.organizationId === Unassigned) {
    return t("myVault");
  }
  if (filter.type === "archive") {
    return t("archiveNoun");
  }
  const org = activeOrganization(organizations, filter, collection);
  if (org) {
    return `${org.name} ${t("vault").toLowerCase()}`;
  }
  return t("allVaults");
}

/** `icon` (before the `vfo1Icon` pipe). `""` means no icon. */
export function headerIcon(filter: RoutedVaultFilterModel | undefined, collection: Collection) {
  if (!filter?.collectionId || filter.collectionId === All) {
    return "";
  }
  return collection?.node.type === CollectionTypes.DefaultUserCollection
    ? "bwi-user"
    : "bwi-collection-shared";
}

/** `collections`: ancestors from the org root, excluding the selected collection. */
export function breadcrumbCollections(collection: Collection): CollectionView[] {
  if (collection == undefined) {
    return [];
  }
  const nodes: TreeNode<CollectionView>[] = [collection];
  while (nodes[nodes.length - 1].parent != undefined) {
    nodes.push(nodes[nodes.length - 1].parent);
  }
  return nodes
    .slice(1)
    .reverse()
    .map((n) => n.node);
}

const collectionOrg = (organizations: Organization[], collection: TreeNode<CollectionView>) =>
  organizations.find((o) => o.id === collection.node.organizationId);

/** `canEditCollection`. */
export function canEditCollection(organizations: Organization[], collection: Collection): boolean {
  if (collection == null) {
    return false;
  }
  return collection.node.canEdit(collectionOrg(organizations, collection)!);
}

/**
 * `canDeleteCollection`. Angular checks `=== undefined`, but only reads it inside
 * `@if (collection != null && …)`, so null is treated the same here.
 */
export function canDeleteCollection(
  organizations: Organization[],
  collection: Collection,
): boolean {
  if (collection == null) {
    return false;
  }
  return collection.node.canDelete(collectionOrg(organizations, collection)!);
}

/** `canCreateCipher`. */
export function canCreateCipher(org: Organization | undefined): boolean {
  if (org && !org.enabled) {
    return false;
  }
  return !org?.isProviderUser || !!org?.isMember;
}

/** `isOrganizationSuspended`. */
export const isOrganizationSuspended = (org: Organization | undefined) => !!org && !org.enabled;

/**
 * `addCollection`: the free org whose collection limit blocks "New collection", if any.
 * Only checked when the user has exactly one organization and it is on the Free tier.
 */
export async function freeOrgAtCollectionLimit(
  organizations: Organization[] | undefined,
  accountService: AccountService,
  collectionAdminService: CollectionAdminService,
): Promise<Organization | undefined> {
  const organization = organizations?.find((org) => org.productTierType === ProductTierType.Free);
  if (organizations?.length !== 1 || !organization) {
    return undefined;
  }
  const collections = await firstValueFrom(
    accountService.activeAccount$.pipe(
      getUserId,
      switchMap((userId) => collectionAdminService.collectionAdminViews$(organization.id, userId)),
    ),
  );
  return collections.length === organization.maxCollections ? organization : undefined;
}

/** `showFreeOrgUpgradeDialog` options. */
export function freeOrgUpgradeDialogOptions(
  t: Translate,
  vfo1: boolean,
  organization: Organization,
): SimpleDialogOptions {
  const key = vfo1
    ? organization.canEditSubscription
      ? "freeOrgMaxSharedFolderReachedManageBilling"
      : "freeOrgMaxSharedFolderReachedNoManageBilling"
    : organization.canEditSubscription
      ? "freeOrgMaxCollectionReachedManageBilling"
      : "freeOrgMaxCollectionReachedNoManageBilling";
  const options: SimpleDialogOptions = {
    title: t("upgradeOrganization"),
    content: t(key, organization.maxCollections),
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
