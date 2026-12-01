import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { throwError } from "rxjs";

import { DrawerType } from "@bitwarden/bit-common/dirt/access-intelligence";
import {
  createApplication,
  createReport,
  createRiskInsights,
} from "@bitwarden/bit-common/dirt/reports/risk-insights/testing/test-helpers";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherId, OrganizationId } from "@bitwarden/common/types/guid";

import { mockComputedStyle } from "../../onboarding/dialog-test-utils.react";
import { createTabMocks, renderTab, TabMocks } from "../shared/tab-test-utils.react";

import { ApplicationsTab } from "./applications-tab.react";

const orgId = "org-123" as OrganizationId;

const report = () =>
  createRiskInsights({
    reports: [
      createReport("github.com", {}, { "c-1": true }),
      createReport("gitlab.com", {}, { "c-2": true }),
      createReport("npm.com", {}, { "c-3": false }),
    ],
    applications: [
      createApplication("github.com", true),
      createApplication("gitlab.com", false),
      createApplication("npm.com", false),
    ],
  });

describe("ApplicationsTab (React)", () => {
  let mocks: TabMocks;
  let download: jest.Mock;

  beforeEach(() => {
    mockComputedStyle();
    mocks = createTabMocks();
    download = jest.fn();
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = () =>
    renderTab(<ApplicationsTab organizationId={orgId} />, mocks, [
      [FileDownloadService, { download }],
      [LogService, { error: jest.fn() }],
    ]);

  const rowCheckbox = (index: number) =>
    screen.getAllByRole("checkbox", { name: "selectApplication" })[index];
  const checkboxFor = (app: string) =>
    screen
      .getAllByRole("row")
      .find((r) => r.textContent?.includes(app) && r.querySelector("input"))!
      .querySelector("input")!;

  it("shows report loading while loading$ is true", () => {
    mocks.dataService.loading$.next(true);
    setup();
    expect(screen.queryByPlaceholderText("searchApps")).toBeNull();
  });

  it("lists every application with a critical badge", () => {
    mocks.dataService.report$.next(report());
    setup();
    expect(screen.getAllByText("github.com").length).toBeGreaterThan(0);
    expect(screen.getAllByText("npm.com").length).toBeGreaterThan(0);
    expect(screen.getAllByText("criticalBadge").length).toBe(1);
  });

  it("marks selected apps as critical in one call and clears the selection", async () => {
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(rowCheckbox(0));
    fireEvent.click(rowCheckbox(1));
    const markButton = await screen.findByTestId("mark-critical-button");
    expect(markButton.textContent).toContain("markAppCountAsCritical:2");
    fireEvent.click(markButton);
    expect(mocks.dataService.markApplicationsAsCritical$).toHaveBeenCalledTimes(1);
    expect(mocks.dataService.markApplicationsAsCritical$.mock.calls[0][0]).toHaveLength(2);
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "numCriticalApplicationsMarkedSuccess:2",
    });
    expect(screen.queryByTestId("mark-critical-button")).toBeNull();
  });

  it("shows the error toast when marking fails", async () => {
    mocks.dataService.markApplicationsAsCritical$.mockReturnValue(throwError(() => "x"));
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(checkboxFor("npm.com"));
    fireEvent.click(await screen.findByTestId("mark-critical-button"));
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "",
      message: "applicationsMarkedAsCriticalFail",
    });
  });

  it("offers unmark when every selected app is critical", async () => {
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(checkboxFor("github.com"));
    const unmark = await screen.findByTestId("unmark-critical-button");
    expect(unmark.textContent).toContain("markAppCountAsNotCritical:1");
    fireEvent.click(unmark);
    expect(mocks.dataService.unmarkApplicationsAsCritical$).toHaveBeenCalledWith(["github.com"]);
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      message: "numApplicationsUnmarkedCriticalSuccess:1",
      variant: "success",
    });
    expect(screen.queryByTestId("unmark-critical-button")).toBeNull();
  });

  it("disables assign tasks when nothing is unassigned, enables and requests otherwise", () => {
    mocks.dataService.report$.next(report());
    setup();
    const button = () => screen.getByTestId("assign-tasks-button");
    expect(
      button().hasAttribute("disabled") || button().getAttribute("aria-disabled") === "true",
    ).toBe(true);

    act(() => mocks.securityTasksService.unassignedCriticalCipherIds$.next(["c-1" as CipherId]));
    fireEvent.click(button());
    expect(
      mocks.securityTasksService.requestPasswordChangeForCriticalApplications$,
    ).toHaveBeenCalledWith(orgId, ["c-1"]);
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      message: "notifiedMembers",
      variant: "success",
      title: "success",
    });
  });

  it("opens the app at-risk members drawer from a row", () => {
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(screen.getAllByRole("button", { name: "npm.com" })[0]);
    expect(mocks.drawerStateService.toggleDrawer).toHaveBeenCalledWith(
      DrawerType.AppAtRiskMembers,
      "npm.com",
    );
  });

  it("downloads the filtered rows as CSV", () => {
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(screen.getByRole("button", { name: "downloadCSV" }));
    const arg = download.mock.calls[0][0];
    expect(arg.fileName).toContain("applications");
    expect(arg.blobData).toContain("github.com");
    expect(arg.blobData).toContain("criticalBadge");
    expect(arg.blobOptions).toEqual({ type: "text/plain" });
  });

  it("does not download when there are no rows", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "downloadCSV" }));
    expect(download).not.toHaveBeenCalled();
  });

  it("search narrows rows, prunes selection and explains an empty result", async () => {
    mocks.dataService.report$.next(report());
    setup();
    fireEvent.click(checkboxFor("npm.com"));
    await screen.findByTestId("mark-critical-button");
    fireEvent.change(screen.getByPlaceholderText("searchApps"), { target: { value: "zzz" } });
    await waitFor(() => expect(screen.getByText("noApplicationsMatchTheseFilters")).not.toBeNull());
    expect(screen.queryByTestId("mark-critical-button")).toBeNull();
  });
});
