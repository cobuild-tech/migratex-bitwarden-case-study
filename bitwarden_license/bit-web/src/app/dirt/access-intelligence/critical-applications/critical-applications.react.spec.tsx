import { fireEvent, screen, waitFor } from "@testing-library/react";
import { throwError } from "rxjs";

import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { CipherId } from "@bitwarden/common/types/guid";

import { mockComputedStyle } from "../onboarding/dialog-test-utils.react";
import {
  app,
  createV1Mocks,
  enriched,
  renderV1,
  V1Mocks,
} from "../shared/v1-table-test-utils.react";
import { flushSignals } from "../v2/shared/tab-test-utils.react";

import { CriticalApplications } from "./critical-applications.react";

describe("CriticalApplications (React, v1)", () => {
  let mocks: V1Mocks;

  beforeEach(() => {
    mockComputedStyle();
    mocks = createV1Mocks();
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = (atRiskMembers = 3) => {
    mocks.dataService.criticalReportResults$.next(
      enriched([app("GitHub", true), app("GitLab", true)], {
        totalAtRiskMemberCount: atRiskMembers,
        totalMemberCount: 8,
      }),
    );
    mocks.dataService.criticalApplicationAtRiskCipherIds$.next(["c-1" as CipherId]);
    return renderV1(<CriticalApplications />, mocks, { organizationId: "org-1" });
  };
  const requestButton = () =>
    screen.getByRole("button", { name: /requestPasswordChange|noCriticalAppsAtRisk/ });

  it("renders the summary and an enabled request button when members are at risk", () => {
    setup();
    expect(screen.getByText("criticalApplications")).toBeTruthy();
    expect(screen.getByText("cardMetrics:8")).toBeTruthy();
    expect(requestButton().textContent).toContain("requestPasswordChange");
    expect(requestButton().getAttribute("aria-disabled")).not.toBe("true");
  });

  it("disables the request button with no at-risk members", () => {
    setup(0);
    expect(requestButton().textContent).toContain("noCriticalAppsAtRisk");
    const button = requestButton();
    expect(button.hasAttribute("disabled") || button.getAttribute("aria-disabled") === "true").toBe(
      true,
    );
  });

  it("requests password changes for the at-risk cipher ids", async () => {
    setup();
    fireEvent.click(requestButton());
    await waitFor(() =>
      expect(mocks.toastService.showToast).toHaveBeenCalledWith({
        message: "notifiedMembers",
        variant: "success",
        title: "success",
      }),
    );
    expect(
      mocks.securityTasksService.requestPasswordChangeForCriticalApplications,
    ).toHaveBeenCalledWith("org-1", ["c-1"]);
  });

  it("shows the owner/admin error on a 404", async () => {
    mocks.securityTasksService.requestPasswordChangeForCriticalApplications.mockRejectedValue(
      new ErrorResponse({}, 404),
    );
    setup();
    fireEvent.click(requestButton());
    await waitFor(() =>
      expect(mocks.toastService.showToast).toHaveBeenCalledWith({
        message: "mustBeOrganizationOwnerAdmin",
        variant: "error",
        title: "error",
      }),
    );
  });

  it("shows unexpectedError on other failures", async () => {
    mocks.securityTasksService.requestPasswordChangeForCriticalApplications.mockRejectedValue(
      new Error("x"),
    );
    setup();
    fireEvent.click(requestButton());
    await waitFor(() =>
      expect(mocks.toastService.showToast).toHaveBeenCalledWith({
        message: "unexpectedError",
        variant: "error",
        title: "error",
      }),
    );
  });

  it("opens the critical drawers from the summary cards", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "viewAtRiskMembers: atRiskMembers" }));
    expect(mocks.dataService.setDrawerForCriticalAtRiskMembers).toHaveBeenCalledWith(
      "criticalAppsAtRiskMembers",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "viewAtRiskApplications: atRiskApplications" }),
    );
    expect(mocks.dataService.setDrawerForCriticalAtRiskApps).toHaveBeenCalledWith(
      "criticalAppsAtRiskApplications",
    );
  });

  it("unmarks an app from the row menu", async () => {
    setup();
    fireEvent.click(screen.getAllByRole("button", { name: "options" })[0]);
    fireEvent.click(await screen.findByText("unmarkAsCritical"));
    expect(mocks.dataService.removeCriticalApplications).toHaveBeenCalledTimes(1);
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      message: "criticalApplicationUnmarkedSuccessfully",
      variant: "success",
    });
  });

  it("shows the error toast when unmarking fails", async () => {
    mocks.dataService.removeCriticalApplications.mockReturnValue(throwError(() => "x"));
    setup();
    fireEvent.click(screen.getAllByRole("button", { name: "options" })[0]);
    fireEvent.click(await screen.findByText("unmarkAsCritical"));
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      message: "unexpectedError",
      variant: "error",
      title: "error",
    });
  });

  it("filters by search text after the debounce", async () => {
    setup();
    fireEvent.change(screen.getByPlaceholderText("searchApps"), { target: { value: "lab" } });
    await waitFor(() => expect(screen.queryByText("GitHub")).toBeNull());
  });

  it("opens the help-members coachmark when it is the active step", async () => {
    setup();
    mocks.activeStepId.set("helpMembers");
    await flushSignals();
    expect((await screen.findAllByText("helpMembers")).length).toBeGreaterThan(0);
  });
});
