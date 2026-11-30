import { useMemo, useState, useSyncExternalStore } from "react";

import { RiskInsightsDataService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/risk-insights-data.service";
import { createNewSummaryData } from "@bitwarden/bit-common/dirt/reports/risk-insights/helpers/risk-insights-data-mappers";
import {
  OrganizationReportSummary,
  ReportStatus,
} from "@bitwarden/bit-common/dirt/reports/risk-insights/models/report-models";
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
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";
import { ExportHelper } from "@bitwarden/vault-export-core";
import { exportToCSV } from "@bitwarden/web-vault/app/dirt/reports/report-utils";

import type { ApplicationTableDataSource } from "../shared/app-table-row-scrollable.component";
import { AppTableRowScrollableM11 } from "../shared/app-table-row-scrollable-m11.react";
import { ReportLoading } from "../shared/report-loading.react";
import { AccessIntelligenceSecurityTasksService } from "../shared/security-tasks.service";
import { useV1ReportTable } from "../shared/use-v1-report-table.react";
import { toggleSelectAll, toggleSelected } from "../v2/shared/selection.react";
import { useDebounced, useUntilDestroyed } from "../v2/shared/use-applications-report.react";

import { ApplicationFilterOption } from "../shared/application-filter-option";

/** React port of `<dirt-applications>` (v1). */
export function Applications() {
  const { t } = useI18n();
  const toastService = useService(ToastService);
  const fileDownloadService = useService(FileDownloadService);
  const logService = useService(LogService);
  const dataService = useService(RiskInsightsDataService);
  const securityTasksService = useService(AccessIntelligenceSecurityTasksService);
  const untilDestroyed = useUntilDestroyed();
  const params = useParams();
  const organizationId = (params.organizationId || undefined) as OrganizationId | undefined;

  // Set like Angular's `applicationSummary` signal; the template never renders it.
  const [, setApplicationSummary] = useState<OrganizationReportSummary>(createNewSummaryData());
  const [criticalApplicationsCount, setCriticalApplicationsCount] = useState(0);
  const [totalApplicationsCount, setTotalApplicationsCount] = useState(0);
  const dataSource = useV1ReportTable(dataService, dataService.enrichedReportData$, (report) => {
    if (report != null) {
      setApplicationSummary(report.summaryData);
      setTotalApplicationsCount(report.reportData.length);
      setCriticalApplicationsCount(
        report.reportData.filter((app) => app.isMarkedAsCritical).length,
      );
    }
  });
  useSyncExternalStore(dataSource.subscribe, dataSource.getSnapshot, dataSource.getSnapshot);

  const reportStatus = useObservable(dataService.reportStatus$, null);
  const drawerDetails = useObservable(dataService.drawerDetails$, null);
  const unassignedCipherIds = useObservable(securityTasksService.unassignedCriticalCipherIds$, []);

  const [search, setSearch] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<ApplicationFilterOption | null>(
    ApplicationFilterOption.All,
  );
  const [selectedUrls, setSelectedUrls] = useState(new Set<string>());
  const [updatingCriticalApps, setUpdatingCriticalApps] = useState(false);

  // combineLatest([valueChanges.pipe(startWith("")), selectedFilter$]).pipe(debounceTime(200))
  const searchAndFilter = useMemo(() => ({ search, selectedFilter }), [search, selectedFilter]);
  useDebounced(searchAndFilter, ({ search: searchText, selectedFilter: filter }) => {
    let filterFunction: (app: ApplicationTableDataSource) => boolean = () => true;
    if (filter === ApplicationFilterOption.Critical) {
      filterFunction = (app) => app.isMarkedAsCritical;
    } else if (filter === ApplicationFilterOption.NonCritical) {
      filterFunction = (app) => !app.isMarkedAsCritical;
    }
    dataSource.filter = (app) =>
      filterFunction(app) && app.applicationName.toLowerCase().includes(searchText.toLowerCase());
  });

  const filteredData = dataSource.filteredData;
  const visibleSelectedApps = new Set<string>();
  if (filteredData && selectedUrls.size > 0) {
    filteredData.forEach((row) => {
      if (selectedUrls.has(row.applicationName)) {
        visibleSelectedApps.add(row.applicationName);
      }
    });
  }
  const allSelectedAppsAreCritical =
    !!filteredData &&
    visibleSelectedApps.size > 0 &&
    filteredData
      .filter((row) => visibleSelectedApps.has(row.applicationName))
      .every((row) => row.isMarkedAsCritical);
  const enableRequestPasswordChange = unassignedCipherIds.length > 0;

  const filterOptions: ChipFilterOption<ApplicationFilterOption>[] = [
    { label: t("critical", criticalApplicationsCount), value: ApplicationFilterOption.Critical },
    {
      label: t("notCritical", totalApplicationsCount - criticalApplicationsCount),
      value: ApplicationFilterOption.NonCritical,
    },
  ];

  const markAppsAsCritical = () => {
    setUpdatingCriticalApps(true);
    const visibleSelected = visibleSelectedApps;
    const count = visibleSelected.size;
    untilDestroyed(dataService.saveCriticalApplications(Array.from(visibleSelected)), {
      next: (response) => {
        setUpdatingCriticalApps(false);
        if (response.error) {
          toastService.showToast({
            variant: "error",
            title: "",
            message: t("applicationsMarkedAsCriticalFail"),
          });
          return;
        }
        toastService.showToast({
          variant: "success",
          title: "",
          message: t("numCriticalApplicationsMarkedSuccess", count),
        });
        setSelectedUrls(new Set<string>());
        setCriticalApplicationsCount(
          response?.data?.summaryData?.totalCriticalApplicationCount ?? 0,
        );
      },
      error: () => {
        setUpdatingCriticalApps(false);
        toastService.showToast({
          variant: "error",
          title: "",
          message: t("applicationsMarkedAsCriticalFail"),
        });
      },
    });
  };

  const unmarkAppsAsCritical = () => {
    setUpdatingCriticalApps(true);
    const appsToUnmark = visibleSelectedApps;
    untilDestroyed(dataService.removeCriticalApplications(appsToUnmark), {
      next: (response) => {
        setUpdatingCriticalApps(false);
        if (response.error) {
          toastService.showToast({
            variant: "error",
            title: "",
            message: t("applicationsUnmarkedAsCriticalFail"),
          });
          return;
        }
        toastService.showToast({
          message: t("numApplicationsUnmarkedCriticalSuccess", appsToUnmark.size),
          variant: "success",
        });
        setSelectedUrls(new Set<string>());
        setCriticalApplicationsCount(
          response?.data?.summaryData?.totalCriticalApplicationCount ?? 0,
        );
      },
      error: () => {
        setUpdatingCriticalApps(false);
        toastService.showToast({
          variant: "error",
          title: "",
          message: t("applicationsUnmarkedAsCriticalFail"),
        });
      },
    });
  };

  const requestPasswordChange = async () => {
    const orgId = organizationId;
    if (!orgId) {
      toastService.showToast({
        message: t("unexpectedError"),
        variant: "error",
        title: t("error"),
      });
      return;
    }
    try {
      await securityTasksService.requestPasswordChangeForCriticalApplications(
        orgId,
        unassignedCipherIds,
      );
      toastService.showToast({
        message: t("notifiedMembers"),
        variant: "success",
        title: t("success"),
      });
    } catch {
      toastService.showToast({
        message: t("unexpectedError"),
        variant: "error",
        title: t("error"),
      });
    }
  };

  const showAppAtRiskMembers = async (applicationName: string) => {
    await dataService.setDrawerForAppAtRiskMembers(applicationName);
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

  if (reportStatus == ReportStatus.Loading) {
    return <ReportLoading />;
  }

  return (
    <div className="tw-mt-4 tw-flex tw-flex-col">
      <div className="tw-flex tw-mb-4 tw-gap-4 tw-items-center">
        <Search
          placeholder={t("searchApps")}
          className="tw-min-w-96 tw-w-1/2"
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

        <div className="tw-ml-auto tw-gap-4 tw-flex">
          {visibleSelectedApps.size > 0 &&
            (allSelectedAppsAreCritical ? (
              <Button
                type="button"
                buttonType="primary"
                className="tw-ml-auto"
                loading={updatingCriticalApps}
                onClick={unmarkAppsAsCritical}
                data-testid="unmark-critical-button"
              >
                {t("markAppCountAsNotCritical", visibleSelectedApps.size)}
              </Button>
            ) : (
              <Button
                type="button"
                buttonType="primary"
                className="tw-ml-auto"
                loading={updatingCriticalApps}
                onClick={markAppsAsCritical}
                data-testid="mark-critical-button"
              >
                {t("markAppCountAsCritical", visibleSelectedApps.size)}
              </Button>
            ))}

          {/* One Tooltip always, so the button keeps its identity (Angular toggles [bitTooltip]). */}
          <Tooltip
            content={t("allTasksAssigned")}
            suppressed={enableRequestPasswordChange}
            addTooltipToDescribedby={!enableRequestPasswordChange}
          >
            <Button
              buttonType="secondary"
              type="button"
              startIcon="bwi-envelope"
              disabled={!enableRequestPasswordChange}
              onClick={(): void => void requestPasswordChange()}
              data-testid="assign-tasks-button"
            >
              {t("assignTasks")}
            </Button>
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
        <AppTableRowScrollableM11
          dataSource={dataSource}
          selectedUrls={selectedUrls}
          openApplication={drawerDetails?.invokerId || ""}
          showAppAtRiskMembers={(name) => void showAppAtRiskMembers(name)}
          onCheckboxChange={(change) => setSelectedUrls((s) => toggleSelected(s, change))}
          onSelectAllChange={(checked) =>
            setSelectedUrls((s) => toggleSelectAll(s, dataSource.filteredData, checked))
          }
        />
      </div>

      {dataSource.filteredData?.length === 0 && (
        <div className="tw-flex tw-mt-10 tw-justify-center">
          <Typography as="span" variant="body2">
            {t("noApplicationsMatchTheseFilters")}
          </Typography>
        </div>
      )}
    </div>
  );
}
