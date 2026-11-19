import { act, fireEvent, screen } from "@testing-library/react";
import { BehaviorSubject, of, throwError } from "rxjs";

import {
  ApplicationHealthReportDetail,
  RiskInsightsDataService,
} from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ThemeStateService } from "@bitwarden/common/platform/theming/theme-state.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { SecurityTaskStatus } from "@bitwarden/common/vault/tasks";
import { DialogService, ToastService } from "@bitwarden/react-components";

import { mockComputedStyle, renderDialog } from "../../onboarding/dialog-test-utils.react";
import { AccessIntelligenceSecurityTasksService } from "../../shared/security-tasks.service";

import { NewApplicationsDialogResultType } from "./new-applications-dialog.component";
import { NewApplicationsDialog } from "./new-applications-dialog.react";

const orgId = "org-1" as OrganizationId;

const app = (
  applicationName: string,
  atRiskCipherIds: string[],
  emails: string[],
  cipherIds: string[] = ["c0"],
) =>
  ({
    applicationName,
    cipherIds,
    atRiskCipherIds,
    atRiskPasswordCount: atRiskCipherIds.length,
    passwordCount: 3,
    atRiskMemberCount: emails.length,
    atRiskMemberDetails: emails.map((email) => ({ email })),
  }) as unknown as ApplicationHealthReportDetail;

describe("NewApplicationsDialog (React)", () => {
  let data: { getCipherIcon: jest.Mock; saveApplicationReviewStatus: jest.Mock };
  let tasks: {
    tasks$: BehaviorSubject<unknown[]>;
    requestPasswordChangeForCriticalApplications: jest.Mock;
  };
  let toast: { showToast: jest.Mock };
  let dialogs: { openSimpleDialog: jest.Mock };
  let log: { error: jest.Mock };

  beforeEach(() => {
    mockComputedStyle();
    data = {
      getCipherIcon: jest.fn().mockReturnValue(undefined),
      saveApplicationReviewStatus: jest.fn().mockReturnValue(of({ error: null })),
    };
    tasks = {
      tasks$: new BehaviorSubject<unknown[]>([]),
      requestPasswordChangeForCriticalApplications: jest.fn().mockResolvedValue(undefined),
    };
    toast = { showToast: jest.fn() };
    dialogs = { openSimpleDialog: jest.fn().mockResolvedValue(true) };
    log = { error: jest.fn() };
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = (hasExistingCriticalApplications = false) =>
    renderDialog(
      NewApplicationsDialog,
      {
        newApplications: [app("a.com", ["c1", "c2"], ["u1", "u2", "u1"]), app("b.com", [], [], [])],
        organizationId: orgId,
        hasExistingCriticalApplications,
        // Route-scoped services travel in the dialog data, not the locator.
        services: {
          dataService: data as unknown as RiskInsightsDataService,
          securityTasksService: tasks as unknown as AccessIntelligenceSecurityTasksService,
        },
      },
      [
        [ToastService, toast],
        [DialogService, dialogs],
        [LogService, log],
        [ThemeStateService, { selectedTheme$: new BehaviorSubject("light") }],
      ],
    );

  const markAsCritical = () =>
    act(async () => fireEvent.click(screen.getByRole("button", { name: "markAsCritical" })));

  it("titles depend on existing critical apps; icons looked up by first cipher", () => {
    setup(false);
    expect(screen.getByText("prioritizeCriticalApplications")).not.toBeNull();
    expect(screen.getByText("selectCriticalAppsDescription")).not.toBeNull();
    expect(data.getCipherIcon).toHaveBeenCalledTimes(1);
    expect(data.getCipherIcon).toHaveBeenCalledWith("c0");
  });

  it("uses review titles when critical apps exist", () => {
    setup(true);
    expect(screen.getByText("reviewNewApplications")).not.toBeNull();
    expect(screen.getByText("reviewNewAppsDescription")).not.toBeNull();
  });

  it("declined confirmation with no selection stops", async () => {
    dialogs.openSimpleDialog.mockResolvedValue(false);
    setup();
    await markAsCritical();
    expect(dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "confirmNoSelectedCriticalApplicationsTitle" },
      content: { key: "confirmNoSelectedCriticalApplicationsDesc" },
      type: "warning",
    });
    expect(data.saveApplicationReviewStatus).not.toHaveBeenCalled();
  });

  it("confirmed with no selection saves review status and completes", async () => {
    const { ref } = setup();
    await markAsCritical();
    expect(data.saveApplicationReviewStatus).toHaveBeenCalledWith([
      { applicationName: "a.com", isCritical: false, reviewedDate: expect.any(Date) },
      { applicationName: "b.com", isCritical: false, reviewedDate: expect.any(Date) },
    ]);
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "applicationReviewSaved",
      message: "newApplicationsReviewed",
    });
    expect(ref.close).toHaveBeenCalledWith(NewApplicationsDialogResultType.Complete);
  });

  it("at-risk selection goes to assign tasks; send notifies unassigned ids", async () => {
    tasks.tasks$.next([{ status: SecurityTaskStatus.Pending, cipherId: "c2" }]);
    const { ref } = setup();
    fireEvent.click(screen.getAllByRole("button", { name: "selectApplication" })[0]);
    await markAsCritical();
    expect(screen.getByText("assignSecurityTasksToMembers")).not.toBeNull();
    expect(
      screen.getByText("membersWithAtRiskPasswordsAndForCriticalApplications:2:1"),
    ).not.toBeNull();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "sendNotifications" })),
    );
    expect(tasks.requestPasswordChangeForCriticalApplications).toHaveBeenCalledWith(orgId, ["c1"]);
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "success",
      message: "notifiedMembers",
    });
    expect(ref.close).toHaveBeenCalledWith(NewApplicationsDialogResultType.Complete);
  });

  it("response.error logs and toasts, staying open", async () => {
    data.saveApplicationReviewStatus.mockReturnValue(of({ error: "bad" }));
    const { ref } = setup();
    await markAsCritical();
    expect(log.error).toHaveBeenCalledWith(
      "[NewApplicationsDialog] Failed to save application review status",
      "bad",
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "errorSavingReviewStatus",
      message: "pleaseTryAgain",
    });
    expect(ref.close).not.toHaveBeenCalled();
  });

  it("thrown save error logs and toasts", async () => {
    data.saveApplicationReviewStatus.mockReturnValue(throwError(() => new Error("x")));
    setup();
    await markAsCritical();
    expect(log.error).toHaveBeenCalledWith(
      "[NewApplicationsDialog] Failed to save application review status",
      expect.any(Error),
    );
  });

  it.each([
    [new ErrorResponse(null, 404), "mustBeOrganizationOwnerAdmin", false],
    [new Error("boom"), "unexpectedError", true],
  ])("send notifications error %#", async (error, message, logged) => {
    tasks.requestPasswordChangeForCriticalApplications.mockRejectedValue(error);
    const { ref } = setup();
    fireEvent.click(screen.getAllByRole("button", { name: "selectApplication" })[0]);
    await markAsCritical();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "sendNotifications" })),
    );
    expect(toast.showToast).toHaveBeenCalledWith({ message, variant: "error", title: "error" });
    expect(log.error).toHaveBeenCalledTimes(logged ? 1 : 0);
    if (logged) {
      expect(log.error).toHaveBeenCalledWith(
        "[NewApplicationsDialog] Failed to assign tasks",
        error,
      );
    }
    expect(ref.close).not.toHaveBeenCalled();
  });

  it("back returns to selection keeping the selection", async () => {
    setup();
    fireEvent.click(screen.getAllByRole("button", { name: "selectApplication" })[0]);
    await markAsCritical();
    fireEvent.click(screen.getByRole("button", { name: "back" }));
    expect(screen.getAllByRole("button", { name: "unselectApplication" })).toHaveLength(1);
  });

  it("select all toggles by selection size", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "selectAll" }));
    expect(screen.getAllByRole("button", { name: "unselectApplication" })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "unselectAll" }));
    expect(screen.getAllByRole("button", { name: "selectApplication" })).toHaveLength(2);
  });

  it("cancel closes with false ([bitDialogClose]=false)", () => {
    const { ref } = setup();
    fireEvent.click(screen.getByRole("button", { name: "cancel" }));
    expect(ref.close).toHaveBeenCalledWith(false);
  });
});
