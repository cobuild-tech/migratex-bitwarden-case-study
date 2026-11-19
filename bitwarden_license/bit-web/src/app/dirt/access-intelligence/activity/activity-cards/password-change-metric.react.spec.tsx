import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { BehaviorSubject } from "rxjs";

import {
  AllActivitiesService,
  RiskInsightsDataService,
} from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { CipherId, OrganizationId } from "@bitwarden/common/types/guid";
import { SecurityTaskStatus } from "@bitwarden/common/vault/tasks";
import { ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { mockComputedStyle } from "../../onboarding/dialog-test-utils.react";
import { AccessIntelligenceSecurityTasksService } from "../../shared/security-tasks.service";

import { PasswordChangeMetric } from "./password-change-metric.react";

const orgId = "org-1" as OrganizationId;
const task = (status: SecurityTaskStatus) => ({ status });

describe("PasswordChangeMetric (React)", () => {
  let allActivities: { setExtendPasswordWidget: jest.Mock };
  let data: {
    criticalReportResults$: BehaviorSubject<unknown>;
    criticalApplicationAtRiskCipherIds$: BehaviorSubject<CipherId[]>;
  };
  let tasks: {
    tasks$: BehaviorSubject<unknown[]>;
    unassignedCriticalCipherIds$: BehaviorSubject<CipherId[]>;
    loadTasks: jest.Mock;
    requestPasswordChangeForCriticalApplications: jest.Mock;
  };
  let toast: { showToast: jest.Mock };

  beforeEach(() => {
    mockComputedStyle();
    allActivities = { setExtendPasswordWidget: jest.fn() };
    data = {
      criticalReportResults$: new BehaviorSubject<unknown>(null),
      criticalApplicationAtRiskCipherIds$: new BehaviorSubject<CipherId[]>([]),
    };
    tasks = {
      tasks$: new BehaviorSubject<unknown[]>([]),
      unassignedCriticalCipherIds$: new BehaviorSubject<CipherId[]>([]),
      loadTasks: jest.fn().mockResolvedValue(undefined),
      requestPasswordChangeForCriticalApplications: jest.fn().mockResolvedValue(undefined),
    };
    toast = { showToast: jest.fn() };
  });
  afterEach(() => jest.restoreAllMocks());

  const critical = () => data.criticalReportResults$.next({ reportData: [{}] });

  const setup = () =>
    renderWithServices(<PasswordChangeMetric organizationId={orgId} />, [
      [AllActivitiesService, allActivities],
      [RiskInsightsDataService, data],
      [AccessIntelligenceSecurityTasksService, tasks],
      [ToastService, toast],
    ]);

  it("loads tasks once on mount", () => {
    setup();
    expect(tasks.loadTasks).toHaveBeenCalledTimes(1);
    expect(tasks.loadTasks).toHaveBeenCalledWith(orgId);
  });

  it("EMPTY without critical report data; extend widget false", () => {
    data.criticalReportResults$.next({ reportData: [] });
    setup();
    expect(screen.getByTestId("assign-members-to-tasks-empty")).not.toBeNull();
    expect(screen.getByText("onceYouReviewApplications")).not.toBeNull();
    expect(allActivities.setExtendPasswordWidget).toHaveBeenLastCalledWith(false);
  });

  it("NO_TASKS_ASSIGNED shows deduplicated count and button", () => {
    critical();
    data.criticalApplicationAtRiskCipherIds$.next(["a", "b", "a"] as CipherId[]);
    setup();
    expect(screen.getByTestId("assign-members-to-tasks-no-tasks-assigned")).not.toBeNull();
    expect(screen.getByText("countOfAtRiskPasswords:2")).not.toBeNull();
    expect(screen.getByRole("button", { name: "assignTasks" })).not.toBeNull();
  });

  it("NO_TASKS_ASSIGNED hides the button with nothing at risk", () => {
    critical();
    setup();
    expect(screen.queryByRole("button", { name: "assignTasks" })).toBeNull();
  });

  it("NEW_TASKS_AVAILABLE shows unassigned count", () => {
    critical();
    tasks.tasks$.next([task(SecurityTaskStatus.Pending)]);
    tasks.unassignedCriticalCipherIds$.next(["x", "y"] as CipherId[]);
    setup();
    expect(screen.getByTestId("assign-members-to-tasks-new-tasks-available")).not.toBeNull();
    expect(screen.getByText("newPasswordsAtRisk:2")).not.toBeNull();
  });

  it("PROGRESS shows percentage, extends widget, then un-extends", () => {
    critical();
    tasks.tasks$.next([
      task(SecurityTaskStatus.Completed),
      task(SecurityTaskStatus.Pending),
      task(SecurityTaskStatus.Pending),
    ]);
    setup();
    expect(screen.getByText("percentageCompleted:33")).not.toBeNull();
    expect(screen.getByText("securityTasksCompleted:1:3")).not.toBeNull();
    expect(screen.getByTestId("number-of-tasks-completed")).not.toBeNull();
    expect(screen.getByRole("progressbar")).not.toBeNull();
    expect(allActivities.setExtendPasswordWidget).toHaveBeenLastCalledWith(true);
    act(() => data.criticalReportResults$.next(null));
    expect(allActivities.setExtendPasswordWidget).toHaveBeenLastCalledWith(false);
  });

  it("assignTasks requests changes for unassigned ids and toasts success", async () => {
    critical();
    tasks.tasks$.next([task(SecurityTaskStatus.Pending)]);
    tasks.unassignedCriticalCipherIds$.next(["x"] as CipherId[]);
    setup();
    fireEvent.click(screen.getByRole("button", { name: "assignTasks" }));
    expect(tasks.requestPasswordChangeForCriticalApplications).toHaveBeenCalledWith(orgId, ["x"]);
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        message: "notifiedMembers",
        variant: "success",
        title: "success",
      }),
    );
  });

  it.each([
    [new ErrorResponse(null, 404), "mustBeOrganizationOwnerAdmin"],
    [new Error("boom"), "unexpectedError"],
  ])("assignTasks error %#: toasts %s", async (error, message) => {
    tasks.requestPasswordChangeForCriticalApplications.mockRejectedValue(error);
    critical();
    data.criticalApplicationAtRiskCipherIds$.next(["a"] as CipherId[]);
    setup();
    fireEvent.click(screen.getByRole("button", { name: "assignTasks" }));
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({ message, variant: "error", title: "error" }),
    );
  });
});
