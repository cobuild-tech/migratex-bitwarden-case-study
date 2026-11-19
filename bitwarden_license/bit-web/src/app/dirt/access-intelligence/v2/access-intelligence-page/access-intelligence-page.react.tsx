import { formatDate } from "@angular/common";
import { ReactElement, useEffect, useMemo, useRef, useState } from "react";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Button,
  DialogRef,
  DialogService,
  Icon,
  PopoverAnchor,
  Tab,
  TabGroup,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useParams,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { EmptyStateCard } from "../../empty-state-card.react";
import { RiskInsightsTabType } from "../../models/risk-insights.models";
import { AccessIntelligenceCoachmarkStepId } from "../../onboarding/access-intelligence-coachmark-step";
import { AccessIntelligenceCoachmark } from "../../onboarding/access-intelligence-coachmark.react";
import { AccessIntelligenceCoachmarkService } from "../../onboarding/access-intelligence-coachmark.service";
import { showNewAdminWelcomeDialog } from "../../onboarding/new-admin-welcome-dialog.react";
import { showPostImportModalDialog } from "../../onboarding/post-import-modal-dialog.react";
import { OnboardingService } from "../../onboarding/services/onboarding.service";
import { useSignalValue } from "../../onboarding/use-signal.react";
import { DevMenu } from "../../shared/dev-menu.react";
import { PageLoading } from "../../shared/page-loading.react";
import { ReportLoading } from "../../shared/report-loading.react";
import { ActivityTab } from "../activity-tab/activity-tab.react";
import { openNewApplicationsDialogV2 } from "../activity-tab/new-applications-dialog-v2/new-applications-dialog-v2.react";
import { AllApplicationsTab } from "../all-applications-tab/all-applications-tab.react";
import { ApplicationsTab } from "../applications-tab/applications-tab.react";
import { CriticalApplicationsTab } from "../critical-applications-tab/critical-applications-tab.react";
import {
  useApplicationsReport,
  useDrawerState,
  useUntilDestroyed,
} from "../shared/use-applications-report.react";

import {
  useDrawerSync,
  useOrganizationInitialization,
  useProgressStep,
  useSkeletonLoading,
  useTourCompleted,
} from "./use-access-intelligence-page.react";
import { AccessIntelligenceDataService } from "@bitwarden/bit-common/dirt/access-intelligence";
import { AccessSecurityTasksService } from "../services/abstractions/access-security-tasks.service";

const noRows = (): never[] => [];

/** Angular `isDevMode()`: true outside production builds. */
const devMode = process.env.NODE_ENV !== "production";

const emptyStateVideoSrc = "/videos/risk-insights-mark-as-critical.mp4";

/** `!isNaN(Number(tabIndex)) ? Number(tabIndex) : AllActivity` (an absent param is `NaN`). */
function toTabIndex(tabIndex: string | undefined): number {
  return !isNaN(Number(tabIndex)) ? Number(tabIndex) : RiskInsightsTabType.AllActivity;
}

/**
 * React route for `#/organizations/:organizationId/access-intelligence` while the
 * `AccessIntelligenceNewArchitecture` flag is on (v2). Port of `AccessIntelligencePageComponent`.
 */
export function AccessIntelligencePage() {
  const { t } = useI18n();
  const i18nService = useService(I18nService);
  const navigate = useNavigate();
  const params = useParams();
  const queryParams = useQueryParams();
  const organizationId = (params.organizationId ?? "") as OrganizationId;

  const configService = useService(ConfigService);
  const logService = useService(LogService);
  const dialogService = useService(DialogService);
  const dataService = useService(AccessIntelligenceDataService);
  const securityTasksService = useService(AccessSecurityTasksService);
  const onboardingService = useService(OnboardingService);
  const coachmarkService = useService(AccessIntelligenceCoachmarkService);
  const { drawerStateService } = useDrawerState();
  const { service, report } = useApplicationsReport(noRows);
  const untilDestroyed = useUntilDestroyed();

  const loading = useSkeletonLoading(service);
  const initializing = useOrganizationInitialization(service, organizationId || undefined);
  const currentProgressStep = useProgressStep(service);
  const ciphers = useObservable(service.ciphers$, []);

  const milestone11$ = useMemo(
    () => configService.getFeatureFlag$(FeatureFlag.Milestone11AppPageImprovements),
    [configService],
  );
  const milestone11Enabled = useObservable(milestone11$, false);
  const adoptionUx$ = useMemo(
    () => configService.getFeatureFlag$(FeatureFlag.AccessIntelligenceAdoptionUxImprovements),
    [configService],
  );
  const adoptionUxImprovementsEnabled = useObservable<boolean | undefined>(adoptionUx$, undefined);

  const activeStepId = useSignalValue(coachmarkService.activeStepId);
  const requiredTabIndex = useSignalValue(coachmarkService.requiredTabIndex);

  // Constructor `queryParams` subscription: tab index and the `source` / `status` return params.
  const [tabIndex, setTabIndex] = useState(() => toTabIndex(queryParams.tabIndex));
  const [initialInvokedFrom] = useState(() => ({
    source: queryParams.source,
    status: queryParams.status,
  }));
  useEffect(() => {
    setTabIndex(toTabIndex(queryParams.tabIndex));
  }, [queryParams]);

  const [mustBeginPostImportTour, setMustBeginPostImportTour] = useState(false);
  const dialogRef = useRef<DialogRef | undefined>(undefined);
  useDrawerSync(dialogRef);

  const appsCount = report?.reports.length ?? 0;
  const dataLastUpdated = report?.creationDate ?? null;
  const hasReportData = report != null && report.reports.length > 0;
  const criticalAppsCount = report?.getCriticalApplications().length ?? 0;
  const hasCiphers = ciphers.length > 0;

  // Latest values for handlers that run after awaits / from subscriptions.
  const latest = useRef({ organizationId, adoptionUxImprovementsEnabled, report });
  latest.current = { organizationId, adoptionUxImprovementsEnabled, report };

  const generateReport = () => {
    const orgId = latest.current.organizationId;
    if (orgId) {
      untilDestroyed(service.generateNewReport$(orgId), {
        error: (error: unknown) => {
          logService.error("Failed to generate report", error);
        },
      });
    }
  };

  const goToImportPage = () => {
    void navigate(
      ["/organizations", latest.current.organizationId, "settings", "tools", "import"],
      {
        queryParams: { returnTo: "access-intelligence" },
      },
    );
  };

  const beginPostImportTour = async () => {
    if (latest.current.adoptionUxImprovementsEnabled) {
      setMustBeginPostImportTour(false);
      await showPostImportModalDialog(
        dialogService,
        onboardingService,
        coachmarkService,
        logService,
        latest.current.organizationId,
      );
    }
  };

  const beginNewAdminWelcomeTour = async () => {
    if (latest.current.adoptionUxImprovementsEnabled) {
      await showNewAdminWelcomeDialog(
        dialogService,
        onboardingService,
        logService,
        latest.current.organizationId,
      );
    }
  };

  const beginCoachmarksTour = async () => {
    if (latest.current.adoptionUxImprovementsEnabled) {
      await coachmarkService.startTour(latest.current.organizationId);
    }
  };

  // ngOnInit: handle `?source=import&status=success`, then drop both params from the URL.
  const returnParamsHandled = useRef(false);
  useEffect(() => {
    if (returnParamsHandled.current) {
      return;
    }
    returnParamsHandled.current = true;
    const { source, status } = initialInvokedFrom;
    if (source && status) {
      if (source === "import" && status === "success") {
        generateReport();
        setMustBeginPostImportTour(true);
      }
      void navigate([], {
        relative: true,
        queryParams: { source: null, status: null },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
    }
    // Runs once, as ngOnInit.
  }, []);

  // Effect: begin the post-import tour once report generation has finished rendering.
  useEffect(() => {
    if (currentProgressStep === null && mustBeginPostImportTour) {
      setMustBeginPostImportTour(false);
      void beginPostImportTour();
    }
  }, [currentProgressStep, mustBeginPostImportTour]);

  // ngOnInit: launch the new admin welcome tour once, when initialized with no report and no ciphers.
  const welcomeLaunched = useRef(false);
  useEffect(() => {
    if (welcomeLaunched.current || initializing || hasReportData || hasCiphers) {
      return;
    }
    welcomeLaunched.current = true;
    void beginNewAdminWelcomeTour().catch((error: unknown) => {
      logService.error("Failed to launch onboarding welcome", error);
    });
  }, [initializing, hasReportData, hasCiphers]);

  // Effect: switch to the tab the active coachmark step needs. Popovers close first and reopen a
  // frame after the new tab renders, so they measure the visible anchor.
  const coachmarkFrame = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (requiredTabIndex !== null && requiredTabIndex !== tabIndex) {
      setTabIndex(requiredTabIndex);
      const previousStepId = coachmarkService.activeStepId();
      coachmarkService.activeStepId.set(null);
      // afterNextRender is not cancelled when the effect re-runs (the re-run is caused by the tab
      // change itself), so the frame is only cancelled on unmount.
      coachmarkFrame.current = requestAnimationFrame(() =>
        coachmarkService.activeStepId.set(previousStepId),
      );
    }
  }, [requiredTabIndex, tabIndex, coachmarkService]);
  useEffect(
    () => () => {
      if (coachmarkFrame.current !== undefined) {
        cancelAnimationFrame(coachmarkFrame.current);
      }
    },
    [],
  );

  useTourCompleted(() => {
    const current = latest.current.report;
    if (!current) {
      return;
    }
    openNewApplicationsDialogV2(
      dialogService,
      {
        newApplications: current.getNewApplications(),
        organizationId: latest.current.organizationId,
        hasExistingCriticalApplications: current.getCriticalApplications().length > 0,
      },
      { dataService, securityTasksService },
    );
  });

  const onTabChange = async (newIndex: number) => {
    setTabIndex(newIndex);
    await navigate([], {
      relative: true,
      queryParams: { tabIndex: newIndex },
      queryParamsHandling: "merge",
    });
    // Reset drawer state and close drawer when tabs are changed (PM-29263).
    drawerStateService.closeDrawer();
    await dialogRef.current?.close();
  };

  const emptyStateBenefits: [string, string][] = [
    [t("feature1Title"), t("feature1Description")],
    [t("feature2Title"), t("feature2Description")],
    [t("feature3Title"), t("feature3Description")],
  ];

  const coachmarkAnchor = (
    stepId: AccessIntelligenceCoachmarkStepId,
    position: "below-start" | "below-center",
    node: ReactElement,
  ) => (
    <PopoverAnchor
      popover={<AccessIntelligenceCoachmark stepId={stepId} />}
      open={activeStepId === stepId}
      onOpenChange={() => {}}
      position={position}
      spotlight
    >
      {node}
    </PopoverAnchor>
  );

  const renderBody = () => {
    if (currentProgressStep) {
      return <ReportLoading progressStep={currentProgressStep} />;
    }
    if (loading || initializing) {
      return <PageLoading />;
    }
    if (!hasReportData) {
      return (
        <div className="tw-flex tw-justify-center tw-items-center tw-min-h-[70vh] tw-w-full tw-animate-[dialogFade_300ms_100ms_ease-in_both]">
          {!hasCiphers ? (
            <EmptyStateCard
              videoSrc={emptyStateVideoSrc}
              title={t("noDataInOrgTitle")}
              description={t("noDataInOrgDescription")}
              benefits={emptyStateBenefits}
              buttonText={t("importData")}
              buttonIcon="bwi bwi-download"
              buttonAction={goToImportPage}
            />
          ) : (
            <EmptyStateCard
              videoSrc={emptyStateVideoSrc}
              title={t("noReportsRunTitle")}
              description={t("noReportsRunDescription")}
              benefits={emptyStateBenefits}
              buttonText={t("riskInsightsRunReport")}
              buttonIcon=""
              buttonAction={generateReport}
            />
          )}
        </div>
      );
    }
    return (
      <div className="tw-min-h-screen tw-flex tw-flex-col tw-animate-[dialogFade_300ms_100ms_ease-in_both]">
        <div>
          {appsCount > 0 && (
            <div className="tw-text-main tw-max-w-4xl tw-mb-2">{t("reviewAccessIntelligence")}</div>
          )}
          {coachmarkAnchor(
            "runReport",
            "below-center",
            <div className="tw-bg-primary-100 tw-rounded-lg tw-w-full tw-p-4 tw-my-4 tw-flex tw-flex-col tw-gap-3 sm:tw-flex-row sm:tw-items-center sm:tw-gap-4 md:tw-px-8">
              <div className="tw-flex tw-items-center tw-gap-3 tw-flex-1 sm:tw-gap-4">
                <Icon
                  name="bwi-exclamation-triangle"
                  className="tw-text-[1.2rem] tw-text-muted tw-flex-shrink-0"
                  aria-hidden="true"
                />
                {dataLastUpdated && (
                  <span className="tw-flex-1">
                    {t(
                      "dataLastUpdated",
                      formatDate(
                        dataLastUpdated,
                        "MMMM d, y 'at' h:mm a",
                        i18nService.translationLocale || "en-US",
                      ),
                    )}
                  </span>
                )}
              </div>
              <Button
                type="button"
                buttonType="secondary"
                className="tw-border-none !tw-font-normal tw-cursor-pointer !tw-py-0 tw-w-full sm:tw-w-auto"
                tabIndex={0}
                onClick={generateReport}
              >
                {t("riskInsightsRunReport")}
              </Button>
            </div>,
          )}
        </div>

        <div className="tw-flex-1 tw-flex tw-flex-col">
          <TabGroup selectedIndex={tabIndex} onSelectedIndexChange={(i) => void onTabChange(i)}>
            <Tab label={t("activity")}>
              {coachmarkAnchor(
                "monitorActivity",
                "below-start",
                <div>
                  <ActivityTab organizationId={organizationId} />
                </div>,
              )}
            </Tab>
            {milestone11Enabled ? (
              <Tab label={t("applications")}>
                <ApplicationsTab organizationId={organizationId} />
              </Tab>
            ) : null}
            {!milestone11Enabled ? (
              <Tab label={t("allApplications")} berryValue={appsCount}>
                <AllApplicationsTab organizationId={organizationId} />
              </Tab>
            ) : null}
            {!milestone11Enabled ? (
              <Tab
                startIcon="bwi-star"
                label={t("criticalApplications")}
                berryValue={criticalAppsCount}
              >
                {coachmarkAnchor(
                  "criticalApplications",
                  "below-start",
                  <div>
                    <CriticalApplicationsTab organizationId={organizationId} />
                  </div>,
                )}
              </Tab>
            ) : null}
          </TabGroup>
        </div>
      </div>
    );
  };

  return (
    <>
      <WebHeader title={t("accessIntelligence")} />
      {renderBody()}
      {(devMode || adoptionUxImprovementsEnabled) && (
        <DevMenu
          onBeginPostImportTour={() => void beginPostImportTour()}
          onBeginNewAdminWelcomeTour={() => void beginNewAdminWelcomeTour()}
          onBeginCoachmarksTour={() => void beginCoachmarksTour()}
          onImportData={goToImportPage}
        />
      )}
    </>
  );
}
