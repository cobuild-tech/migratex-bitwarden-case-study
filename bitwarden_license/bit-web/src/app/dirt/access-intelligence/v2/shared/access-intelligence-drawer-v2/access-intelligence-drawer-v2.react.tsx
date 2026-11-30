import { DrawerType } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/drawer-state.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/logging";
import { Dialog, Link, Typography, useDialogData } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { ExportHelper } from "@bitwarden/vault-export-core";
import { exportToCSV } from "@bitwarden/web-vault/app/dirt/reports/report-utils";

import {
  DrawerApplicationData,
  DrawerContentData,
  DrawerMemberData,
} from "../../models/drawer-content-data.types";

/** React port of `AccessIntelligenceDrawerV2Component` (opened via `openDrawer`). */
export function AccessIntelligenceDrawerV2() {
  const { t } = useI18n();
  const data = useDialogData<DrawerContentData>();
  const fileDownloadService = useService(FileDownloadService);
  const logService = useService(LogService);

  const downloadAtRiskMembers = () => {
    try {
      if (
        data.type !== DrawerType.OrgAtRiskMembers &&
        data.type !== DrawerType.CriticalAtRiskMembers
      ) {
        return;
      }
      const members = data.members;
      if (!members || members.length === 0) {
        return;
      }
      fileDownloadService.download({
        fileName: ExportHelper.getFileName("at-risk-members"),
        blobData: exportToCSV(members, {
          email: t("email"),
          atRiskApplicationCount: t("atRiskApplications"),
        }),
        blobOptions: { type: "text/plain" },
      });
    } catch (error) {
      logService.error("Failed to download at-risk members", error);
    }
  };

  const downloadAtRiskApplications = () => {
    try {
      if (data.type !== DrawerType.OrgAtRiskApps && data.type !== DrawerType.CriticalAtRiskApps) {
        return;
      }
      const applications = data.applications;
      if (!applications || applications.length === 0) {
        return;
      }
      fileDownloadService.download({
        fileName: ExportHelper.getFileName("at-risk-applications"),
        blobData: exportToCSV(applications, {
          applicationName: t("application"),
          atRiskPasswordCount: t("atRiskPasswords"),
        }),
        blobOptions: { type: "text/plain" },
      });
    } catch (error) {
      logService.error("Failed to download at-risk applications", error);
    }
  };

  const downloadLink = (onClick: () => void) => (
    <Link
      as="button"
      type="button"
      className="tw-my-4 tw-font-bold tw-block"
      startIcon="bwi-download"
      onClick={onClick}
    >
      {t("downloadCSV")}
    </Link>
  );

  const header = (left: string, right: string) => (
    <div className="tw-flex tw-justify-between tw-mt-2 tw-text-muted">
      <Typography as="div" variant="body2" className="tw-font-bold">
        {left}
      </Typography>
      <Typography as="div" variant="body2" className="tw-font-bold">
        {right}
      </Typography>
    </div>
  );

  // Org-wide and critical at-risk members share one template.
  const membersView = (members: DrawerMemberData[] | undefined) => {
    const count = members?.length ?? 0;
    return (
      <Dialog size="small" titleContent={<span>{t("atRiskMembersWithCount", count)}</span>}>
        <Typography as="span" variant="body2" className="tw-text-muted">
          {t(count > 0 ? "atRiskMemberDescription" : "atRiskMembersDescriptionNone")}
        </Typography>
        {count > 0 && (
          <>
            {downloadLink(downloadAtRiskMembers)}
            {header(t("email"), t("atRiskApplications"))}
            {members!.map((member) => (
              <div key={member.email} className="tw-flex tw-justify-between tw-mt-2">
                <div>{member.email}</div>
                <div>{member.atRiskApplicationCount}</div>
              </div>
            ))}
          </>
        )}
      </Dialog>
    );
  };

  // Org-wide and critical at-risk apps share one template.
  const appsView = (applications: DrawerApplicationData[] | undefined) => {
    const count = applications?.length ?? 0;
    return (
      <Dialog size="small" titleContent={<span>{t("atRiskApplicationsWithCount", count)}</span>}>
        <Typography as="span" variant="body2" className="tw-text-muted">
          {t(count > 0 ? "atRiskApplicationsDescription" : "atRiskApplicationsDescriptionNone")}
        </Typography>
        {count > 0 && (
          <>
            {downloadLink(downloadAtRiskApplications)}
            {header(t("application"), t("atRiskPasswords"))}
            {applications!.map((app) => (
              <div key={app.applicationName} className="tw-flex tw-justify-between tw-mt-2">
                <div>{app.applicationName}</div>
                <div>{app.atRiskPasswordCount}</div>
              </div>
            ))}
          </>
        )}
      </Dialog>
    );
  };

  switch (data.type) {
    case DrawerType.OrgAtRiskMembers:
    case DrawerType.CriticalAtRiskMembers:
      return membersView(data.members);
    case DrawerType.OrgAtRiskApps:
    case DrawerType.CriticalAtRiskApps:
      return appsView(data.applications);
    case DrawerType.AppAtRiskMembers: {
      const count = data.members?.length ?? 0;
      return (
        <Dialog size="small" titleContent={<span>{data.applicationName}</span>}>
          <Typography as="div" variant="body1" className="tw-mb-2">
            {t("atRiskMembersWithCount", count)}
          </Typography>
          <Typography as="div" variant="body2" className="tw-text-muted tw-mb-2">
            {t(
              count > 0 ? "atRiskMembersDescriptionWithApp" : "atRiskMembersDescriptionWithAppNone",
              data.applicationName,
            )}
          </Typography>
          <div className="tw-mt-1">
            {data.members?.map((member) => (
              <div key={member.email}>{member.email}</div>
            ))}
          </div>
        </Dialog>
      );
    }
    default:
      return null;
  }
}
