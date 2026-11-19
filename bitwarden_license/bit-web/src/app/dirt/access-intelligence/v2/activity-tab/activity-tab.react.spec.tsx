import { fireEvent, screen } from "@testing-library/react";
import { BehaviorSubject } from "rxjs";

import { DrawerType } from "@bitwarden/bit-common/dirt/access-intelligence";
import {
  createApplication,
  createReport,
  createRiskInsights,
} from "@bitwarden/bit-common/dirt/reports/risk-insights/testing/test-helpers";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService } from "@bitwarden/react-components";

import { DEFAULT_TIME_PERIOD } from "../../activity/period-selector/period-selector.types";
import { TrendWidgetViewType } from "../../activity/trend-widget/trend-widget.config";
import { mockComputedStyle } from "../../onboarding/dialog-test-utils.react";
import { RiskOverTimeService } from "../../services/risk-over-time.service";
import { createTabMocks, renderTab, TabMocks } from "../shared/tab-test-utils.react";

import { ActivityTab } from "./activity-tab.react";
import { NewApplicationsDialogV2 } from "./new-applications-dialog-v2/new-applications-dialog-v2.react";

jest.mock("../../activity/trend-widget/trend-widget.react", () => ({
  TrendWidget: () => <div data-testid="trend-widget" />,
}));
jest.mock("./password-change-metric-v2/password-change-metric-v2.react", () => ({
  PasswordChangeMetricV2: () => <div data-testid="password-change-metric" />,
}));

const orgId = "org-1" as OrganizationId;
const reviewed = new Date("2024-01-01");

describe("ActivityTab (React)", () => {
  let mocks: TabMocks;
  let riskOverTime: Record<string, unknown>;
  let dialogService: { open: jest.Mock };

  beforeEach(() => {
    mockComputedStyle();
    mocks = createTabMocks();
    riskOverTime = {
      riskOverTimeData$: new BehaviorSubject(undefined),
      isLoading$: new BehaviorSubject(false),
      error$: new BehaviorSubject(null),
      initialize: jest.fn(),
      setTimeframe: jest.fn(),
      setDataView: jest.fn(),
    };
    dialogService = { open: jest.fn() };
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = () =>
    renderTab(<ActivityTab organizationId={orgId} />, mocks, [
      [RiskOverTimeService, riskOverTime],
      [DialogService, dialogService],
    ]);

  it("initializes the risk-over-time service with the org id", () => {
    setup();
    expect(riskOverTime.initialize).toHaveBeenCalledWith(
      orgId,
      DEFAULT_TIME_PERIOD,
      TrendWidgetViewType.Applications,
    );
  });

  it("shows the loading view while loading", () => {
    mocks.dataService.loading$.next(true);
    setup();
    expect(screen.queryByTestId("at-risk-members-card")).toBeNull();
  });

  it("default state without a report", () => {
    setup();
    expect(screen.getByTestId("review-new-applications-card")).not.toBeNull();
    expect(screen.getByText("countOfCriticalApplications:0")).not.toBeNull();
  });

  it("needs-review when every app is new", () => {
    mocks.dataService.report$.next(
      createRiskInsights({
        reports: [createReport("a.com"), createReport("b.com")],
        applications: [createApplication("a.com"), createApplication("b.com")],
      }),
    );
    setup();
    expect(screen.getByTestId("needs-review-card")).not.toBeNull();
    expect(screen.getByText("organizationHasItemsSavedForApplications:2")).not.toBeNull();
  });

  it("caught-up when every app is reviewed", () => {
    mocks.dataService.report$.next(
      createRiskInsights({
        reports: [createReport("a.com")],
        applications: [createApplication("a.com", false, reviewed)],
      }),
    );
    setup();
    expect(screen.getByTestId("allCaughtUp")).not.toBeNull();
  });

  it("counts distinct at-risk members of critical apps and opens the drawers", () => {
    mocks.dataService.report$.next(
      createRiskInsights({
        reports: [
          createReport("a.com", { u1: true, u2: false }, { c1: true }),
          createReport("b.com", { u1: true, u3: true }, { c2: true }),
        ],
        applications: [
          createApplication("a.com", true, reviewed),
          createApplication("b.com", true, reviewed),
        ],
      }),
    );
    setup();
    expect(screen.getByText("membersAtRiskCount:2")).not.toBeNull();
    expect(screen.getByText("countOfApplicationsAtRisk:2")).not.toBeNull();

    fireEvent.click(screen.getByText("viewAtRiskMembers"));
    expect(mocks.drawerStateService.toggleDrawer).toHaveBeenCalledWith(
      DrawerType.CriticalAtRiskMembers,
      "activityTabAtRiskMembers",
    );
    fireEvent.click(screen.getByText("viewAtRiskApplications"));
    expect(mocks.drawerStateService.toggleDrawer).toHaveBeenCalledWith(
      DrawerType.CriticalAtRiskApps,
      "activityTabAtRiskApplications",
    );
  });

  it("opens the new-applications dialog with the new apps", () => {
    mocks.dataService.report$.next(
      createRiskInsights({
        reports: [createReport("a.com"), createReport("b.com")],
        applications: [createApplication("a.com", true, reviewed), createApplication("b.com")],
      }),
    );
    setup();
    fireEvent.click(screen.getByRole("button", { name: "reviewNow" }));
    expect(dialogService.open).toHaveBeenCalledTimes(1);
    const [component, config] = dialogService.open.mock.calls[0];
    expect(component).toBe(NewApplicationsDialogV2);
    expect(config.data.organizationId).toBe(orgId);
    expect(config.data.hasExistingCriticalApplications).toBe(true);
    expect(
      config.data.newApplications.map((a: { applicationName: string }) => a.applicationName),
    ).toEqual(["b.com"]);
    // Route-scoped services are resolved by the opener and passed in the dialog data.
    expect(config.data.services.dataService).toBe(mocks.dataService);
    expect(config.data.services.securityTasksService).toBe(mocks.securityTasksService);
  });
});
