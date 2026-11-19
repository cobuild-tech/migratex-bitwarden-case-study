import { StaticProvider } from "@angular/core";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import { UserTypePipe } from "@bitwarden/angular/pipes/user-type.pipe";
import {
  LoginViaAuthRequestCacheService,
  TwoFactorAuthComponentCacheService,
  TwoFactorAuthEmailComponentCacheService,
} from "@bitwarden/auth/angular";
import {
  DefaultImportMetadataService,
  DefaultImportUpgradeMetadataService,
  ImportCollectionServiceAbstraction,
  ImportMetadataServiceAbstraction,
  ImportUpgradeMetadataServiceAbstraction,
} from "@bitwarden/importer-core";
import {
  ImportUpgradeProviders,
  ImporterProviders,
  SYSTEM_SERVICE_PROVIDER,
} from "@bitwarden/importer-ui";
import { ContainerProviderInput } from "@bitwarden/react-core";
import {
  DefaultSendFormConfigService,
  DefaultSendFormGenerationService,
  DefaultSendFormService,
  SendFormGenerationService,
  SendFormService,
} from "@bitwarden/send-ui";
import {
  ASSIGN_COLLECTIONS_DIALOG,
  BULK_DELETE_DIALOG,
  BULK_EDIT_COLLECTION_ACCESS_DIALOG,
  CipherFormConfigService,
  DefaultCipherFormConfigService,
  DefaultVaultItemsTransferService,
  RoutedVaultFilterBridgeService,
  RoutedVaultFilterService,
  VaultBatchBarService,
  VaultFilterServiceAbstraction,
  VaultItemsTransferService,
} from "@bitwarden/vault";
import { BulkEditCollectionAccessWebDialogAdapter } from "@bitwarden/web-vault/app/admin-console/organizations/collections/bulk-collections-dialog/bulk-edit-collection-access-web-dialog.adapter";
import { DefaultVaultCollectionService } from "@bitwarden/web-vault/app/admin-console/organizations/collections/services/default-vault-collection.service";
import { VaultCollectionService } from "@bitwarden/web-vault/app/admin-console/organizations/collections/services/vault-collection.service";
import { VaultFilterService as OrganizationVaultFilterService } from "@bitwarden/web-vault/app/admin-console/organizations/collections/vault-filter/vault-filter.service";
import { UserStatusPipe } from "@bitwarden/web-vault/app/admin-console/organizations/members/pipes/user-status.pipe";
import { MemberExportService } from "@bitwarden/web-vault/app/admin-console/organizations/members/services/member-export/member-export.service";
import { EmergencyAccessApiService } from "@bitwarden/web-vault/app/auth/emergency-access/services/emergency-access-api.service";
import { EmergencyAccessService } from "@bitwarden/web-vault/app/auth/emergency-access/services/emergency-access.service";
import { ImportCollectionAdminService } from "@bitwarden/web-vault/app/tools/import/import-collection-admin.service";
import { AssignCollectionsWebDialogAdapter } from "@bitwarden/web-vault/app/vault/components/assign-collections/assign-collections-web-dialog.adapter";
import { BulkDeleteDialogWebAdapter } from "@bitwarden/web-vault/app/vault/individual-vault/bulk-action-dialogs/bulk-delete-dialog-web.adapter";
import { WebIndividualVaultFilterService } from "@bitwarden/web-vault/app/vault/individual-vault/vault-filter/web-individual-vault-filter.service";
import { AdminConsoleCipherFormConfigService } from "@bitwarden/web-vault/app/vault/org-vault/services/admin-console-cipher-form-config.service";
import { WebVaultItemActionsService } from "@bitwarden/web-vault/app/vault/services/vault-item-actions.service";
import { WebVaultPromptService } from "@bitwarden/web-vault/app/vault/services/web-vault-prompt.service";

import { angularRouteScope, containerProviders } from "./angular-route-scope";

const asStatic = (providers: unknown[]) => providers as StaticProvider[];

/** `RoutedVaultFilterService` + bridge: they read `ActivatedRoute`/`Router`, so they run on the router views. */
const filterServices = [
  { provide: RoutedVaultFilterService, useClass: RoutedVaultFilterService },
  { provide: RoutedVaultFilterBridgeService, useClass: RoutedVaultFilterBridgeService },
];

/**
 * `VaultFilterModule` (imported by `OssModule`) provided this at the Angular root; the container
 * has no equivalent, so every page that needs the legacy filter tree gets its own.
 */
const individualVaultFilter = {
  provide: VaultFilterServiceAbstraction,
  useClass: WebIndividualVaultFilterService,
};

/** Providers of the personal report pages (`personalReportProviders`, mirrors `ReportsModule`). */
const personalReports = () =>
  angularRouteScope(
    "personal-reports",
    asStatic([
      { provide: CipherFormConfigService, useClass: DefaultCipherFormConfigService },
      ...filterServices,
      {
        provide: AdminConsoleCipherFormConfigService,
        useClass: AdminConsoleCipherFormConfigService,
      },
      individualVaultFilter,
    ]),
  );

/** `organizationReportProviders`: the org report pages' own component providers. */
const organizationReports = () =>
  angularRouteScope(
    "organization-reports",
    asStatic([
      {
        provide: AdminConsoleCipherFormConfigService,
        useClass: AdminConsoleCipherFormConfigService,
      },
      { provide: CipherFormConfigService, useClass: AdminConsoleCipherFormConfigService },
      ...filterServices,
      individualVaultFilter,
    ]),
  );

const loginViaAuthRequest = () =>
  angularRouteScope(
    "login-via-auth-request",
    asStatic([
      { provide: LoginViaAuthRequestCacheService, useClass: LoginViaAuthRequestCacheService },
    ]),
  );

/** Prefix every wrapped org-report page id: `organizationReport(<Page>,<logTag>)`. */
const orgReportId = (page: string, logTag: string) => `organizationReport(${page},${logTag})`;

/**
 * Per-page services of the OSS pages, keyed by page id (the React page export name, or
 * `organizationReport(Page,logTag)` for the org report wrappers). Each scope is built per call, so
 * every mount gets fresh instances. Pass to `createWebRouteSources(tree, loaders, scopes)`.
 */
export const WEB_ROUTE_SCOPES: Record<string, ContainerProviderInput[]> = {
  // oss-routing: auth/login-with-device (`reactComponentProviders`).
  LoginWithDevicePage: loginViaAuthRequest(),
  // oss-routing: auth/admin-approval-requested (`reactComponentProviders`).
  AdminApprovalRequestedPage: loginViaAuthRequest(),
  // oss-routing: auth/2fa; the component and its email child each provided a view cache.
  TwoFactorAuthPage: angularRouteScope(
    "two-factor-auth",
    asStatic([
      { provide: TwoFactorAuthComponentCacheService, useClass: TwoFactorAuthComponentCacheService },
      {
        provide: TwoFactorAuthEmailComponentCacheService,
        useClass: TwoFactorAuthEmailComponentCacheService,
      },
    ]),
  ),

  // vault-routing: `vault` with the legacy VaultComponent (`vaultReactProviders`). The two dialog
  // adapters need Angular's CDK DialogService; they resolve it from the Angular host.
  VaultPage: angularRouteScope(
    "vault",
    asStatic([
      ...filterServices,
      { provide: DefaultCipherFormConfigService, useClass: DefaultCipherFormConfigService },
      { provide: WebVaultPromptService, useClass: WebVaultPromptService },
      { provide: VaultItemsTransferService, useClass: DefaultVaultItemsTransferService },
      { provide: VaultBatchBarService, useClass: VaultBatchBarService },
      { provide: ASSIGN_COLLECTIONS_DIALOG, useClass: AssignCollectionsWebDialogAdapter },
      { provide: BULK_DELETE_DIALOG, useClass: BulkDeleteDialogWebAdapter },
      individualVaultFilter,
    ]),
  ),
  // vault-routing: `vault`, `vault/:vaultId`, `:vaultId/my-items`, `:vaultId/shared-folders/:collectionId`
  // (`vaultNextReactProviders`, every VaultNextComponent route).
  VaultNextPage: angularRouteScope(
    "vault-next",
    asStatic([
      ...filterServices,
      { provide: DefaultCipherFormConfigService, useClass: DefaultCipherFormConfigService },
      { provide: WebVaultItemActionsService, useClass: WebVaultItemActionsService },
      { provide: WebVaultPromptService, useClass: WebVaultPromptService },
      { provide: VaultItemsTransferService, useClass: DefaultVaultItemsTransferService },
      { provide: VaultBatchBarService, useClass: VaultBatchBarService },
      { provide: ASSIGN_COLLECTIONS_DIALOG, useClass: AssignCollectionsWebDialogAdapter },
      { provide: BULK_DELETE_DIALOG, useClass: BulkDeleteDialogWebAdapter },
      individualVaultFilter,
    ]),
  ),
  // oss-routing: settings/emergency-access/:id (the view dialog's `app-cipher-view`).
  EmergencyAccessViewPage: angularRouteScope(
    "emergency-access-view",
    asStatic([{ provide: CipherFormConfigService, useClass: DefaultCipherFormConfigService }]),
  ),
  // oss-routing: accept-emergency (`importProvidersFrom(EmergencyAccessModule)`).
  AcceptEmergencyPage: angularRouteScope(
    "accept-emergency",
    asStatic(
      [EmergencyAccessApiService, EmergencyAccessService].map((c) => ({ provide: c, useClass: c })),
    ),
  ),
  // oss-routing: sends (route `providers: [DefaultSendFormConfigService]` + `importProvidersFrom(SendFormModule)`).
  SendsPage: angularRouteScope(
    "sends",
    asStatic([
      { provide: DefaultSendFormConfigService, useClass: DefaultSendFormConfigService },
      { provide: SendFormService, useClass: DefaultSendFormService },
      { provide: SendFormGenerationService, useClass: DefaultSendFormGenerationService },
    ]),
  ),

  // oss-routing: tools/import/:importType (`ImportUpgradeProviders` + upgrade metadata).
  ImportControlsPage: containerProviders([
    ...ImportUpgradeProviders,
    {
      provide: ImportUpgradeMetadataServiceAbstraction,
      useClass: DefaultImportUpgradeMetadataService,
      deps: [SYSTEM_SERVICE_PROVIDER],
    },
  ]),
  // oss-routing: tools/import (legacy, `ImporterProviders` + metadata).
  LegacyImportPage: containerProviders([
    ...ImporterProviders,
    {
      provide: ImportMetadataServiceAbstraction,
      useClass: DefaultImportMetadataService,
      deps: [SYSTEM_SERVICE_PROVIDER],
    },
  ]),
  // organization-settings: organizations/:organizationId/settings/import.
  LegacyOrganizationImportPage: containerProviders([
    ...ImporterProviders,
    {
      provide: ImportMetadataServiceAbstraction,
      useClass: DefaultImportMetadataService,
      deps: [SYSTEM_SERVICE_PROVIDER],
    },
    {
      provide: ImportCollectionServiceAbstraction,
      useClass: ImportCollectionAdminService,
      deps: [CollectionAdminService],
    },
  ]),

  // oss-routing: reports, reports/*-report (`personalReportProviders`, route-level).
  BreachReportPage: personalReports(),
  ReusedPasswordsReportPage: personalReports(),
  WeakPasswordsReportPage: personalReports(),
  ExposedPasswordsReportPage: personalReports(),
  UnsecuredWebsitesReportPage: personalReports(),
  InactiveTwoFactorReportPage: personalReports(),
  PasskeyReportPage: personalReports(),
  PersonalReportsHomePage: personalReports(),

  // organization-reporting: organizations/:organizationId/reporting/reports/* (`organizationReportProviders`).
  [orgReportId("ExposedPasswordsReportPage", "ExposedPasswordsOrganizationReport")]:
    organizationReports(),
  [orgReportId("InactiveTwoFactorReportPage", "InactiveTwoFactorOrganizationReport")]:
    organizationReports(),
  [orgReportId("ReusedPasswordsReportPage", "ReusedPasswordsOrganizationReport")]:
    organizationReports(),
  [orgReportId("UnsecuredWebsitesReportPage", "UnsecuredWebsitesOrganizationReport")]:
    organizationReports(),
  [orgReportId("WeakPasswordsReportPage", "WeakPasswordsReport")]: organizationReports(),
  OrganizationPasskeyReportPage: organizationReports(),
  OrganizationReportsHomePage: organizationReports(),

  // organization-vault.routes: organizations/:organizationId/vault (`organizationVaultReactProviders`).
  OrgVaultPage: angularRouteScope(
    "organization-vault",
    asStatic([
      ...filterServices,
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
    ]),
  ),

  // members.routes: organizations/:organizationId/members (route `providers`).
  MembersPage: angularRouteScope(
    "organization-members",
    asStatic([
      { provide: UserTypePipe, useClass: UserTypePipe },
      { provide: UserStatusPipe, useClass: UserStatusPipe },
      { provide: MemberExportService, useClass: MemberExportService },
    ]),
  ),
};
