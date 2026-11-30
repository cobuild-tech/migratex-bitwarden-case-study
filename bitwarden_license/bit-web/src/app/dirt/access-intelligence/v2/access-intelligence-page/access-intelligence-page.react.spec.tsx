import { Injector, signal } from "@angular/core";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { BehaviorSubject, of, Subject, throwError } from "rxjs";

import {
  AccessIntelligenceDataService,
  DrawerState,
  DrawerStateService,
  DrawerType,
} from "@bitwarden/bit-common/dirt/access-intelligence";
import { ReportProgress } from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";
import { TestInjector } from "@bitwarden/web-vault/testing/test-injector";

import { AccessIntelligenceCoachmarkService } from "../../onboarding/access-intelligence-coachmark.service";
import { showNewAdminWelcomeDialog } from "../../onboarding/new-admin-welcome-dialog.react";
import { showPostImportModalDialog } from "../../onboarding/post-import-modal-dialog.react";
import { OnboardingService } from "../../onboarding/services/onboarding.service";
import { openNewApplicationsDialogV2 } from "../activity-tab/new-applications-dialog-v2/new-applications-dialog-v2.react";
import { AccessSecurityTasksService } from "../services/abstractions/access-security-tasks.service";

import { AccessIntelligencePage } from "./access-intelligence-page.react";

// The tabs, header and dev menu are ported and tested on their own (packages b–g); stub them so
// these tests cover the shell's wiring only.
jest.mock("@bitwarden/web-vault/react/web-header", () => ({ WebHeader: () => null }));
jest.mock("../activity-tab/activity-tab.react", () => ({
  ActivityTab: () => <div data-testid="activity-tab" />,
}));
jest.mock("../applications-tab/applications-tab.react", () => ({
  ApplicationsTab: () => <div data-testid="applications-tab" />,
}));
jest.mock("../all-applications-tab/all-applications-tab.react", () => ({
  AllApplicationsTab: () => <div data-testid="all-applications-tab" />,
}));
jest.mock("../critical-applications-tab/critical-applications-tab.react", () => ({
  CriticalApplicationsTab: () => <div data-testid="critical-applications-tab" />,
}));
jest.mock("../../shared/dev-menu.react", () => ({
  DevMenu: () => <div data-testid="dev-menu" />,
}));
jest.mock("../../shared/page-loading.react", () => ({
  PageLoading: () => <div data-testid="page-loading" />,
}));
jest.mock("../../shared/report-loading.react", () => ({
  ReportLoading: ({ progressStep }: { progressStep: unknown }) => (
    <div data-testid="report-loading">{String(progressStep)}</div>
  ),
}));
jest.mock("../../onboarding/access-intelligence-coachmark.react", () => ({
  AccessIntelligenceCoachmark: () => <div />,
}));
jest.mock("../../onboarding/new-admin-welcome-dialog.react", () => ({
  showNewAdminWelcomeDialog: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../../onboarding/post-import-modal-dialog.react", () => ({
  showPostImportModalDialog: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../activity-tab/new-applications-dialog-v2/new-applications-dialog-v2.react", () => ({
  openNewApplicationsDialogV2: jest.fn(),
}));
jest.mock("../shared/access-intelligence-drawer-v2/access-intelligence-drawer-v2.react", () => ({
  AccessIntelligenceDrawerV2: () => null,
}));

let testInjector: TestInjector;

const orgId = "org-1";

// apps/web/test.setup.ts stubs getComputedStyle as `display: none`; role queries need a visible one.
beforeAll(() => {
  jest.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        display: "block",
        visibility: "visible",
        getPropertyValue: () => "",
      }) as unknown as CSSStyleDeclaration,
  );
});

function fakeReport(appNames: string[], critical: string[] = []) {
  const apps = appNames.map((applicationName) => ({
    applicationName,
    atRiskPasswordCount: 1,
  }));
  return {
    reports: apps,
    creationDate: new Date(2026, 0, 2, 15, 4),
    getCriticalApplications: () => apps.filter((a) => critical.includes(a.applicationName)),
    getNewApplications: () => apps,
    getAtRiskApplications: () => apps,
  };
}

function setup({
  queryParams = {},
  flags = {},
  initialize$ = of(undefined),
}: {
  queryParams?: Record<string, string>;
  flags?: Partial<Record<FeatureFlag, boolean>>;
  initialize$?: unknown;
} = {}) {
  testInjector = new TestInjector();
  const dataService = {
    report$: new BehaviorSubject<unknown>(null),
    loading$: new BehaviorSubject<boolean>(false),
    reportProgress$: new BehaviorSubject<ReportProgress | null>(null),
    ciphers$: new BehaviorSubject<unknown[]>([]),
    initializeForOrganization$: jest.fn().mockReturnValue(initialize$),
    generateNewReport$: jest.fn().mockReturnValue(of(undefined)),
  };
  const drawerState = signal<DrawerState>({ open: false, type: DrawerType.None, invokerId: "" });
  const drawerStateService = {
    drawerState,
    toggleDrawer: jest.fn((type: DrawerType, invokerId: string) =>
      drawerState.set({ open: true, type, invokerId }),
    ),
    closeDrawer: jest.fn(() =>
      drawerState.set({ open: false, type: DrawerType.None, invokerId: "" }),
    ),
  };
  const drawerClosed$ = new Subject<unknown>();
  const drawerRef = { close: jest.fn().mockResolvedValue(undefined), closed: drawerClosed$ };
  const dialogService = { openDrawer: jest.fn().mockResolvedValue(drawerRef) };
  const logService = { error: jest.fn(), info: jest.fn() };
  const configService = {
    getFeatureFlag$: jest.fn((flag: string) => of(flags[flag as FeatureFlag] ?? false)),
  };
  const activeStepId = signal<string | null>(null);
  const requiredTabIndex = signal<number | null>(null);
  const coachmarkService = {
    activeStepId,
    requiredTabIndex,
    tourCompleted$: new Subject<boolean>(),
    startTour: jest.fn(),
  };
  const securityTasksService = { requestPasswordChangeForCriticalApplications$: jest.fn() };
  const onboardingService = {};

  const result = renderWithServices(
    <AccessIntelligencePage />,
    [
      [Injector, testInjector.injector],
      [AccessIntelligenceDataService, dataService],
      [DrawerStateService, drawerStateService],
      [DialogService, dialogService],
      [LogService, logService],
      [ConfigService, configService],
      [AccessSecurityTasksService, securityTasksService],
      [OnboardingService, onboardingService],
      [AccessIntelligenceCoachmarkService, coachmarkService],
    ],
    queryParams,
    { organizationId: orgId },
  );
  return {
    ...result,
    dataService,
    drawerState,
    drawerStateService,
    drawerClosed$,
    drawerRef,
    dialogService,
    logService,
    coachmarkService,
    securityTasksService,
    onboardingService,
  };
}

async function flush() {
  await act(async () => {
    testInjector.flushEffects();
    await Promise.resolve();
  });
}

describe("AccessIntelligencePage (React)", () => {
  beforeEach(() => {
    (showNewAdminWelcomeDialog as jest.Mock).mockClear();
    (showPostImportModalDialog as jest.Mock).mockClear();
    (openNewApplicationsDialogV2 as jest.Mock).mockClear();
  });

  describe("initialization", () => {
    it("initializes for the route organization", () => {
      const { dataService } = setup();
      expect(dataService.initializeForOrganization$).toHaveBeenCalledWith(orgId);
    });

    it("shows page loading while initializing", () => {
      setup({ initialize$: new Subject() });
      expect(screen.getByTestId("page-loading")).toBeTruthy();
    });

    it("selects the tab from the tabIndex query param", async () => {
      const { dataService } = setup({ queryParams: { tabIndex: "2" } });
      act(() => dataService.report$.next(fakeReport(["a.com"])));
      await flush();
      expect(screen.getByRole("tab", { selected: true }).textContent).toContain(
        "criticalApplications",
      );
    });

    it("defaults to the activity tab for an invalid tabIndex", async () => {
      const { dataService } = setup({ queryParams: { tabIndex: "abc" } });
      act(() => dataService.report$.next(fakeReport(["a.com"])));
      await flush();
      expect(screen.getByRole("tab", { selected: true }).textContent).toContain("activity");
    });
  });

  describe("empty states", () => {
    it("offers import when there are no ciphers, navigating with returnTo", async () => {
      const { navigate } = setup();
      fireEvent.click(screen.getByRole("button", { name: /importData/ }));
      expect(navigate).toHaveBeenCalledWith(
        ["/organizations", orgId, "settings", "tools", "import"],
        { queryParams: { returnTo: "access-intelligence" } },
      );
    });

    it("offers to run a report when there are ciphers but no report", () => {
      const { dataService } = setup();
      act(() => dataService.ciphers$.next([{}]));
      fireEvent.click(screen.getByRole("button", { name: /riskInsightsRunReport/ }));
      expect(dataService.generateNewReport$).toHaveBeenCalledWith(orgId);
    });

    it("logs a report generation error", () => {
      const { dataService, logService } = setup();
      const error = new Error("boom");
      dataService.generateNewReport$.mockReturnValue(throwError(() => error));
      act(() => dataService.ciphers$.next([{}]));
      fireEvent.click(screen.getByRole("button", { name: /riskInsightsRunReport/ }));
      expect(logService.error).toHaveBeenCalledWith("Failed to generate report", error);
    });
  });

  describe("report view", () => {
    it("renders the run-report bar and the three non-milestone tabs with berries", async () => {
      const { dataService } = setup();
      act(() => dataService.report$.next(fakeReport(["a.com", "b.com"], ["a.com"])));
      await flush();
      expect(screen.getByText("reviewAccessIntelligence")).toBeTruthy();
      const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
      expect(tabs).toEqual(["activity", "allApplications2", "criticalApplications1"]);
      expect(screen.getByText(/dataLastUpdated/)).toBeTruthy();
    });

    it("renders the single applications tab when milestone 11 is on", async () => {
      const { dataService } = setup({
        flags: { [FeatureFlag.Milestone11AppPageImprovements]: true },
      });
      act(() => dataService.report$.next(fakeReport(["a.com"])));
      await flush();
      const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
      expect(tabs).toEqual(["activity", "applications"]);
    });

    it("on tab change merges tabIndex into the URL and closes the drawer", async () => {
      const { dataService, navigate, drawerStateService } = setup();
      act(() => dataService.report$.next(fakeReport(["a.com"])));
      await flush();
      await act(async () => {
        fireEvent.click(screen.getAllByRole("tab")[1]);
      });
      expect(navigate).toHaveBeenCalledWith([], {
        relative: true,
        queryParams: { tabIndex: 1 },
        queryParamsHandling: "merge",
      });
      expect(drawerStateService.closeDrawer).toHaveBeenCalled();
    });
  });

  describe("report progress", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("skips the initial value, shows FetchingMembers at once and hides after Complete", () => {
      const { dataService } = setup();
      expect(screen.queryByTestId("report-loading")).toBeNull();

      act(() => dataService.reportProgress$.next(ReportProgress.FetchingMembers));
      expect(screen.getByTestId("report-loading").textContent).toBe(
        String(ReportProgress.FetchingMembers),
      );

      act(() => dataService.reportProgress$.next(ReportProgress.Complete));
      act(() => jest.advanceTimersByTime(250));
      expect(screen.getByTestId("report-loading").textContent).toBe(
        String(ReportProgress.Complete),
      );
      act(() => jest.advanceTimersByTime(250));
      expect(screen.queryByTestId("report-loading")).toBeNull();
    });
  });

  describe("drawer", () => {
    it("opens the drawer with derived content and resets state when it closes", async () => {
      const { dataService, drawerState, dialogService, drawerClosed$, drawerStateService } =
        setup();
      act(() => dataService.report$.next(fakeReport(["a.com"])));
      act(() => drawerState.set({ open: true, type: DrawerType.OrgAtRiskApps, invokerId: "x" }));
      await flush();
      expect(dialogService.openDrawer).toHaveBeenCalledWith(expect.anything(), {
        data: {
          type: DrawerType.OrgAtRiskApps,
          applications: [{ applicationName: "a.com", atRiskPasswordCount: 1 }],
        },
      });

      act(() => drawerClosed$.next(undefined));
      expect(drawerStateService.closeDrawer).toHaveBeenCalled();
    });

    it("closes the open drawer on unmount", async () => {
      const { dataService, drawerState, drawerRef, unmount } = setup();
      act(() => dataService.report$.next(fakeReport(["a.com"])));
      act(() => drawerState.set({ open: true, type: DrawerType.OrgAtRiskApps, invokerId: "x" }));
      await flush();
      unmount();
      expect(drawerRef.close).toHaveBeenCalled();
    });
  });

  describe("onboarding", () => {
    it("handles ?source=import&status=success: generates a report and clears the params", () => {
      const { dataService, navigate } = setup({
        queryParams: { source: "import", status: "success" },
      });
      expect(dataService.generateNewReport$).toHaveBeenCalledWith(orgId);
      expect(navigate).toHaveBeenCalledWith([], {
        relative: true,
        queryParams: { source: null, status: null },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
    });

    it("opens the post-import dialog after import when adoption UX is on", async () => {
      const { dialogService, onboardingService, coachmarkService, logService } = setup({
        queryParams: { source: "import", status: "success" },
        flags: { [FeatureFlag.AccessIntelligenceAdoptionUxImprovements]: true },
      });
      await flush();
      expect(showPostImportModalDialog).toHaveBeenCalled();
      // The opener hands the route-scoped services through to the dialog.
      expect(showPostImportModalDialog).toHaveBeenCalledWith(
        dialogService,
        onboardingService,
        coachmarkService,
        logService,
        orgId,
      );
    });

    it("does not launch the welcome tour when adoption UX is off", async () => {
      setup();
      await flush();
      expect(showNewAdminWelcomeDialog).not.toHaveBeenCalled();
    });

    it("opens the new applications dialog when the coachmark tour completes", async () => {
      const { dataService, coachmarkService, securityTasksService } = setup();
      act(() => dataService.report$.next(fakeReport(["a.com"])));
      act(() => coachmarkService.tourCompleted$.next(true));
      expect(openNewApplicationsDialogV2).toHaveBeenCalledWith(
        expect.anything(),
        {
          newApplications: [{ applicationName: "a.com", atRiskPasswordCount: 1 }],
          organizationId: orgId,
          hasExistingCriticalApplications: false,
        },
        { dataService, securityTasksService },
      );
      const services = (openNewApplicationsDialogV2 as jest.Mock).mock.calls[0][2];
      expect(services.dataService).toBe(dataService);
      expect(services.securityTasksService).toBe(securityTasksService);
    });

    it("switches to the tab the active coachmark step requires", async () => {
      const { dataService, coachmarkService } = setup();
      act(() => dataService.report$.next(fakeReport(["a.com"])));
      await flush();
      act(() => coachmarkService.requiredTabIndex.set(2));
      await flush();
      expect(screen.getByRole("tab", { selected: true }).textContent).toContain(
        "criticalApplications",
      );
    });

    it("reopens the active coachmark step a frame after the forced tab switch", async () => {
      const { dataService, coachmarkService } = setup();
      act(() => dataService.report$.next(fakeReport(["a.com"])));
      await flush();
      act(() => coachmarkService.activeStepId.set("criticalApplications"));
      act(() => coachmarkService.requiredTabIndex.set(2));
      await flush();
      expect(coachmarkService.activeStepId()).toBeNull();
      await waitFor(() => expect(coachmarkService.activeStepId()).toBe("criticalApplications"));
    });
  });
});
