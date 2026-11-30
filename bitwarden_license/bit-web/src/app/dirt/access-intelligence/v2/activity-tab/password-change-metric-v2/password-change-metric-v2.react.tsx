import { useEffect, useMemo, useRef } from "react";
import { map, take } from "rxjs";

import { AccessIntelligenceDataService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/access-intelligence-data.service";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { SecurityTaskStatus } from "@bitwarden/common/vault/tasks";
import { Button, ProgressBar, ToastService, Typography } from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { AccessSecurityTasksService } from "../../services/abstractions/access-security-tasks.service";
import { useUntilDestroyed } from "../../shared/use-applications-report.react";

import { PasswordChangeView } from "../../../shared/password-change-view";

export type PasswordChangeMetricV2Props = {
  organizationId: OrganizationId;
  /** `(extendWidget)`: true while the PROGRESS view is shown. */
  onExtendWidget?: (extend: boolean) => void;
};

/** React port of `<dirt-password-change-metric-v2>`. */
export function PasswordChangeMetricV2({
  organizationId,
  onExtendWidget,
}: PasswordChangeMetricV2Props) {
  const { t } = useI18n();
  const dataService = useService(AccessIntelligenceDataService);
  const securityTasksService = useService(AccessSecurityTasksService);
  const toastService = useService(ToastService);
  const untilDestroyed = useUntilDestroyed();

  const atRiskCipherIds$ = useMemo(
    () =>
      dataService.report$.pipe(
        map(
          (report) =>
            report?.getCriticalAtRiskApplications().flatMap((app) => app.getAtRiskCipherIds()) ??
            [],
        ),
      ),
    [dataService],
  );
  const hasCriticalApplications$ = useMemo(
    () =>
      dataService.report$.pipe(
        map((report) => (report?.getCriticalApplications().length ?? 0) > 0),
      ),
    [dataService],
  );

  const tasks = useObservable(securityTasksService.tasks$, []);
  const unassignedCipherIds = useObservable(securityTasksService.unassignedCriticalCipherIds$, []);
  const atRiskCipherIds = useObservable(atRiskCipherIds$, []);
  const hasCriticalApplications = useObservable(hasCriticalApplications$, false);

  const tasksCount = tasks.length;
  const completedTasksCount = tasks.filter(
    (task) => task.status === SecurityTaskStatus.Completed,
  ).length;
  // Account for case where there are no tasks to avoid NaN
  const completedTasksPercent =
    tasksCount > 0 ? Math.round((completedTasksCount / tasksCount) * 100) : 0;
  const atRiskPasswordCount = new Set(atRiskCipherIds).size;

  let currentView: PasswordChangeView;
  if (!hasCriticalApplications) {
    currentView = PasswordChangeView.EMPTY;
  } else if (tasksCount === 0) {
    currentView = PasswordChangeView.NO_TASKS_ASSIGNED;
  } else if (unassignedCipherIds.length > 0) {
    currentView = PasswordChangeView.NEW_TASKS_AVAILABLE;
  } else {
    currentView = PasswordChangeView.PROGRESS;
  }

  const extendRef = useRef(onExtendWidget);
  extendRef.current = onExtendWidget;
  const extend = currentView === PasswordChangeView.PROGRESS;
  useEffect(() => {
    extendRef.current?.(extend);
  }, [extend]);

  // ngOnInit: organizationId is a required input read once.
  const orgIdRef = useRef(organizationId);
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current) {
      return; // once, as ngOnInit (also under StrictMode remount)
    }
    loaded.current = true;
    untilDestroyed(securityTasksService.loadTasks$(orgIdRef.current).pipe(take(1)), {});
  }, [securityTasksService, untilDestroyed]);

  const assignTasks = () => {
    untilDestroyed(
      securityTasksService
        .requestPasswordChangeForCriticalApplications$(organizationId, unassignedCipherIds)
        .pipe(take(1)),
      {
        next: () => {
          toastService.showToast({
            message: t("notifiedMembers"),
            variant: "success",
            title: t("success"),
          });
        },
        error: (error: unknown) => {
          if (error instanceof ErrorResponse && error.statusCode === 404) {
            toastService.showToast({
              message: t("mustBeOrganizationOwnerAdmin"),
              variant: "error",
              title: t("error"),
            });
            return;
          }
          toastService.showToast({
            message: t("unexpectedError"),
            variant: "error",
            title: t("error"),
          });
        },
      },
    );
  };

  const heading = (key: string, ...args: (string | number)[]) => (
    <div className="tw-items-start tw-mb-2">
      <Typography as="span" variant="h3">
        {t(key, ...args)}
      </Typography>
    </div>
  );
  const body = (text: string) => (
    <div className="tw-items-baseline tw-gap-2">
      <Typography as="span" variant="body2">
        {text}
      </Typography>
    </div>
  );
  const assignButton = (
    <div className="tw-mt-4">
      <Button buttonType="secondary" type="button" startIcon="bwi-envelope" onClick={assignTasks}>
        {t("assignTasks")}
      </Button>
    </div>
  );

  return (
    <div
      className="tw-box-border tw-bg-background tw-block tw-text-main tw-border-solid tw-border tw-border-secondary-100 [&:not(bit-layout_*)]:tw-rounded-lg tw-rounded-lg tw-p-6 tw-min-h-56 tw-overflow-hidden"
      data-testid="password-change-metric-card"
    >
      <Typography variant="h6" className="tw-mb-2">
        {t("passwordChangeProgress")}
      </Typography>

      {currentView === PasswordChangeView.EMPTY && (
        <>
          {heading("assignMembersTasksToMonitorProgress")}
          {body(t("onceYouReviewApplications"))}
        </>
      )}

      {currentView === PasswordChangeView.NO_TASKS_ASSIGNED && (
        <>
          {heading("assignMembersTasksToMonitorProgress")}
          {body(t("countOfAtRiskPasswords", atRiskPasswordCount))}
          {atRiskPasswordCount > 0 && assignButton}
        </>
      )}

      {currentView === PasswordChangeView.NEW_TASKS_AVAILABLE && (
        <>
          {heading("assignMembersTasksToMonitorProgress")}
          {body(t("newPasswordsAtRisk", unassignedCipherIds.length))}
          {assignButton}
        </>
      )}

      {currentView === PasswordChangeView.PROGRESS && (
        <>
          {heading("percentageCompleted", completedTasksPercent)}
          {body(t("securityTasksCompleted", completedTasksCount, tasksCount))}
          <div className="tw-mt-4">
            <div className="tw-flex tw-justify-between">
              <Typography variant="body2">{completedTasksCount}</Typography>
              <Typography variant="body2">{tasksCount}</Typography>
            </div>
          </div>
          <ProgressBar
            hideStartHint
            value={completedTasksPercent}
            ariaValueText={t("passwordChangeProgressBar")}
          />
        </>
      )}
    </div>
  );
}
