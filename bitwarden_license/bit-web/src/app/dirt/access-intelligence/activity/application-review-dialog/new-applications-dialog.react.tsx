import { useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { RiskInsightsDataService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/risk-insights-data.service";
import { getUniqueMembers } from "@bitwarden/bit-common/dirt/reports/risk-insights/helpers";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherId } from "@bitwarden/common/types/guid";
import { SecurityTaskStatus } from "@bitwarden/common/vault/tasks";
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
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { CipherIcon } from "../../shared/app-table-row-scrollable.types";
import { AccessIntelligenceSecurityTasksService } from "../../shared/security-tasks.service";

import { AssignTasksView } from "./assign-tasks-view.react";
import {
  DialogView,
  NewApplicationsDialogData,
  NewApplicationsDialogResultType,
} from "./new-applications-dialog.types";
import { ReviewApplication, ReviewApplicationsView } from "./review-applications-view.react";

/** React port of `NewApplicationsDialogComponent` (v1). */
/**
 * Route-scoped services (route `providers` / lazy `AccessIntelligenceModule`). React dialogs open
 * through `ReactDialogBridge` under the root injector, where these don't resolve (NG0201), so the
 * opener passes the instances it resolved through the route injector (u27 precedent).
 */
export type NewApplicationsDialogServices = {
  dataService: RiskInsightsDataService;
  securityTasksService: AccessIntelligenceSecurityTasksService;
};
type NewApplicationsDialogReactData = NewApplicationsDialogData & {
  services: NewApplicationsDialogServices;
};

export function NewApplicationsDialog() {
  const { t } = useI18n();
  // Cancel closes with `false` ([bitDialogClose]="false"), the rest with the result type.
  const dialogRef = useDialogRef<NewApplicationsDialogResultType | boolean>();
  const dialogParams = useDialogData<NewApplicationsDialogReactData>();
  const { dataService, securityTasksService } = dialogParams.services;
  const dialogService = useService(DialogService);
  const logService = useService(LogService);
  const toastService = useService(ToastService);

  const [currentView, setCurrentView] = useState<DialogView>(DialogView.SelectApplications);
  const [selectedApplications, setSelectedApplications] = useState<Set<string>>(new Set());

  // Constructor: setApplicationIconMap(newApplications), once.
  const [applicationIcons] = useState(() => {
    const iconCiphers = new Map<string, CipherIcon>();
    dialogParams.newApplications.forEach((app) => {
      const iconCipher =
        app.cipherIds.length > 0 ? dataService.getCipherIcon(app.cipherIds[0]) : undefined;
      iconCiphers.set(app.applicationName, iconCipher);
    });
    return iconCiphers;
  });
  const applicationsWithIcons = useMemo(
    () =>
      dialogParams.newApplications.map((app) => {
        const iconCipher = applicationIcons.get(app.applicationName);
        return { ...app, iconCipher } as ReviewApplication;
      }),
    [dialogParams, applicationIcons],
  );

  const tasks = useObservable(securityTasksService.tasks$, []);

  const newCriticalApplications = useMemo(
    () =>
      dialogParams.newApplications.filter((newApp) =>
        selectedApplications.has(newApp.applicationName),
      ),
    [dialogParams, selectedApplications],
  );
  const newAtRiskCriticalApplications = newCriticalApplications.filter(
    (app) => app.atRiskPasswordCount > 0,
  );
  const atRiskCriticalMembersCount = getUniqueMembers(
    newCriticalApplications.flatMap((x) => x.atRiskMemberDetails),
  ).length;

  const newUnassignedAtRiskCipherIds = useMemo<CipherId[]>(() => {
    const newAtRiskCipherIds = newCriticalApplications.flatMap((app) => app.atRiskCipherIds);
    if (tasks.length === 0) {
      return newAtRiskCipherIds;
    }
    const inProgressTasks = tasks.filter((task) => task.status === SecurityTaskStatus.Pending);
    const assignedIdSet = new Set(inProgressTasks.map((task) => task.cipherId));
    return newAtRiskCipherIds.filter((id) => !assignedIdSet.has(id));
  }, [newCriticalApplications, tasks]);
  // Angular reads the computed signal live after the save resolves; a ref gives the handler the
  // latest value instead of the one captured at click time.
  const newUnassignedAtRiskCipherIdsRef = useRef(newUnassignedAtRiskCipherIds);
  newUnassignedAtRiskCipherIdsRef.current = newUnassignedAtRiskCipherIds;

  // Loading states; refs give the synchronous double-click guard the Angular signals had.
  const [markingAsCritical, setMarkingAsCritical] = useState(false);
  const markingRef = useRef(false);
  const setMarking = (value: boolean) => {
    markingRef.current = value;
    setMarkingAsCritical(value);
  };
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const setSavingBoth = (value: boolean) => {
    savingRef.current = value;
    setSaving(value);
  };

  const hasNoCriticalApplications = !dialogParams.hasExistingCriticalApplications;

  const toggleSelection = (applicationName: string) => {
    setSelectedApplications((current) => {
      const temp = new Set(current);
      if (temp.has(applicationName)) {
        temp.delete(applicationName);
      } else {
        temp.add(applicationName);
      }
      return temp;
    });
  };

  const toggleAll = () => {
    const allApplicationNames = dialogParams.newApplications.map((app) => app.applicationName);
    const allSelected = selectedApplications.size === allApplicationNames.length;
    setSelectedApplications(allSelected ? new Set() : new Set(allApplicationNames));
  };

  const handleAssigningCompleted = () => {
    // Tasks were successfully assigned - close dialog
    void dialogRef.close(NewApplicationsDialogResultType.Complete);
  };

  const handleMarkAsCritical = async () => {
    if (markingRef.current) {
      return; // Prevent double-click
    }
    setMarking(true);

    if (selectedApplications.size === 0) {
      const confirmed = await dialogService.openSimpleDialog({
        title: { key: "confirmNoSelectedCriticalApplicationsTitle" },
        content: { key: "confirmNoSelectedCriticalApplicationsDesc" },
        type: "warning",
      });
      if (!confirmed) {
        setMarking(false);
        return;
      }
    }

    const reviewedDate = new Date();
    const updatedApplications = dialogParams.newApplications.map((app) => {
      const isCritical = selectedApplications.has(app.applicationName);
      return {
        applicationName: app.applicationName,
        isCritical,
        reviewedDate,
      };
    });

    // Save the application review dates and critical markings
    try {
      const response = await firstValueFrom(
        dataService.saveApplicationReviewStatus(updatedApplications),
      );

      if (response.error) {
        logService.error(
          "[NewApplicationsDialog] Failed to save application review status",
          response.error,
        );
        toastService.showToast({
          variant: "error",
          title: t("errorSavingReviewStatus"),
          message: t("pleaseTryAgain"),
        });
        return;
      }

      toastService.showToast({
        variant: "success",
        title: t("applicationReviewSaved"),
        message: t("newApplicationsReviewed"),
      });

      // If there are no unassigned at-risk ciphers, we can complete immediately. Otherwise, navigate to the assign tasks view.
      if (newUnassignedAtRiskCipherIdsRef.current.length === 0) {
        handleAssigningCompleted();
      } else {
        setCurrentView(DialogView.AssignTasks);
      }
    } catch (error: unknown) {
      logService.error("[NewApplicationsDialog] Failed to save application review status", error);
      toastService.showToast({
        variant: "error",
        title: t("errorSavingReviewStatus"),
        message: t("pleaseTryAgain"),
      });
    } finally {
      setMarking(false);
    }
  };

  const handleSendNotifications = async () => {
    if (savingRef.current) {
      return; // Prevent double-click
    }
    setSavingBoth(true);

    try {
      await securityTasksService.requestPasswordChangeForCriticalApplications(
        dialogParams.organizationId,
        newUnassignedAtRiskCipherIds,
      );

      toastService.showToast({
        variant: "success",
        title: t("success"),
        message: t("notifiedMembers"),
      });

      // close the dialog
      handleAssigningCompleted();
    } catch (error: unknown) {
      if (error instanceof ErrorResponse && error.statusCode === 404) {
        toastService.showToast({
          message: t("mustBeOrganizationOwnerAdmin"),
          variant: "error",
          title: t("error"),
        });
        return;
      }

      logService.error("[NewApplicationsDialog] Failed to assign tasks", error);
      toastService.showToast({
        message: t("unexpectedError"),
        variant: "error",
        title: t("error"),
      });
    } finally {
      setSavingBoth(false);
    }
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
          disabled={markingAsCritical}
          loading={markingAsCritical}
          aria-label={t("markAsCritical")}
        >
          {t("markAsCritical")}
        </Button>
        <Button
          type="button"
          size="small"
          buttonType="secondary"
          onClick={(): void => void dialogRef.close(false)}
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
          onClick={(): void => void handleSendNotifications()}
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
    // `data-testid="new-applications-dialog"` (and the footer testids on <ng-container>, which
    // Angular never renders) aren't carried: React Dialog has no host element.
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

          <ReviewApplicationsView
            applications={applicationsWithIcons}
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

/** `NewApplicationsDialogComponent.open`. */
export function openNewApplicationsDialog(
  dialogService: DialogService,
  data: NewApplicationsDialogData,
  services: NewApplicationsDialogServices,
): DialogRef<boolean | undefined, NewApplicationsDialogReactData> {
  return dialogService.open<boolean | undefined, NewApplicationsDialogReactData>(
    NewApplicationsDialog,
    { data: { ...data, services } },
  );
}
