import { useLayoutEffect, useReducer, useRef } from "react";
import { Subscription } from "rxjs";

import { ApplicationHealthReportDetail } from "@bitwarden/bit-common/dirt/reports/risk-insights/models/report-models";
import { AllActivitiesService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/all-activities.service";
import { RiskInsightsDataService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/risk-insights-data.service";

export type AllActivityState = {
  totalCriticalAppsAtRiskMemberCount: number;
  totalCriticalAppsCount: number;
  totalCriticalAppsAtRiskCount: number;
  totalApplicationCount: number;
  newApplicationsCount: number;
  newApplications: ApplicationHealthReportDetail[];
  allAppsHaveReviewDate: boolean;
  isAllCaughtUp: boolean;
  hasLoadedApplicationData: boolean;
  showNeedsReviewState: boolean;
};

const initialState = (): AllActivityState => ({
  totalCriticalAppsAtRiskMemberCount: 0,
  totalCriticalAppsCount: 0,
  totalCriticalAppsAtRiskCount: 0,
  totalApplicationCount: 0,
  newApplicationsCount: 0,
  newApplications: [],
  allAppsHaveReviewDate: false,
  isAllCaughtUp: false,
  hasLoadedApplicationData: false,
  showNeedsReviewState: false,
});

/**
 * The three `ngOnInit` subscriptions of `AllActivityComponent`. The Angular component keeps
 * mutable fields that each subscription updates in place (order matters: e.g.
 * `hasLoadedApplicationData` is set by two streams), so the same field object is mutated here
 * and a re-render is forced after every emission.
 */
export function useAllActivityState(
  allActivitiesService: AllActivitiesService,
  dataService: RiskInsightsDataService,
): AllActivityState {
  const state = useRef<AllActivityState>(initialState());
  const [, rerender] = useReducer((x: number) => x + 1, 0);

  // Layout effect: subscribe before paint, as ngOnInit runs before the first render.
  useLayoutEffect(() => {
    const s = state.current;
    const updateIsAllCaughtUp = () => {
      s.isAllCaughtUp =
        s.hasLoadedApplicationData && s.newApplicationsCount === 0 && s.allAppsHaveReviewDate;
    };
    const updateShowNeedsReviewState = () => {
      s.showNeedsReviewState =
        s.hasLoadedApplicationData &&
        s.totalApplicationCount > 0 &&
        s.newApplicationsCount === s.totalApplicationCount;
    };

    const subscription = new Subscription();
    subscription.add(
      allActivitiesService.reportSummary$.subscribe((summary) => {
        s.totalCriticalAppsAtRiskMemberCount = summary.totalCriticalAtRiskMemberCount;
        s.totalCriticalAppsCount = summary.totalCriticalApplicationCount;
        s.totalCriticalAppsAtRiskCount = summary.totalCriticalAtRiskApplicationCount;
        s.totalApplicationCount = summary.totalApplicationCount;
        // If we have application data, mark as loaded
        if (summary.totalApplicationCount > 0) {
          s.hasLoadedApplicationData = true;
        }
        updateShowNeedsReviewState();
        rerender();
      }),
    );
    subscription.add(
      dataService.newApplications$.subscribe((newApps) => {
        s.newApplications = newApps;
        s.newApplicationsCount = newApps.length;
        updateIsAllCaughtUp();
        updateShowNeedsReviewState();
        rerender();
      }),
    );
    subscription.add(
      dataService.enrichedReportData$.subscribe((enrichedData) => {
        if (enrichedData?.applicationData && enrichedData.applicationData.length > 0) {
          s.hasLoadedApplicationData = true;
          // Check if all apps have a review date (not null and not undefined)
          s.allAppsHaveReviewDate = enrichedData.applicationData.every(
            (app) => app.reviewedDate !== null && app.reviewedDate !== undefined,
          );
        } else {
          s.hasLoadedApplicationData = enrichedData !== null;
          s.allAppsHaveReviewDate = false;
        }
        updateIsAllCaughtUp();
        rerender();
      }),
    );
    return () => subscription.unsubscribe();
  }, [allActivitiesService, dataService]);

  return { ...state.current };
}
