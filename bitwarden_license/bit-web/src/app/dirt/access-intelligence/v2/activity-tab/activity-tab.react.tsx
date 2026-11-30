import { ReactElement, useEffect } from "react";

import { DrawerType } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/drawer-state.service";
import { AccessIntelligenceDataService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/access-intelligence-data.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService, PopoverAnchor } from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { ActivityCard } from "../../activity/activity-card.react";
import {
  DEFAULT_TIME_PERIOD,
  TimePeriod,
} from "../../activity/period-selector/period-selector.types";
import { TrendWidgetViewType } from "../../activity/trend-widget/trend-widget.config";
import { TrendWidget } from "../../activity/trend-widget/trend-widget.react";
import { AccessIntelligenceCoachmark } from "../../onboarding/access-intelligence-coachmark.react";
import { AccessIntelligenceCoachmarkService } from "../../onboarding/access-intelligence-coachmark.service";
import { useSignalValue } from "../../onboarding/use-signal.react";
import { RiskOverTimeService } from "../../services/risk-over-time.service";
import { ReportLoading } from "../../shared/report-loading.react";
import { useApplicationsReport, useDrawerState } from "../shared/use-applications-report.react";

import { openNewApplicationsDialogV2 } from "./new-applications-dialog-v2/new-applications-dialog-v2.react";
import { PasswordChangeMetricV2 } from "./password-change-metric-v2/password-change-metric-v2.react";
import { AccessSecurityTasksService } from "../services/abstractions/access-security-tasks.service";

const noRows = (): never[] => [];

export type ActivityTabProps = { organizationId: OrganizationId };

/** React port of `<app-activity-tab>`. */
export function ActivityTab({ organizationId }: ActivityTabProps) {
  const { t } = useI18n();
  // report$ with `equal: () => false` and loading$; the table data source is unused here.
  const { report, loading } = useApplicationsReport(noRows);
  const { drawerStateService } = useDrawerState();
  const dialogService = useService(DialogService);
  const dataService = useService(AccessIntelligenceDataService);
  const securityTasksService = useService(AccessSecurityTasksService);
  const coachmarkService = useService(AccessIntelligenceCoachmarkService);
  const riskOverTimeService = useService(RiskOverTimeService);

  const riskOverTimeData = useObservable(riskOverTimeService.riskOverTimeData$, undefined);
  const isRiskOverTimeLoading = useObservable(riskOverTimeService.isLoading$, false);
  const riskOverTimeError = useObservable(riskOverTimeService.error$, null);
  const activeStepId = useSignalValue(coachmarkService.activeStepId);

  // Constructor effect: (re)initialize the trend chart whenever the organization id changes.
  useEffect(() => {
    if (organizationId) {
      riskOverTimeService.initialize(
        organizationId,
        DEFAULT_TIME_PERIOD,
        TrendWidgetViewType.Applications,
      );
    }
  }, [organizationId, riskOverTimeService]);

  const criticalApps = report?.getCriticalApplications() ?? [];
  const atRiskMemberIds = new Set<string>();
  criticalApps.forEach((app) => {
    Object.entries(app.memberRefs)
      .filter(([, isAtRisk]) => isAtRisk)
      .forEach(([memberId]) => atRiskMemberIds.add(memberId));
  });
  const totalCriticalAppsAtRiskMemberCount = report ? atRiskMemberIds.size : 0;
  const totalCriticalAppsCount = criticalApps.length;
  const totalCriticalAppsAtRiskCount = report
    ? criticalApps.filter((app) => app.isAtRisk()).length
    : 0;
  const totalApplicationCount = report?.reports.length ?? 0;
  const newApplications = report ? report.getNewApplications() : [];
  const newApplicationsCount = newApplications.length;

  let activityViewState: "caught-up" | "needs-review" | "default" = "default";
  if (report != null && report.reports.length !== 0) {
    if (
      newApplicationsCount === 0 &&
      report.applications.length > 0 &&
      report.applications.every((app) => app.reviewedDate != null)
    ) {
      activityViewState = "caught-up";
    } else if (newApplicationsCount === report.reports.length) {
      activityViewState = "needs-review";
    }
  }

  const prioritizeRisksOpen = activeStepId === "prioritizeRisks";

  const onReviewNewApplications = () => {
    openNewApplicationsDialogV2(
      dialogService,
      {
        newApplications,
        organizationId,
        hasExistingCriticalApplications: totalCriticalAppsCount > 0,
      },
      { dataService, securityTasksService },
    );
  };

  const onTimespanChanged = (timeframe: TimePeriod) => riskOverTimeService.setTimeframe(timeframe);
  const onViewChanged = (dataView: TrendWidgetViewType) =>
    riskOverTimeService.setDataView(dataView);

  if (loading) {
    return <ReportLoading />;
  }

  const reviewCard = (className: string, card: ReactElement) => (
    <PopoverAnchor
      popover={<AccessIntelligenceCoachmark stepId="prioritizeRisks" />}
      open={prioritizeRisksOpen}
      onOpenChange={() => {}}
      position="above-center"
      spotlight
      host={null}
    >
      <li className={className}>{card}</li>
    </PopoverAnchor>
  );

  return (
    <ul className="tw-inline-grid tw-grid-cols-1 md:tw-grid-cols-2 lg:tw-grid-cols-3 tw-gap-6 tw-m-0 tw-p-0 tw-w-full tw-auto-cols-auto tw-list-none">
      <li className="tw-col-span-1 md:tw-col-span-2 lg:tw-col-span-2">
        <TrendWidget
          data={riskOverTimeData!}
          loading={isRiskOverTimeLoading}
          error={riskOverTimeError}
          onTimespanChanged={onTimespanChanged}
          onViewChanged={onViewChanged}
        />
      </li>
      <li className="tw-col-span-1 md:tw-col-span-2 lg:tw-col-span-1">
        <div className="tw-flex tw-flex-col tw-gap-6">
          <ActivityCard
            title={t("atRiskMembers")}
            cardMetrics={t("membersAtRiskCount", totalCriticalAppsAtRiskMemberCount)}
            metricDescription={t("membersWithAccessToAtRiskItemsForCriticalApplications")}
            actionText={t("viewAtRiskMembers")}
            showActionLink={totalCriticalAppsAtRiskMemberCount > 0}
            onActionClick={() =>
              drawerStateService.toggleDrawer(
                DrawerType.CriticalAtRiskMembers,
                "activityTabAtRiskMembers",
              )
            }
            testId="at-risk-members-card"
          />
          <PasswordChangeMetricV2 organizationId={organizationId} />
        </div>
      </li>

      <li className="tw-col-span-1">
        <ActivityCard
          title={t("criticalApplications")}
          cardMetrics={
            totalCriticalAppsCount === 0
              ? t("countOfCriticalApplications", totalCriticalAppsCount)
              : t("countOfApplicationsAtRisk", totalCriticalAppsAtRiskCount)
          }
          metricDescription={
            totalCriticalAppsCount === 0
              ? newApplicationsCount > 0
                ? t("noCriticalApplicationsMarkedYet")
                : t("onceYouMarkApplicationsCriticalTheyWillDisplayHere")
              : t(
                  "criticalApplicationsAreAtRisk",
                  totalCriticalAppsAtRiskCount,
                  totalCriticalAppsCount,
                )
          }
          actionText={t("viewAtRiskApplications")}
          showActionLink={totalCriticalAppsAtRiskCount > 0}
          onActionClick={() =>
            drawerStateService.toggleDrawer(
              DrawerType.CriticalAtRiskApps,
              "activityTabAtRiskApplications",
            )
          }
          testId="critical-applications-card"
        />
      </li>

      {activityViewState === "caught-up" &&
        reviewCard(
          "tw-col-span-1",
          <ActivityCard
            title={t("applicationsNeedingReview")}
            cardMetrics={t("allCaughtUp")}
            metricDescription={t("noNewApplicationsToReviewAtThisTime")}
            iconClass="bwi-check-circle"
            iconColorClass="tw-text-success"
            buttonText=""
            buttonType="primary"
            onButtonClick={onReviewNewApplications}
            testId="allCaughtUp"
          />,
        )}
      {activityViewState === "needs-review" &&
        reviewCard(
          "tw-col-span-1 md:tw-col-span-2 lg:tw-col-span-2",
          <ActivityCard
            title={t("applicationsNeedingReview")}
            cardMetrics={t("organizationHasItemsSavedForApplications", totalApplicationCount)}
            metricDescription={t("reviewApplicationsToSecureItems")}
            iconClass="bwi-exclamation-triangle"
            iconColorClass="tw-text-warning"
            buttonText={t("reviewApplications")}
            buttonType="primary"
            onButtonClick={onReviewNewApplications}
            testId="needs-review-card"
          />,
        )}
      {activityViewState === "default" &&
        reviewCard(
          "tw-col-span-1",
          <ActivityCard
            title={t("reviewNewApplications")}
            cardMetrics={t("newApplicationsWithCount", newApplicationsCount)}
            metricDescription={t("newApplicationsDescription")}
            iconClass="bwi-exclamation-triangle"
            iconColorClass="tw-text-warning"
            buttonText={t("reviewNow")}
            buttonType="primary"
            onButtonClick={onReviewNewApplications}
            testId="review-new-applications-card"
          />,
        )}
    </ul>
  );
}
