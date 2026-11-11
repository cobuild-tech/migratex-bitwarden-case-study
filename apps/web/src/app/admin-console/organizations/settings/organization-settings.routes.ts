import { inject } from "@angular/core";
import { Routes } from "@angular/router";
import { map } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import { reactRoute } from "@bitwarden/angular/react-bridge";
import { canAccessSettingsTab } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import {
  DefaultImportMetadataService,
  ImportCollectionServiceAbstraction,
  ImportMetadataServiceAbstraction,
} from "@bitwarden/importer-core";
import { ImporterProviders, SYSTEM_SERVICE_PROVIDER } from "@bitwarden/importer-ui";
import { safeProvider } from "@bitwarden/ui-common";

import { OrganizationAccountPage } from "../../../../react/admin-console/organization-account";
import { PoliciesPage } from "../../../../react/admin-console/policies/policies-page";
import {
  LegacyOrganizationImportPage,
  OrganizationImportSourcePage,
} from "../../../../react/importer/import-pages";
import { OrganizationTwoFactorSetupPage } from "../../../../react/settings/two-factor";
import { OrganizationExportPage } from "../../../../react/tools/export-page";
import { ImportCollectionAdminService } from "../../../tools/import/import-collection-admin.service";
import { ImportSourceSelectOrgComponent } from "../../../tools/import/import-source-select-org.component";
import { OrgImportComponent } from "../../../tools/import/org-import.component";
import { OrganizationVaultExportComponent } from "../../../tools/vault-export/org-vault-export.component";
import { organizationPermissionsGuard } from "../../organizations/guards/org-permissions.guard";
import { organizationRedirectGuard } from "../../organizations/guards/org-redirect.guard";
import { PoliciesComponent, PoliciesDeactivateGuard } from "../../organizations/policies";

import { AccountComponent } from "./account.component";
import { TwoFactorSetupComponent } from "./two-factor-setup.component";

export const organizationSettingsRoutes: Routes = [
  {
    path: "",
    canActivate: [organizationPermissionsGuard(canAccessSettingsTab)],
    children: [
      {
        path: "",
        pathMatch: "full",
        canActivate: [organizationRedirectGuard(getSettingsRoute)],
        children: [], // This is required to make the auto redirect work,
      },
      ...reactRoute({
        path: "account",
        reactId: "organization-account",
        react: OrganizationAccountPage,
        angular: AccountComponent,
        canActivate: [organizationPermissionsGuard((o) => o.isOwner)],
        data: {
          titleId: "organizationInfo",
        },
      }),
      ...reactRoute({
        path: "two-factor",
        reactId: "organization-two-factor",
        react: OrganizationTwoFactorSetupPage,
        angular: TwoFactorSetupComponent,
        canActivate: [organizationPermissionsGuard((o) => o.use2fa && o.isOwner)],
        data: {
          titleId: "twoStepLogin",
        },
      }),
      ...reactRoute({
        path: "policies",
        reactId: "organization-policies",
        react: PoliciesPage,
        angular: PoliciesComponent,
        canActivate: [organizationPermissionsGuard((org) => org.canManagePolicies)],
        canDeactivate: [PoliciesDeactivateGuard],
        data: {
          titleId: "policies",
        },
      }),
      {
        path: "tools",
        children: [
          ...reactRoute({
            path: "import",
            reactId: "import",
            react: OrganizationImportSourcePage,
            angular: ImportSourceSelectOrgComponent,
            canMatch: [
              () =>
                inject(ConfigService)
                  .getFeatureFlag$(FeatureFlag.ImportUpgrade)
                  .pipe(map((flagValue) => flagValue === true)),
            ],
            canActivate: [organizationPermissionsGuard((org) => org.canAccessImport)],
            data: {
              titleId: "importNoun",
            },
          }),
          ...reactRoute({
            path: "import",
            reactId: "import",
            react: LegacyOrganizationImportPage,
            angular: OrgImportComponent,
            canActivate: [organizationPermissionsGuard((org) => org.canAccessImport)],
            reactProviders: [
              ...ImporterProviders,
              safeProvider({
                provide: ImportMetadataServiceAbstraction,
                useClass: DefaultImportMetadataService,
                deps: [SYSTEM_SERVICE_PROVIDER],
              }),
              safeProvider({
                provide: ImportCollectionServiceAbstraction,
                useClass: ImportCollectionAdminService,
                deps: [CollectionAdminService],
              }),
            ],
            data: {
              titleId: "importNoun",
            },
          }),
          ...reactRoute({
            path: "export",
            reactId: "vault-export",
            react: OrganizationExportPage,
            angular: OrganizationVaultExportComponent,
            canActivate: [organizationPermissionsGuard((org) => org.canAccessExport)],
            data: {
              titleId: "exportNoun",
            },
          }),
        ],
      },
    ],
  },
];

function getSettingsRoute(organization: Organization) {
  if (organization.isOwner) {
    return "account";
  }
  if (organization.canManagePolicies) {
    return "policies";
  }
  if (organization.canAccessImport) {
    return ["tools", "import"];
  }
  if (organization.canManageSso) {
    return "sso";
  }
  if (organization.canManageScim) {
    return "scim";
  }
  if (organization.canManageDeviceApprovals) {
    return "device-approvals";
  }

  return "/";
}
