import { Routes } from "@angular/router";

import { canAccessFeature } from "@bitwarden/angular/platform/guard/feature-flag.guard";
import { reactRoute } from "@bitwarden/angular/react-bridge";
import { canAccessReportingTab } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { EventsComponent } from "@bitwarden/web-vault/app/dirt/event-logs";

// eslint-disable-next-line no-restricted-imports -- Unit 15 React report routes.
import {
  OrganizationExposedPasswordsReportPage,
  OrganizationInactiveTwoFactorReportPage,
  OrganizationReusedPasswordsReportPage,
  OrganizationUnsecuredWebsitesReportPage,
  OrganizationWeakPasswordsReportPage,
} from "../../../../react/reports/organization-cipher-reports";
// eslint-disable-next-line no-restricted-imports -- Unit 15 React report route.
import { OrganizationEventsPage } from "../../../../react/reports/organization-events";
// eslint-disable-next-line no-restricted-imports -- Unit 15 React report route.
import { OrganizationPasskeyReportPage } from "../../../../react/reports/passkey-report";
// eslint-disable-next-line no-restricted-imports -- Unit 15 React report route providers.
import { organizationReportProviders } from "../../../../react/reports/report-providers";
// eslint-disable-next-line no-restricted-imports -- Unit 15 React report route.
import { OrganizationReportsHomePage } from "../../../../react/reports/reports-home";
// eslint-disable-next-line no-restricted-imports
import { ExposedPasswordsReportComponent } from "../../../dirt/reports/pages/organizations/exposed-passwords-report.component";
// eslint-disable-next-line no-restricted-imports
import { InactiveTwoFactorReportComponent } from "../../../dirt/reports/pages/organizations/inactive-two-factor-report.component";
// eslint-disable-next-line no-restricted-imports
import { OrgPasskeyReportComponent } from "../../../dirt/reports/pages/organizations/org-passkey-report.component";
// eslint-disable-next-line no-restricted-imports
import { ReusedPasswordsReportComponent } from "../../../dirt/reports/pages/organizations/reused-passwords-report.component";
// eslint-disable-next-line no-restricted-imports
import { UnsecuredWebsitesReportComponent } from "../../../dirt/reports/pages/organizations/unsecured-websites-report.component";
// eslint-disable-next-line no-restricted-imports
import { WeakPasswordsReportComponent } from "../../../dirt/reports/pages/organizations/weak-passwords-report.component";
import { isPaidOrgGuard } from "../guards/is-paid-org.guard";
import { organizationPermissionsGuard } from "../guards/org-permissions.guard";
import { organizationRedirectGuard } from "../guards/org-redirect.guard";

import { ReportsHomeComponent } from "./reports-home.component";

export const organizationReportingRoutes: Routes = [
  {
    path: "",
    canActivate: [organizationPermissionsGuard(canAccessReportingTab)],
    children: [
      {
        path: "",
        pathMatch: "full",
        canActivate: [organizationRedirectGuard(getReportRoute)],
        children: [], // This is required to make the auto redirect work,
      },
      ...reactRoute({
        path: "reports/exposed-passwords-report",
        reactId: "reports",
        reactComponentProviders: organizationReportProviders,
        react: OrganizationExposedPasswordsReportPage,
        canActivate: [organizationPermissionsGuard(), isPaidOrgGuard()],
        data: { titleId: "exposedPasswordsReport" },
      }),
      ...reactRoute({
        path: "reports/inactive-two-factor-report",
        reactId: "reports",
        reactComponentProviders: organizationReportProviders,
        react: OrganizationInactiveTwoFactorReportPage,
        canActivate: [organizationPermissionsGuard(), isPaidOrgGuard()],
        data: { titleId: "inactive2faReport" },
      }),
      ...reactRoute({
        path: "reports/reused-passwords-report",
        reactId: "reports",
        reactComponentProviders: organizationReportProviders,
        react: OrganizationReusedPasswordsReportPage,
        canActivate: [organizationPermissionsGuard(), isPaidOrgGuard()],
        data: { titleId: "reusedPasswordsReport" },
      }),
      ...reactRoute({
        path: "reports/unsecured-websites-report",
        reactId: "reports",
        reactComponentProviders: organizationReportProviders,
        react: OrganizationUnsecuredWebsitesReportPage,
        canActivate: [organizationPermissionsGuard(), isPaidOrgGuard()],
        data: { titleId: "unsecuredWebsitesReport" },
      }),
      ...reactRoute({
        path: "reports/weak-passwords-report",
        reactId: "reports",
        reactComponentProviders: organizationReportProviders,
        react: OrganizationWeakPasswordsReportPage,
        canActivate: [organizationPermissionsGuard(), isPaidOrgGuard()],
        data: { titleId: "weakPasswordsReport" },
      }),
      ...reactRoute({
        path: "reports/passkey-report",
        reactId: "reports",
        reactComponentProviders: organizationReportProviders,
        react: OrganizationPasskeyReportPage,
        canActivate: [
          organizationPermissionsGuard(),
          isPaidOrgGuard(),
          canAccessFeature(FeatureFlag.PasskeyLoginReport, true, "../reports", false),
        ],
        data: { titleId: "passkeyLoginReport" },
      }),
      ...reactRoute({
        path: "reports",
        pathMatch: "full",
        reactId: "reports",
        reactComponentProviders: organizationReportProviders,
        react: OrganizationReportsHomePage,
        canActivate: [organizationPermissionsGuard()],
        data: { titleId: "reports" },
      }),
      {
        path: "reports",
        component: ReportsHomeComponent,
        canActivate: [organizationPermissionsGuard()],
        data: {
          titleId: "reports",
        },
        children: [
          {
            path: "exposed-passwords-report",
            component: ExposedPasswordsReportComponent,
            data: {
              titleId: "exposedPasswordsReport",
            },
            canActivate: [isPaidOrgGuard()],
          },
          {
            path: "inactive-two-factor-report",
            component: InactiveTwoFactorReportComponent,
            data: {
              titleId: "inactive2faReport",
            },
            canActivate: [isPaidOrgGuard()],
          },
          {
            path: "reused-passwords-report",
            component: ReusedPasswordsReportComponent,
            data: {
              titleId: "reusedPasswordsReport",
            },
            canActivate: [isPaidOrgGuard()],
          },
          {
            path: "unsecured-websites-report",
            component: UnsecuredWebsitesReportComponent,
            data: {
              titleId: "unsecuredWebsitesReport",
            },
            canActivate: [isPaidOrgGuard()],
          },
          {
            path: "weak-passwords-report",
            component: WeakPasswordsReportComponent,
            data: {
              titleId: "weakPasswordsReport",
            },
            canActivate: [isPaidOrgGuard()],
          },
          {
            path: "passkey-report",
            component: OrgPasskeyReportComponent,
            data: {
              titleId: "passkeyLoginReport",
            },
            canActivate: [
              isPaidOrgGuard(),
              canAccessFeature(FeatureFlag.PasskeyLoginReport, true, "../reports", false),
            ],
          },
        ],
      },
      ...reactRoute({
        path: "events",
        reactId: "reports",
        react: OrganizationEventsPage,
        canActivate: [organizationPermissionsGuard((org) => org.canAccessEventLogs || org.isOwner)],
        data: { titleId: "eventLogs" },
      }),
      {
        path: "events",
        component: EventsComponent,
        canActivate: [organizationPermissionsGuard((org) => org.canAccessEventLogs || org.isOwner)],
        data: {
          titleId: "eventLogs",
        },
      },
    ],
  },
];

function getReportRoute(organization: Organization): string | undefined {
  if (organization.canAccessEventLogs) {
    return "events";
  }
  if (organization.canAccessReports) {
    return "reports";
  }
  return undefined;
}
