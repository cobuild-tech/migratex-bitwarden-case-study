import { render } from "@testing-library/react";
import { createRef } from "react";

import { ChartConfig, LineData } from "./line-chart-options";
import { LineChart, LineChartHandle } from "./line-chart.react";

const instances: MockChart[] = [];

class MockChart {
  options: unknown;
  data: { datasets: unknown[] };
  update = jest.fn();
  destroy = jest.fn();
  constructor(
    readonly ctx: unknown,
    config: { type: string; data: { datasets: unknown[] }; options: unknown },
  ) {
    this.options = config.options;
    this.data = config.data;
    instances.push(this);
  }
}

jest.mock("chart.js", () => ({
  ...jest.requireActual("chart.js"),
  Chart: Object.assign(
    jest.fn((ctx, config) => new MockChart(ctx, config)),
    { register: jest.fn() },
  ),
}));

const lines: LineData[] = [
  { label: "A", pointData: [{ x: new Date(2026, 0, 1), y: 3 }], color: "#000", fillColor: "#111" },
];
const config: ChartConfig = { xAxisType: "datetime", timeUnit: "day" };

describe("LineChart", () => {
  beforeEach(() => {
    instances.length = 0;
    HTMLCanvasElement.prototype.getContext = jest.fn(() => ({})) as never;
  });

  it("should create one chart from the initial lines and configuration", () => {
    render(<LineChart lines={lines} configuration={config} />);

    expect(instances).toHaveLength(1);
    expect(instances[0].data.datasets).toEqual([
      expect.objectContaining({ label: "A", data: [{ x: new Date(2026, 0, 1).getTime(), y: 3 }] }),
    ]);
    expect(instances[0].options).toEqual(
      expect.objectContaining({ responsive: true, maintainAspectRatio: false }),
    );
  });

  it("should update datasets and options in place when props change", () => {
    const { rerender } = render(<LineChart lines={lines} configuration={config} />);
    const chart = instances[0];
    chart.update.mockClear();
    const empty: LineData[] = [];

    rerender(<LineChart lines={empty} configuration={config} />);
    expect(chart.data.datasets).toEqual([]);

    rerender(<LineChart lines={empty} configuration={{ xAxisType: "default" }} />);
    expect((chart.options as { scales: { x: { type: string } } }).scales.x.type).toBe("linear");

    expect(chart.update).toHaveBeenCalledTimes(2);
    expect(instances).toHaveLength(1);
  });

  it("should expose the chart through its handle and destroy it on unmount", () => {
    const ref = createRef<LineChartHandle>();
    const { unmount } = render(<LineChart ref={ref} lines={lines} configuration={config} />);

    expect(ref.current?.chart()).toBe(instances[0]);
    unmount();
    expect(instances[0].destroy).toHaveBeenCalled();
  });

  it("should not create a chart without a 2D context", () => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null) as never;
    const ref = createRef<LineChartHandle>();
    render(<LineChart ref={ref} lines={lines} />);

    expect(instances).toHaveLength(0);
    expect(ref.current?.chart()).toBeNull();
  });
});
