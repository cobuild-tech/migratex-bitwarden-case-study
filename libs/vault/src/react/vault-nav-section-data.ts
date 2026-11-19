import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";

import { CoachmarkStepId } from "../components/coachmark/coachmark-step";
import { PinnedFolderNode } from "../components/vault-pinned-nav/pinned-shared-folder-nodes";
import { VaultNavItemType, VaultsNavViewModel } from "../models/vault-nav-view-model";
import {
  ALL_ITEMS_SCOPE,
  isPersonalOnly,
  MY_ITEMS_ROUTE,
  sharedFoldersCommands,
  showsVaultsSection,
  vaultScopeCommands,
  VaultScopeType,
} from "../models/vault-scope";

/** Route commands for every entry of `VaultNavSectionComponent`, by vault id. */
export type VaultNavRoutes = {
  allItems: string[];
  /** Each vault's own route (My vault for the personal vault, the org vault otherwise). */
  vaults: ReadonlyMap<string, string[]>;
  /** Shared folders, for organization vaults only. */
  sharedFolders: ReadonlyMap<string, string[]>;
  /** My items, for organizations holding a default user collection. */
  myItems: ReadonlyMap<string, string[]>;
};

/** `vaultRoutes`, `sharedFolderRoutes`, `myItemsRoutes` and `allItemsRoute` of the component. */
export function vaultNavRoutes(nav: VaultsNavViewModel | undefined): VaultNavRoutes {
  const vaults = nav?.vaults ?? [];
  return {
    allItems: vaultScopeCommands(ALL_ITEMS_SCOPE),
    vaults: new Map(
      vaults.map((vault) => [
        vault.id,
        vaultScopeCommands(
          vault.type === VaultNavItemType.Personal
            ? { type: VaultScopeType.MyVault }
            : { type: VaultScopeType.Organization, organizationId: vault.id as OrganizationId },
        ),
      ]),
    ),
    sharedFolders: new Map(
      vaults
        .filter((vault) => vault.type !== VaultNavItemType.Personal)
        .map((vault) => [vault.id, sharedFoldersCommands(vault.id as OrganizationId)]),
    ),
    myItems: new Map(
      vaults
        .filter((vault) => vault.defaultUserCollectionId != null)
        .map((vault) => [
          vault.id,
          vaultScopeCommands({
            type: VaultScopeType.Organization,
            organizationId: vault.id as OrganizationId,
            collectionId: MY_ITEMS_ROUTE,
          }),
        ]),
    ),
  };
}

/** The routes `entryActive` checks with `EXACT_PATH`, in the component's order. */
export function exactMatchRoutes(routes: VaultNavRoutes): string[][] {
  return [
    routes.allItems,
    ...routes.vaults.values(),
    ...routes.sharedFolders.values(),
    ...routes.myItems.values(),
  ];
}

/** `currentPageRoute`: the first route whose exact match is active. */
export function currentPageRoute(
  routes: readonly string[][],
  active: readonly boolean[],
): string[] | undefined {
  return routes.find((_, index) => active[index]);
}

/**
 * `queryParamsHandling(route)`: `"preserve"` for the entry naming the page in view (its click is
 * then a no-op), unset for every other entry so moving between scopes resets the filters. Compared
 * by reference, as in Angular, against arrays {@link vaultNavRoutes} keeps stable.
 */
export function navQueryParamsHandling(
  route: string[] | undefined,
  current: string[] | undefined,
): "preserve" | undefined {
  return route != null && route === current ? "preserve" : undefined;
}

/** How the section lays out the vault list (the template's `@if` chain). */
export type VaultNavLayout = "personalOnly" | "vaultsSection" | "ownershipGroups" | "none";

export function vaultNavLayout(nav: VaultsNavViewModel): VaultNavLayout {
  if (isPersonalOnly(nav)) {
    return "personalOnly";
  }
  if (showsVaultsSection(nav)) {
    return "vaultsSection";
  }
  return nav.organizationDataOwnership ? "ownershipGroups" : "none";
}

/** `coachmarkVaultId`: the one organization whose Shared folders entry the tour anchors to. */
export function coachmarkVaultId(nav: VaultsNavViewModel | undefined): string | undefined {
  return nav?.vaults.find((vault) => vault.type !== VaultNavItemType.Personal)?.id;
}

/** `coachmarkTargets(vault)`: whether the tour's popover anchors to this vault's Shared folders. */
export function coachmarkTargets(
  activeStep: CoachmarkStepId | null,
  vaultId: string,
  targetVaultId: string | undefined,
): boolean {
  return (
    (activeStep === "shareWithCollections" || activeStep === "sharedFolders") &&
    vaultId === targetVaultId
  );
}

/** `coachmarkExpands(vault)`: the group stays open for the whole tour so the step can anchor. */
export function coachmarkExpands(
  activeStep: CoachmarkStepId | null,
  vaultId: string,
  targetVaultId: string | undefined,
): boolean {
  return activeStep !== null && vaultId === targetVaultId;
}

/** `VaultPinnedNavComponent.routes`: each pinned folder's route commands, at any depth, by id. */
export function pinnedFolderRoutes(
  organizationId: OrganizationId,
  nodes: readonly PinnedFolderNode[],
): ReadonlyMap<CollectionId, string[]> {
  const routes = new Map<CollectionId, string[]>();
  const add = (level: readonly PinnedFolderNode[]) => {
    for (const node of level) {
      routes.set(
        node.id,
        vaultScopeCommands({
          type: VaultScopeType.Organization,
          organizationId,
          collectionId: node.id,
        }),
      );
      add(node.children);
    }
  };
  add(nodes);
  return routes;
}
