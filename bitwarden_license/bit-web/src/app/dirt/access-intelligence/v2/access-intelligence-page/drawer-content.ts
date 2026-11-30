import {
  AccessReportView,
  MemberRegistryEntryView,
} from "@bitwarden/bit-common/dirt/access-intelligence/models";
import {
  DrawerState,
  DrawerType,
} from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/drawer-state.service";

import {
  AppAtRiskMembersData,
  CriticalAtRiskAppsData,
  CriticalAtRiskMembersData,
  DrawerContentData,
  DrawerMemberData,
  OrgAtRiskAppsData,
  OrgAtRiskMembersData,
} from "../models/drawer-content-data.types";

/*
 * Drawer content derivation for the v2 access-intelligence page, framework-free so the Angular
 * page and its React port (u28 package h) share one implementation. Moved verbatim from
 * `AccessIntelligencePageComponent`.
 */

/** Derives drawer content from the drawer state and report; `null` closes the drawer. */
export function buildDrawerContent(
  drawerState: Pick<DrawerState, "open" | "type" | "invokerId">,
  report: AccessReportView | null | undefined,
): DrawerContentData | null {
  if (!drawerState.open || !report) {
    return null;
  }

  switch (drawerState.type) {
    case DrawerType.AppAtRiskMembers:
      return getAppAtRiskMembersContent(report, drawerState.invokerId);
    case DrawerType.OrgAtRiskMembers:
      return getOrgAtRiskMembersContent(report);
    case DrawerType.OrgAtRiskApps:
      return getOrgAtRiskAppsContent(report);
    case DrawerType.CriticalAtRiskMembers:
      return getCriticalAtRiskMembersContent(report);
    case DrawerType.CriticalAtRiskApps:
      return getCriticalAtRiskAppsContent(report);
    default:
      return null;
  }
}

/** Builds drawer content for a specific application's at-risk members. */
export function getAppAtRiskMembersContent(
  report: AccessReportView,
  applicationName: string,
): AppAtRiskMembersData | null {
  const app = report.getApplicationByName(applicationName);
  if (!app) {
    return null;
  }

  const members = app.getAtRiskMembers(report.memberRegistry);
  return {
    type: DrawerType.AppAtRiskMembers,
    applicationName: app.applicationName,
    members: mapMembersToDrawerData(members, report),
  };
}

/** Builds drawer content for organization-wide at-risk members, deduplicated across apps. */
export function getOrgAtRiskMembersContent(report: AccessReportView): OrgAtRiskMembersData {
  const members = report.getAtRiskMembers();
  return {
    type: DrawerType.OrgAtRiskMembers,
    members: mapMembersToDrawerData(members, report),
  };
}

/** Derives organization-wide at-risk applications drawer content. */
export function getOrgAtRiskAppsContent(report: AccessReportView): OrgAtRiskAppsData {
  return {
    type: DrawerType.OrgAtRiskApps,
    applications: report.getAtRiskApplications().map((app) => ({
      applicationName: app.applicationName,
      atRiskPasswordCount: app.atRiskPasswordCount,
    })),
  };
}

/** Derives critical applications' at-risk members drawer content. */
export function getCriticalAtRiskMembersContent(
  report: AccessReportView,
): CriticalAtRiskMembersData {
  const members = report.getCriticalAtRiskMembers();
  return {
    type: DrawerType.CriticalAtRiskMembers,
    members: members.map((member) => ({
      email: member.email,
      atRiskApplicationCount: report.getAtRiskApplicationCountForMember(member.id, {
        criticalOnly: true,
      }),
    })),
  };
}

/** Derives critical applications' at-risk apps drawer content. */
export function getCriticalAtRiskAppsContent(report: AccessReportView): CriticalAtRiskAppsData {
  return {
    type: DrawerType.CriticalAtRiskApps,
    applications: report.getCriticalAtRiskApplications().map((app) => ({
      applicationName: app.applicationName,
      atRiskPasswordCount: app.atRiskPasswordCount,
    })),
  };
}

/** Maps member registry entries to the data shape expected by the drawer component. */
export function mapMembersToDrawerData(
  members: MemberRegistryEntryView[],
  report: AccessReportView,
): DrawerMemberData[] {
  return members.map((member) => ({
    email: member.email,
    atRiskApplicationCount: report.getAtRiskApplicationCountForMember(member.id),
  }));
}
