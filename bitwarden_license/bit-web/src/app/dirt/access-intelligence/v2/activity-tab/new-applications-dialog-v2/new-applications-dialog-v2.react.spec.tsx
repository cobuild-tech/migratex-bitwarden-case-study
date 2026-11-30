import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { BehaviorSubject, of, Subject, throwError } from "rxjs";

import { AccessIntelligenceDataService } from "@bitwarden/bit-common/dirt/access-intelligence";
import { createReport } from "@bitwarden/bit-common/dirt/reports/risk-insights/testing/test-helpers";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { ThemeStateService } from "@bitwarden/common/platform/theming/theme-state.service";
import { DialogService, ToastService } from "@bitwarden/react-components";

import { mockComputedStyle, renderDialog } from "../../../onboarding/dialog-test-utils.react";
import { AccessSecurityTasksService } from "../../services/abstractions/access-security-tasks.service";

import { NewApplicationsDialogResultType } from "./new-applications-dialog-v2.types";
import { NewApplicationsDialogV2 } from "./new-applications-dialog-v2.react";

const orgId = "org-1" as OrganizationId;

describe("NewApplicationsDialogV2 (React)", () => {
  let dataService: Record<string, jest.Mock>;
  let tasks: { requestPasswordChangeForCriticalApplications$: jest.Mock };
  let toast: { showToast: jest.Mock };
  let dialogs: { openSimpleDialog: jest.Mock };
  let log: { error: jest.Mock };

  const apps = () => [
    createReport("a.com", { u1: true, u2: true }, { c1: true, c2: false }),
    createReport("b.com", { u1: false }, { c3: false }),
  ];

  beforeEach(() => {
    mockComputedStyle();
    dataService = {
      markApplicationsAsReviewed$: jest.fn().mockReturnValue(of(undefined)),
      markApplicationsAsCritical$: jest.fn().mockReturnValue(of(undefined)),
    };
    tasks = { requestPasswordChangeForCriticalApplications$: jest.fn().mockReturnValue(of(1)) };
    toast = { showToast: jest.fn() };
    dialogs = { openSimpleDialog: jest.fn().mockResolvedValue(true) };
    log = { error: jest.fn() };
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = (hasExistingCriticalApplications = false) =>
    renderDialog(
      NewApplicationsDialogV2,
      {
        newApplications: apps(),
        organizationId: orgId,
        hasExistingCriticalApplications,
        // Route-scoped services travel in the dialog data, not the locator.
        services: {
          dataService: dataService as unknown as AccessIntelligenceDataService,
          securityTasksService: tasks as unknown as AccessSecurityTasksService,
        },
      },
      [
        [ToastService, toast],
        [DialogService, dialogs],
        [LogService, log],
        [ThemeStateService, { selectedTheme$: new BehaviorSubject("light") }],
      ],
    );

  const star = (name: string) => screen.getAllByRole("button", { name })[0];

  it("titles depend on existing critical apps", () => {
    setup(false);
    expect(screen.getByText("prioritizeCriticalApplications")).not.toBeNull();
    expect(screen.getByText("selectCriticalAppsDescription")).not.toBeNull();
  });

  it("uses review titles when critical apps exist", () => {
    setup(true);
    expect(screen.getByText("reviewNewApplications")).not.toBeNull();
    expect(screen.getByText("reviewNewAppsDescription")).not.toBeNull();
  });

  it("asks for confirmation when nothing is selected and stops if declined", async () => {
    dialogs.openSimpleDialog.mockResolvedValue(false);
    setup();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "markAsCritical" })));
    expect(dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "confirmNoSelectedCriticalApplicationsTitle" },
      content: { key: "confirmNoSelectedCriticalApplicationsDesc" },
      type: "warning",
    });
    expect(dataService.markApplicationsAsReviewed$).not.toHaveBeenCalled();
  });

  it("confirmed with no selection saves directly (no at-risk ciphers)", async () => {
    const { ref } = setup();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "markAsCritical" })));
    expect(dataService.markApplicationsAsReviewed$).toHaveBeenCalledWith(
      ["a.com", "b.com"],
      expect.any(Date),
    );
    expect(dataService.markApplicationsAsCritical$).toHaveBeenCalledWith([]);
    expect(tasks.requestPasswordChangeForCriticalApplications$).toHaveBeenCalledWith(orgId, []);
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", title: "applicationReviewSaved" }),
    );
    expect(ref.close).toHaveBeenCalledWith(NewApplicationsDialogResultType.Complete);
  });

  it("selecting an at-risk app goes to assign tasks, then sends notifications", async () => {
    const { ref } = setup();
    fireEvent.click(star("selectApplication"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "markAsCritical" })));
    expect(dialogs.openSimpleDialog).not.toHaveBeenCalled();
    expect(screen.getByText("assignSecurityTasksToMembers")).not.toBeNull();
    expect(screen.getByTestId("assign-task-dialog")).not.toBeNull();
    expect(
      screen.getByText("membersWithAtRiskPasswordsAndForCriticalApplications:2:1"),
    ).not.toBeNull();

    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "sendNotifications" })),
    );
    expect(dataService.markApplicationsAsCritical$).toHaveBeenCalledWith(["a.com"]);
    expect(tasks.requestPasswordChangeForCriticalApplications$).toHaveBeenCalledWith(orgId, ["c1"]);
    expect(ref.close).toHaveBeenCalledWith(NewApplicationsDialogResultType.Complete);
  });

  it("selecting only apps without at-risk ciphers skips assign tasks and saves once", async () => {
    const { ref } = setup();
    fireEvent.click(screen.getAllByRole("button", { name: "selectApplication" })[1]); // b.com
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "markAsCritical" })));
    expect(screen.queryByTestId("assign-task-dialog")).toBeNull();
    expect(dataService.markApplicationsAsReviewed$).toHaveBeenCalledTimes(1);
    expect(dataService.markApplicationsAsReviewed$).toHaveBeenCalledWith(
      ["a.com", "b.com"],
      expect.any(Date),
    );
    expect(dataService.markApplicationsAsCritical$).toHaveBeenCalledWith(["b.com"]);
    expect(ref.close).toHaveBeenCalledWith(NewApplicationsDialogResultType.Complete);
  });

  it("ignores a second send while the first is still saving", async () => {
    const pending = new Subject<void>();
    dataService.markApplicationsAsReviewed$.mockReturnValue(pending);
    setup();
    fireEvent.click(star("selectApplication"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "markAsCritical" })));
    const send = screen.getByRole("button", { name: "sendNotifications" });
    await act(async () => {
      fireEvent.click(send);
      fireEvent.click(send);
    });
    expect(dataService.markApplicationsAsReviewed$).toHaveBeenCalledTimes(1);
  });

  it("back returns to selection keeping the selection", async () => {
    setup();
    fireEvent.click(star("selectApplication"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "markAsCritical" })));
    fireEvent.click(screen.getByRole("button", { name: "back" }));
    expect(screen.getAllByRole("button", { name: "unselectApplication" })).toHaveLength(1);
  });

  it("select all toggles every application", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "selectAll" }));
    expect(screen.getAllByRole("button", { name: "unselectApplication" })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "unselectAll" }));
    expect(screen.getAllByRole("button", { name: "selectApplication" })).toHaveLength(2);
  });

  it("404 shows the owner/admin toast and keeps the dialog open", async () => {
    dataService.markApplicationsAsReviewed$.mockReturnValue(
      throwError(() => new ErrorResponse(null, 404)),
    );
    const { ref } = setup();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "markAsCritical" })));
    expect(toast.showToast).toHaveBeenCalledWith({
      message: "mustBeOrganizationOwnerAdmin",
      variant: "error",
      title: "error",
    });
    expect(log.error).not.toHaveBeenCalled();
    expect(ref.close).not.toHaveBeenCalled();
  });

  it("other errors log and show the retry toast", async () => {
    dataService.markApplicationsAsCritical$.mockReturnValue(throwError(() => new Error("x")));
    setup();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "markAsCritical" })));
    expect(log.error).toHaveBeenCalledWith(
      "[NewApplicationsDialogV2] Failed to save application review or assign tasks",
      expect.any(Error),
    );
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorSavingReviewStatus",
        message: "pleaseTryAgain",
      }),
    );
  });

  it("cancel closes with Close", () => {
    const { ref } = setup();
    fireEvent.click(screen.getByRole("button", { name: "cancel" }));
    expect(ref.close).toHaveBeenCalledWith(NewApplicationsDialogResultType.Close);
  });
});
