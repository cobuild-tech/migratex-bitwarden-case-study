import { Injector, signal } from "@angular/core";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { BehaviorSubject, Subject } from "rxjs";

import {
  DrawerDetails,
  DrawerType,
  ReportProgress,
  ReportStatus,
  RiskInsightsDataService,
} from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";
import { TestInjector } from "@bitwarden/web-vault/testing/test-injector";

import { openNewApplicationsDialog } from "./activity/application-review-dialog/new-applications-dialog.react";
import { AccessIntelligenceCoachmarkService } from "./onboarding/access-intelligence-coachmark.service";
import { showNewAdminWelcomeDialog } from "./onboarding/new-admin-welcome-dialog.react";
import { showPostImportModalDialog } from "./onboarding/post-import-modal-dialog.react";
import { OnboardingService } from "./onboarding/services/onboarding.service";
import { RiskInsightsPage } from "./risk-insights.react";
import { AccessIntelligenceSecurityTasksService } from "./shared/security-tasks.service";

// The tabs, header and dev menu are ported and tested on their own (packages b–i); stub them so
// these tests cover the shell's wiring only.
jest.mock("@bitwarden/web-vault/react/web-header", () => ({ WebHeader: () => null }));
jest.mock("./activity/all-activity.react", () => ({
  AllActivity: ({ organizationId }: { organizationId: string }) => (
    <div data-testid="all-activity">{organizationId}</div>
  ),
}));
jest.mock("./all-applications/applications.react", () => ({
  Applications: () => <div data-testid="applications" />,
}));
jest.mock("./all-applications/all-applications.react", () => ({
  AllApplications: () => <div data-testid="all-applications" />,
}));
jest.mock("./critical-applications/critical-applications.react", () => ({
  CriticalApplications: () => <div data-testid="critical-applications" />,
}));
jest.mock("./shared/dev-menu.react", () => ({
  DevMenu: () => <div data-testid="dev-menu" />,
}));
jest.mock("./shared/page-loading.react", () => ({
  PageLoading: () => <div data-testid="page-loading" />,
}));
jest.mock("./shared/report-loading.react", () => ({
  ReportLoading: ({ progressStep }: { progressStep: unknown }) => (
    <div data-testid="report-loading">{String(progressStep)}</div>
  ),
}));
jest.mock("./shared/risk-insights-drawer-dialog.react", () => ({
  RiskInsightsDrawerDialog: () => null,
}));
jest.mock("./onboarding/access-intelligence-coachmark.react", () => ({
  AccessIntelligenceCoachmark: () => <div />,
}));
jest.mock("./onboarding/new-admin-welcome-dialog.react", () => ({
  showNewAdminWelcomeDialog: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("./onboarding/post-import-modal-dialog.react", () => ({
  showPostImportModalDialog: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("./activity/application-review-dialog/new-applications-dialog.react", () => ({
  openNewApplicationsDialog: jest.fn(),
}));

let testInjector: TestInjector;

const orgId = "org-1";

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

function report(apps: string[], totalCriticalApplicationCount = 0) {
  return {
    reportData: apps.map((applicationName) => ({ applicationName })),
    summaryData: { totalCriticalApplicationCount },
    applicationData: [] as unknown[],
    creationDate: new Date(2026, 0, 2, 15, 4),
  };
}

const closedDrawer: DrawerDetails = {
  open: false,
  invokerId: "",
  activeDrawerType: DrawerType.None,
  atRiskMemberDetails: [],
  appAtRiskMembers: null,
  atRiskAppDetails: null,
};

function setup({
  queryParams = {},
  flags = {},
}: {
  queryParams?: Record<string, string>;
  flags?: Partial<Record<FeatureFlag, boolean>>;
} = {}) {
  testInjector = new TestInjector();
  const dataService = {
    reportStatus$: new BehaviorSubject<ReportStatus>(ReportStatus.Complete),
    hasCiphers$: new BehaviorSubject<boolean | null>(true),
    hasReportData$: new BehaviorSubject<boolean>(false),
    enrichedReportData$: new BehaviorSubject<unknown>(null),
    criticalReportResults$: new BehaviorSubject<unknown>(null),
    newApplications$: new BehaviorSubject<unknown[]>([]),
    reportProgress$: new BehaviorSubject<ReportProgress | null>(null),
    drawerDetails$: new BehaviorSubject<DrawerDetails>(closedDrawer),
    initializeForOrganization: jest.fn(),
    triggerReport: jest.fn(),
    closeDrawer: jest.fn(),
    destroy: jest.fn(),
  };
  const drawerRef = { close: jest.fn().mockResolvedValue(undefined) };
  const dialogService = { openDrawer: jest.fn().mockResolvedValue(drawerRef) };
  const logService = { error: jest.fn(), info: jest.fn() };
  const toastService = { showToast: jest.fn() };
  const configService = {
    getFeatureFlag: jest.fn((flag: string) => Promise.resolve(flags[flag as FeatureFlag] ?? false)),
  };
  const coachmarkService = {
    activeStepId: signal<string | null>(null),
    requiredTabIndex: signal<number | null>(null),
    tourCompleted$: new Subject<boolean>(),
    startTour: jest.fn(),
  };
  const securityTasksService = { tasks$: new BehaviorSubject<unknown[]>([]) };
  const onboardingService = {};

  const result = renderWithServices(
    <RiskInsightsPage />,
    [
      [Injector, testInjector.injector],
      [RiskInsightsDataService, dataService],
      [DialogService, dialogService],
      [LogService, logService],
      [ToastService, toastService],
      [ConfigService, configService],
      [OnboardingService, onboardingService],
      [AccessIntelligenceSecurityTasksService, securityTasksService],
      [AccessIntelligenceCoachmarkService, coachmarkService],
    ],
    queryParams,
    { organizationId: orgId },
  );
  return {
    ...result,
    dataService,
    dialogService,
    drawerRef,
    logService,
    toastService,
    coachmarkService,
    securityTasksService,
    onboardingService,
  };
}

async function flush() {
  await act(async () => {
    testInjector.flushEffects();
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function withReport(s: ReturnType<typeof setup>, apps = ["a.com", "b.com"]) {
  await flush();
  act(() => {
    s.dataService.enrichedReportData$.next(report(apps, 1));
    s.dataService.criticalReportResults$.next(report(["a.com"]));
    s.dataService.hasReportData$.next(true);
  });
  await flush();
}

describe("RiskInsightsPage (React)", () => {
  beforeEach(() => {
    (showNewAdminWelcomeDialog as jest.Mock).mockClear();
    (showPostImportModalDialog as jest.Mock).mockClear();
    (openNewApplicationsDialog as jest.Mock).mockClear();
  });

  it("initializes the data service for the route organization", () => {
    const { dataService } = setup();
    expect(dataService.initializeForOrganization).toHaveBeenCalledWith(orgId);
  });

  it("shows page loading while initializing or while ciphers are unknown", () => {
    const { dataService } = setup();
    act(() => dataService.reportStatus$.next(ReportStatus.Initializing));
    expect(screen.getByTestId("page-loading")).toBeTruthy();
    act(() => {
      dataService.reportStatus$.next(ReportStatus.Complete);
      dataService.hasCiphers$.next(null);
    });
    expect(screen.getByTestId("page-loading")).toBeTruthy();
  });

  it("offers import when there are no ciphers, navigating with returnTo", () => {
    const { dataService, navigate } = setup();
    act(() => dataService.hasCiphers$.next(false));
    fireEvent.click(screen.getByRole("button", { name: /importData/ }));
    expect(navigate).toHaveBeenCalledWith(
      ["/organizations", orgId, "settings", "tools", "import"],
      { queryParams: { returnTo: "access-intelligence" } },
    );
  });

  it("offers to run a report when there are ciphers but no report", () => {
    const { dataService } = setup();
    fireEvent.click(screen.getByRole("button", { name: /riskInsightsRunReport/ }));
    expect(dataService.triggerReport).toHaveBeenCalled();
  });

  it("renders the run-report bar and the three non-milestone tabs with berries", async () => {
    const s = setup();
    await withReport(s);
    expect(screen.getByText("reviewAccessIntelligence")).toBeTruthy();
    expect(screen.getByText(/dataLastUpdated/)).toBeTruthy();
    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["activity", "allApplications2", "criticalApplications1"]);
    expect(screen.getByTestId("all-activity").textContent).toBe(orgId);
  });

  it("renders the single applications tab when milestone 11 is on", async () => {
    const s = setup({ flags: { [FeatureFlag.Milestone11AppPageImprovements]: true } });
    await withReport(s);
    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["activity", "applications"]);
  });

  it("selects the tab from the tabIndex query param", async () => {
    const s = setup({ queryParams: { tabIndex: "2" } });
    await withReport(s);
    expect(screen.getByRole("tab", { selected: true }).textContent).toContain(
      "criticalApplications",
    );
  });

  it("defaults to the activity tab for an invalid tabIndex", async () => {
    const s2 = setup({ queryParams: { tabIndex: "abc" } });
    await withReport(s2);
    expect(screen.getByRole("tab", { selected: true }).textContent).toContain("activity");
  });

  it("on tab change merges tabIndex into the URL and closes the drawer", async () => {
    const s = setup();
    await withReport(s);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("tab")[1]);
    });
    expect(s.navigate).toHaveBeenCalledWith([], {
      relative: true,
      queryParams: { tabIndex: 1 },
      queryParamsHandling: "merge",
    });
    expect(s.dataService.closeDrawer).toHaveBeenCalled();
  });

  it("shows report error toasts", async () => {
    const { dataService, toastService } = setup();
    await flush();
    act(() => dataService.reportStatus$.next(ReportStatus.LoadError));
    expect(toastService.showToast).toHaveBeenCalledWith({
      message: "reportLoadFailed",
      variant: "error",
    });
    act(() => dataService.reportStatus$.next(ReportStatus.Error));
    expect(toastService.showToast).toHaveBeenLastCalledWith({
      message: "reportGenerationFailed",
      variant: "error",
    });
  });

  describe("report progress", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("skips the initial value, shows FetchingMembers at once and hides after Complete", async () => {
      const { dataService } = setup();
      await flush();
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
    it("opens the drawer with the details and closes it for DrawerType.None", async () => {
      const { dataService, dialogService, drawerRef } = setup();
      await flush();
      const details = { ...closedDrawer, open: true, activeDrawerType: DrawerType.OrgAtRiskApps };
      act(() => dataService.drawerDetails$.next(details));
      await flush();
      expect(dialogService.openDrawer).toHaveBeenCalledWith(expect.anything(), { data: details });
      act(() => dataService.drawerDetails$.next(closedDrawer));
      await flush();
      expect(drawerRef.close).toHaveBeenCalled();
    });

    it("destroys the data service and closes the drawer on unmount", async () => {
      const { dataService, drawerRef, unmount } = setup();
      await flush();
      act(() =>
        dataService.drawerDetails$.next({
          ...closedDrawer,
          open: true,
          activeDrawerType: DrawerType.OrgAtRiskMembers,
        }),
      );
      await flush();
      unmount();
      expect(dataService.destroy).toHaveBeenCalled();
      expect(drawerRef.close).toHaveBeenCalled();
    });
  });

  describe("onboarding", () => {
    it("handles ?source=import&status=success: generates a report and clears the params", async () => {
      const { dataService, navigate } = setup({
        queryParams: { source: "import", status: "success" },
      });
      await flush();
      expect(dataService.triggerReport).toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith([], {
        relative: true,
        queryParams: { source: null, status: null },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
    });

    it("opens the post-import dialog after import when adoption UX is on", async () => {
      const raf = jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
        cb(0);
        return 0;
      });
      const { dataService, dialogService, onboardingService, coachmarkService, logService } = setup(
        {
          queryParams: { source: "import", status: "success" },
          flags: { [FeatureFlag.AccessIntelligenceAdoptionUxImprovements]: true },
        },
      );
      // Status must not already be Complete when the subscription starts (distinctUntilChanged).
      act(() => dataService.reportStatus$.next(ReportStatus.Initializing));
      await flush();
      expect(dataService.triggerReport).toHaveBeenCalled();
      act(() => dataService.reportStatus$.next(ReportStatus.Complete));
      raf.mockRestore();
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

    it("launches the welcome tour once with no report and no ciphers when adoption UX is on", async () => {
      const { dataService } = setup({
        flags: { [FeatureFlag.AccessIntelligenceAdoptionUxImprovements]: true },
      });
      act(() => dataService.hasCiphers$.next(false));
      await flush();
      act(() => dataService.hasCiphers$.next(false));
      expect(showNewAdminWelcomeDialog).toHaveBeenCalledTimes(1);
    });

    it("does not launch the welcome tour when adoption UX is off", async () => {
      const { dataService } = setup();
      act(() => dataService.hasCiphers$.next(false));
      await flush();
      expect(showNewAdminWelcomeDialog).not.toHaveBeenCalled();
    });

    it("opens the new applications dialog when the coachmark tour completes with report data", async () => {
      const s = setup();
      act(() => s.coachmarkService.tourCompleted$.next(true));
      expect(openNewApplicationsDialog).not.toHaveBeenCalled();
      await withReport(s);
      act(() => s.dataService.newApplications$.next([{ applicationName: "a.com" }]));
      act(() => s.coachmarkService.tourCompleted$.next(true));
      expect(openNewApplicationsDialog).toHaveBeenCalledWith(
        expect.anything(),
        {
          newApplications: [{ applicationName: "a.com" }],
          organizationId: orgId,
          hasExistingCriticalApplications: true,
        },
        { dataService: s.dataService, securityTasksService: s.securityTasksService },
      );
      const services = (openNewApplicationsDialog as jest.Mock).mock.calls[0][2];
      expect(services.dataService).toBe(s.dataService);
      expect(services.securityTasksService).toBe(s.securityTasksService);
    });

    it("switches to the tab the active coachmark step requires", async () => {
      const s = setup();
      await withReport(s);
      act(() => s.coachmarkService.requiredTabIndex.set(2));
      await flush();
      expect(screen.getByRole("tab", { selected: true }).textContent).toContain(
        "criticalApplications",
      );
    });

    it("reopens the active coachmark step a frame after the forced tab switch", async () => {
      const s = setup();
      await withReport(s);
      act(() => s.coachmarkService.activeStepId.set("criticalApplications"));
      act(() => s.coachmarkService.requiredTabIndex.set(2));
      await flush();
      expect(s.coachmarkService.activeStepId()).toBeNull();
      await waitFor(() => expect(s.coachmarkService.activeStepId()).toBe("criticalApplications"));
    });
  });
});
