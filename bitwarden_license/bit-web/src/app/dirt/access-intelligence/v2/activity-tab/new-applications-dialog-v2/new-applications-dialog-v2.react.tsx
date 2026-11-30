import { useMemo, useRef, useState } from "react";
import { EMPTY, catchError, switchMap } from "rxjs";

import { AccessIntelligenceDataService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/access-intelligence-data.service";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherId } from "@bitwarden/common/types/guid";
import {
  Button,
  Dialog,
  DialogRef,
  DialogService,
  Icon,
  ToastService,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { AssignTasksView } from "../../../activity/application-review-dialog/assign-tasks-view.react";
import { AccessSecurityTasksService } from "../../services/abstractions/access-security-tasks.service";
import { useUntilDestroyed } from "../../shared/use-applications-report.react";

import {
  DialogView,
  NewApplicationsDialogResultType,
  NewApplicationsDialogV2Data,
} from "./new-applications-dialog-v2.types";
import { ReviewApplicationsViewV2 } from "./review-applications-view-v2/review-applications-view-v2.react";

/** React port of `NewApplicationsDialogV2Component`. */
/**
 * Route-scoped services (route `providers` / lazy `AccessIntelligenceModule`). React dialogs open
 * through `ReactDialogBridge` under the root injector, where these don't resolve (NG0201), so the
 * opener passes the instances it resolved through the route injector (u27 precedent).
 */
export type NewApplicationsDialogV2Services = {
  dataService: AccessIntelligenceDataService;
  securityTasksService: AccessSecurityTasksService;
};
type NewApplicationsDialogV2ReactData = NewApplicationsDialogV2Data & {
  services: NewApplicationsDialogV2Services;
};

export function NewApplicationsDialogV2() {
  const { t } = useI18n();
  const dialogRef = useDialogRef<NewApplicationsDialogResultType>();
  const dialogParams = useDialogData<NewApplicationsDialogV2ReactData>();
  const { dataService, securityTasksService } = dialogParams.services;
  const dialogService = useService(DialogService);
  const logService = useService(LogService);
  const toastService = useService(ToastService);
  const untilDestroyed = useUntilDestroyed();

  const [currentView, setCurrentView] = useState<DialogView>(DialogView.SelectApplications);
  const [selectedApplications, setSelectedApplications] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  // Synchronous double-click guard (the `saving` signal is read synchronously in Angular).
  const savingRef = useRef(false);
  const setSavingBoth = (value: boolean) => {
    savingRef.current = value;
    setSaving(value);
  };

  const newCriticalApplications = useMemo(
    () =>
      dialogParams.newApplications.filter((app) => selectedApplications.has(app.applicationName)),
    [dialogParams, selectedApplications],
  );
  const newAtRiskCriticalApplications = newCriticalApplications.filter((report) =>
    report.isAtRisk(),
  );
  const atRiskCriticalMembersCount = useMemo(() => {
    const memberIds = new Set<string>();
    newCriticalApplications.forEach((report) => {
      Object.entries(report.memberRefs)
        .filter(([, isAtRisk]) => isAtRisk)
        .forEach(([memberId]) => memberIds.add(memberId));
    });
    return memberIds.size;
  }, [newCriticalApplications]);
  const newUnassignedAtRiskCipherIds = useMemo(() => {
    const ids: CipherId[] = [];
    newCriticalApplications.forEach((report) => {
      ids.push(...(report.getAtRiskCipherIds() as CipherId[]));
    });
    return ids;
  }, [newCriticalApplications]);

  const hasNoCriticalApplications = !dialogParams.hasExistingCriticalApplications;

  const toggleSelection = (applicationName: string) => {
    setSelectedApplications((selected) => {
      const next = new Set(selected);
      if (next.has(applicationName)) {
        next.delete(applicationName);
      } else {
        next.add(applicationName);
      }
      return next;
    });
  };

  const isAllSelected = () =>
    dialogParams.newApplications.length > 0 &&
    dialogParams.newApplications.every((app) => selectedApplications.has(app.applicationName));

  const toggleAll = () => {
    if (isAllSelected()) {
      setSelectedApplications(new Set());
    } else {
      setSelectedApplications(new Set(dialogParams.newApplications.map((a) => a.applicationName)));
    }
  };

  const handleSendNotifications = () => {
    if (savingRef.current) {
      return; // Prevent double-click
    }
    setSavingBoth(true);

    const reviewedDate = new Date();
    const allAppNames = dialogParams.newApplications.map((app) => app.applicationName);
    const criticalAppNames = dialogParams.newApplications
      .filter((app) => selectedApplications.has(app.applicationName))
      .map((app) => app.applicationName);
    const cipherIds = newUnassignedAtRiskCipherIds;

    untilDestroyed(
      dataService.markApplicationsAsReviewed$(allAppNames, reviewedDate).pipe(
        switchMap(() => dataService.markApplicationsAsCritical$(criticalAppNames)),
        switchMap(() =>
          securityTasksService.requestPasswordChangeForCriticalApplications$(
            dialogParams.organizationId,
            cipherIds,
          ),
        ),
        catchError((error: unknown) => {
          if (error instanceof ErrorResponse && error.statusCode === 404) {
            toastService.showToast({
              message: t("mustBeOrganizationOwnerAdmin"),
              variant: "error",
              title: t("error"),
            });
            setSavingBoth(false);
            return EMPTY;
          }

          logService.error(
            "[NewApplicationsDialogV2] Failed to save application review or assign tasks",
            error,
          );
          toastService.showToast({
            variant: "error",
            title: t("errorSavingReviewStatus"),
            message: t("pleaseTryAgain"),
          });
          setSavingBoth(false);
          return EMPTY;
        }),
      ),
      {
        next: () => {
          toastService.showToast({
            variant: "success",
            title: t("applicationReviewSaved"),
            message: t("newApplicationsReviewed"),
          });
          setSavingBoth(false);
          void dialogRef.close(NewApplicationsDialogResultType.Complete);
        },
      },
    );
  };

  const handleMarkAsCritical = async () => {
    if (selectedApplications.size === 0) {
      const confirmed = await dialogService.openSimpleDialog({
        title: { key: "confirmNoSelectedCriticalApplicationsTitle" },
        content: { key: "confirmNoSelectedCriticalApplicationsDesc" },
        type: "warning",
      });
      if (!confirmed) {
        return;
      }
    }

    // Skip the assign tasks view if there are no new unassigned at-risk cipher IDs
    if (newUnassignedAtRiskCipherIds.length === 0) {
      handleSendNotifications();
    } else {
      setCurrentView(DialogView.AssignTasks);
    }
  };

  const handleCancel = () => {
    void dialogRef.close(NewApplicationsDialogResultType.Close);
  };

  const title =
    currentView === DialogView.SelectApplications
      ? hasNoCriticalApplications
        ? t("prioritizeCriticalApplications")
        : t("reviewNewApplications")
      : t("assignSecurityTasksToMembers");

  const footer =
    currentView === DialogView.SelectApplications ? (
      <>
        <Button
          type="button"
          size="small"
          buttonType="primary"
          onClick={(): void => void handleMarkAsCritical()}
          disabled={saving}
          loading={saving}
          aria-label={t("markAsCritical")}
        >
          {t("markAsCritical")}
        </Button>
        <Button
          type="button"
          size="small"
          buttonType="secondary"
          onClick={handleCancel}
          aria-label={t("cancel")}
        >
          {t("cancel")}
        </Button>
      </>
    ) : (
      <>
        <Button
          type="button"
          size="small"
          buttonType="primary"
          onClick={handleSendNotifications}
          disabled={saving}
          loading={saving}
          aria-label={t("sendNotifications")}
        >
          {t("sendNotifications")}
        </Button>
        <Button
          type="button"
          size="small"
          buttonType="secondary"
          onClick={() => setCurrentView(DialogView.SelectApplications)}
          disabled={saving}
          aria-label={t("back")}
        >
          {t("back")}
        </Button>
      </>
    );

  return (
    // `data-testid="new-applications-dialog"` on <bit-dialog> isn't carried: React Dialog has no
    // host element to put it on, and nothing outside the spec queries it.
    <Dialog size="large" title={title} footer={footer}>
      {currentView === DialogView.SelectApplications && (
        <div>
          <Typography as="p" variant="body1" className="tw-mb-5">
            {hasNoCriticalApplications
              ? t("selectCriticalAppsDescription")
              : t("reviewNewAppsDescription")}
          </Typography>

          <div className="tw-flex tw-items-center tw-gap-2.5 tw-mb-5">
            <Icon name="bwi-star-f" className="tw-text-xl" aria-hidden="true" />
            <Typography as="p" variant="helper" className="tw-text-muted tw-mb-0">
              {t("clickIconToMarkAppAsCritical")}
            </Typography>
          </div>

          <ReviewApplicationsViewV2
            applications={dialogParams.newApplications}
            selectedApplications={selectedApplications}
            onToggleSelection={toggleSelection}
            onToggleAll={toggleAll}
          />
        </div>
      )}

      {currentView === DialogView.AssignTasks && (
        <AssignTasksView
          criticalApplicationsCount={newAtRiskCriticalApplications.length}
          totalApplicationsCount={newCriticalApplications.length}
          atRiskCriticalMembersCount={atRiskCriticalMembersCount}
        />
      )}
    </Dialog>
  );
}

/** `NewApplicationsDialogV2Component.open`. */
export function openNewApplicationsDialogV2(
  dialogService: DialogService,
  data: NewApplicationsDialogV2Data,
  services: NewApplicationsDialogV2Services,
): DialogRef<NewApplicationsDialogResultType, NewApplicationsDialogV2ReactData> {
  return dialogService.open<NewApplicationsDialogResultType, NewApplicationsDialogV2ReactData>(
    NewApplicationsDialogV2,
    { data: { ...data, services } },
  );
}
