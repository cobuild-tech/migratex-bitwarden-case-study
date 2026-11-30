import { Injector } from "@angular/core";
import { toObservable } from "@angular/core/rxjs-interop";
import { MutableRefObject, useEffect, useRef, useState } from "react";
import {
  combineLatest,
  concat,
  distinctUntilChanged,
  EMPTY,
  from,
  map,
  of,
  switchMap,
  tap,
} from "rxjs";
import { concatMap, delay, finalize, skip } from "rxjs/operators";

import { AccessIntelligenceDataService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/access-intelligence-data.service";
import { DrawerStateService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/drawer-state.service";
import { ReportProgress } from "@bitwarden/bit-common/dirt/reports/risk-insights/models/report-models";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { skeletonLoadingDelay } from "@bitwarden/common/vault/utils/skeleton-loading.operator";
import { DialogRef, DialogService } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";

import { AccessIntelligenceCoachmarkService } from "../../onboarding/access-intelligence-coachmark.service";
import { AccessIntelligenceDrawerV2 } from "../shared/access-intelligence-drawer-v2/access-intelligence-drawer-v2.react";

import { buildDrawerContent } from "./drawer-content";

/*
 * Subscriptions of the v2 access-intelligence page (u28 package h), kept out of `.tsx` (ESLint
 * forbids raw `.subscribe` there). Each mirrors one `takeUntilDestroyed` subscription of
 * `AccessIntelligencePageComponent`.
 */

export type ProgressStep = ReportProgress | null;

/** Prevents jarring quick transitions between progress steps. */
export const STEP_DISPLAY_DELAY_MS = 250;

/**
 * `reportProgress$` with a minimum display time per step (constructor subscription):
 * skip(1) drops the stale BehaviorSubject value, FetchingMembers shows at once, other steps are
 * delayed, and Complete is followed by `null` (the service never emits null after Complete).
 */
export function useProgressStep(service: AccessIntelligenceDataService): ProgressStep {
  const [step, setStep] = useState<ProgressStep>(null);
  useEffect(() => {
    const subscription = service.reportProgress$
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
  }, [service]);
  return step;
}

/** `loading$` through `skeletonLoadingDelay(1000, 1000)`, subscribed once (timers inside). */
export function useSkeletonLoading(service: AccessIntelligenceDataService): boolean | undefined {
  const [loading, setLoading] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    const subscription = service.loading$
      .pipe(skeletonLoadingDelay(1000, 1000))
      .subscribe((value) => setLoading(value));
    return () => subscription.unsubscribe();
  }, [service]);
  return loading;
}

/**
 * ngOnInit's `paramMap` → `initializeForOrganization$` (switchMap): `initializing` goes true on
 * each organization and false when the initialization completes or is superseded (finalize).
 */
export function useOrganizationInitialization(
  service: AccessIntelligenceDataService,
  organizationId: OrganizationId | undefined,
): boolean {
  const [initializing, setInitializing] = useState(true);
  useEffect(() => {
    if (!organizationId) {
      return;
    }
    setInitializing(true);
    const subscription = service
      .initializeForOrganization$(organizationId)
      .pipe(finalize(() => setInitializing(false)))
      .subscribe();
    return () => subscription.unsubscribe();
  }, [service, organizationId]);
  return initializing;
}

/**
 * `setupDrawerSubscription()`: opens the v2 drawer with content derived from the drawer state and
 * report, closes it when the state closes, and resets the state whenever the drawer closes.
 * The open drawer's ref is kept in `dialogRef` (Angular's `currentDialogRef`).
 */
export function useDrawerSync(dialogRef: MutableRefObject<DialogRef | undefined>) {
  const service = useService(AccessIntelligenceDataService);
  const drawerStateService = useService(DrawerStateService);
  const dialogService = useService(DialogService);
  const injector = useService(Injector);

  useEffect(() => {
    const drawerState$ = toObservable(drawerStateService.drawerState, { injector });
    const subscription = combineLatest([drawerState$, service.report$])
      .pipe(
        distinctUntilChanged(
          ([prevState, prevReport], [currState, currReport]) =>
            prevState.open === currState.open &&
            prevState.type === currState.type &&
            prevState.invokerId === currState.invokerId &&
            prevReport === currReport,
        ),
        map(([drawerState, report]) => buildDrawerContent(drawerState, report)),
        switchMap((content) => {
          if (!content) {
            void dialogRef.current?.close();
            return EMPTY;
          }
          return from(dialogService.openDrawer(AccessIntelligenceDrawerV2, { data: content })).pipe(
            tap((drawerRef) => (dialogRef.current = drawerRef)),
            // Reset drawer state whenever the dialog closes (X, ESC, or programmatic close) so
            // re-clicking the same invoker reopens it.
            switchMap((drawerRef) => drawerRef?.closed ?? EMPTY),
            tap(() => drawerStateService.closeDrawer()),
          );
        }),
      )
      .subscribe();
    return () => subscription.unsubscribe();
  }, [service, drawerStateService, dialogService, injector, dialogRef]);

  // ngOnDestroy: close the open drawer.
  useEffect(() => () => void dialogRef.current?.close(), [dialogRef]);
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
