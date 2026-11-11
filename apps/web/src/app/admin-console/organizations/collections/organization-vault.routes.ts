import { StaticProvider } from "@angular/core";
import { Routes } from "@angular/router";

import { reactRoute } from "@bitwarden/angular/react-bridge";
import { canAccessVaultTab } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  ASSIGN_COLLECTIONS_DIALOG,
  BULK_DELETE_DIALOG,
  BULK_EDIT_COLLECTION_ACCESS_DIALOG,
  CipherFormConfigService,
  RoutedVaultFilterBridgeService,
  RoutedVaultFilterService,
  VaultBatchBarService,
  VaultFilterServiceAbstraction,
} from "@bitwarden/vault";

import { OrgVaultPage } from "../../../../react/admin-console/collections";
import { AssignCollectionsWebDialogAdapter } from "../../../vault/components/assign-collections/assign-collections-web-dialog.adapter";
import { BulkDeleteDialogWebAdapter } from "../../../vault/individual-vault/bulk-action-dialogs/bulk-delete-dialog-web.adapter";
import { AdminConsoleCipherFormConfigService } from "../../../vault/org-vault/services/admin-console-cipher-form-config.service";
import { organizationPermissionsGuard } from "../guards/org-permissions.guard";

import { BulkEditCollectionAccessWebDialogAdapter } from "./bulk-collections-dialog/bulk-edit-collection-access-web-dialog.adapter";
import { DefaultVaultCollectionService } from "./services/default-vault-collection.service";
import { VaultCollectionService } from "./services/vault-collection.service";
import { VaultFilterService as OrganizationVaultFilterService } from "./vault-filter/vault-filter.service";
import { VaultComponent } from "./vault.component";

/**
 * `VaultComponent`'s own `providers`, minus the two action services (the React page uses its
 * React ports). They are created per page in the host's child injector, as a component's
 * providers are, so `RoutedVaultFilterService` sees the page's `ActivatedRoute`. No `deps`: the
 * injector uses each class's Angular factory, constructor parameters and `inject()` alike.
 * The batch bar (still Angular) injects the three dialog tokens, so they keep the Angular adapters.
 */
export const organizationVaultReactProviders = [
  { provide: RoutedVaultFilterService, useClass: RoutedVaultFilterService },
  { provide: RoutedVaultFilterBridgeService, useClass: RoutedVaultFilterBridgeService },
  { provide: CipherFormConfigService, useClass: AdminConsoleCipherFormConfigService },
  { provide: VaultCollectionService, useClass: DefaultVaultCollectionService },
  { provide: VaultBatchBarService, useClass: VaultBatchBarService },
  { provide: VaultFilterServiceAbstraction, useClass: OrganizationVaultFilterService },
  { provide: ASSIGN_COLLECTIONS_DIALOG, useClass: AssignCollectionsWebDialogAdapter },
  { provide: BULK_DELETE_DIALOG, useClass: BulkDeleteDialogWebAdapter },
  {
    provide: BULK_EDIT_COLLECTION_ACCESS_DIALOG,
    useClass: BulkEditCollectionAccessWebDialogAdapter,
  },
] as StaticProvider[];

export const organizationVaultRoutes: Routes = reactRoute({
  path: "",
  reactId: "organization-vault",
  react: OrgVaultPage,
  angular: VaultComponent,
  canActivate: [organizationPermissionsGuard(canAccessVaultTab)],
  reactComponentProviders: organizationVaultReactProviders,
  data: { titleId: "vaults" },
});
