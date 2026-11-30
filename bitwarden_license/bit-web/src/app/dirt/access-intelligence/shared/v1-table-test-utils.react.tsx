import { Injector, signal } from "@angular/core";
import { ReactElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import {
  DrawerDetails,
  DrawerType,
  MemberDetails,
  ReportStatus,
  RiskInsightsDataService,
} from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { createNewSummaryData } from "@bitwarden/bit-common/dirt/reports/risk-insights/helpers";
import { RiskInsightsEnrichedData } from "@bitwarden/bit-common/dirt/reports/risk-insights/models/report-data-service.types";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherId } from "@bitwarden/common/types/guid";
import { ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { currentTestInjector, resetTestInjector } from "../v2/shared/tab-test-utils.react";
import { AccessIntelligenceCoachmarkService } from "../onboarding/access-intelligence-coachmark.service";

import type { ApplicationTableDataSource } from "./app-table-row-scrollable.component";
import { AccessIntelligenceSecurityTasksService } from "./security-tasks.service";

export function app(
  applicationName: string,
  isMarkedAsCritical: boolean,
  counts: Partial<ApplicationTableDataSource> = {},
): ApplicationTableDataSource {
  return {
    applicationName,
    passwordCount: 10,
    atRiskPasswordCount: 3,
    memberCount: 5,
    atRiskMemberCount: 2,
    isMarkedAsCritical,
    atRiskCipherIds: [`${applicationName}-c` as CipherId],
    memberDetails: [] as MemberDetails[],
    atRiskMemberDetails: [] as MemberDetails[],
    cipherIds: [`${applicationName}-c` as CipherId],
    iconCipher: undefined,
    ...counts,
  };
}

export function enriched(
  reportData: ApplicationTableDataSource[],
  summary: Partial<RiskInsightsEnrichedData["summaryData"]> = {},
): RiskInsightsEnrichedData {
  return {
    reportData,
    summaryData: { ...createNewSummaryData(), ...summary },
    applicationData: [],
    creationDate: new Date(),
  };
}

/** Mocks shaped like the Angular spec's `RiskInsightsDataService` / security-tasks mocks. */
export function createV1Mocks() {
  resetTestInjector();
  const drawerDetails$ = new BehaviorSubject<DrawerDetails>({
    open: false,
    invokerId: "",
    activeDrawerType: DrawerType.None,
    atRiskMemberDetails: [],
    appAtRiskMembers: null,
    atRiskAppDetails: null,
  });
  const dataService = {
    reportStatus$: new BehaviorSubject<ReportStatus>(ReportStatus.Complete),
    enrichedReportData$: new BehaviorSubject<RiskInsightsEnrichedData | null>(null),
    criticalReportResults$: new BehaviorSubject<RiskInsightsEnrichedData | null>(null),
    criticalApplicationAtRiskCipherIds$: new BehaviorSubject<CipherId[]>([]),
    drawerDetails$,
    getCipherIcon: jest.fn().mockReturnValue(undefined),
    saveCriticalApplications: jest.fn().mockReturnValue(of({ error: null, data: null })),
    removeCriticalApplications: jest.fn().mockReturnValue(of({ error: null, data: null })),
    setDrawerForAppAtRiskMembers: jest.fn().mockResolvedValue(undefined),
    setDrawerForOrgAtRiskMembers: jest.fn().mockResolvedValue(undefined),
    setDrawerForOrgAtRiskApps: jest.fn().mockResolvedValue(undefined),
    setDrawerForCriticalAtRiskMembers: jest.fn().mockResolvedValue(undefined),
    setDrawerForCriticalAtRiskApps: jest.fn().mockResolvedValue(undefined),
  };
  const securityTasksService = {
    unassignedCriticalCipherIds$: new BehaviorSubject<CipherId[]>([]),
    requestPasswordChangeForCriticalApplications: jest.fn().mockResolvedValue(undefined),
  };
  const activeStepId = signal<string | null>(null);
  const coachmarkService = {
    activeStepId,
    currentStepNumber: signal(1),
    totalSteps: signal(1),
    getStepTitle: (id: string) => id,
    getStepDescription: (id: string) => id,
    getStepLearnMoreUrl: (): string | null => null,
    skipTour: jest.fn(),
    goToNextStep: jest.fn(),
    goToPreviousStep: jest.fn(),
  };
  return {
    dataService,
    securityTasksService,
    coachmarkService,
    activeStepId,
    toastService: { showToast: jest.fn() },
    fileDownloadService: { download: jest.fn() },
    logService: { error: jest.fn() },
  };
}

export type V1Mocks = ReturnType<typeof createV1Mocks>;

export function renderV1(ui: ReactElement, mocks: V1Mocks, params: Record<string, string> = {}) {
  return renderWithServices(
    ui,
    [
      [Injector, currentTestInjector().injector],
      [RiskInsightsDataService, mocks.dataService],
      [AccessIntelligenceSecurityTasksService, mocks.securityTasksService],
      [AccessIntelligenceCoachmarkService, mocks.coachmarkService],
      [ToastService, mocks.toastService],
      [FileDownloadService, mocks.fileDownloadService],
      [LogService, mocks.logService],
    ],
    {},
    params,
  );
}
