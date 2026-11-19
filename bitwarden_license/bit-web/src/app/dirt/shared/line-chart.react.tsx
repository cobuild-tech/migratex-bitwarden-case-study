import { Chart } from "chart.js";
import { Ref, useEffect, useImperativeHandle, useRef } from "react";

import {
  buildLineChartOptions,
  ChartConfig,
  LineData,
  mapLinesToDatasets,
} from "./line-chart-options";

export type LineChartHandle = {
  /** The live Chart.js instance, or null before mount / when the canvas has no 2D context. */
  chart: () => Chart | null;
};

const DEFAULT_CONFIGURATION: ChartConfig = { xAxisType: "default" };

/**
 * React port of `<line-chart>`. Creates the chart once on mount, then swaps options / datasets
 * and calls `update()` when `configuration` / `lines` change, as the Angular effects do.
 */
export function LineChart({
  lines = [],
  configuration = DEFAULT_CONFIGURATION,
  ref,
}: {
  lines?: LineData[];
  configuration?: ChartConfig;
  ref?: Ref<LineChartHandle>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const latest = useRef({ lines, configuration });
  latest.current = { lines, configuration };

  useImperativeHandle(ref, () => ({ chart: () => chartRef.current }), []);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) {
      return;
    }
    const chart = new Chart(ctx, {
      type: "line",
      data: { datasets: mapLinesToDatasets(latest.current.lines) },
      options: buildLineChartOptions(latest.current.configuration),
    });
    chartRef.current = chart;
    return () => {
      chart.destroy();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) {
      return;
    }
    chart.options = buildLineChartOptions(configuration);
    chart.update();
  }, [configuration]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) {
      return;
    }
    chart.data.datasets = mapLinesToDatasets(lines);
    chart.update();
  }, [lines]);

  return (
    <div className="tw-size-full">
      <canvas ref={canvasRef}></canvas>
    </div>
  );
}
