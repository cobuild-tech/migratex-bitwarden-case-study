import { fireEvent, screen } from "@testing-library/react";
import { throwError } from "rxjs";

import { DrawerType } from "@bitwarden/bit-common/dirt/access-intelligence";
import {
  createApplication,
  createReport,
  createRiskInsights,
} from "@bitwarden/bit-common/dirt/reports/risk-insights/testing/test-helpers";
import { OrganizationId } from "@bitwarden/common/types/guid";

import { mockComputedStyle } from "../../onboarding/dialog-test-utils.react";
import { createTabMocks, renderTab, TabMocks } from "../shared/tab-test-utils.react";

import { AllApplicationsTab } from "./all-applications-tab.react";

const report = () =>
  createRiskInsights({
    reports: [
      createReport("github.com", {}, { "c-1": true }),
      createReport("gitlab.com", {}, { "c-2": false }),
    ],
    applications: [createApplication("github.com", true), createApplication("gitlab.com", false)],
  });

describe("AllApplicationsTab (React)", () => {
  let mocks: TabMocks;

  beforeEach(() => {
    mockComputedStyle();
    mocks = createTabMocks();
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = () =>
    renderTab(<AllApplicationsTab organizationId={"org" as OrganizationId} />, mocks);
  const markButton = () => screen.getByRole("button", { name: "markAppAsCritical" });

  it("renders heading and summary cards", () => {
    mocks.dataService.report$.next(report());
    setup();
    expect(screen.getByRole("heading", { name: "allApplications" })).not.toBeNull();
    expect(screen.getByRole("region", { name: "atRiskMembers" })).not.toBeNull();
    expect(screen.getByRole("region", { name: "atRiskApplications" })).not.toBeNull();
  });

  it("mark button is disabled until a row is selected, then marks and toasts", () => {
    mocks.dataService.report$.next(report());
    setup();
    expect(
      markButton().hasAttribute("disabled") ||
        markButton().getAttribute("aria-disabled") === "true",
    ).toBe(true);
    // Critical rows show a star instead of a checkbox: only gitlab.com is selectable.
    const boxes = screen.getAllByRole("checkbox", { name: "selectApplication" });
    expect(boxes).toHaveLength(1);
    fireEvent.click(boxes[0]);
    fireEvent.click(markButton());
    expect(mocks.dataService.markApplicationsAsCritical$).toHaveBeenCalledWith(["gitlab.com"]);
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "criticalApplicationsMarkedSuccess:1",
    });
  });

  it("shows the error toast when marking fails", () => {
    mocks.dataService.markApplicationsAsCritical$.mockReturnValue(throwError(() => "x"));
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(screen.getByRole("checkbox", { name: "selectApplication" }));
    fireEvent.click(markButton());
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "",
      message: "applicationsMarkedAsCriticalFail",
    });
  });

  it("toggles the org drawers with their invoker ids", () => {
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(screen.getByRole("button", { name: "viewAtRiskMembers: atRiskMembers" }));
    expect(mocks.drawerStateService.toggleDrawer).toHaveBeenCalledWith(
      DrawerType.OrgAtRiskMembers,
      "allAppsOrgAtRiskMembers",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "viewAtRiskApplications: atRiskApplications" }),
    );
    expect(mocks.drawerStateService.toggleDrawer).toHaveBeenCalledWith(
      DrawerType.OrgAtRiskApps,
      "allAppsOrgAtRiskApplications",
    );
  });
});
