import { Injector, signal } from "@angular/core";
import { act } from "@testing-library/react";
import { ReactElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import {
  AccessIntelligenceDataService,
  DrawerState,
  DrawerStateService,
} from "@bitwarden/bit-common/dirt/access-intelligence";
import { AccessReportView } from "@bitwarden/bit-common/dirt/access-intelligence/models";
import { CipherId } from "@bitwarden/common/types/guid";
import { ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";
import { TestInjector } from "@bitwarden/web-vault/testing/test-injector";

import { AccessIntelligenceCoachmarkService } from "../../onboarding/access-intelligence-coachmark.service";
import { AccessSecurityTasksService } from "../services/abstractions/access-security-tasks.service";

let testInjector = new TestInjector();

/** Replaces the shared spec injector (the `TestBed.configureTestingModule({})` reset). */
export function resetTestInjector(): TestInjector {
  testInjector.destroy();
  testInjector = new TestInjector();
  return testInjector;
}

/** The injector the v1/v2 table specs register as `Injector` for `useSignalValue`. */
export function currentTestInjector(): TestInjector {
  return testInjector;
}

/** Shared mocks for the v2 tab specs (same shapes as the Angular specs' mocks). */
export function createTabMocks() {
  resetTestInjector();
  const dataService = {
    report$: new BehaviorSubject<AccessReportView | null>(null),
    loading$: new BehaviorSubject<boolean>(false),
    markApplicationsAsCritical$: jest.fn().mockReturnValue(of(undefined)),
    unmarkApplicationsAsCritical$: jest.fn().mockReturnValue(of(undefined)),
  };
  const drawerState = signal<DrawerState | null>(null);
  const drawerStateService = { toggleDrawer: jest.fn(), closeDrawer: jest.fn(), drawerState };
  const securityTasksService = {
    tasks$: new BehaviorSubject<unknown[]>([]),
    unassignedCriticalCipherIds$: new BehaviorSubject<CipherId[]>([]),
    loadTasks$: jest.fn().mockReturnValue(of(undefined)),
    requestPasswordChangeForCriticalApplications$: jest.fn().mockReturnValue(of(undefined)),
  };
  const toastService = { showToast: jest.fn() };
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
    drawerState,
    drawerStateService,
    securityTasksService,
    toastService,
    activeStepId,
    coachmarkService,
  };
}

export type TabMocks = ReturnType<typeof createTabMocks>;

export function renderTab(ui: ReactElement, mocks: TabMocks, extra: [unknown, unknown][] = []) {
  return renderWithServices(ui, [
    [Injector, testInjector.injector],
    [AccessIntelligenceDataService, mocks.dataService],
    [DrawerStateService, mocks.drawerStateService],
    [AccessSecurityTasksService, mocks.securityTasksService],
    [ToastService, mocks.toastService],
    [AccessIntelligenceCoachmarkService, mocks.coachmarkService],
    ...extra,
  ]);
}

/** Flushes signal effects (toObservable) so React sees signal changes. */
export async function flushSignals() {
  await act(async () => testInjector.flushEffects());
}
