import { TimePeriod } from "../period-selector/period-selector.types";

import {
  trendChartConfiguration,
  trendWidgetFileName,
  TrendWidgetViewType,
} from "./trend-widget.config";

// Ported from the "lineChartConfiguration" cases of the deleted trend-widget.component.spec.ts.
describe("trendChartConfiguration", () => {
  const point = (timestamp: string) => ({ timestamp, atRisk: 1, total: 2 });
  const today = new Date("2026-04-30T12:00:00Z");

  beforeEach(() => jest.useFakeTimers().setSystemTime(today));
  afterEach(() => jest.useRealTimers());

  it("pads a multi-day narrow All-time range with one day on each side", () => {
    const config = trendChartConfiguration(TimePeriod.AllTime, [
      point("2026-04-29T12:00:00Z"),
      point("2026-04-30T12:00:00Z"),
    ]);
    const apr29 = new Date("2026-04-29T12:00:00Z");

    expect((config.xMin as Date).getTime()).toBe(
      new Date(apr29.getFullYear(), apr29.getMonth(), apr29.getDate() - 1).getTime(),
    );
    expect((config.xMax as Date).getTime()).toBe(
      new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime(),
    );
    expect(config.timeUnit).toBe("day");
    expect(config.autoSkip).toBe(false);
  });

  it("pads a single-day All-time dataset by ±1 day", () => {
    const config = trendChartConfiguration(TimePeriod.AllTime, [point(today.toISOString())]);

    expect((config.xMin as Date).getTime()).toBe(
      new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).getTime(),
    );
    expect((config.xMax as Date).getTime()).toBe(
      new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime(),
    );
  });

  it("uses month-aligned bounds for All-time spans of 3 to 12 months", () => {
    const config = trendChartConfiguration(TimePeriod.AllTime, [
      point("2025-11-15T12:00:00Z"),
      point("2026-04-30T12:00:00Z"),
    ]);

    expect(config.timeUnit).toBe("month");
    expect((config.xMin as Date).getTime()).toBe(new Date(2025, 10, 1).getTime());
    expect((config.xMax as Date).getTime()).toBe(new Date(2026, 4, 1).getTime());
  });

  it("uses year-aligned bounds for All-time spans over 12 months", () => {
    const config = trendChartConfiguration(TimePeriod.AllTime, [
      point("2024-03-15T12:00:00Z"),
      point("2026-04-30T12:00:00Z"),
    ]);

    expect(config.timeUnit).toBe("year");
    expect((config.xMin as Date).getTime()).toBe(new Date(2024, 0, 1).getTime());
    expect((config.xMax as Date).getTime()).toBe(new Date(2027, 0, 1).getTime());
  });

  it("uses day unit and a 30-day window for Past Month", () => {
    const config = trendChartConfiguration(TimePeriod.PastMonth, [point(today.toISOString())]);

    expect((config.xMin as Date).getTime()).toBe(
      new Date(today.getFullYear(), today.getMonth(), today.getDate() - 30).getTime(),
    );
    expect(config.timeUnit).toBe("day");
    expect(config.timeDisplayFormat).toBe("MMM d");
  });

  it.each([
    [TimePeriod.Past3Months, 3],
    [TimePeriod.Past6Months, 6],
    [TimePeriod.PastYear, 12],
  ])("uses month-aligned bounds for %s", (timespan, monthsBack) => {
    const config = trendChartConfiguration(timespan, [point(today.toISOString())]);

    expect((config.xMin as Date).getTime()).toBe(
      new Date(today.getFullYear(), today.getMonth() - monthsBack, 1).getTime(),
    );
    expect((config.xMax as Date).getTime()).toBe(
      new Date(today.getFullYear(), today.getMonth() + 1, 1).getTime(),
    );
    expect(config.timeUnit).toBe("month");
    expect(config.timeDisplayFormat).toBe("MMM yyyy");
  });

  it("falls through to the default range for All time with no data points", () => {
    const config = trendChartConfiguration(TimePeriod.AllTime, []);

    expect(config.xMin).toBeUndefined();
    expect(config.xMax).toBeInstanceOf(Date);
    expect(config.timeUnit).toBe("day");
  });

  it("builds the download file name from view and period", () => {
    expect(trendWidgetFileName(TrendWidgetViewType.Members, TimePeriod.PastYear)).toBe(
      "risk_over_time_members_12mo",
    );
  });
});
