import { formatDate } from "@angular/common";
import { ReactElement, useEffect, useRef, useState } from "react";

import {
  ReportStatus,
  RiskInsightsDataService,
} from "@bitwarden/bit-common/dirt/reports/risk-insights";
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
  ToastService,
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

import { AllActivity } from "./activity/all-activity.react";
import { openNewApplicationsDialog } from "./activity/application-review-dialog/new-applications-dialog.react";
import { AllApplications } from "./all-applications/all-applications.react";
import { Applications } from "./all-applications/applications.react";
import { CriticalApplications } from "./critical-applications/critical-applications.react";
import { EmptyStateCard } from "./empty-state-card.react";
import { RiskInsightsTabType } from "./models/risk-insights.models";
import { AccessIntelligenceCoachmarkStepId } from "./onboarding/access-intelligence-coachmark-step";
import { AccessIntelligenceCoachmark } from "./onboarding/access-intelligence-coachmark.react";
import { AccessIntelligenceCoachmarkService } from "./onboarding/access-intelligence-coachmark.service";
import { showNewAdminWelcomeDialog } from "./onboarding/new-admin-welcome-dialog.react";
import { showPostImportModalDialog } from "./onboarding/post-import-modal-dialog.react";
import { OnboardingService } from "./onboarding/services/onboarding.service";
import { useSignalValue } from "./onboarding/use-signal.react";
import { DevMenu } from "./shared/dev-menu.react";
import { PageLoading } from "./shared/page-loading.react";
import { ReportLoading } from "./shared/report-loading.react";
import {
  useDrawerSync,
  useNoDataOnce,
  useOrganizationInitialization,
  useProgressStep,
  useReportState,
  useReportStatusOutcome,
  useTourCompleted,
} from "./use-risk-insights.react";
import { AccessIntelligenceSecurityTasksService } from "./shared/security-tasks.service";

/** Angular `isDevMode()`: true outside production builds. */
const devMode = process.env.NODE_ENV !== "production";

const emptyStateVideoSrc = "/videos/risk-insights-mark-as-critical.mp4";
const IMPORT_ICON = "bwi bwi-download";

/** `!isNaN(Number(tabIndex)) ? Number(tabIndex) : AllActivity` (an absent param is `NaN`). */
function toTabIndex(tabIndex: string | undefined): number {
  return !isNaN(Number(tabIndex)) ? Number(tabIndex) : RiskInsightsTabType.AllActivity;
}

type Flags = { milestone11Enabled: boolean; adoptionUxImprovementsEnabled: boolean };

/**
 * React route for `#/organizations/:organizationId/access-intelligence` while the
 * `AccessIntelligenceNewArchitecture` flag is off (v1). Port of `RiskInsightsComponent`.
 */
export function RiskInsightsPage() {
  const { t } = useI18n();
  const i18nService = useService(I18nService);
  const navigate = useNavigate();
  const params = useParams();
  const queryParams = useQueryParams();
  const organizationId = (params.organizationId ?? "") as OrganizationId;

  const dataService = useService(RiskInsightsDataService);
  const configService = useService(ConfigService);
  const logService = useService(LogService);
  const toastService = useService(ToastService);
  const dialogService = useService(DialogService);
  const securityTasksService = useService(AccessIntelligenceSecurityTasksService);
  const onboardingService = useService(OnboardingService);
  const coachmarkService = useService(AccessIntelligenceCoachmarkService);

  // ngOnInit runs the paramMap subscription first, then awaits both flags before the rest.
  useOrganizationInitialization(dataService, organizationId || undefined);
  const [flags, setFlags] = useState<Flags | null>(null);
  useEffect(() => {
    let active = true;
    void (async () => {
      const milestone11Enabled = await configService.getFeatureFlag(
        FeatureFlag.Milestone11AppPageImprovements,
      );
      const adoptionUxImprovementsEnabled = await configService.getFeatureFlag(
        FeatureFlag.AccessIntelligenceAdoptionUxImprovements,
      );
      if (active) {
        setFlags({ milestone11Enabled, adoptionUxImprovementsEnabled });
      }
    })();
    return () => {
      active = false;
    };
  }, [configService]);
  const initialized = flags !== null;
  const milestone11Enabled = flags?.milestone11Enabled ?? false;
  const adoptionUxImprovementsEnabled = flags?.adoptionUxImprovementsEnabled ?? false;

  const status = useObservable<ReportStatus | null>(dataService.reportStatus$, null);
  const hasCiphers = useObservable<boolean | null>(dataService.hasCiphers$, null);
  const hasReportDataAsync = useObservable<boolean | null>(dataService.hasReportData$, null);
  const criticalReportResults = useObservable(dataService.criticalReportResults$, null);

  const report = useReportState(dataService, initialized);
  const currentProgressStep = useProgressStep(dataService, initialized);

  const activeStepId = useSignalValue(coachmarkService.activeStepId);
  const requiredTabIndex = useSignalValue(coachmarkService.requiredTabIndex);

  // Constructor `queryParams` subscription: tab index and the `source` / `status` return params.
  const [tabIndex, setTabIndex] = useState(() => toTabIndex(queryParams.tabIndex));
  // `invokedFrom` is read at the end of ngOnInit (after the flag awaits), so keep the latest.
  const invokedFrom = useRef({ source: queryParams.source, status: queryParams.status });
  invokedFrom.current = { source: queryParams.source, status: queryParams.status };
  useEffect(() => {
    setTabIndex(toTabIndex(queryParams.tabIndex));
  }, [queryParams]);

  const mustBeginPostImportTour = useRef(false);
  const dialogRef = useRef<DialogRef | undefined>(undefined);
  useDrawerSync(dataService, dialogRef, initialized);

  // Latest values for handlers that run after awaits / from subscriptions.
  const latest = useRef({ organizationId, adoptionUxImprovementsEnabled, report });
  latest.current = { organizationId, adoptionUxImprovementsEnabled, report };

  const generateReport = () => {
    if (latest.current.organizationId) {
      dataService.triggerReport();
    }
  };

  const goToImportPage = () => {
    void navigate(
      ["/organizations", latest.current.organizationId, "settings", "tools", "import"],
      { queryParams: { returnTo: "access-intelligence" } },
    );
  };

  const beginPostImportTour = async () => {
    if (latest.current.adoptionUxImprovementsEnabled) {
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

  // Error toast, or the post-import tour once the report has rendered (afterNextRender → rAF).
  const postImportFrame = useRef<number | undefined>(undefined);
  useReportStatusOutcome(dataService, currentProgressStep, initialized, (reportStatus) => {
    if (reportStatus === ReportStatus.Error || reportStatus === ReportStatus.LoadError) {
      toastService.showToast({
        message: t(
          reportStatus === ReportStatus.LoadError ? "reportLoadFailed" : "reportGenerationFailed",
        ),
        variant: "error",
      });
    } else if (mustBeginPostImportTour.current) {
      mustBeginPostImportTour.current = false;
      postImportFrame.current = requestAnimationFrame(() => void beginPostImportTour());
    }
  });
  useEffect(
    () => () => {
      if (postImportFrame.current !== undefined) {
        cancelAnimationFrame(postImportFrame.current);
      }
    },
    [],
  );

  useNoDataOnce(dataService, initialized, () => {
    void beginNewAdminWelcomeTour().catch((error: unknown) => {
      logService.error("Failed to launch onboarding welcome", error);
    });
  });

  // End of ngOnInit: handle `?source=import&status=success`, then drop both params from the URL.
  const returnParamsHandled = useRef(false);
  useEffect(() => {
    if (!initialized || returnParamsHandled.current) {
      return;
    }
    returnParamsHandled.current = true;
    const { source, status: returnStatus } = invokedFrom.current;
    if (source && returnStatus) {
      if (source === "import" && returnStatus === "success") {
        generateReport();
        mustBeginPostImportTour.current = true;
      }
      void navigate([], {
        relative: true,
        queryParams: { source: null, status: null },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
    }
  }, [initialized]);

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
    if (!current.hasReportData) {
      return;
    }
    openNewApplicationsDialog(
      dialogService,
      {
        newApplications: current.newApplications,
        organizationId: latest.current.organizationId,
        hasExistingCriticalApplications: current.totalCriticalAppsCount > 0,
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
    dataService.closeDrawer();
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

  const { appsCount, dataLastUpdated } = report;

  const renderBody = () => {
    if (status == ReportStatus.Initializing || hasCiphers === null) {
      return <PageLoading />;
    }
    if (currentProgressStep) {
      return <ReportLoading progressStep={currentProgressStep} />;
    }
    if (!hasReportDataAsync) {
      return (
        <div className="tw-flex tw-justify-center tw-items-center tw-min-h-[70vh] tw-w-full tw-animate-[dialogFade_300ms_100ms_ease-in_both]">
          {!hasCiphers ? (
            <EmptyStateCard
              videoSrc={emptyStateVideoSrc}
              title={t("noDataInOrgTitle")}
              description={t("noDataInOrgDescription")}
              benefits={emptyStateBenefits}
              buttonText={t("importData")}
              buttonIcon={IMPORT_ICON}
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
            <div className="tw-bg-primary-100 tw-rounded-lg tw-w-full tw-px-8 tw-py-4 tw-my-4 tw-flex tw-flex-wrap tw-items-center tw-gap-2">
              <Icon
                name="bwi-exclamation-triangle"
                className="bwi-lg tw-text-[1.2rem] tw-text-muted"
                aria-hidden="true"
              />
              {dataLastUpdated && (
                <span>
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
              <span className="tw-flex tw-justify-center">
                <Button
                  type="button"
                  buttonType="secondary"
                  className="tw-border-none !tw-font-normal tw-cursor-pointer !tw-py-0"
                  tabIndex={0}
                  onClick={generateReport}
                >
                  {t("riskInsightsRunReport")}
                </Button>
              </span>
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
                  <AllActivity organizationId={organizationId} />
                </div>,
              )}
            </Tab>
            {milestone11Enabled ? (
              <Tab label={t("applications")}>
                <Applications />
              </Tab>
            ) : null}
            {!milestone11Enabled ? (
              <Tab label={t("allApplications")} berryValue={appsCount}>
                <AllApplications />
              </Tab>
            ) : null}
            {!milestone11Enabled ? (
              <Tab
                label={t("criticalApplications")}
                startIcon="bwi-star"
                berryValue={criticalReportResults?.reportData?.length ?? 0}
              >
                {coachmarkAnchor(
                  "criticalApplications",
                  "below-start",
                  <div>
                    <CriticalApplications />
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
