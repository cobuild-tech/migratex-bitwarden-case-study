import { MutableRefObject, useEffect, useRef, useState } from "react";
import { BehaviorSubject, combineLatest, concat, of } from "rxjs";
import {
  concatMap,
  delay,
  distinctUntilChanged,
  filter,
  skip,
  switchMap,
  take,
} from "rxjs/operators";

import {
  ApplicationHealthReportDetail,
  DrawerType,
  ReportProgress,
  ReportStatus,
} from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { RiskInsightsDataService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/risk-insights-data.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogRef, DialogService } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";

import { AccessIntelligenceCoachmarkService } from "./onboarding/access-intelligence-coachmark.service";
import { RiskInsightsDrawerDialog } from "./shared/risk-insights-drawer-dialog.react";

/*
 * Subscriptions of the v1 risk-insights page (u28 package i), kept out of `.tsx` (ESLint forbids
 * raw `.subscribe` there). Each mirrors one `takeUntilDestroyed` subscription of
 * `RiskInsightsComponent`.
 */

export type ProgressStep = ReportProgress | null;

/** Minimum time to display each progress step (in milliseconds). */
export const STEP_DISPLAY_DELAY_MS = 250;

/**
 * ngOnInit's `paramMap` subscription: `initializeForOrganization` (fire and forget) whenever the
 * route organization changes. Runs before the feature-flag awaits, as in Angular.
 */
export function useOrganizationInitialization(
  dataService: RiskInsightsDataService,
  organizationId: OrganizationId | undefined,
) {
  useEffect(() => {
    if (organizationId) {
      void dataService.initializeForOrganization(organizationId);
    }
  }, [dataService, organizationId]);
}

export type ReportState = {
  hasReportData: boolean;
  appsCount: number;
  dataLastUpdated: Date | null;
  totalCriticalAppsCount: number;
  newApplications: ApplicationHealthReportDetail[];
  newApplicationsCount: number;
};

const initialReportState: ReportState = {
  hasReportData: false,
  appsCount: 0,
  dataLastUpdated: null,
  totalCriticalAppsCount: 0,
  newApplications: [],
  newApplicationsCount: 0,
};

/**
 * ngOnInit's `enrichedReportData$` and `newApplications$` subscriptions. Like Angular they only
 * start once the feature flags have been read (`enabled`).
 */
export function useReportState(dataService: RiskInsightsDataService, enabled: boolean) {
  const [state, setState] = useState<ReportState>(initialReportState);
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const reportSub = dataService.enrichedReportData$.subscribe((report) =>
      setState((s) => ({
        ...s,
        hasReportData: report != null,
        appsCount: report?.reportData.length ?? 0,
        dataLastUpdated: report?.creationDate ?? null,
        totalCriticalAppsCount: report?.summaryData?.totalCriticalApplicationCount ?? 0,
      })),
    );
    const newAppsSub = dataService.newApplications$.subscribe((newApps) =>
      setState((s) => ({ ...s, newApplications: newApps, newApplicationsCount: newApps.length })),
    );
    return () => {
      reportSub.unsubscribe();
      newAppsSub.unsubscribe();
    };
  }, [dataService, enabled]);
  return state;
}

/**
 * `reportProgress$` with a minimum display time per step: skip(1) drops the stale BehaviorSubject
 * value, null / FetchingMembers show at once, other steps are delayed, and Complete is followed
 * by `null` (the orchestrator never emits null after Complete). Started after the flag awaits.
 */
export function useProgressStep(
  dataService: RiskInsightsDataService,
  enabled: boolean,
): ProgressStep {
  const [step, setStep] = useState<ProgressStep>(null);
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const subscription = dataService.reportProgress$
      .pipe(
        skip(1),
        concatMap((value) => {
          if (value === null || value === ReportProgress.FetchingMembers) {
            return of(value);
          }
          if (value === ReportProgress.Complete) {
            return concat(
              of(value as ProgressStep).pipe(delay(STEP_DISPLAY_DELAY_MS)),
              of(null as ProgressStep).pipe(delay(STEP_DISPLAY_DELAY_MS)),
            );
          }
          return of(value).pipe(delay(STEP_DISPLAY_DELAY_MS));
        }),
      )
      .subscribe((value) => setStep(value));
    return () => subscription.unsubscribe();
  }, [dataService, enabled]);
  return step;
}

/**
 * `combineLatest([reportStatus$, toObservable(currentProgressStep)])`: Error / LoadError, or
 * Complete once the loader is hidden, with `distinctUntilChanged` on the status only.
 */
export function useReportStatusOutcome(
  dataService: RiskInsightsDataService,
  currentProgressStep: ProgressStep,
  enabled: boolean,
  onStatus: (status: ReportStatus) => void,
) {
  const step$ = useRef(new BehaviorSubject<ProgressStep>(currentProgressStep)).current;
  useEffect(() => {
    step$.next(currentProgressStep);
  }, [step$, currentProgressStep]);
  const handler = useRef(onStatus);
  handler.current = onStatus;
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const subscription = combineLatest([dataService.reportStatus$, step$])
      .pipe(
        filter(
          ([reportStatus, step]) =>
            reportStatus === ReportStatus.Error ||
            reportStatus === ReportStatus.LoadError ||
            (reportStatus === ReportStatus.Complete && step === null),
        ),
        distinctUntilChanged(
          ([prevReportStatus], [currentReportStatus]) => prevReportStatus === currentReportStatus,
        ),
      )
      .subscribe(([status]) => handler.current(status));
    return () => subscription.unsubscribe();
  }, [dataService, step$, enabled]);
}

/**
 * `drawerDetails$` subscription: opens the v1 drawer for a new drawer type / invoker, closes it
 * for `DrawerType.None`. The open drawer's ref is kept in `dialogRef` (`currentDialogRef`).
 * Unmount (ngOnDestroy) destroys the data service and closes the drawer.
 */
export function useDrawerSync(
  dataService: RiskInsightsDataService,
  dialogRef: MutableRefObject<DialogRef | undefined>,
  enabled: boolean,
) {
  const dialogService = useService(DialogService);
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const subscription = dataService.drawerDetails$
      .pipe(
        distinctUntilChanged(
          (prev, curr) =>
            prev.activeDrawerType === curr.activeDrawerType && prev.invokerId === curr.invokerId,
        ),
        switchMap(async (details) => {
          if (details.activeDrawerType !== DrawerType.None) {
            dialogRef.current = await dialogService.openDrawer(RiskInsightsDrawerDialog, {
              data: details,
            });
          } else {
            await dialogRef.current?.close();
          }
        }),
      )
      .subscribe();
    return () => subscription.unsubscribe();
  }, [dataService, dialogService, dialogRef, enabled]);

  useEffect(
    () => () => {
      dataService.destroy();
      void dialogRef.current?.close();
    },
    [dataService, dialogRef],
  );
}

/**
 * `combineLatest([hasReportData$, hasCiphers$])` → first time both are known and both false
 * (take(1)). Started after the flag awaits.
 */
export function useNoDataOnce(
  dataService: RiskInsightsDataService,
  enabled: boolean,
  onNoData: () => void,
) {
  const handler = useRef(onNoData);
  handler.current = onNoData;
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const subscription = combineLatest([dataService.hasReportData$, dataService.hasCiphers$])
      .pipe(
        filter(([hasReportData, hasCiphers]) => hasReportData !== null && hasCiphers !== null),
        filter(([hasReportData, hasCiphers]) => !hasReportData && !hasCiphers),
        take(1),
      )
      .subscribe(() => handler.current());
    return () => subscription.unsubscribe();
  }, [dataService, enabled]);
}

/** `coachmarkService.tourCompleted$` subscription; `onCompleted` is read at emission time. */
export function useTourCompleted(onCompleted: () => void) {
  const coachmarkService = useService(AccessIntelligenceCoachmarkService);
  const handler = useRef(onCompleted);
  handler.current = onCompleted;
  useEffect(() => {
    const subscription = coachmarkService.tourCompleted$.subscribe(() => handler.current());
    return () => subscription.unsubscribe();
  }, [coachmarkService]);
}
