import { useState } from "react";
import { catchError, EMPTY, from, switchMap, take } from "rxjs";

import { RiskInsightsDataService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/risk-insights-data.service";
import { createNewSummaryData } from "@bitwarden/bit-common/dirt/reports/risk-insights/helpers/risk-insights-data-mappers";
import { OrganizationReportSummary } from "@bitwarden/bit-common/dirt/reports/risk-insights/models/report-models";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Button,
  PopoverAnchor,
  Search,
  ToastService,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";

import { AccessIntelligenceCoachmark } from "../onboarding/access-intelligence-coachmark.react";
import { AccessIntelligenceCoachmarkService } from "../onboarding/access-intelligence-coachmark.service";
import { useSignalValue } from "../onboarding/use-signal.react";
import { AppTableRowScrollable } from "../shared/app-table-row-scrollable.react";
import { AccessIntelligenceSecurityTasksService } from "../shared/security-tasks.service";
import { useV1ReportTable } from "../shared/use-v1-report-table.react";
import { SummaryCards } from "../v2/shared/summary-cards.react";
import { useDebounced, useUntilDestroyed } from "../v2/shared/use-applications-report.react";

/** React port of `<dirt-critical-applications>` (v1). */
export function CriticalApplications() {
  const { t } = useI18n();
  const toastService = useService(ToastService);
  const dataService = useService(RiskInsightsDataService);
  const securityTasksService = useService(AccessIntelligenceSecurityTasksService);
  const coachmarkService = useService(AccessIntelligenceCoachmarkService);
  const untilDestroyed = useUntilDestroyed();
  const params = useParams();
  // Angular keeps the last non-empty id (initially "").
  const organizationId = (params.organizationId ?? "") as OrganizationId;

  const [applicationSummary, setApplicationSummary] = useState({} as OrganizationReportSummary);
  const [enableRequestPasswordChange, setEnableRequestPasswordChange] = useState(false);
  const dataSource = useV1ReportTable(dataService, dataService.criticalReportResults$, (report) => {
    if (report != null) {
      setApplicationSummary(report.summaryData);
      setEnableRequestPasswordChange(report.summaryData.totalAtRiskMemberCount > 0);
    } else {
      setApplicationSummary(createNewSummaryData());
      setEnableRequestPasswordChange(false);
    }
  });
  const drawerDetails = useObservable(dataService.drawerDetails$, null);
  const activeStepId = useSignalValue(coachmarkService.activeStepId);
  const helpMembersOpen = activeStepId === "helpMembers";

  const [search, setSearch] = useState("");
  useDebounced(search, (value) => (dataSource.filter = value), { skipInitial: true });

  const removeCriticalApplication = (hostname: string) => {
    untilDestroyed(dataService.removeCriticalApplications(new Set<string>([hostname])), {
      next: () => {
        toastService.showToast({
          message: t("criticalApplicationUnmarkedSuccessfully"),
          variant: "success",
        });
      },
      error: () => {
        toastService.showToast({
          message: t("unexpectedError"),
          variant: "error",
          title: t("error"),
        });
      },
    });
  };

  const requestPasswordChange = () => {
    untilDestroyed(
      dataService.criticalApplicationAtRiskCipherIds$.pipe(
        take(1), // Handle unsubscribe for one off operation
        switchMap((cipherIds) =>
          from(
            securityTasksService.requestPasswordChangeForCriticalApplications(
              organizationId,
              cipherIds,
            ),
          ),
        ),
        catchError((error: unknown) => {
          if (error instanceof ErrorResponse && error.statusCode === 404) {
            toastService.showToast({
              message: t("mustBeOrganizationOwnerAdmin"),
              variant: "error",
              title: t("error"),
            });
            return EMPTY;
          }
          toastService.showToast({
            message: t("unexpectedError"),
            variant: "error",
            title: t("error"),
          });
          return EMPTY;
        }),
      ),
      {
        next: () => {
          toastService.showToast({
            message: t("notifiedMembers"),
            variant: "success",
            title: t("success"),
          });
        },
      },
    );
  };

  const showAppAtRiskMembers = async (applicationName: string) => {
    await dataService.setDrawerForAppAtRiskMembers(applicationName);
  };

  const openInvokerId = drawerDetails?.invokerId || "";

  return (
    <div className="tw-mt-4 tw-flex tw-flex-col">
      <div className="tw-flex tw-justify-between tw-mb-4">
        <Typography as="h2" variant="h2">
          {t("criticalApplications")}
        </Typography>
        {/* Angular coachmark host carried tw-absolute (no flex slot), hence host={null}. */}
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
              disabled={!enableRequestPasswordChange}
              onClick={requestPasswordChange}
              startIcon="bwi-envelope"
            >
              {enableRequestPasswordChange ? t("requestPasswordChange") : t("noCriticalAppsAtRisk")}
            </Button>
          </div>
        </PopoverAnchor>
      </div>
      <SummaryCards
        idPrefix="criticalApps"
        summary={applicationSummary}
        openInvokerId={drawerDetails?.invokerId}
        onViewMembers={() =>
          void dataService.setDrawerForCriticalAtRiskMembers("criticalAppsAtRiskMembers")
        }
        onViewApps={() =>
          void dataService.setDrawerForCriticalAtRiskApps("criticalAppsAtRiskApplications")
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

      <AppTableRowScrollable
        dataSource={dataSource}
        showRowCheckBox={false}
        showRowMenuForCriticalApps={true}
        openApplication={openInvokerId}
        showAppAtRiskMembers={(name) => void showAppAtRiskMembers(name)}
        unmarkAsCritical={removeCriticalApplication}
      />
    </div>
  );
}
