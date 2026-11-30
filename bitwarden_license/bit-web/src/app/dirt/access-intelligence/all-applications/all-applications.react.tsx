import { useState } from "react";

import { RiskInsightsDataService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/risk-insights-data.service";
import { createNewSummaryData } from "@bitwarden/bit-common/dirt/reports/risk-insights/helpers/risk-insights-data-mappers";
import {
  OrganizationReportSummary,
  ReportStatus,
} from "@bitwarden/bit-common/dirt/reports/risk-insights/models/report-models";
import { Button, Search, ToastService, Typography } from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { AppTableRowScrollable } from "../shared/app-table-row-scrollable.react";
import { ReportLoading } from "../shared/report-loading.react";
import { useV1ReportTable } from "../shared/use-v1-report-table.react";
import { SummaryCards } from "../v2/shared/summary-cards.react";
import { useDebounced, useUntilDestroyed } from "../v2/shared/use-applications-report.react";

/** React port of `<dirt-all-applications>` (v1). */
export function AllApplications() {
  const { t } = useI18n();
  const toastService = useService(ToastService);
  const dataService = useService(RiskInsightsDataService);
  const untilDestroyed = useUntilDestroyed();

  const [applicationSummary, setApplicationSummary] =
    useState<OrganizationReportSummary>(createNewSummaryData());
  const dataSource = useV1ReportTable(dataService, dataService.enrichedReportData$, (report) => {
    if (report != null) {
      setApplicationSummary(report.summaryData);
    }
  });
  const reportStatus = useObservable(dataService.reportStatus$, null);
  const drawerDetails = useObservable(dataService.drawerDetails$, null);

  const [search, setSearch] = useState("");
  const [selectedUrls, setSelectedUrls] = useState(new Set<string>());
  const [markingAsCritical, setMarkingAsCritical] = useState(false);

  // valueChanges.pipe(debounceTime(200)) — no initial emission.
  useDebounced(search, (value) => (dataSource.filter = value), { skipInitial: true });

  const markAppsAsCritical = () => {
    setMarkingAsCritical(true);
    const count = selectedUrls.size;
    untilDestroyed(dataService.saveCriticalApplications(Array.from(selectedUrls)), {
      next: () => {
        toastService.showToast({
          variant: "success",
          title: "",
          message: t("criticalApplicationsMarkedSuccess", count.toString()),
        });
        setSelectedUrls(new Set<string>());
        setMarkingAsCritical(false);
      },
      error: () => {
        // Quirk kept: markingAsCritical stays true on error.
        toastService.showToast({
          variant: "error",
          title: "",
          message: t("applicationsMarkedAsCriticalFail"),
        });
      },
    });
  };

  const showAppAtRiskMembers = async (applicationName: string) => {
    await dataService.setDrawerForAppAtRiskMembers(applicationName);
  };

  const onCheckboxChange = (applicationName: string, event: Event) => {
    const isChecked = (event.target as HTMLInputElement).checked;
    setSelectedUrls((current) => {
      const nextSelected = new Set(current);
      if (isChecked) {
        nextSelected.add(applicationName);
      } else {
        nextSelected.delete(applicationName);
      }
      return nextSelected;
    });
  };

  if (reportStatus == ReportStatus.Loading) {
    return <ReportLoading />;
  }

  const openInvokerId = drawerDetails?.invokerId || "";

  return (
    <div className="tw-mt-4 tw-flex tw-flex-col">
      <Typography as="h2" variant="h2" className="tw-mb-6">
        {t("allApplications")}
      </Typography>
      <SummaryCards
        idPrefix="allAppsOrg"
        summary={applicationSummary}
        openInvokerId={drawerDetails?.invokerId}
        onViewMembers={() =>
          void dataService.setDrawerForOrgAtRiskMembers("allAppsOrgAtRiskMembers")
        }
        onViewApps={() =>
          void dataService.setDrawerForOrgAtRiskApps("allAppsOrgAtRiskApplications")
        }
      />
      <div className="tw-flex tw-mt-8 tw-mb-4 tw-gap-4">
        <Search
          placeholder={t("searchApps")}
          className="tw-grow"
          value={search}
          onChange={setSearch}
        />
        <Button
          type="button"
          buttonType="primary"
          disabled={!selectedUrls.size}
          loading={markingAsCritical}
          onClick={markAppsAsCritical}
          startIcon={selectedUrls.size ? "bwi-star-f" : "bwi-star"}
        >
          {t("markAppAsCritical")}
        </Button>
      </div>

      <AppTableRowScrollable
        dataSource={dataSource}
        showRowCheckBox={true}
        showRowMenuForCriticalApps={false}
        selectedUrls={selectedUrls}
        openApplication={openInvokerId}
        checkboxChange={onCheckboxChange}
        showAppAtRiskMembers={(name) => void showAppAtRiskMembers(name)}
      />
    </div>
  );
}
