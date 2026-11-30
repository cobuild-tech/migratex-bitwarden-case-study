import {
  DrawerDetails,
  DrawerType,
} from "@bitwarden/bit-common/dirt/reports/risk-insights/models/drawer-models.types";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/logging";
import { Dialog, Link, Typography, useDialogData } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { ExportHelper } from "@bitwarden/vault-export-core";
import { exportToCSV } from "@bitwarden/web-vault/app/dirt/reports/report-utils";

/** React port of `RiskInsightsDrawerDialogComponent` (v1 drawer, opened via `openDrawer`). */
export function RiskInsightsDrawerDialog() {
  const { t } = useI18n();
  const d = useDialogData<DrawerDetails>();
  const fileDownloadService = useService(FileDownloadService);
  const logService = useService(LogService);

  const downloadAtRiskMembers = () => {
    try {
      if (
        !d.open ||
        d.activeDrawerType !== DrawerType.OrgAtRiskMembers ||
        !d.atRiskMemberDetails ||
        d.atRiskMemberDetails.length === 0
      ) {
        return;
      }
      fileDownloadService.download({
        fileName: ExportHelper.getFileName("at-risk-members"),
        blobData: exportToCSV(d.atRiskMemberDetails, {
          email: t("email"),
          atRiskPasswordCount: t("atRiskApplications"),
        }),
        blobOptions: { type: "text/plain" },
      });
    } catch (error) {
      logService.error("Failed to download at-risk members", error);
    }
  };

  const downloadAtRiskApplications = () => {
    try {
      if (
        !d.open ||
        d.activeDrawerType !== DrawerType.OrgAtRiskApps ||
        !d.atRiskAppDetails ||
        d.atRiskAppDetails.length === 0
      ) {
        return;
      }
      fileDownloadService.download({
        fileName: ExportHelper.getFileName("at-risk-applications"),
        blobData: exportToCSV(d.atRiskAppDetails, {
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
      onClick={onClick}
      startIcon="bwi-download"
    >
      {t("downloadCSV")}
    </Link>
  );

  const header = (left: string, right: string) => (
    <div className="tw-flex tw-justify-between tw-mt-2 tw-text-muted" data-testid="at-risk-header">
      <Typography as="div" variant="body2" className="tw-text-sm tw-font-bold">
        {left}
      </Typography>
      <Typography as="div" variant="body2" className="tw-text-sm tw-font-bold">
        {right}
      </Typography>
    </div>
  );

  if (d.activeDrawerType === DrawerType.OrgAtRiskMembers) {
    const members = d.atRiskMemberDetails ?? [];
    return (
      <Dialog
        size="small"
        titleContent={
          <span>{t("atRiskMembersWithCount", d.atRiskMemberDetails?.length ?? 0)}</span>
        }
      >
        <Typography as="span" variant="body1" className="tw-text-muted tw-text-sm">
          {t(members.length > 0 ? "atRiskMemberDescription" : "atRiskMembersDescriptionNone")}
        </Typography>
        {members.length > 0 && (
          <>
            {downloadLink(downloadAtRiskMembers)}
            {header(t("email"), t("atRiskApplications"))}
            {members.map((member, i) => (
              <div
                key={member.email}
                className="tw-flex tw-justify-between tw-mt-2"
                data-testid={`at-risk-row-${i}`}
              >
                <div>{member.email}</div>
                <div>{member.atRiskPasswordCount}</div>
              </div>
            ))}
          </>
        )}
      </Dialog>
    );
  }

  if (d.activeDrawerType === DrawerType.AppAtRiskMembers) {
    const app = d.appAtRiskMembers;
    const count = app?.members.length;
    return (
      <Dialog size="small" titleContent={<span>{app?.applicationName}</span>}>
        <Typography as="div" variant="body1" className="tw-mb-2">
          {t("atRiskMembersWithCount", count)}
        </Typography>
        <Typography as="div" variant="body1" className="tw-text-muted tw-text-sm tw-mb-2">
          {t(
            (count ?? 0) > 0
              ? "atRiskMembersDescriptionWithApp"
              : "atRiskMembersDescriptionWithAppNone",
            app?.applicationName,
          )}
        </Typography>
        <div className="tw-mt-1">
          {app?.members.map((member, i) => (
            <div key={i} data-testid={`at-risk-row-${i}`}>
              {member.email}
            </div>
          ))}
        </div>
      </Dialog>
    );
  }

  if (d.activeDrawerType === DrawerType.OrgAtRiskApps) {
    const apps = d.atRiskAppDetails ?? [];
    return (
      <Dialog
        size="small"
        titleContent={
          <span>{t("atRiskApplicationsWithCount", d.atRiskAppDetails?.length ?? 0)}</span>
        }
      >
        <Typography as="span" variant="body1" className="tw-text-muted tw-text-sm">
          {t(
            apps.length > 0 ? "atRiskApplicationsDescription" : "atRiskApplicationsDescriptionNone",
          )}
        </Typography>
        {apps.length > 0 && (
          <>
            {downloadLink(downloadAtRiskApplications)}
            {header(t("application"), t("atRiskPasswords"))}
            {apps.map((app, i) => (
              <div
                key={app.applicationName}
                className="tw-flex tw-justify-between tw-mt-2"
                data-testid={`at-risk-row-${i}`}
              >
                <div>{app.applicationName}</div>
                <div>{app.atRiskPasswordCount}</div>
              </div>
            ))}
          </>
        )}
      </Dialog>
    );
  }

  return null;
}
