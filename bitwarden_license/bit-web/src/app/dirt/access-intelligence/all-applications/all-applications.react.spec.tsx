import { fireEvent, screen, waitFor } from "@testing-library/react";
import { throwError } from "rxjs";

import { ReportStatus } from "@bitwarden/bit-common/dirt/reports/risk-insights";

import { mockComputedStyle } from "../onboarding/dialog-test-utils.react";
import {
  app,
  createV1Mocks,
  enriched,
  renderV1,
  V1Mocks,
} from "../shared/v1-table-test-utils.react";

import { AllApplications } from "./all-applications.react";

describe("AllApplications (React, v1)", () => {
  let mocks: V1Mocks;

  beforeEach(() => {
    mockComputedStyle();
    mocks = createV1Mocks();
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = () => {
    mocks.dataService.enrichedReportData$.next(
      enriched([app("GitHub", true), app("Slack", false)], {
        totalAtRiskMemberCount: 7,
        totalMemberCount: 9,
        totalAtRiskApplicationCount: 1,
        totalApplicationCount: 2,
      }),
    );
    return renderV1(<AllApplications />, mocks);
  };
  const checkboxFor = (name: string) =>
    screen
      .getAllByRole("row")
      .find((r) => r.textContent?.includes(name) && r.querySelector("input"))!
      .querySelector("input")!;
  const markButton = () => screen.getByRole("button", { name: /markAppAsCritical/ });

  it("shows report loading while the report status is Loading", () => {
    mocks.dataService.reportStatus$.next(ReportStatus.Loading);
    setup();
    expect(screen.queryByPlaceholderText("searchApps")).toBeNull();
  });

  it("renders the summary cards and opens the org drawers", () => {
    setup();
    expect(screen.getByText("allApplications")).toBeTruthy();
    expect(screen.getByText("7")).toBeTruthy();
    expect(screen.getByText("cardMetrics:9")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "viewAtRiskMembers: atRiskMembers" }));
    expect(mocks.dataService.setDrawerForOrgAtRiskMembers).toHaveBeenCalledWith(
      "allAppsOrgAtRiskMembers",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "viewAtRiskApplications: atRiskApplications" }),
    );
    expect(mocks.dataService.setDrawerForOrgAtRiskApps).toHaveBeenCalledWith(
      "allAppsOrgAtRiskApplications",
    );
  });

  it("marks selected apps as critical and clears the selection", () => {
    setup();
    const button = markButton();
    expect(button.hasAttribute("disabled") || button.getAttribute("aria-disabled") === "true").toBe(
      true,
    );
    fireEvent.click(checkboxFor("Slack"));
    fireEvent.click(markButton());
    expect(mocks.dataService.saveCriticalApplications).toHaveBeenCalledWith(["Slack"]);
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "criticalApplicationsMarkedSuccess:1",
    });
    expect(checkboxFor("Slack").checked).toBe(false);
  });

  it("shows the error toast when marking fails", () => {
    mocks.dataService.saveCriticalApplications.mockReturnValue(throwError(() => "x"));
    setup();
    fireEvent.click(checkboxFor("Slack"));
    fireEvent.click(markButton());
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "",
      message: "applicationsMarkedAsCriticalFail",
    });
  });

  it("filters by search text after the debounce", async () => {
    setup();
    fireEvent.change(screen.getByPlaceholderText("searchApps"), { target: { value: "slack" } });
    await waitFor(() => expect(screen.queryByText("GitHub")).toBeNull());
    expect(screen.getAllByText("Slack").length).toBeGreaterThan(0);
  });

  it("opens the app at-risk members drawer from a row", () => {
    setup();
    fireEvent.click(screen.getAllByRole("button", { name: "viewItem" })[0]);
    expect(mocks.dataService.setDrawerForAppAtRiskMembers).toHaveBeenCalledWith("GitHub");
  });
});
