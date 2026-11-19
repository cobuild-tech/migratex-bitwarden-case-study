import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { of } from "rxjs";

import { ReportStatus } from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { createNewSummaryData } from "@bitwarden/bit-common/dirt/reports/risk-insights/helpers";
import { CipherId } from "@bitwarden/common/types/guid";

import { mockComputedStyle } from "../onboarding/dialog-test-utils.react";
import {
  app,
  createV1Mocks,
  enriched,
  renderV1,
  V1Mocks,
} from "../shared/v1-table-test-utils.react";

import { Applications } from "./applications.react";

const github = app("GitHub", true, {
  passwordCount: 10,
  atRiskPasswordCount: 3,
  memberCount: 5,
  atRiskMemberCount: 2,
});
const slack = app("Slack", false, {
  passwordCount: 8,
  atRiskPasswordCount: 1,
  memberCount: 4,
  atRiskMemberCount: 1,
});
const jira = app("Jira", false, {
  passwordCount: 12,
  atRiskPasswordCount: 4,
  memberCount: 6,
  atRiskMemberCount: 3,
});

describe("Applications (React, v1)", () => {
  let mocks: V1Mocks;

  beforeEach(() => {
    mockComputedStyle();
    mocks = createV1Mocks();
  });
  afterEach(() => jest.restoreAllMocks());

  const setup = (rows = [github, slack, jira], params: Record<string, string> = {}) => {
    mocks.dataService.enrichedReportData$.next(enriched(rows));
    return renderV1(<Applications />, mocks, params);
  };
  const checkboxFor = (name: string) =>
    screen
      .getAllByRole("row")
      .find((r) => r.textContent?.includes(name) && r.querySelector("input"))!
      .querySelector("input")!;
  const selectAll = () => screen.getByRole("checkbox", { name: "selectAll" });
  const selectedCount = () => {
    const button =
      screen.queryByTestId("mark-critical-button") ??
      screen.queryByTestId("unmark-critical-button");
    const match = button?.textContent?.match(/:(\d+)/);
    return match ? Number(match[1]) : 0;
  };
  const search = async (text: string, visible: string[]) => {
    fireEvent.change(screen.getByPlaceholderText("searchApps"), { target: { value: text } });
    await waitFor(() =>
      expect(screen.getAllByRole("row").filter((r) => r.querySelector("td")).length).toBe(
        visible.length,
      ),
    );
  };
  const download = () => fireEvent.click(screen.getByRole("button", { name: "downloadCSV" }));
  const csv = () => mocks.fileDownloadService.download.mock.calls[0][0].blobData as string;

  it("should create", () => {
    setup();
    expect(screen.getByPlaceholderText("searchApps")).toBeTruthy();
  });

  it("shows report loading while the report status is Loading", () => {
    mocks.dataService.reportStatus$.next(ReportStatus.Loading);
    setup();
    expect(screen.queryByPlaceholderText("searchApps")).toBeNull();
  });

  describe("downloadApplicationsCSV", () => {
    it("should download CSV with correct data when filteredData has items", () => {
      setup([github, slack]);
      download();
      expect(mocks.fileDownloadService.download).toHaveBeenCalledTimes(1);
      expect(mocks.fileDownloadService.download).toHaveBeenCalledWith({
        fileName: expect.stringContaining("applications"),
        blobData: expect.any(String),
        blobOptions: { type: "text/plain" },
      });
    });

    it("should not download when filteredData is empty", () => {
      setup([]);
      const button = screen.getByRole("button", { name: "downloadCSV" });
      expect(
        button.hasAttribute("disabled") || button.getAttribute("aria-disabled") === "true",
      ).toBe(true);
      download();
      expect(mocks.fileDownloadService.download).not.toHaveBeenCalled();
      expect(screen.getByText("noApplicationsMatchTheseFilters")).toBeTruthy();
    });

    it("should use translated column headers in CSV", () => {
      setup([github, slack]);
      download();
      const header = csv().split("\n")[0];
      for (const key of [
        "application",
        "atRiskPasswords",
        "totalPasswords",
        "atRiskMembers",
        "totalMembers",
        "criticalBadge",
      ]) {
        expect(header).toContain(key);
      }
    });

    it("should translate isMarkedAsCritical to 'yes' when true", () => {
      setup([github]);
      download();
      expect(csv()).toContain("yes");
    });

    it("should translate isMarkedAsCritical to 'no' when false", () => {
      setup([slack]);
      download();
      expect(csv()).toContain("no");
    });

    it("should include correct application data in CSV export", () => {
      setup([github]);
      download();
      expect(csv()).toContain("GitHub");
      expect(csv()).toContain("10");
      expect(csv()).toContain("3");
      expect(csv()).toContain("5");
      expect(csv()).toContain("2");
    });

    it("should log error when download fails", () => {
      const testError = new Error("Download failed");
      mocks.fileDownloadService.download.mockImplementation(() => {
        throw testError;
      });
      setup([github, slack]);
      download();
      expect(mocks.logService.error).toHaveBeenCalledWith(
        "Failed to download applications CSV",
        testError,
      );
    });

    it("should only export filtered data when filter is applied", async () => {
      setup([github, slack]);
      await search("git", ["GitHub"]);
      download();
      expect(csv()).toContain("GitHub");
      expect(csv()).not.toContain("Slack");
    });
  });

  describe("markAppsAsCritical", () => {
    const selectGithubAndSlack = () => {
      setup();
      fireEvent.click(checkboxFor("GitHub"));
      fireEvent.click(checkboxFor("Slack"));
    };

    it("should show success toast when response has no error", () => {
      mocks.dataService.saveCriticalApplications.mockReturnValue(
        of({
          status: ReportStatus.Complete,
          error: null,
          data: { summaryData: { ...createNewSummaryData(), totalCriticalApplicationCount: 2 } },
        }),
      );
      selectGithubAndSlack();
      fireEvent.click(screen.getByTestId("mark-critical-button"));
      expect(mocks.dataService.saveCriticalApplications).toHaveBeenCalledWith(["GitHub", "Slack"]);
      expect(mocks.toastService.showToast).toHaveBeenCalledWith({
        variant: "success",
        title: "",
        message: "numCriticalApplicationsMarkedSuccess:2",
      });
      expect(selectedCount()).toBe(0);
    });

    it("should show error toast when response has error field set", () => {
      mocks.dataService.saveCriticalApplications.mockReturnValue(
        of({ status: ReportStatus.Complete, error: "Failed", data: null }),
      );
      selectGithubAndSlack();
      fireEvent.click(screen.getByTestId("mark-critical-button"));
      expect(mocks.toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "error" }),
      );
      expect(selectedCount()).toBe(2);
    });
  });

  describe("unmarkAppsAsCritical", () => {
    it("should show success toast when response has no error", () => {
      setup();
      fireEvent.click(checkboxFor("GitHub"));
      fireEvent.click(screen.getByTestId("unmark-critical-button"));
      expect(mocks.dataService.removeCriticalApplications).toHaveBeenCalledWith(
        new Set(["GitHub"]),
      );
      expect(mocks.toastService.showToast).toHaveBeenCalledWith({
        message: "numApplicationsUnmarkedCriticalSuccess:1",
        variant: "success",
      });
      expect(selectedCount()).toBe(0);
    });

    it("should show error toast when response has error field set", () => {
      mocks.dataService.removeCriticalApplications.mockReturnValue(
        of({ status: ReportStatus.Complete, error: "Failed", data: null }),
      );
      setup();
      fireEvent.click(checkboxFor("GitHub"));
      fireEvent.click(screen.getByTestId("unmark-critical-button"));
      expect(mocks.toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "error" }),
      );
      expect(selectedCount()).toBe(1);
    });
  });

  describe("showAppAtRiskMembers", () => {
    it("should call dataService.setDrawerForAppAtRiskMembers with the application name", () => {
      setup();
      fireEvent.click(screen.getByRole("button", { name: "GitHub" }));
      expect(mocks.dataService.setDrawerForAppAtRiskMembers).toHaveBeenCalledWith("GitHub");
    });
  });

  describe("requestPasswordChange", () => {
    it("shows unexpectedError without an organization id (Angular quirk kept)", async () => {
      setup();
      act(() => mocks.securityTasksService.unassignedCriticalCipherIds$.next(["c" as CipherId]));
      fireEvent.click(screen.getByTestId("assign-tasks-button"));
      await waitFor(() =>
        expect(mocks.toastService.showToast).toHaveBeenCalledWith({
          message: "unexpectedError",
          variant: "error",
          title: "error",
        }),
      );
      expect(
        mocks.securityTasksService.requestPasswordChangeForCriticalApplications,
      ).not.toHaveBeenCalled();
    });

    it("requests with the unassigned cipher ids and shows the success toast", async () => {
      setup(undefined, { organizationId: "org-1" });
      const button = screen.getByTestId("assign-tasks-button");
      expect(
        button.hasAttribute("disabled") || button.getAttribute("aria-disabled") === "true",
      ).toBe(true);
      act(() => mocks.securityTasksService.unassignedCriticalCipherIds$.next(["c" as CipherId]));
      fireEvent.click(screen.getByTestId("assign-tasks-button"));
      await waitFor(() =>
        expect(mocks.toastService.showToast).toHaveBeenCalledWith({
          message: "notifiedMembers",
          variant: "success",
          title: "success",
        }),
      );
      expect(
        mocks.securityTasksService.requestPasswordChangeForCriticalApplications,
      ).toHaveBeenCalledWith("org-1", ["c"]);
    });
  });

  describe("checkbox selection", () => {
    describe("onCheckboxChange", () => {
      it("should add application to selectedUrls when checked is true", () => {
        setup();
        fireEvent.click(checkboxFor("GitHub"));
        expect(checkboxFor("GitHub").checked).toBe(true);
        expect(selectedCount()).toBe(1);
      });

      it("should remove application from selectedUrls when checked is false", () => {
        setup();
        fireEvent.click(checkboxFor("GitHub"));
        fireEvent.click(checkboxFor("Slack"));
        fireEvent.click(checkboxFor("GitHub"));
        expect(checkboxFor("GitHub").checked).toBe(false);
        expect(checkboxFor("Slack").checked).toBe(true);
        expect(selectedCount()).toBe(1);
      });

      it("should handle multiple applications being selected", () => {
        setup();
        fireEvent.click(checkboxFor("GitHub"));
        fireEvent.click(checkboxFor("Slack"));
        fireEvent.click(checkboxFor("Jira"));
        expect(selectedCount()).toBe(3);
      });
    });

    describe("onSelectAllChange", () => {
      it("should add all visible applications to selectedUrls when checked is true", () => {
        setup();
        fireEvent.click(selectAll());
        expect(selectedCount()).toBe(3);
      });

      it("should remove all applications from selectedUrls when checked is false", () => {
        setup();
        fireEvent.click(selectAll());
        fireEvent.click(screen.getByRole("checkbox", { name: "deselectAll" }));
        expect(selectedCount()).toBe(0);
      });

      it("should only add visible filtered applications when filter is applied", async () => {
        setup();
        await search("git", ["GitHub"]);
        fireEvent.click(selectAll());
        expect(selectedCount()).toBe(1);
        await search("", ["GitHub", "Slack", "Jira"]);
        expect(checkboxFor("GitHub").checked).toBe(true);
        expect(checkboxFor("Slack").checked).toBe(false);
        expect(checkboxFor("Jira").checked).toBe(false);
      });

      it("should only remove visible filtered applications when unchecking with filter applied", async () => {
        setup();
        fireEvent.click(selectAll());
        // "a" matches Slack and Jira, not GitHub.
        await search("a", ["Slack", "Jira"]);
        fireEvent.click(screen.getByRole("checkbox", { name: "deselectAll" }));
        await search("", ["GitHub", "Slack", "Jira"]);
        expect(checkboxFor("GitHub").checked).toBe(true);
        expect(checkboxFor("Slack").checked).toBe(false);
        expect(checkboxFor("Jira").checked).toBe(false);
      });

      it("should preserve existing selections when checking select all with filter", async () => {
        setup();
        fireEvent.click(checkboxFor("GitHub"));
        await search("a", ["Slack", "Jira"]);
        fireEvent.click(selectAll());
        await search("", ["GitHub", "Slack", "Jira"]);
        expect(selectedCount()).toBe(3);
      });
    });
  });
});
