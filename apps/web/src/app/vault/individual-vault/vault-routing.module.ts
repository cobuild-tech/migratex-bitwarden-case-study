import { NgModule, StaticProvider } from "@angular/core";
import { Route, RouterModule, Routes } from "@angular/router";

import { canAccessFeature } from "@bitwarden/angular/platform/guard/feature-flag.guard";
import { featureFlaggedRoute } from "@bitwarden/angular/platform/utils/feature-flagged-route";
import { reactRoute } from "@bitwarden/angular/react-bridge";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import {
  ASSIGN_COLLECTIONS_DIALOG,
  BULK_DELETE_DIALOG,
  DefaultCipherFormConfigService,
  DefaultVaultItemsTransferService,
  MY_ITEMS_ROUTE,
  MY_ITEMS_ROUTE_DATA,
  organizationVaultGuard,
  RoutedVaultFilterBridgeService,
  RoutedVaultFilterService,
  SHARED_FOLDERS_ROUTE,
  vaultFilterLegacyRedirectGuard,
  vaultFilterRestoreGuard,
  VaultBatchBarService,
  VaultItemsTransferService,
  vaultScopeGuard,
  type VaultScopeRouteData,
} from "@bitwarden/vault";

import { RouteDataProperties } from "../../core";
import { AssignCollectionsWebDialogAdapter } from "../components/assign-collections/assign-collections-web-dialog.adapter";
import { WebVaultItemActionsService } from "../services/vault-item-actions.service";
import { WebVaultPromptService } from "../services/web-vault-prompt.service";

import { BulkDeleteDialogWebAdapter } from "./bulk-action-dialogs/bulk-delete-dialog-web.adapter";
import { SharedFoldersPage, VaultNextPage, VaultPage } from "./react";
import { SharedFoldersComponent } from "./shared-folders/shared-folders.component";
import { VaultNextComponent } from "./vault-next.component";
import { VaultComponent } from "./vault.component";

/**
 * `VaultComponent`'s own `providers`, created per page in the React host's child injector (as a
 * component's providers are), so `RoutedVaultFilterService` sees the page's `ActivatedRoute`. The
 * batch bar service (still Angular) injects the two dialog tokens, so they keep the Angular adapters.
 */
export const vaultReactProviders = [
  { provide: RoutedVaultFilterService, useClass: RoutedVaultFilterService },
  { provide: RoutedVaultFilterBridgeService, useClass: RoutedVaultFilterBridgeService },
  { provide: DefaultCipherFormConfigService, useClass: DefaultCipherFormConfigService },
  { provide: WebVaultPromptService, useClass: WebVaultPromptService },
  { provide: VaultItemsTransferService, useClass: DefaultVaultItemsTransferService },
  { provide: VaultBatchBarService, useClass: VaultBatchBarService },
  { provide: ASSIGN_COLLECTIONS_DIALOG, useClass: AssignCollectionsWebDialogAdapter },
  { provide: BULK_DELETE_DIALOG, useClass: BulkDeleteDialogWebAdapter },
] as StaticProvider[];

/**
 * `VaultNextComponent`'s own `providers`, bound on every `vault-next` route the same way. The row
 * actions stay in the Angular `WebVaultItemActionsService`.
 */
export const vaultNextReactProviders = [
  { provide: DefaultCipherFormConfigService, useClass: DefaultCipherFormConfigService },
  { provide: WebVaultItemActionsService, useClass: WebVaultItemActionsService },
  { provide: WebVaultPromptService, useClass: WebVaultPromptService },
  { provide: VaultItemsTransferService, useClass: DefaultVaultItemsTransferService },
  { provide: VaultBatchBarService, useClass: VaultBatchBarService },
  { provide: ASSIGN_COLLECTIONS_DIALOG, useClass: AssignCollectionsWebDialogAdapter },
  { provide: BULK_DELETE_DIALOG, useClass: BulkDeleteDialogWebAdapter },
] as StaticProvider[];

/** The one route `reactRoute()` returns when an Angular fallback is given. */
function single(routes: Route[]): Route {
  return routes[0];
}

/** Every `VaultNextComponent` route: served by the `vault-next` React id. */
function vaultNextRoute(route: Omit<Route, "component">): Route {
  return single(
    reactRoute({
      ...route,
      reactId: "vault-next",
      react: VaultNextPage,
      angular: VaultNextComponent,
      reactComponentProviders: vaultNextReactProviders,
    }),
  );
}

const vfo1Guard = canAccessFeature(FeatureFlag.VFO1Foundation, true, "/vault", false);

/**
 * The unscoped vault keeps its `VFO1Foundation` split. Each side swaps to its React port on its
 * own id: `vault` for the legacy page, `vault-next` for the VFO1 one.
 */
const { component: legacyComponent, ...legacyOptions } = single(
  reactRoute({
    path: "",
    reactId: "vault",
    react: VaultPage,
    angular: VaultComponent,
    reactComponentProviders: vaultReactProviders,
    canActivate: [vaultFilterLegacyRedirectGuard],
    data: { titleId: "vaults" } satisfies RouteDataProperties,
  }),
);

const { component: flaggedComponent, ...flaggedOptions } = vaultNextRoute({
  path: "",
  // Filter memory only means anything to the VFO1 vault, so it hangs off the flagged route. That
  // keeps the pre-VFO1 vault from recording filters it can't read back.
  data: { titleId: "vaults", vaultFilterScope: true } satisfies RouteDataProperties &
    VaultScopeRouteData,
  // Order matters: the legacy rewrite runs first, so a pre-namespace URL's own filters win
  // over the remembered ones.
  canActivate: [vaultFilterLegacyRedirectGuard, vaultFilterRestoreGuard],
});

export const vaultRoutes: Routes = [
  ...featureFlaggedRoute({
    defaultComponent: legacyComponent!,
    flaggedComponent: flaggedComponent!,
    featureFlag: FeatureFlag.VFO1Foundation,
    routeOptions: legacyOptions,
    flaggedRouteOptions: flaggedOptions,
  }),
  vaultNextRoute({
    path: ":vaultId",
    canActivate: [vfo1Guard, vaultScopeGuard, vaultFilterRestoreGuard],
    data: { titleId: "vaults", vaultFilterScope: true } satisfies RouteDataProperties &
      VaultScopeRouteData,
  }),
  // An organization's "My items" collection. A page of the vault rather than one of its shared
  // folders, so it sits alongside the list rather than under it — see `MY_ITEMS_ROUTE`.
  vaultNextRoute({
    path: `:vaultId/${MY_ITEMS_ROUTE}`,
    canActivate: [vfo1Guard, vaultScopeGuard, vaultFilterRestoreGuard],
    data: {
      ...MY_ITEMS_ROUTE_DATA,
      titleId: "vaults",
      vaultFilterScope: true,
    } satisfies RouteDataProperties & VaultScopeRouteData,
  }),
  // An organization vault's shared folders.
  single(
    reactRoute({
      path: `:vaultId/${SHARED_FOLDERS_ROUTE}`,
      reactId: "shared-folders",
      react: SharedFoldersPage,
      angular: SharedFoldersComponent,
      canActivate: [vfo1Guard, organizationVaultGuard, vaultScopeGuard],
      data: { titleId: "sharedFolders" },
    }),
  ),
  // The shared folder a vault has been drilled into. Drilling deeper replaces the `:collectionId`
  // segment rather than adding to it — see `vaultScopeCommands`.
  vaultNextRoute({
    path: `:vaultId/${SHARED_FOLDERS_ROUTE}/:collectionId`,
    canActivate: [vfo1Guard, vaultScopeGuard, vaultFilterRestoreGuard],
    data: { titleId: "vaults", vaultFilterScope: true } satisfies RouteDataProperties &
      VaultScopeRouteData,
  }),
];

@NgModule({
  imports: [RouterModule.forChild(vaultRoutes)],
  exports: [RouterModule],
})
export class VaultRoutingModule {}
