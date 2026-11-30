import { useEffect, useMemo, useRef } from "react";
import { map } from "rxjs";

import { AllActivitiesService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/all-activities.service";
import { RiskInsightsDataService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/risk-insights-data.service";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { SecurityTaskStatus } from "@bitwarden/common/vault/tasks";
import { Button, ProgressBar, ToastService, Typography } from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { AccessIntelligenceSecurityTasksService } from "../../shared/security-tasks.service";

import { PasswordChangeView } from "../../shared/password-change-view";

export type PasswordChangeMetricProps = {
  organizationId: OrganizationId;
};

/** React port of `<dirt-password-change-metric>` (v1). */
export function PasswordChangeMetric({ organizationId }: PasswordChangeMetricProps) {
  const { t } = useI18n();
  const allActivitiesService = useService(AllActivitiesService);
  const riskInsightsDataService = useService(RiskInsightsDataService);
  const securityTasksService = useService(AccessIntelligenceSecurityTasksService);
  const toastService = useService(ToastService);

  const hasCriticalApplications$ = useMemo(
    () =>
      riskInsightsDataService.criticalReportResults$.pipe(
        map((report) => report != null && (report.reportData?.length ?? 0) > 0),
      ),
    [riskInsightsDataService],
  );

  const tasks = useObservable(securityTasksService.tasks$, []);
  const unassignedCipherIds = useObservable(securityTasksService.unassignedCriticalCipherIds$, []);
  const atRiskCipherIds = useObservable(
    riskInsightsDataService.criticalApplicationAtRiskCipherIds$,
    [],
  );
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

  // Constructor `effect`: push the PROGRESS state to AllActivitiesService.
  const isShowingProgress = currentView === PasswordChangeView.PROGRESS;
  useEffect(() => {
    allActivitiesService.setExtendPasswordWidget(isShowingProgress);
  }, [allActivitiesService, isShowingProgress]);

  // ngOnInit: organizationId is a required input read once.
  const orgIdRef = useRef(organizationId);
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current) {
      return; // once, as ngOnInit (also under StrictMode remount)
    }
    loaded.current = true;
    void securityTasksService.loadTasks(orgIdRef.current);
  }, [securityTasksService]);

  const assignTasks = async () => {
    try {
      await securityTasksService.requestPasswordChangeForCriticalApplications(
        organizationId,
        unassignedCipherIds,
      );
      toastService.showToast({
        message: t("notifiedMembers"),
        variant: "success",
        title: t("success"),
      });
    } catch (error) {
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
    }
  };

  const heading = (testId: string, key: string, ...args: (string | number)[]) => (
    <div className="tw-items-start tw-mb-2" data-testid={testId}>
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
      <Button
        buttonType="secondary"
        type="button"
        onClick={(): void => void assignTasks()}
        startIcon="bwi-envelope"
      >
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
          {heading("assign-members-to-tasks-empty", "assignMembersTasksToMonitorProgress")}
          {body(t("onceYouReviewApplications"))}
        </>
      )}

      {currentView === PasswordChangeView.NO_TASKS_ASSIGNED && (
        <>
          {heading(
            "assign-members-to-tasks-no-tasks-assigned",
            "assignMembersTasksToMonitorProgress",
          )}
          {body(t("countOfAtRiskPasswords", atRiskPasswordCount))}
          {atRiskPasswordCount > 0 && assignButton}
        </>
      )}

      {currentView === PasswordChangeView.NEW_TASKS_AVAILABLE && (
        <>
          {heading(
            "assign-members-to-tasks-new-tasks-available",
            "assignMembersTasksToMonitorProgress",
          )}
          {body(t("newPasswordsAtRisk", unassignedCipherIds.length))}
          {assignButton}
        </>
      )}

      {currentView === PasswordChangeView.PROGRESS && (
        <>
          {heading(
            "assign-members-to-tasks-progress",
            "percentageCompleted",
            completedTasksPercent,
          )}
          {body(t("securityTasksCompleted", completedTasksCount, tasksCount))}
          <div className="tw-mt-4">
            <div className="tw-flex tw-justify-between" data-testid="number-of-tasks-completed">
              <Typography variant="body2">{completedTasksCount}</Typography>
              <Typography variant="body2">{tasksCount}</Typography>
            </div>
          </div>
          <ProgressBar
            data-testid="progress-bar"
            hideStartHint
            value={completedTasksPercent}
            ariaValueText={t("passwordChangeProgressBar")}
          />
        </>
      )}
    </div>
  );
}
