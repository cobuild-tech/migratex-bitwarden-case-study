import { useState } from "react";
import { finalize } from "rxjs";

import { DrawerType } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/drawer-state.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { Button, Search, ToastService, Typography } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { ReportLoading } from "../../shared/report-loading.react";
import { ApplicationsTableV2 } from "../shared/applications-table-v2/applications-table-v2.react";
import { SummaryCards } from "../shared/summary-cards.react";
import {
  toApplicationRows,
  useApplicationsReport,
  useDebounced,
  useDrawerState,
  useUntilDestroyed,
} from "../shared/use-applications-report.react";
import { toggleSelectAll, toggleSelected } from "../shared/selection.react";

/** React port of `<dirt-all-applications-tab>`. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function AllApplicationsTab(_props: { organizationId: OrganizationId }) {
  const { t } = useI18n();
  const toastService = useService(ToastService);
  const { service, dataSource, report, loading } = useApplicationsReport(toApplicationRows);
  const { drawerStateService, drawerState } = useDrawerState();
  const untilDestroyed = useUntilDestroyed();
  const [search, setSearch] = useState("");
  const [selectedUrls, setSelectedUrls] = useState(new Set<string>());
  const [markingAsCritical, setMarkingAsCritical] = useState(false);

  useDebounced(search, (value) => (dataSource.filter = value), { skipInitial: true });

  const summary = report?.summary ?? null;
  const openInvokerId = drawerState?.invokerId || "";

  const markAppsAsCritical = () => {
    setMarkingAsCritical(true);
    const count = selectedUrls.size;
    untilDestroyed(
      service
        .markApplicationsAsCritical$(Array.from(selectedUrls))
        .pipe(finalize(() => setMarkingAsCritical(false))),
      {
        next: () => {
          toastService.showToast({
            variant: "success",
            title: "",
            message: t("criticalApplicationsMarkedSuccess", count.toString()),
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

  if (loading) {
    return <ReportLoading />;
  }

  return (
    <div className="tw-mt-4 tw-flex tw-flex-col">
      <Typography as="h2" variant="h2" className="tw-mb-6">
        {t("allApplications")}
      </Typography>
      <SummaryCards
        idPrefix="allAppsOrg"
        summary={summary}
        openInvokerId={openInvokerId}
        onViewMembers={() =>
          drawerStateService.toggleDrawer(DrawerType.OrgAtRiskMembers, "allAppsOrgAtRiskMembers")
        }
        onViewApps={() =>
          drawerStateService.toggleDrawer(DrawerType.OrgAtRiskApps, "allAppsOrgAtRiskApplications")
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
          startIcon={selectedUrls.size ? "bwi-star-f" : "bwi-star"}
          disabled={!selectedUrls.size}
          loading={markingAsCritical}
          onClick={markAppsAsCritical}
        >
          {t("markAppAsCritical")}
        </Button>
      </div>

      <ApplicationsTableV2
        dataSource={dataSource}
        selectedUrls={selectedUrls}
        openApplication={openInvokerId}
        onCheckboxChange={(change) => setSelectedUrls((s) => toggleSelected(s, change))}
        onShowAppAtRiskMembers={(name) =>
          drawerStateService.toggleDrawer(DrawerType.AppAtRiskMembers, name)
        }
        onSelectAllChange={(checked) =>
          setSelectedUrls((s) => toggleSelectAll(s, dataSource.filteredData, checked))
        }
      />
    </div>
  );
}
