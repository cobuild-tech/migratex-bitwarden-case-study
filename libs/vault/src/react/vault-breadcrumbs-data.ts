import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { getNestedCollectionTree } from "@bitwarden/common/admin-console/utils/collection-utils";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { ServiceUtils } from "@bitwarden/common/vault/service-utils";
import { BitwardenIcon } from "@bitwarden/components/shared/icon";
import { IconTileOptions } from "@bitwarden/components/icon-tile/icon-tile";

import { navIconTile } from "../models/vault-icon-tile";
import { VaultNavItemViewModel, VaultsNavViewModel } from "../models/vault-nav-view-model";
import {
  sharedFoldersCommands,
  vaultScopeCommands,
  VaultScope,
  VaultScopeType,
} from "../models/vault-scope";
import { sharedFolderName } from "../utils/shared-folder-name";

/** One crumb after the organization root (`TrailCrumb` in `VaultBreadcrumbsComponent`). */
export type VaultTrailCrumb = {
  key: string;
  icon: BitwardenIcon;
  label: string;
  route: string[];
  queryParamsHandling?: "preserve";
};

export type VaultBreadcrumbsModel = {
  /** `orgNavItem` */
  orgNavItem: VaultNavItemViewModel | undefined;
  /** `orgTile` */
  orgTile: IconTileOptions | undefined;
  /** `orgRootCrumbRoute` */
  orgRootRoute: string[];
  /** `trailCrumbs` */
  trail: VaultTrailCrumb[];
};

/**
 * The rules of `VaultBreadcrumbsComponent`: the organization root crumb, then (for a drilled-in
 * shared folder) Shared folders → each ancestor → the folder in view.
 */
export function vaultBreadcrumbs(
  scope: VaultScope,
  nav: VaultsNavViewModel | undefined,
  collections: readonly CollectionView[],
  t: (key: string) => string,
): VaultBreadcrumbsModel {
  const orgId: OrganizationId | undefined =
    scope.type === VaultScopeType.Organization ? scope.organizationId : undefined;
  const collectionId = scope.type === VaultScopeType.Organization ? scope.collectionId : undefined;

  const orgNavItem = orgId == null ? undefined : nav?.vaults.find((v) => v.id === orgId);
  const orgTile = orgNavItem == null ? undefined : navIconTile(orgNavItem);
  const orgRootRoute =
    orgId == null
      ? []
      : vaultScopeCommands({ type: VaultScopeType.Organization, organizationId: orgId });

  const scoped =
    orgId == null
      ? [...collections]
      : collections.filter((c) => String(c.organizationId) === orgId);

  // Predates strict null checks: a miss comes back as `null` despite the signature.
  const node =
    collectionId == null
      ? undefined
      : (ServiceUtils.getTreeNodeObjectFromList(getNestedCollectionTree(scoped), collectionId) ??
        undefined);

  if (node == null) {
    return { orgNavItem, orgTile, orgRootRoute, trail: [] };
  }

  const chain = [node];
  while (chain[chain.length - 1].parent != null) {
    chain.push(chain[chain.length - 1].parent);
  }
  const ancestors = chain
    .slice(1)
    .reverse()
    .map((n) => n.node);

  const folderRoute = (folder: CollectionView): string[] =>
    orgId == null
      ? []
      : vaultScopeCommands({
          type: VaultScopeType.Organization,
          organizationId: orgId,
          collectionId: folder.id,
        });

  const trail: VaultTrailCrumb[] = [
    {
      key: "shared-folders",
      icon: "bwi-shared-folder",
      label: t("sharedFolders"),
      route: orgId == null ? [] : sharedFoldersCommands(orgId),
    },
    ...ancestors.map((folder): VaultTrailCrumb => ({
      key: folder.id,
      icon: "bwi-shared-folder",
      label: sharedFolderName(folder),
      route: folderRoute(folder),
    })),
    {
      key: "shared-folder",
      icon: "bwi-shared-folder",
      label: node.node ? sharedFolderName(node.node) : "",
      route: [],
      queryParamsHandling: "preserve",
    },
  ];

  return { orgNavItem, orgTile, orgRootRoute, trail };
}
