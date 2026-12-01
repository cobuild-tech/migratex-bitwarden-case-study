import {
  CollectionAdminService,
  CollectionService,
  OrganizationUserApiService,
} from "@bitwarden/admin-console/common";
import { TwoFactorAuthEmailComponentCacheService } from "@bitwarden/auth/angular/two-factor-auth/child-components/two-factor-auth-email/two-factor-auth-email-component-cache.service";
import { TwoFactorAuthComponentCacheService } from "@bitwarden/auth/angular/two-factor-auth/two-factor-auth-component-cache.service";
import { LoginViaAuthRequestCacheService } from "@bitwarden/auth/common/services/auth-request/default-login-via-auth-request-cache.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { EventCollectionService } from "@bitwarden/common/dirt/event-logs";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { AppActivatedRoute, AppRouter } from "@bitwarden/common/platform/navigation";
import { StateProvider } from "@bitwarden/common/platform/state";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService as AngularDialogService } from "@bitwarden/components/dialog/dialog.contract";
import { ToastService as AngularToastService } from "@bitwarden/components/toast/toast.service";
import {
  DefaultImportMetadataService,
  DefaultImportUpgradeMetadataService,
  ImportCollectionServiceAbstraction,
  ImportMetadataServiceAbstraction,
  ImportUpgradeMetadataServiceAbstraction,
} from "@bitwarden/importer-core";
import { ImportUpgradeProviders } from "@bitwarden/importer-ui/import-upgrade-providers";
import {
  ImporterProviders,
  SYSTEM_SERVICE_PROVIDER,
} from "@bitwarden/importer-ui/importer-providers";
import { LogService } from "@bitwarden/logging";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { ContainerProviderInput } from "@bitwarden/react-core";
import { SendFormGenerationService } from "@bitwarden/send-ui/send-form/abstractions/send-form-generation.service";
import { SendFormService } from "@bitwarden/send-ui/send-form/abstractions/send-form.service";
import { DefaultSendFormConfigService } from "@bitwarden/send-ui/send-form/services/default-send-form-config.service";
import { DefaultSendFormGenerationService } from "@bitwarden/send-ui/send-form/services/default-send-form-generation.service";
import { DefaultSendFormService } from "@bitwarden/send-ui/send-form/services/default-send-form.service";
import { VaultFilterService as VaultFilterServiceAbstraction } from "@bitwarden/vault/abstractions/vault-filter.service";
import { VaultItemsTransferService } from "@bitwarden/vault/abstractions/vault-items-transfer.service";
import { CipherFormConfigService } from "@bitwarden/vault/cipher-form/abstractions/cipher-form-config.service";
import { DefaultCipherFormConfigService } from "@bitwarden/vault/cipher-form/services/default-cipher-form-config.service";
import {
  createAssignCollectionsDialogAdapter,
  createBulkDeleteDialogAdapter,
} from "@bitwarden/vault/react/collection-folder-dialogs";
import { BulkDeleteService } from "@bitwarden/vault/services/bulk-delete.service";
import { DefaultVaultItemsTransferService } from "@bitwarden/vault/services/default-vault-items-transfer.service";
import { RoutedVaultFilterBridgeService } from "@bitwarden/vault/services/routed-vault-filter-bridge.service";
import { RoutedVaultFilterService } from "@bitwarden/vault/services/routed-vault-filter.service";
import { VaultBatchBarService } from "@bitwarden/vault/services/vault-batch-bar.service";
import { Vfo1TerminologyService } from "@bitwarden/vault/services/vfo1-terminology.service";
import { ASSIGN_COLLECTIONS_DIALOG } from "@bitwarden/vault/tokens/assign-collections-dialog.token";
import { BULK_DELETE_DIALOG } from "@bitwarden/vault/tokens/bulk-delete-dialog.token";
import { BULK_EDIT_COLLECTION_ACCESS_DIALOG } from "@bitwarden/vault/tokens/bulk-edit-collection-access-dialog.token";
import { DefaultVaultCollectionService } from "@bitwarden/web-vault/app/admin-console/organizations/collections/services/default-vault-collection.service";
import { VaultCollectionService } from "@bitwarden/web-vault/app/admin-console/organizations/collections/services/vault-collection.service";
import { VaultFilterService as OrganizationVaultFilterService } from "@bitwarden/web-vault/app/admin-console/organizations/collections/vault-filter/vault-filter.service";
import { MemberExportService } from "@bitwarden/web-vault/app/admin-console/organizations/members/services/member-export/member-export.service";
import {
  UserStatusFormatter,
  UserTypeFormatter,
} from "@bitwarden/web-vault/app/admin-console/organizations/members/services/member-export/user-label-formatters";
import { ImportCollectionAdminService } from "@bitwarden/web-vault/app/tools/import/import-collection-admin.service";
import { WebIndividualVaultFilterService } from "@bitwarden/web-vault/app/vault/individual-vault/vault-filter/web-individual-vault-filter.service";
import { AdminConsoleCipherFormConfigService } from "@bitwarden/web-vault/app/vault/org-vault/services/admin-console-cipher-form-config.service";
import { WebVaultItemActionsService } from "@bitwarden/web-vault/app/vault/services/vault-item-actions.service";
import { WebVaultPromptService } from "@bitwarden/web-vault/app/vault/services/web-vault-prompt.service";

import { createBulkEditCollectionAccessAdapter } from "../../admin-console/collections/use-vault-collection-dialogs";

import { containerProviders, containerScope, ScopedClassProvider } from "./container-scope";

/** Constructor of `VaultFilterService` (`@bitwarden/vault`) and its subclasses. */
const vaultFilterDeps = [
  OrganizationService,
  FolderService,
  CipherService,
  PolicyService,
  I18nService,
  StateProvider,
  CollectionService,
  AccountService,
  ConfigService,
  Vfo1TerminologyService,
];

/** `RoutedVaultFilterService` + bridge, on the current route and the app router. */
const filterServices: ScopedClassProvider[] = [
  {
    provide: RoutedVaultFilterService,
    useClass: RoutedVaultFilterService,
    deps: [AppActivatedRoute],
  },
  {
    provide: RoutedVaultFilterBridgeService,
    useClass: RoutedVaultFilterBridgeService,
    deps: [AppRouter, RoutedVaultFilterService, VaultFilterServiceAbstraction],
  },
];

/**
 * `VaultFilterModule` (imported by `OssModule`) provided this at the Angular root; the container
 * has no equivalent, so every page that needs the legacy filter tree gets its own.
 */
const individualVaultFilter: ScopedClassProvider = {
  provide: VaultFilterServiceAbstraction,
  useClass: WebIndividualVaultFilterService,
  deps: vaultFilterDeps,
};

const itemsTransfer: ScopedClassProvider = {
  provide: VaultItemsTransferService,
  useClass: DefaultVaultItemsTransferService,
  deps: [
    CipherService,
    PolicyService,
    OrganizationService,
    CollectionService,
    LogService,
    I18nService,
    AngularDialogService,
    AngularToastService,
    EventCollectionService,
    OrganizationUserApiService,
    SyncService,
  ],
};

/**
 * The vault pages' `ASSIGN_COLLECTIONS_DIALOG` / `BULK_DELETE_DIALOG` (and, in the org vault,
 * `BULK_EDIT_COLLECTION_ACCESS_DIALOG`), on the React dialogs that replaced the web adapters.
 */
const vaultDialogTokens = (withCollectionAccess: boolean): ContainerProviderInput[] => [
  {
    provide: ASSIGN_COLLECTIONS_DIALOG,
    useFactory: createAssignCollectionsDialogAdapter,
    deps: [DialogService],
  },
  {
    provide: BULK_DELETE_DIALOG,
    useFactory: (
      dialogService: DialogService,
      toast: ToastService,
      i18n: I18nService,
      bulkDelete: BulkDeleteService,
      vfo1Terminology: Vfo1TerminologyService,
    ) =>
      createBulkDeleteDialogAdapter({
        dialogService,
        toast,
        t: (key, ...args) => i18n.t(key, ...args),
        bulkDelete,
        vfo1: () => vfo1Terminology.enabled(),
      }),
    deps: [DialogService, ToastService, I18nService, BulkDeleteService, Vfo1TerminologyService],
  },
  ...(withCollectionAccess
    ? [
        {
          provide: BULK_EDIT_COLLECTION_ACCESS_DIALOG,
          useFactory: createBulkEditCollectionAccessAdapter,
          deps: [DialogService],
        },
      ]
    : []),
];

/** Providers of the personal report pages (`personalReportProviders`, mirrors `ReportsModule`). */
const personalReports = () =>
  containerScope("personal-reports", [
    { provide: CipherFormConfigService, useClass: DefaultCipherFormConfigService },
    ...filterServices,
    { provide: AdminConsoleCipherFormConfigService, useClass: AdminConsoleCipherFormConfigService },
    individualVaultFilter,
  ]);

/** `organizationReportProviders`: the org report pages' own component providers. */
const organizationReports = () =>
  containerScope("organization-reports", [
    { provide: AdminConsoleCipherFormConfigService, useClass: AdminConsoleCipherFormConfigService },
    { provide: CipherFormConfigService, useClass: AdminConsoleCipherFormConfigService },
    ...filterServices,
    individualVaultFilter,
  ]);

const loginViaAuthRequest = () =>
  containerScope("login-via-auth-request", [
    { provide: LoginViaAuthRequestCacheService, useClass: LoginViaAuthRequestCacheService },
  ]);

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
  TwoFactorAuthPage: containerScope("two-factor-auth", [
    { provide: TwoFactorAuthComponentCacheService, useClass: TwoFactorAuthComponentCacheService },
    {
      provide: TwoFactorAuthEmailComponentCacheService,
      useClass: TwoFactorAuthEmailComponentCacheService,
    },
  ]),

  // vault-routing: `vault` with the legacy VaultComponent (`vaultReactProviders`).
  VaultPage: [
    ...containerScope("vault", [
      ...filterServices,
      { provide: DefaultCipherFormConfigService, useClass: DefaultCipherFormConfigService },
      { provide: WebVaultPromptService, useClass: WebVaultPromptService },
      itemsTransfer,
      { provide: VaultBatchBarService, useClass: VaultBatchBarService },
      individualVaultFilter,
    ]),
    ...vaultDialogTokens(false),
  ],
  // vault-routing: `vault`, `vault/:vaultId`, `:vaultId/my-items`, `:vaultId/shared-folders/:collectionId`
  // (`vaultNextReactProviders`, every VaultNextComponent route).
  VaultNextPage: [
    ...containerScope("vault-next", [
      ...filterServices,
      { provide: DefaultCipherFormConfigService, useClass: DefaultCipherFormConfigService },
      { provide: WebVaultItemActionsService, useClass: WebVaultItemActionsService },
      { provide: WebVaultPromptService, useClass: WebVaultPromptService },
      itemsTransfer,
      { provide: VaultBatchBarService, useClass: VaultBatchBarService },
      individualVaultFilter,
    ]),
    ...vaultDialogTokens(false),
  ],
  // oss-routing: settings/emergency-access/:id (the view dialog's `app-cipher-view`).
  EmergencyAccessViewPage: containerScope("emergency-access-view", [
    { provide: CipherFormConfigService, useClass: DefaultCipherFormConfigService },
  ]),
  // oss-routing: accept-emergency (`importProvidersFrom(EmergencyAccessModule)`). The container
  // already provides both services with the same construction.
  AcceptEmergencyPage: [],
  // oss-routing: sends (route `providers: [DefaultSendFormConfigService]` + `importProvidersFrom(SendFormModule)`).
  SendsPage: containerScope("sends", [
    { provide: DefaultSendFormConfigService, useClass: DefaultSendFormConfigService },
    { provide: SendFormService, useClass: DefaultSendFormService },
    {
      provide: SendFormGenerationService,
      useClass: DefaultSendFormGenerationService,
      deps: [AngularDialogService],
    },
  ]),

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
  OrgVaultPage: [
    ...containerScope("organization-vault", [
      ...filterServices,
      { provide: CipherFormConfigService, useClass: AdminConsoleCipherFormConfigService },
      { provide: VaultCollectionService, useClass: DefaultVaultCollectionService },
      { provide: VaultBatchBarService, useClass: VaultBatchBarService },
      {
        provide: VaultFilterServiceAbstraction,
        useClass: OrganizationVaultFilterService,
        deps: vaultFilterDeps,
      },
    ]),
    ...vaultDialogTokens(true),
  ],

  // members.routes: organizations/:organizationId/members (route `providers`).
  MembersPage: containerScope("organization-members", [
    { provide: UserTypeFormatter, useClass: UserTypeFormatter, deps: [I18nService] },
    { provide: UserStatusFormatter, useClass: UserStatusFormatter, deps: [I18nService] },
    { provide: MemberExportService, useClass: MemberExportService },
  ]),
};
