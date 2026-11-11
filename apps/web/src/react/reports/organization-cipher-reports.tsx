import { organizationReport } from "./organization-report-scope";
import {
  ExposedPasswordsReportPage,
  InactiveTwoFactorReportPage,
  ReusedPasswordsReportPage,
  UnsecuredWebsitesReportPage,
  WeakPasswordsReportPage,
} from "./personal-cipher-reports";

export const OrganizationExposedPasswordsReportPage = organizationReport(
  ExposedPasswordsReportPage,
  "ExposedPasswordsOrganizationReport",
);
export const OrganizationReusedPasswordsReportPage = organizationReport(
  ReusedPasswordsReportPage,
  "ReusedPasswordsOrganizationReport",
);
export const OrganizationWeakPasswordsReportPage = organizationReport(
  WeakPasswordsReportPage,
  "WeakPasswordsReport",
);
export const OrganizationUnsecuredWebsitesReportPage = organizationReport(
  UnsecuredWebsitesReportPage,
  "UnsecuredWebsitesOrganizationReport",
);
export const OrganizationInactiveTwoFactorReportPage = organizationReport(
  InactiveTwoFactorReportPage,
  "InactiveTwoFactorOrganizationReport",
);
