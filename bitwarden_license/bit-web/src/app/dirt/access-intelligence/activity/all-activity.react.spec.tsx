import { Injector, signal } from "@angular/core";
import { act, fireEvent, screen } from "@testing-library/react";
import { BehaviorSubject } from "rxjs";

import {
  AllActivitiesService,
  ReportStatus,
  RiskInsightsDataService,
} from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";
import { TestInjector } from "@bitwarden/web-vault/testing/test-injector";

import { mockComputedStyle } from "../onboarding/dialog-test-utils.react";
import { AccessIntelligenceCoachmarkService } from "../onboarding/access-intelligence-coachmark.service";
import { RiskOverTimeService } from "../services/risk-over-time.service";
import { AccessIntelligenceSecurityTasksService } from "../shared/security-tasks.service";

import { AllActivity } from "./all-activity.react";
import { NewApplicationsDialog } from "./application-review-dialog/new-applications-dialog.react";
import { DEFAULT_TIME_PERIOD } from "./period-selector/period-selector.types";
import { TrendWidgetViewType } from "./trend-widget/trend-widget.config";

jest.mock("./trend-widget/trend-widget.react", () => ({
  TrendWidget: () => <div data-testid="trend-widget" />,
}));
jest.mock("./activity-cards/password-change-metric.react", () => ({
  PasswordChangeMetric: () => <div data-testid="password-change-metric" />,
}));

let testInjector: TestInjector;

const orgId = "org-1" as OrganizationId;

const summary = (over: Record<string, number> = {}) => ({
  totalCriticalAtRiskMemberCount: 0,
  totalCriticalApplicationCount: 0,
  totalCriticalAtRiskApplicationCount: 0,
  totalApplicationCount: 0,
  ...over,
});

describe("AllActivity (React)", () => {
  let allActivities: { reportSummary$: BehaviorSubject<ReturnType<typeof summary>> };
  let data: Record<string, unknown> & {
    reportStatus$: BehaviorSubject<ReportStatus>;
    newApplications$: BehaviorSubject<unknown[]>;
    enrichedReportData$: BehaviorSubject<unknown>;
    setDrawerForCriticalAtRiskMembers: jest.Mock;
    setDrawerForCriticalAtRiskApps: jest.Mock;
  };
  let riskOverTime: Record<string, unknown>;
  let dialogService: { open: jest.Mock };
  let securityTasks: Record<string, unknown>;

  beforeEach(() => {
    mockComputedStyle();
    testInjector = new TestInjector();
    allActivities = { reportSummary$: new BehaviorSubject(summary()) };
    data = {
      reportStatus$: new BehaviorSubject<ReportStatus>(ReportStatus.Complete),
      newApplications$: new BehaviorSubject<unknown[]>([]),
      enrichedReportData$: new BehaviorSubject<unknown>(null),
      setDrawerForCriticalAtRiskMembers: jest.fn().mockResolvedValue(undefined),
      setDrawerForCriticalAtRiskApps: jest.fn().mockResolvedValue(undefined),
    };
    riskOverTime = {
      riskOverTimeData$: new BehaviorSubject(undefined),
      isLoading$: new BehaviorSubject(false),
      error$: new BehaviorSubject(null),
      initialize: jest.fn(),
      setTimeframe: jest.fn(),
      setDataView: jest.fn(),
    };
    dialogService = { open: jest.fn() };
    securityTasks = { tasks$: new BehaviorSubject<unknown[]>([]) };
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = (params: Record<string, string> = { organizationId: orgId }) =>
    renderWithServices(
      <AllActivity organizationId={orgId} />,
      [
        [Injector, testInjector.injector],
        [AllActivitiesService, allActivities],
        [RiskInsightsDataService, data],
        [RiskOverTimeService, riskOverTime],
        [DialogService, dialogService],
        [AccessIntelligenceSecurityTasksService, securityTasks],
        [
          AccessIntelligenceCoachmarkService,
          {
            activeStepId: signal<string | null>(null),
            currentStepNumber: signal(1),
            totalSteps: signal(1),
            getStepTitle: (id: string) => id,
            getStepDescription: (id: string) => id,
            getStepLearnMoreUrl: (): string | null => null,
          },
        ],
      ],
      {},
      params,
    );

  it("initializes risk-over-time once with the org id", () => {
    setup();
    expect(riskOverTime.initialize).toHaveBeenCalledTimes(1);
    expect(riskOverTime.initialize).toHaveBeenCalledWith(
      orgId,
      DEFAULT_TIME_PERIOD,
      TrendWidgetViewType.Applications,
    );
  });

  it("shows report loading while the report status is Loading", () => {
    data.reportStatus$.next(ReportStatus.Loading);
    setup();
    expect(screen.queryByTestId("at-risk-members-card")).toBeNull();
  });

  it("default state with no data", () => {
    setup();
    expect(screen.getByTestId("review-new-applications-card")).not.toBeNull();
    expect(screen.getByText("countOfCriticalApplications:0")).not.toBeNull();
    expect(screen.getByText("onceYouMarkApplicationsCriticalTheyWillDisplayHere")).not.toBeNull();
  });

  it("needs-review when every application is new", () => {
    allActivities.reportSummary$.next(summary({ totalApplicationCount: 2 }));
    data.newApplications$.next([{ applicationName: "a" }, { applicationName: "b" }]);
    setup();
    expect(screen.getByTestId("needs-review-card")).not.toBeNull();
    expect(screen.getByText("organizationHasItemsSavedForApplications:2")).not.toBeNull();
  });

  it("all caught up when all apps are reviewed and none are new", () => {
    data.enrichedReportData$.next({ applicationData: [{ reviewedDate: new Date() }] });
    setup();
    expect(screen.getByTestId("allCaughtUp")).not.toBeNull();
    act(() => data.enrichedReportData$.next({ applicationData: [{ reviewedDate: null }] }));
    expect(screen.queryByTestId("allCaughtUp")).toBeNull();
  });

  it("critical counts and drawer links", () => {
    allActivities.reportSummary$.next(
      summary({
        totalCriticalAtRiskMemberCount: 3,
        totalCriticalApplicationCount: 4,
        totalCriticalAtRiskApplicationCount: 2,
        totalApplicationCount: 5,
      }),
    );
    setup();
    expect(screen.getByText("membersAtRiskCount:3")).not.toBeNull();
    expect(screen.getByText("countOfApplicationsAtRisk:2")).not.toBeNull();
    expect(screen.getByText("criticalApplicationsAreAtRisk:2:4")).not.toBeNull();
    fireEvent.click(screen.getByText("viewAtRiskMembers"));
    expect(data.setDrawerForCriticalAtRiskMembers).toHaveBeenCalledWith("activityTabAtRiskMembers");
    fireEvent.click(screen.getByText("viewAtRiskApplications"));
    expect(data.setDrawerForCriticalAtRiskApps).toHaveBeenCalledWith(
      "activityTabAtRiskApplications",
    );
  });

  it("opens the v1 new-applications dialog with the route org id", () => {
    const newApps = [{ applicationName: "b.com" }];
    allActivities.reportSummary$.next(
      summary({ totalApplicationCount: 2, totalCriticalApplicationCount: 1 }),
    );
    data.newApplications$.next(newApps);
    setup({ organizationId: "route-org" });
    fireEvent.click(screen.getByRole("button", { name: "reviewNow" }));
    expect(dialogService.open).toHaveBeenCalledWith(NewApplicationsDialog, {
      data: {
        newApplications: newApps,
        organizationId: "route-org",
        hasExistingCriticalApplications: true,
        // Route-scoped services are resolved by the opener and passed in the dialog data.
        services: { dataService: data, securityTasksService: securityTasks },
      },
    });
    const services = dialogService.open.mock.calls[0][1].data.services;
    expect(services.dataService).toBe(data);
    expect(services.securityTasksService).toBe(securityTasks);
  });

  it("does nothing without an organizationId route param", () => {
    setup({});
    fireEvent.click(screen.getByRole("button", { name: "reviewNow" }));
    expect(dialogService.open).not.toHaveBeenCalled();
  });
});
