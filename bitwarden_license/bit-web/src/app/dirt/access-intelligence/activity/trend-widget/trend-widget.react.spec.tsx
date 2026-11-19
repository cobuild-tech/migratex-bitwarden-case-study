import { fireEvent, screen } from "@testing-library/react";
import { BehaviorSubject } from "rxjs";

import { SYSTEM_THEME_OBSERVABLE } from "@bitwarden/angular/services/injection-tokens";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { ThemeType } from "@bitwarden/common/platform/enums";
import { ThemeStateService } from "@bitwarden/common/platform/theming/theme-state.service";
import { ToastService } from "@bitwarden/react-components";
import { ExportHelper } from "@bitwarden/vault-export-core";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ChartExportService } from "../../../shared/chart-export.service";
import { LineData } from "../../../shared/line-chart-options";
import { TimePeriod } from "../period-selector/period-selector.types";

import { TrendWidgetData, TrendWidgetViewType } from "./trend-widget.config";
import { TrendWidget } from "./trend-widget.react";

const fakeChart = { id: "chart" };
const chartProps: { lines?: LineData[] }[] = [];

jest.mock("../../../shared/line-chart.react", () => {
  const { useImperativeHandle } = jest.requireActual("react");
  return {
    LineChart: (props: { lines?: LineData[]; ref?: unknown }) => {
      chartProps.push(props);
      useImperativeHandle(props.ref, () => ({ chart: () => fakeChart }));
      return <div data-testid="line-chart" />;
    },
  };
});

function mockComputedStyle() {
  jest.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        display: "block",
        visibility: "visible",
        getPropertyValue: () => "",
      }) as unknown as CSSStyleDeclaration,
  );
}

const data: TrendWidgetData = {
  timeframe: TimePeriod.PastMonth,
  dataView: TrendWidgetViewType.Applications,
  dataPoints: [
    { timestamp: "2026-04-01T00:00:00Z", atRisk: 5, total: 10 },
    { timestamp: "2026-04-15T00:00:00Z", atRisk: 7, total: 12 },
  ],
};

function setup(props: Partial<Parameters<typeof TrendWidget>[0]> = {}) {
  chartProps.length = 0;
  mockComputedStyle();
  const download = jest.fn();
  const downloadAsPNG = jest.fn();
  const showToast = jest.fn();
  const onViewChanged = jest.fn();
  const onTimespanChanged = jest.fn();
  renderWithServices(
    <TrendWidget
      data={data}
      onViewChanged={onViewChanged}
      onTimespanChanged={onTimespanChanged}
      {...props}
    />,
    [
      [ThemeStateService, { selectedTheme$: new BehaviorSubject(ThemeType.Light) }],
      [SYSTEM_THEME_OBSERVABLE, new BehaviorSubject(ThemeType.Light)],
      [FileDownloadService, { download }],
      [ChartExportService, { downloadAsPNG }],
      [ToastService, { showToast }],
    ],
  );
  return { download, downloadAsPNG, showToast, onViewChanged, onTimespanChanged };
}

function openDownloadMenu() {
  fireEvent.click(screen.getByRole("button", { name: "downloadChart" }));
}

describe("TrendWidget", () => {
  afterEach(() => jest.restoreAllMocks());

  it("should render the title and the chart with the applications series", () => {
    setup();

    expect(screen.getByRole("heading").textContent).toBe("riskOverTime");
    expect(screen.queryByTestId("line-chart")).not.toBeNull();
    const lines = chartProps[chartProps.length - 1].lines!;
    expect(lines.map((l) => l.label)).toEqual(["criticalAppsAtRisk", "allCriticalApps"]);
    expect(lines[0].pointData.map((p) => p.y)).toEqual([5, 7]);
    expect(lines[1].pointData.map((p) => p.y)).toEqual([10, 12]);
  });

  it("should show the spinner instead of the chart while loading", () => {
    setup({ loading: true });

    expect(screen.queryByTestId("line-chart")).toBeNull();
    expect(document.querySelector('bit-icon[name="bwi-spinner"], .bwi-spinner')).not.toBeNull();
  });

  it("should show the error message instead of the chart", () => {
    setup({ error: "Boom" });

    expect(screen.queryByTestId("line-chart")).toBeNull();
    expect(screen.getByText("Boom")).not.toBeNull();
  });

  it("should switch the series and emit when another view is chosen", () => {
    const { onViewChanged } = setup();

    fireEvent.click(screen.getByText("members"));

    expect(onViewChanged).toHaveBeenCalledWith(TrendWidgetViewType.Members);
    const lines = chartProps[chartProps.length - 1].lines!;
    expect(lines.map((l) => l.label)).toEqual(["membersAtRisk", "allMembers"]);
  });

  it("should emit the period from the period selector", () => {
    const { onTimespanChanged } = setup();

    fireEvent.click(screen.getByRole("button", { name: "timePeriod" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "pastYear" }));

    expect(onTimespanChanged).toHaveBeenCalledWith(TimePeriod.PastYear);
  });

  it("should download a CSV with translated headers and the data points", () => {
    jest.spyOn(ExportHelper, "getFileName").mockReturnValue("test-file.csv");
    const { download } = setup();

    openDownloadMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "CSV" }));

    expect(ExportHelper.getFileName).toHaveBeenCalledWith(
      "risk_over_time_applications_month",
      "csv",
    );
    expect(download).toHaveBeenCalledWith({
      fileName: "test-file.csv",
      blobData: expect.any(String),
      blobOptions: { type: "text/csv" },
    });
    const csv = download.mock.calls[0][0].blobData as string;
    expect(csv.split(/\r?\n/)[0]).toBe("date,criticalAppsAtRisk,allCriticalApps");
    expect(csv).toContain(",5,10");
    expect(csv).toContain(",7,12");
  });

  it("should export the chart as PNG with labels", () => {
    jest.spyOn(ExportHelper, "getFileName").mockReturnValue("test-chart.png");
    const { downloadAsPNG } = setup();

    openDownloadMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "PNG" }));

    expect(downloadAsPNG).toHaveBeenCalledWith("line", fakeChart, "test-chart.png", {
      title: "riskOverTime",
      xAxisLabel: "date",
      yAxisLabel: "applications",
    });
  });

  it("should show an error toast when a download fails", () => {
    const { download, showToast } = setup();
    download.mockImplementation(() => {
      throw new Error("nope");
    });

    openDownloadMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "CSV" }));

    expect(showToast).toHaveBeenCalledWith({
      message: "downloadFailed",
      variant: "error",
      title: "error",
    });
  });
});
