import { act, fireEvent, screen } from "@testing-library/react";
import { throwError } from "rxjs";

import {
  createApplication,
  createReport,
  createRiskInsights,
} from "@bitwarden/bit-common/dirt/reports/risk-insights/testing/test-helpers";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { CipherId, OrganizationId } from "@bitwarden/common/types/guid";
import { SecurityTaskStatus } from "@bitwarden/common/vault/tasks";

import { mockComputedStyle } from "../../../onboarding/dialog-test-utils.react";
import { createTabMocks, renderTab, TabMocks } from "../../shared/tab-test-utils.react";

import { PasswordChangeMetricV2 } from "./password-change-metric-v2.react";

const orgId = "org-1" as OrganizationId;

const criticalReport = (ciphers: Record<string, boolean> = { "c-1": true, "c-2": true }) =>
  createRiskInsights({
    reports: [
      createReport("a.com", {}, ciphers),
      createReport("b.com", {}, { "c-1": true }), // duplicate id
    ],
    applications: [createApplication("a.com", true), createApplication("b.com", true)],
  });

const task = (status: SecurityTaskStatus) => ({ status });

describe("PasswordChangeMetricV2 (React)", () => {
  let mocks: TabMocks;
  let extend: jest.Mock;

  beforeEach(() => {
    mockComputedStyle();
    mocks = createTabMocks();
    extend = jest.fn();
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = () =>
    renderTab(<PasswordChangeMetricV2 organizationId={orgId} onExtendWidget={extend} />, mocks);

  it("loads tasks for the organization on mount", () => {
    setup();
    expect(mocks.securityTasksService.loadTasks$).toHaveBeenCalledWith(orgId);
  });

  it("EMPTY without critical applications; emits extend=false", () => {
    setup();
    expect(screen.getByText("onceYouReviewApplications")).not.toBeNull();
    expect(extend).toHaveBeenLastCalledWith(false);
  });

  it("NO_TASKS_ASSIGNED shows deduplicated at-risk count and assign button", () => {
    mocks.dataService.report$.next(criticalReport());
    setup();
    expect(screen.getByText("countOfAtRiskPasswords:2")).not.toBeNull();
    expect(screen.getByRole("button", { name: "assignTasks" })).not.toBeNull();
  });

  it("NO_TASKS_ASSIGNED hides the button when nothing is at risk", () => {
    mocks.dataService.report$.next(
      createRiskInsights({
        reports: [createReport("a.com", {}, { "c-1": false })],
        applications: [createApplication("a.com", true)],
      }),
    );
    setup();
    expect(screen.getByText("countOfAtRiskPasswords:0")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "assignTasks" })).toBeNull();
  });

  it("NEW_TASKS_AVAILABLE shows unassigned count", () => {
    mocks.dataService.report$.next(criticalReport());
    mocks.securityTasksService.tasks$.next([task(SecurityTaskStatus.Pending)]);
    mocks.securityTasksService.unassignedCriticalCipherIds$.next([
      "x" as CipherId,
      "y" as CipherId,
    ]);
    setup();
    expect(screen.getByText("newPasswordsAtRisk:2")).not.toBeNull();
  });

  it("PROGRESS shows percentage and emits extend=true, then false on leaving", () => {
    mocks.dataService.report$.next(criticalReport());
    mocks.securityTasksService.tasks$.next([
      task(SecurityTaskStatus.Completed),
      task(SecurityTaskStatus.Pending),
      task(SecurityTaskStatus.Pending),
    ]);
    setup();
    expect(screen.getByText("percentageCompleted:33")).not.toBeNull();
    expect(screen.getByText("securityTasksCompleted:1:3")).not.toBeNull();
    expect(screen.getByRole("progressbar")).not.toBeNull();
    expect(extend).toHaveBeenLastCalledWith(true);

    act(() => mocks.dataService.report$.next(null));
    expect(extend).toHaveBeenLastCalledWith(false);
  });

  it("assignTasks requests changes for unassigned ids and toasts success", () => {
    mocks.dataService.report$.next(criticalReport());
    mocks.securityTasksService.tasks$.next([task(SecurityTaskStatus.Pending)]);
    mocks.securityTasksService.unassignedCriticalCipherIds$.next(["x" as CipherId]);
    setup();
    fireEvent.click(screen.getByRole("button", { name: "assignTasks" }));
    expect(
      mocks.securityTasksService.requestPasswordChangeForCriticalApplications$,
    ).toHaveBeenCalledWith(orgId, ["x"]);
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      message: "notifiedMembers",
      variant: "success",
      title: "success",
    });
  });

  it.each([
    [new ErrorResponse(null, 404), "mustBeOrganizationOwnerAdmin"],
    [new Error("boom"), "unexpectedError"],
  ])("assignTasks error %#: toasts %s", (error, message) => {
    mocks.securityTasksService.requestPasswordChangeForCriticalApplications$.mockReturnValue(
      throwError(() => error),
    );
    mocks.dataService.report$.next(criticalReport());
    setup();
    fireEvent.click(screen.getByRole("button", { name: "assignTasks" }));
    expect(mocks.toastService.showToast).toHaveBeenCalledWith({
      message,
      variant: "error",
      title: "error",
    });
  });
});
