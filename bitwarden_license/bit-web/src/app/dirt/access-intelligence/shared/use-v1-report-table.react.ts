import { useLayoutEffect, useRef, useState } from "react";
import { Observable } from "rxjs";

import { RiskInsightsEnrichedData } from "@bitwarden/bit-common/dirt/reports/risk-insights/models/report-data-service.types";
import { RiskInsightsDataService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/risk-insights-data.service";
import { TableDataSource } from "@bitwarden/react-components";

import type { ApplicationTableDataSource } from "./app-table-row-scrollable.component";

/**
 * The v1 application tables' report subscription (`enrichedReportData$` /
 * `criticalReportResults$` in each Angular `ngOnInit`): fills a React `TableDataSource` with the
 * report rows plus `iconCipher` from the first cipher, or `[]` on null / error. `onReport` gets the
 * report, or `null` for both the null and error branches. Subscribed before paint, unsubscribed on
 * unmount (`takeUntilDestroyed`).
 */
export function useV1ReportTable(
  dataService: RiskInsightsDataService,
  report$: Observable<RiskInsightsEnrichedData | null>,
  onReport: (report: RiskInsightsEnrichedData | null) => void,
) {
  const [dataSource] = useState(() => new TableDataSource<ApplicationTableDataSource>());
  const onReportRef = useRef(onReport);
  onReportRef.current = onReport;

  useLayoutEffect(() => {
    const subscription = report$.subscribe({
      next: (report) => {
        if (report != null) {
          // Map the report data to include the iconCipher for each application
          dataSource.data = report.reportData.map((app) => ({
            ...app,
            iconCipher:
              app.cipherIds.length > 0 ? dataService.getCipherIcon(app.cipherIds[0]) : undefined,
          }));
        } else {
          dataSource.data = [];
        }
        onReportRef.current(report);
      },
      error: () => {
        dataSource.data = [];
        onReportRef.current(null);
      },
    });
    return () => subscription.unsubscribe();
  }, [dataService, report$, dataSource]);

  return dataSource;
}
