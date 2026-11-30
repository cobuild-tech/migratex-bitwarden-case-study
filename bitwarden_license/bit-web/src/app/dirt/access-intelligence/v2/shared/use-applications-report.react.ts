import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Observable, ObservedValueOf, Observer, Subscription } from "rxjs";

import { AccessIntelligenceDataService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/access-intelligence-data.service";
import { DrawerStateService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/drawer-state.service";
import { TableDataSource } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";

import { useSignalValue } from "../../onboarding/use-signal.react";

import type { ApplicationTableRowV2 } from "./applications-table-v2/applications-table-v2.component";

export type AccessReport = NonNullable<ObservedValueOf<AccessIntelligenceDataService["report$"]>>;

/** Joins report health rows with app metadata, as each Angular tab's `report$` subscription. */
export function toApplicationRows(report: AccessReport): ApplicationTableRowV2[] {
  const appMetadataMap = new Map(report.applications.map((app) => [app.applicationName, app]));
  return report.reports.map((reportData) => ({
    applicationName: reportData.applicationName,
    atRiskPasswordCount: reportData.atRiskPasswordCount,
    passwordCount: reportData.passwordCount,
    atRiskMemberCount: reportData.atRiskMemberCount,
    memberCount: reportData.memberCount,
    isMarkedAsCritical: appMetadataMap.get(reportData.applicationName)?.isCritical ?? false,
    iconCipher: reportData.iconCipher,
  }));
}

/**
 * The tabs' shared report wiring: `toSignal(report$, { equal: () => false })` (re-render on every
 * emission, even the same object), `loading$`, and a `TableDataSource` fed from the report via
 * `toRows`. The data source is filled before paint, as Angular's constructor subscription does.
 */
export function useApplicationsReport(toRows: (report: AccessReport) => ApplicationTableRowV2[]) {
  const service = useService(AccessIntelligenceDataService);
  const [dataSource] = useState(() => new TableDataSource<ApplicationTableRowV2>());
  const [state, setState] = useState<{ report: AccessReport | null | undefined }>({
    report: undefined,
  });
  const [loading, setLoading] = useState<boolean>(false);
  const toRowsRef = useRef(toRows);
  toRowsRef.current = toRows;

  useLayoutEffect(() => {
    const subscription = service.report$.subscribe((report) => {
      dataSource.data = report ? toRowsRef.current(report) : [];
      setState({ report });
    });
    subscription.add(service.loading$.subscribe((value) => setLoading(!!value)));
    return () => subscription.unsubscribe();
  }, [service, dataSource]);

  return { service, dataSource, report: state.report, loading };
}

/** `DrawerStateService.drawerState` (a signal). */
export function useDrawerState() {
  const drawerStateService = useService(DrawerStateService);
  const drawerState = useSignalValue(drawerStateService.drawerState);
  return { drawerStateService, drawerState };
}

/**
 * `source$.pipe(takeUntilDestroyed(destroyRef)).subscribe(observer)` for observables started from
 * event handlers (save / request actions): unsubscribed when the component unmounts.
 */
export function useUntilDestroyed() {
  const subscriptions = useRef(new Subscription());
  useEffect(() => {
    const current = new Subscription();
    subscriptions.current = current;
    return () => current.unsubscribe();
  }, []);
  return useCallback(<T>(source$: Observable<T>, observer: Partial<Observer<T>>) => {
    subscriptions.current.add(source$.subscribe(observer));
  }, []);
}

/** `valueChanges.pipe(debounceTime(200))`; `skipInitial` when the Angular code has no `startWith`. */
export function useDebounced<T>(
  value: T,
  run: (value: T) => void,
  { ms = 200, skipInitial = false }: { ms?: number; skipInitial?: boolean } = {},
) {
  const runRef = useRef(run);
  runRef.current = run;
  // Without `startWith`, valueChanges doesn't emit until the first change.
  const initial = useRef(skipInitial);
  useEffect(() => {
    if (initial.current) {
      initial.current = false;
      return;
    }
    const timer = setTimeout(() => runRef.current(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
}
