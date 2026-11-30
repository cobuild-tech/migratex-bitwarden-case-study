import { useState } from "react";
import { take } from "rxjs";

import { DrawerType } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/drawer-state.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Button,
  PopoverAnchor,
  Search,
  ToastService,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { AccessIntelligenceCoachmark } from "../../onboarding/access-intelligence-coachmark.react";
import { AccessIntelligenceCoachmarkService } from "../../onboarding/access-intelligence-coachmark.service";
import { useSignalValue } from "../../onboarding/use-signal.react";
import { ReportLoading } from "../../shared/report-loading.react";
import { AccessSecurityTasksService } from "../services/abstractions/access-security-tasks.service";
import { ApplicationsTableV2 } from "../shared/applications-table-v2/applications-table-v2.react";
import { SummaryCards } from "../shared/summary-cards.react";
import {
  AccessReport,
  toApplicationRows,
  useApplicationsReport,
  useDebounced,
  useDrawerState,
  useUntilDestroyed,
} from "../shared/use-applications-report.react";

const toCriticalRows = (report: AccessReport) =>
  toApplicationRows(report)
    .filter((row) => row.isMarkedAsCritical)
    .map((row) => ({ ...row, isMarkedAsCritical: true }));

/** React port of `<dirt-critical-applications-tab>`. */
export function CriticalApplicationsTab({ organizationId }: { organizationId: OrganizationId }) {
  const { t } = useI18n();
  const toastService = useService(ToastService);
  const securityTasksService = useService(AccessSecurityTasksService);
  const coachmarkService = useService(AccessIntelligenceCoachmarkService);
  const { service, dataSource, report, loading } = useApplicationsReport(toCriticalRows);
  const { drawerStateService, drawerState } = useDrawerState();
  const untilDestroyed = useUntilDestroyed();
  const activeStepId = useSignalValue(coachmarkService.activeStepId);
  const [search, setSearch] = useState("");

  useDebounced(search, (value) => (dataSource.filter = value), { skipInitial: true });

  // Recomputed every render: report$ may re-emit the same (mutated) report object.
  const atRiskCipherIds =
    report?.getCriticalAtRiskApplications().flatMap((app) => app.getAtRiskCipherIds()) ?? [];
  const enableRequestPasswordChange = atRiskCipherIds.length > 0;
  const helpMembersOpen = activeStepId === "helpMembers";
  const summary = report
    ? {
        totalAtRiskMemberCount: report.summary.totalCriticalAtRiskMemberCount,
        totalMemberCount: report.summary.totalCriticalMemberCount,
        totalAtRiskApplicationCount: report.summary.totalCriticalAtRiskApplicationCount,
        totalApplicationCount: report.summary.totalCriticalApplicationCount,
      }
    : null;
  const openInvokerId = drawerState?.invokerId || "";

  const showError = () =>
    toastService.showToast({
      message: t("unexpectedError"),
      variant: "error",
      title: t("error"),
    });

  const removeCriticalApplication = (hostname: string) => {
    untilDestroyed(service.unmarkApplicationsAsCritical$([hostname]), {
      next: () => {
        toastService.showToast({
          message: t("criticalApplicationUnmarkedSuccessfully"),
          variant: "success",
        });
      },
      error: showError,
    });
  };

  const requestPasswordChange = () => {
    if (!organizationId) {
      showError();
      return;
    }
    untilDestroyed(
      securityTasksService
        .requestPasswordChangeForCriticalApplications$(organizationId, atRiskCipherIds)
        .pipe(take(1)),
      {
        next: () => {
          toastService.showToast({
            message: t("notifiedMembers"),
            variant: "success",
            title: t("success"),
          });
        },
        error: showError,
      },
    );
  };

  if (loading) {
    return <ReportLoading />;
  }

  return (
    <div className="tw-mt-4 tw-flex tw-flex-col">
      <div className="tw-flex tw-justify-between tw-mb-4">
        <Typography as="h2" variant="h2">
          {t("criticalApplications")}
        </Typography>
        <PopoverAnchor
          popover={<AccessIntelligenceCoachmark stepId="helpMembers" />}
          open={helpMembersOpen}
          onOpenChange={() => {}}
          position="left-center"
          spotlight
          host={null}
        >
          <div>
            <Button
              buttonType="primary"
              type="button"
              startIcon="bwi-envelope"
              disabled={!enableRequestPasswordChange}
              onClick={requestPasswordChange}
            >
              {enableRequestPasswordChange ? t("requestPasswordChange") : t("noCriticalAppsAtRisk")}
            </Button>
          </div>
        </PopoverAnchor>
      </div>
      <SummaryCards
        idPrefix="criticalApps"
        summary={summary}
        openInvokerId={openInvokerId}
        onViewMembers={() =>
          drawerStateService.toggleDrawer(
            DrawerType.CriticalAtRiskMembers,
            "criticalAppsAtRiskMembers",
          )
        }
        onViewApps={() =>
          drawerStateService.toggleDrawer(
            DrawerType.CriticalAtRiskApps,
            "criticalAppsAtRiskApplications",
          )
        }
      />
      <div className="tw-flex tw-mt-8 tw-mb-4 tw-gap-4">
        <Search
          placeholder={t("searchApps")}
          className="tw-grow"
          value={search}
          onChange={setSearch}
        />
      </div>

      <ApplicationsTableV2
        dataSource={dataSource}
        openApplication={openInvokerId}
        onUnmarkAsCritical={removeCriticalApplication}
        onShowAppAtRiskMembers={(name) =>
          drawerStateService.toggleDrawer(DrawerType.AppAtRiskMembers, name)
        }
      />
    </div>
  );
}
