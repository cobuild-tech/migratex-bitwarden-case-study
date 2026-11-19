import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { throwError } from "rxjs";

import { DrawerType } from "@bitwarden/bit-common/dirt/access-intelligence";
import {
  createApplication,
  createReport,
  createRiskInsights,
} from "@bitwarden/bit-common/dirt/reports/risk-insights/testing/test-helpers";
import { OrganizationId } from "@bitwarden/common/types/guid";

import { mockComputedStyle } from "../../onboarding/dialog-test-utils.react";
import { createTabMocks, flushSignals, renderTab, TabMocks } from "../shared/tab-test-utils.react";

import { CriticalApplicationsTab } from "./critical-applications-tab.react";

const orgId = "org-123" as OrganizationId;

const report = () =>
  createRiskInsights({
    reports: [
      createReport("github.com", {}, { "c-1": true, "c-2": false }),
      createReport("gitlab.com", {}, { "c-3": true, "c-4": true }),
      createReport("other.com", {}, { "c-5": true }),
    ],
    applications: [
      createApplication("github.com", true),
      createApplication("gitlab.com", true),
      createApplication("other.com", false),
    ],
  });

describe("CriticalApplicationsTab (React)", () => {
  let mocks: TabMocks;

  beforeEach(() => {
    mockComputedStyle();
    mocks = createTabMocks();
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = (organizationId: OrganizationId = orgId) =>
    renderTab(<CriticalApplicationsTab organizationId={organizationId} />, mocks);

  const requestButton = () =>
    screen.getByRole("button", { name: /requestPasswordChange|noCriticalAppsAtRisk/ });

  it("shows report loading while loading$ is true", () => {
    mocks.dataService.loading$.next(true);
    setup();
    expect(screen.queryByText("criticalApplications")).toBeNull();
  });

  it("disables request button with 'noCriticalAppsAtRisk' when no report", () => {
    setup();
    const button = requestButton();
    expect(button.textContent).toContain("noCriticalAppsAtRisk");
    expect(button.hasAttribute("disabled") || button.getAttribute("aria-disabled") === "true").toBe(
      true,
    );
  });

  it("lists only critical apps and requests changes for critical at-risk ciphers", () => {
    mocks.dataService.report$.next(report());
    setup();
    expect(screen.getAllByText("github.com").length).toBeGreaterThan(0);
    expect(screen.queryByText("other.com")).toBeNull();

    fireEvent.click(requestButton());
    expect(
      mocks.securityTasksService.requestPasswordChangeForCriticalApplications$,
    ).toHaveBeenCalledWith(orgId, ["c-1", "c-3", "c-4"]);
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      message: "notifiedMembers",
      variant: "success",
      title: "success",
    });
  });

  it("shows an error toast when the request fails", () => {
    mocks.securityTasksService.requestPasswordChangeForCriticalApplications$.mockReturnValue(
      throwError(() => new Error("x")),
    );
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(requestButton());
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      message: "unexpectedError",
      variant: "error",
      title: "error",
    });
  });

  it("does not call the service when there is no organization ID", () => {
    mocks.dataService.report$.next(report());
    setup("" as OrganizationId);
    fireEvent.click(requestButton());
    expect(
      mocks.securityTasksService.requestPasswordChangeForCriticalApplications$,
    ).not.toHaveBeenCalled();
    expect(mocks.toastService.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: "unexpectedError", variant: "error" }),
    );
  });

  it("re-renders when report$ re-emits", () => {
    setup();
    act(() => mocks.dataService.report$.next(report()));
    expect(requestButton().textContent).toContain("requestPasswordChange");
    act(() => mocks.dataService.report$.next(null));
    expect(requestButton().textContent).toContain("noCriticalAppsAtRisk");
  });

  it("toggles the critical summary drawers with their invoker ids", () => {
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(screen.getByRole("button", { name: "viewAtRiskMembers: atRiskMembers" }));
    expect(mocks.drawerStateService.toggleDrawer).toHaveBeenCalledWith(
      DrawerType.CriticalAtRiskMembers,
      "criticalAppsAtRiskMembers",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "viewAtRiskApplications: atRiskApplications" }),
    );
    expect(mocks.drawerStateService.toggleDrawer).toHaveBeenCalledWith(
      DrawerType.CriticalAtRiskApps,
      "criticalAppsAtRiskApplications",
    );
  });

  it("highlights the card whose drawer is open", async () => {
    mocks.dataService.report$.next(report());
    setup();
    mocks.drawerState.set({
      open: true,
      type: DrawerType.CriticalAtRiskMembers,
      invokerId: "criticalAppsAtRiskMembers",
    } as never);
    await flushSignals();
    expect(screen.getByRole("region", { name: "atRiskMembers" }).className).toContain(
      "tw-bg-primary-100",
    );
    expect(screen.getByRole("region", { name: "atRiskApplications" }).className).not.toContain(
      "tw-bg-primary-100",
    );
  });

  it("filters rows by search after the debounce", async () => {
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.change(screen.getByPlaceholderText("searchApps"), { target: { value: "gitlab" } });
    await waitFor(() => expect(screen.queryByText("github.com")).toBeNull());
    expect(screen.getAllByText("gitlab.com").length).toBeGreaterThan(0);
  });

  it("unmarks via the row menu and toasts", async () => {
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(screen.getAllByRole("button", { name: "options" })[0]);
    fireEvent.click(await screen.findByText("unmarkAsCritical"));
    expect(mocks.dataService.unmarkApplicationsAsCritical$).toHaveBeenCalledTimes(1);
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      message: "criticalApplicationUnmarkedSuccessfully",
      variant: "success",
    });
  });

  it("shows an error toast when unmark fails", async () => {
    mocks.dataService.unmarkApplicationsAsCritical$.mockReturnValue(throwError(() => "x"));
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(screen.getAllByRole("button", { name: "options" })[0]);
    fireEvent.click(await screen.findByText("unmarkAsCritical"));
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      message: "unexpectedError",
      variant: "error",
      title: "error",
    });
  });

  it("opens the helpMembers coachmark when that step is active", async () => {
    setup();
    expect(screen.queryByRole("dialog", { name: "helpMembers" })).toBeNull();
    mocks.activeStepId.set("helpMembers");
    await flushSignals();
    expect(screen.getByRole("dialog", { name: "helpMembers" })).not.toBeNull();
  });
});
