import * as papa from "papaparse";
import { useMemo, useRef, useState } from "react";
import { combineLatest, map, Observable } from "rxjs";

import { SYSTEM_THEME_OBSERVABLE } from "@bitwarden/angular/services/injection-tokens";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { ThemeType } from "@bitwarden/common/platform/enums";
import { ThemeStateService } from "@bitwarden/common/platform/theming/theme-state.service";
import {
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuTrigger,
  Toggle,
  ToggleGroup,
  ToastService,
} from "@bitwarden/react-components";
import { ServiceToken, useI18n, useObservable, useService } from "@bitwarden/react-core";
import { ExportHelper } from "@bitwarden/vault-export-core";

import { ChartExportService } from "../../../shared/chart-export.service";
import { LineData } from "../../../shared/line-chart-options";
import { LineChart, LineChartHandle } from "../../../shared/line-chart.react";
import { PeriodSelector } from "../period-selector/period-selector.react";
import { DEFAULT_TIME_PERIOD, TimePeriod } from "../period-selector/period-selector.types";

import {
  trendChartConfiguration,
  TrendWidgetData,
  trendWidgetFileName,
  TrendWidgetLabelKeys,
  TrendWidgetViewType,
} from "./trend-widget.config";

const SystemTheme = SYSTEM_THEME_OBSERVABLE as unknown as ServiceToken<Observable<ThemeType>>;

function getCssVariable(variable: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
}

/** React port of `<trend-widget>`: risk-over-time chart with view / period pickers and export. */
export function TrendWidget({
  data,
  loading = false,
  error = null,
  onViewChanged,
  onTimespanChanged,
}: {
  data: TrendWidgetData;
  loading?: boolean;
  error?: string | null;
  onViewChanged?: (view: TrendWidgetViewType) => void;
  onTimespanChanged?: (timespan: TimePeriod) => void;
}) {
  const { t } = useI18n();
  const themes = useService(ThemeStateService);
  const systemTheme$ = useService(SystemTheme);
  const fileDownloads = useService(FileDownloadService);
  const chartExport = useService(ChartExportService);
  const toasts = useService(ToastService);
  const lineChart = useRef<LineChartHandle>(null);

  const [selectedView, setSelectedView] = useState<TrendWidgetViewType>(
    TrendWidgetViewType.Applications,
  );
  const [selectedTimespan, setSelectedTimespan] = useState<TimePeriod>(DEFAULT_TIME_PERIOD);

  const isDark$ = useMemo(
    () =>
      combineLatest([themes.selectedTheme$, systemTheme$]).pipe(
        map(([theme, system]) => (theme === ThemeType.System ? system : theme) === ThemeType.Dark),
      ),
    [themes, systemTheme$],
  );
  const isDarkMode = useObservable(isDark$, false);

  const labels = TrendWidgetLabelKeys[selectedView];
  const dataPoints = data.dataPoints;

  const lineChartData = useMemo<LineData[]>(() => {
    const brandColor = getCssVariable(isDarkMode ? "--color-brand-400" : "--color-brand-700");
    const grayColor = getCssVariable(isDarkMode ? "--color-gray-600" : "--color-gray-200");
    return [
      {
        label: t(labels.atRisk),
        pointData: dataPoints.map((point) => ({ x: new Date(point.timestamp), y: point.atRisk })),
        color: brandColor,
        fillColor: isDarkMode ? "rgba(107, 174, 250, 0.2)" : "rgba(23, 93, 220, 0.15)",
      },
      {
        label: t(labels.all),
        pointData: dataPoints.map((point) => ({ x: new Date(point.timestamp), y: point.total })),
        color: grayColor,
        fillColor: isDarkMode ? "rgba(74, 85, 101, 0.3)" : "rgba(229, 231, 235, 0.2)",
      },
    ];
  }, [dataPoints, isDarkMode, labels, t]);

  const lineChartConfiguration = useMemo(
    () => trendChartConfiguration(selectedTimespan, dataPoints),
    [selectedTimespan, dataPoints],
  );

  const handleDownloadError = () =>
    toasts.showToast({ message: t("downloadFailed"), variant: "error", title: t("error") });

  const downloadAsPNG = () => {
    const chart = lineChart.current?.chart();
    if (!chart) {
      return;
    }
    try {
      chartExport.downloadAsPNG(
        "line",
        chart,
        ExportHelper.getFileName(trendWidgetFileName(selectedView, selectedTimespan), "png"),
        { title: t("riskOverTime"), xAxisLabel: t("date"), yAxisLabel: t(labels.view) },
      );
    } catch {
      handleDownloadError();
    }
  };

  const downloadAsCSV = () => {
    const csvData = dataPoints.map((point) => ({
      [t("date")]: new Date(point.timestamp).toLocaleString(),
      [t(labels.atRisk)]: point.atRisk,
      [t(labels.all)]: point.total,
    }));
    const csv = papa.unparse(csvData);
    const fileName = ExportHelper.getFileName(
      trendWidgetFileName(selectedView, selectedTimespan),
      "csv",
    );
    try {
      fileDownloads.download({ fileName, blobData: csv, blobOptions: { type: "text/csv" } });
    } catch {
      handleDownloadError();
    }
  };

  const onViewChange = (view: TrendWidgetViewType) => {
    setSelectedView(view);
    onViewChanged?.(view);
  };

  const onTimespanChange = (timespan: TimePeriod) => {
    setSelectedTimespan(timespan);
    onTimespanChanged?.(timespan);
  };

  return (
    <div
      className="tw-flex tw-flex-col tw-gap-4 tw-border tw-rounded-xl tw-border-solid tw-border-secondary-100 tw-p-6"
      data-testid="trend-widget-card"
    >
      <div className="tw-flex tw-justify-between tw-items-center">
        <h2>{t("riskOverTime")}</h2>
        <div>
          <MenuTrigger
            menu={
              <Menu>
                <MenuItem type="button" onClick={downloadAsPNG}>
                  PNG
                </MenuItem>
                <MenuItem type="button" onClick={downloadAsCSV}>
                  CSV
                </MenuItem>
              </Menu>
            }
          >
            <IconButton icon="bwi-download" label={t("downloadChart")} />
          </MenuTrigger>
        </div>
      </div>
      <div className="tw-flex tw-justify-between tw-items-center tw-flex-wrap tw-gap-4">
        <div className="tw-min-w-0 tw-overflow-x-auto">
          <ToggleGroup
            selected={selectedView}
            onSelectedChange={onViewChange}
            label={t("filterRiskOverTime")}
          >
            <Toggle value={TrendWidgetViewType.Applications}>{t("applications")}</Toggle>
            <Toggle value={TrendWidgetViewType.Passwords}>{t("passwords")}</Toggle>
            <Toggle value={TrendWidgetViewType.Members}>{t("members")}</Toggle>
          </ToggleGroup>
        </div>
        <PeriodSelector onSelectedPeriodChange={onTimespanChange} />
      </div>
      <div className="tw-relative tw-h-96">
        {loading ? (
          <div className="tw-flex tw-items-center tw-justify-center tw-h-full">
            <Icon name="bwi-spinner" className="bwi-spin bwi-3x tw-text-muted" aria-hidden="true" />
          </div>
        ) : error ? (
          <div className="tw-flex tw-items-center tw-justify-center tw-h-full tw-text-danger">
            <div className="tw-text-center">
              <Icon className="bwi-3x" name="bwi-error" aria-hidden="true" />
              <p className="tw-mt-4">{error}</p>
            </div>
          </div>
        ) : (
          <LineChart ref={lineChart} lines={lineChartData} configuration={lineChartConfiguration} />
        )}
      </div>
    </div>
  );
}
