import { ReactElement, useEffect, useRef } from "react";

import { AllActivitiesService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/all-activities.service";
import { ReportStatus } from "@bitwarden/bit-common/dirt/reports/risk-insights/models/report-models";
import { RiskInsightsDataService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/risk-insights-data.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService, PopoverAnchor } from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";

import { AccessIntelligenceCoachmark } from "../onboarding/access-intelligence-coachmark.react";
import { AccessIntelligenceCoachmarkService } from "../onboarding/access-intelligence-coachmark.service";
import { useSignalValue } from "../onboarding/use-signal.react";
import { RiskOverTimeService } from "../services/risk-over-time.service";
import { ReportLoading } from "../shared/report-loading.react";

import { ActivityCard } from "./activity-card.react";
import { PasswordChangeMetric } from "./activity-cards/password-change-metric.react";
import { openNewApplicationsDialog } from "./application-review-dialog/new-applications-dialog.react";
import { DEFAULT_TIME_PERIOD, TimePeriod } from "./period-selector/period-selector.types";
import { TrendWidgetViewType } from "./trend-widget/trend-widget.config";
import { TrendWidget } from "./trend-widget/trend-widget.react";
import { useAllActivityState } from "./use-all-activity.react";
import { AccessIntelligenceSecurityTasksService } from "../shared/security-tasks.service";

export type AllActivityProps = { organizationId: OrganizationId };

/** React port of `<dirt-all-activity>` (v1). */
export function AllActivity({ organizationId }: AllActivityProps) {
  const { t } = useI18n();
  const allActivitiesService = useService(AllActivitiesService);
  const dataService = useService(RiskInsightsDataService);
  const dialogService = useService(DialogService);
  const securityTasksService = useService(AccessIntelligenceSecurityTasksService);
  const riskOverTimeService = useService(RiskOverTimeService);
  const coachmarkService = useService(AccessIntelligenceCoachmarkService);
  const params = useParams();

  const {
    totalCriticalAppsAtRiskMemberCount,
    totalCriticalAppsCount,
    totalCriticalAppsAtRiskCount,
    totalApplicationCount,
    newApplicationsCount,
    newApplications,
    isAllCaughtUp,
    showNeedsReviewState,
  } = useAllActivityState(allActivitiesService, dataService);

  const reportStatus = useObservable(dataService.reportStatus$, null);
  const riskOverTimeData = useObservable(riskOverTimeService.riskOverTimeData$, undefined);
  const isRiskOverTimeLoading = useObservable(riskOverTimeService.isLoading$, false);
  const riskOverTimeError = useObservable(riskOverTimeService.error$, null);
  const activeStepId = useSignalValue(coachmarkService.activeStepId);

  // ngOnInit: initialize once with the (required) input value.
  const orgIdRef = useRef(organizationId);
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) {
      return;
    }
    initialized.current = true;
    riskOverTimeService.initialize(
      orgIdRef.current,
      DEFAULT_TIME_PERIOD,
      TrendWidgetViewType.Applications,
    );
  }, [riskOverTimeService]);

  const prioritizeRisksOpen = activeStepId === "prioritizeRisks";

  const onReviewNewApplications = () => {
    // Read from the route params (activatedRoute.snapshot), not the input.
    const routeOrganizationId = params["organizationId"];
    if (!routeOrganizationId) {
      return;
    }
    openNewApplicationsDialog(
      dialogService,
      {
        newApplications,
        organizationId: routeOrganizationId as OrganizationId,
        hasExistingCriticalApplications: totalCriticalAppsCount > 0,
      },
      { dataService, securityTasksService },
    );
  };

  const onTimespanChanged = (timeframe: TimePeriod) => riskOverTimeService.setTimeframe(timeframe);
  const onViewChanged = (dataView: TrendWidgetViewType) =>
    riskOverTimeService.setDataView(dataView);

  if (reportStatus == ReportStatus.Loading) {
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
          loading={isRiskOverTimeLoading ?? false}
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
              void dataService.setDrawerForCriticalAtRiskMembers("activityTabAtRiskMembers")
            }
            testId="at-risk-members-card"
          />
          <PasswordChangeMetric organizationId={organizationId} />
        </div>
      </li>

      <li className="tw-col-span-1 md:tw-col-span-2 lg:tw-col-span-1">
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
            void dataService.setDrawerForCriticalAtRiskApps("activityTabAtRiskApplications")
          }
          testId="critical-applications-card"
        />
      </li>

      {isAllCaughtUp
        ? reviewCard(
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
          )
        : showNeedsReviewState
          ? reviewCard(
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
            )
          : reviewCard(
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
