import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { authGuard } from "@bitwarden/angular/auth/guards";
import { reactRoute } from "@bitwarden/angular/react-bridge";
import {
  canAccessAccessIntelligence,
  canAccessSettingsTab,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { isEnterpriseOrgGuard } from "@bitwarden/web-vault/app/admin-console/organizations/guards/is-enterprise-org.guard";
import { organizationPermissionsGuard } from "@bitwarden/web-vault/app/admin-console/organizations/guards/org-permissions.guard";
import { OrganizationLayoutComponent } from "@bitwarden/web-vault/app/admin-console/organizations/layouts/organization-layout.component";
import { deepLinkGuard } from "@bitwarden/web-vault/app/auth/guards/deep-link/deep-link.guard";

import { SsoManageComponent } from "../../auth/sso/sso-manage.component";
import { SsoManagePage } from "../../auth/sso/sso-manage.react";
import { MemberAccessReportComponent } from "../../dirt/reports/member-access-report/member-access-report.component";
import { MemberAccessReportPage } from "../../dirt/reports/member-access-report/member-access-report.react";

import {
  DeviceApprovalsComponent,
  deviceApprovalsReactProviders,
} from "./manage/device-approvals/device-approvals.component";
import { DeviceApprovalsPage } from "./manage/device-approvals/device-approvals.react";
import { DomainVerificationComponent } from "./manage/domain-verification/domain-verification.component";
import { DomainVerificationPage } from "./manage/domain-verification/domain-verification.react";
import { ScimComponent } from "./manage/scim.component";
import { ScimPage } from "./manage/scim.react";

const routes: Routes = [
  {
    path: "organizations/:organizationId",
    component: OrganizationLayoutComponent,
    canActivate: [deepLinkGuard(), authGuard, organizationPermissionsGuard()],
    children: [
      {
        path: "settings",
        canActivate: [organizationPermissionsGuard(canAccessSettingsTab)],
        children: [
          ...reactRoute({
            path: "domain-verification",
            reactId: "organization-domain-verification",
            react: DomainVerificationPage,
            angular: DomainVerificationComponent,
            canActivate: [organizationPermissionsGuard((org) => org.canManageDomainVerification)],
            data: { titleId: "claimedDomains" },
          }),
          ...reactRoute({
            path: "sso",
            reactId: "organization-sso",
            react: SsoManagePage,
            angular: SsoManageComponent,
            canActivate: [organizationPermissionsGuard((org) => org.canManageSso)],
            data: {
              titleId: "singleSignOn",
            },
          }),
          ...reactRoute({
            path: "scim",
            reactId: "organization-scim",
            react: ScimPage,
            angular: ScimComponent,
            canActivate: [organizationPermissionsGuard((org) => org.canManageScim)],
            data: { titleId: "scimV2" },
          }),
          ...reactRoute({
            path: "device-approvals",
            reactId: "organization-device-approvals",
            react: DeviceApprovalsPage,
            angular: DeviceApprovalsComponent,
            reactComponentProviders: deviceApprovalsReactProviders,
            canActivate: [organizationPermissionsGuard((org) => org.canManageDeviceApprovals)],
            data: { titleId: "deviceApprovals" },
          }),
        ],
      },
      {
        path: "reporting/reports",
        canActivate: [authGuard, organizationPermissionsGuard((org) => org.canAccessReports)],
        children: [
          ...reactRoute({
            path: "member-access-report",
            reactId: "organization-member-access-report",
            react: MemberAccessReportPage,
            angular: MemberAccessReportComponent,
            data: {
              titleId: "memberAccessReport",
            },
            canActivate: [isEnterpriseOrgGuard()],
          }),
        ],
      },
      {
        path: "access-intelligence",
        canActivate: [organizationPermissionsGuard(canAccessAccessIntelligence)],
        loadChildren: () =>
          import("../../dirt/access-intelligence/access-intelligence.module").then(
            (m) => m.AccessIntelligenceModule,
          ),
      },
      {
        path: "integrations",
        canActivate: [organizationPermissionsGuard((org) => org.canAccessIntegrations)],
        loadChildren: () =>
          import("../../dirt/organization-integrations/organization-integrations.module").then(
            (m) => m.OrganizationIntegrationsModule,
          ),
      },
      {
        path: "pam",
        loadChildren: () => import("../../pam/pam-routing.module").then((m) => m.PamRoutingModule),
      },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class OrganizationsRoutingModule {}
