import { useMemo, useState, useSyncExternalStore } from "react";
import { finalize, take } from "rxjs";

import { DrawerType } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/drawer-state.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Button,
  ChipFilter,
  ChipFilterOption,
  IconButton,
  Search,
  ToastService,
  Tooltip,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";
import { ExportHelper } from "@bitwarden/vault-export-core";
import { exportToCSV } from "@bitwarden/web-vault/app/dirt/reports/report-utils";

import { ReportLoading } from "../../shared/report-loading.react";
import { AccessSecurityTasksService } from "../services/abstractions/access-security-tasks.service";
import { ApplicationsTableV2 } from "../shared/applications-table-v2/applications-table-v2.react";
import { toggleSelectAll, toggleSelected } from "../shared/selection.react";
import {
  toApplicationRows,
  useApplicationsReport,
  useDebounced,
  useDrawerState,
  useUntilDestroyed,
} from "../shared/use-applications-report.react";

import { ApplicationFilterOption } from "../../shared/application-filter-option";

/** React port of `<dirt-applications-tab>`. */
export function ApplicationsTab({ organizationId }: { organizationId: OrganizationId }) {
  const { t } = useI18n();
  const toastService = useService(ToastService);
  const fileDownloadService = useService(FileDownloadService);
  const logService = useService(LogService);
  const securityTasksService = useService(AccessSecurityTasksService);
  const { service, dataSource, report, loading } = useApplicationsReport(toApplicationRows);
  const { drawerStateService, drawerState } = useDrawerState();
  const untilDestroyed = useUntilDestroyed();
  useSyncExternalStore(dataSource.subscribe, dataSource.getSnapshot, dataSource.getSnapshot);

  const [search, setSearch] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<ApplicationFilterOption | null>(
    ApplicationFilterOption.All,
  );
  const [selectedUrls, setSelectedUrls] = useState(new Set<string>());
  const [updatingCriticalApps, setUpdatingCriticalApps] = useState(false);
  const [emptyTableExplanation, setEmptyTableExplanation] = useState("");
  const unassignedCipherIds = useObservable(securityTasksService.unassignedCriticalCipherIds$, []);

  const searchAndFilter = useMemo(() => ({ search, selectedFilter }), [search, selectedFilter]);
  useDebounced(searchAndFilter, ({ search: searchText, selectedFilter: filter }) => {
    let filterFunction: (app: { isMarkedAsCritical: boolean }) => boolean = () => true;
    if (filter === ApplicationFilterOption.Critical) {
      filterFunction = (app) => app.isMarkedAsCritical;
    } else if (filter === ApplicationFilterOption.NonCritical) {
      filterFunction = (app) => !app.isMarkedAsCritical;
    }
    dataSource.filter = (app) =>
      filterFunction(app) && app.applicationName.toLowerCase().includes(searchText.toLowerCase());

    // Filter selectedUrls down to only applications showing with active filters
    setSelectedUrls((current) => {
      const filteredUrls = new Set<string>();
      dataSource.filteredData?.forEach((row) => {
        if (current.has(row.applicationName)) {
          filteredUrls.add(row.applicationName);
        }
      });
      return filteredUrls;
    });

    setEmptyTableExplanation(
      dataSource?.filteredData?.length === 0 ? t("noApplicationsMatchTheseFilters") : "",
    );
  });

  const criticalApplicationsCount = report?.getCriticalApplications().length ?? 0;
  const totalApplicationsCount = report?.reports.length ?? 0;
  const filterOptions: ChipFilterOption<ApplicationFilterOption>[] = [
    { label: t("critical", criticalApplicationsCount), value: ApplicationFilterOption.Critical },
    {
      label: t("notCritical", totalApplicationsCount - criticalApplicationsCount),
      value: ApplicationFilterOption.NonCritical,
    },
  ];

  const allSelectedAppsAreCritical =
    !!dataSource.filteredData &&
    selectedUrls.size > 0 &&
    dataSource.filteredData
      .filter((row) => selectedUrls.has(row.applicationName))
      .every((row) => row.isMarkedAsCritical);

  const enableRequestPasswordChange = unassignedCipherIds.length > 0;
  const openInvokerId = drawerState?.invokerId || "";

  const showUnexpectedError = () =>
    toastService.showToast({ message: t("unexpectedError"), variant: "error", title: t("error") });

  const markAppsAsCritical = () => {
    setUpdatingCriticalApps(true);
    const count = selectedUrls.size;
    untilDestroyed(
      service
        .markApplicationsAsCritical$(Array.from(selectedUrls))
        .pipe(finalize(() => setUpdatingCriticalApps(false))),
      {
        next: () => {
          toastService.showToast({
            variant: "success",
            title: "",
            message: t("numCriticalApplicationsMarkedSuccess", count),
          });
          setSelectedUrls(new Set<string>());
        },
        error: () => {
          toastService.showToast({
            variant: "error",
            title: "",
            message: t("applicationsMarkedAsCriticalFail"),
          });
        },
      },
    );
  };

  const unmarkAppsAsCritical = () => {
    setUpdatingCriticalApps(true);
    const appsToUnmark = selectedUrls;
    untilDestroyed(
      service
        .unmarkApplicationsAsCritical$(Array.from(appsToUnmark))
        .pipe(finalize(() => setUpdatingCriticalApps(false))),
      {
        next: () => {
          toastService.showToast({
            message: t("numApplicationsUnmarkedCriticalSuccess", appsToUnmark.size),
            variant: "success",
          });
          setSelectedUrls(new Set<string>());
        },
        error: showUnexpectedError,
      },
    );
  };

  const requestPasswordChange = () => {
    if (!organizationId) {
      showUnexpectedError();
      return;
    }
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
        error: showUnexpectedError,
      },
    );
  };

  const downloadApplicationsCSV = () => {
    try {
      const data = dataSource.filteredData;
      if (!data || data.length === 0) {
        return;
      }
      const exportData = data.map((app) => ({
        applicationName: app.applicationName,
        atRiskPasswordCount: app.atRiskPasswordCount,
        passwordCount: app.passwordCount,
        atRiskMemberCount: app.atRiskMemberCount,
        memberCount: app.memberCount,
        isMarkedAsCritical: app.isMarkedAsCritical ? t("yes") : t("no"),
      }));
      fileDownloadService.download({
        fileName: ExportHelper.getFileName("applications"),
        blobData: exportToCSV(exportData, {
          applicationName: t("application"),
          atRiskPasswordCount: t("atRiskPasswords"),
          passwordCount: t("totalPasswords"),
          atRiskMemberCount: t("atRiskMembers"),
          memberCount: t("totalMembers"),
          isMarkedAsCritical: t("criticalBadge"),
        }),
        blobOptions: { type: "text/plain" },
      });
    } catch (error) {
      logService.error("Failed to download applications CSV", error);
    }
  };

  if (loading) {
    return <ReportLoading />;
  }

  const assignTasksButton = (
    <Button
      buttonType="secondary"
      type="button"
      startIcon="bwi-envelope"
      className="tw-w-full sm:tw-w-auto"
      disabled={!enableRequestPasswordChange}
      onClick={requestPasswordChange}
      data-testid="assign-tasks-button"
    >
      {t("assignTasks")}
    </Button>
  );

  return (
    <div className="tw-mt-4 tw-flex tw-flex-col">
      <div className="tw-flex tw-flex-col tw-gap-4 tw-mb-4 md:tw-flex-row md:tw-flex-wrap md:tw-items-center md:tw-justify-between">
        {/* Left section: Search + Filter */}
        <div className="tw-flex tw-flex-col tw-gap-4 tw-w-full md:tw-flex-row md:tw-w-auto">
          <Search
            placeholder={t("searchApps")}
            className="tw-w-full md:tw-min-w-64 lg:tw-min-w-96"
            value={search}
            onChange={setSearch}
          />
          <ChipFilter<ApplicationFilterOption>
            placeholderText={t("filter")}
            placeholderIcon="bwi-sliders"
            options={filterOptions}
            value={selectedFilter}
            onChange={setSelectedFilter}
            fullWidth={false}
            className="tw-min-w-48"
          />
        </div>

        {/* Right section: Action buttons */}
        <div className="tw-flex tw-flex-col tw-gap-3 tw-w-full sm:tw-flex-row sm:tw-gap-4 md:tw-w-auto">
          {selectedUrls.size > 0 &&
            (allSelectedAppsAreCritical ? (
              <Button
                type="button"
                buttonType="primary"
                className="tw-w-full sm:tw-w-auto"
                loading={updatingCriticalApps}
                onClick={unmarkAppsAsCritical}
                data-testid="unmark-critical-button"
              >
                {t("markAppCountAsNotCritical", selectedUrls.size)}
              </Button>
            ) : (
              <Button
                type="button"
                buttonType="primary"
                className="tw-w-full sm:tw-w-auto"
                loading={updatingCriticalApps}
                onClick={markAppsAsCritical}
                data-testid="mark-critical-button"
              >
                {t("markAppCountAsCritical", selectedUrls.size)}
              </Button>
            ))}

          {/* One Tooltip always, so the button keeps its identity (Angular toggles [bitTooltip]). */}
          <Tooltip
            content={t("allTasksAssigned")}
            suppressed={enableRequestPasswordChange}
            addTooltipToDescribedby={!enableRequestPasswordChange}
          >
            {assignTasksButton}
          </Tooltip>

          <IconButton
            type="button"
            icon="bwi-download"
            buttonType="subtleGhost"
            label={t("downloadCSV")}
            disabled={!dataSource.filteredData.length}
            onClick={downloadApplicationsCSV}
          />
        </div>
      </div>

      {/* The Angular host element carried tw-mb-10. */}
      <div className="tw-mb-10">
        <ApplicationsTableV2
          dataSource={dataSource}
          selectedUrls={selectedUrls}
          openApplication={openInvokerId}
          showCriticalBadge
          onCheckboxChange={(change) => setSelectedUrls((s) => toggleSelected(s, change))}
          onShowAppAtRiskMembers={(name) =>
            drawerStateService.toggleDrawer(DrawerType.AppAtRiskMembers, name)
          }
          onSelectAllChange={(checked) =>
            setSelectedUrls((s) => toggleSelectAll(s, dataSource.filteredData, checked))
          }
        />
      </div>

      {emptyTableExplanation && (
        <div className="tw-flex tw-mt-10 tw-justify-center">
          <Typography as="span" variant="body2">
            {emptyTableExplanation}
          </Typography>
        </div>
      )}
    </div>
  );
}
