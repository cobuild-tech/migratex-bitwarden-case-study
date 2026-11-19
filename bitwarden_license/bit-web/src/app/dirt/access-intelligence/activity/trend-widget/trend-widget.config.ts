import { ChartConfig } from "../../../shared/line-chart-options";
import { TimePeriod } from "../period-selector/period-selector.types";

// Framework-free trend-widget logic shared by the Angular and React (u28) widgets.

export const TrendWidgetViewType = Object.freeze({
  Applications: "applications",
  Passwords: "passwords",
  Members: "members",
} as const);
export type TrendWidgetViewType = (typeof TrendWidgetViewType)[keyof typeof TrendWidgetViewType];

export interface TrendWidgetData {
  timeframe: TimePeriod;
  dataView: TrendWidgetViewType;
  dataPoints: Array<{
    timestamp: string;
    atRisk: number;
    total: number;
  }>;
}

/** i18n keys for the selected view: toggle / y-axis label, at-risk series, total series. */
export const TrendWidgetLabelKeys = Object.freeze({
  [TrendWidgetViewType.Applications]: {
    view: "applications",
    atRisk: "criticalAppsAtRisk",
    all: "allCriticalApps",
  },
  [TrendWidgetViewType.Passwords]: {
    view: "passwords",
    atRisk: "passwordsAtRisk",
    all: "allPasswords",
  },
  [TrendWidgetViewType.Members]: { view: "members", atRisk: "membersAtRisk", all: "allMembers" },
} as const);

/** Base file name for PNG / CSV downloads. */
export function trendWidgetFileName(view: TrendWidgetViewType, timespan: TimePeriod): string {
  return `risk_over_time_${view}_${timespan}`;
}

/** Chart configuration for the selected period: fixed windows, or adaptive bounds for All time. */
export function trendChartConfiguration(
  timespan: TimePeriod,
  dataPoints: TrendWidgetData["dataPoints"],
): ChartConfig {
  if (timespan === TimePeriod.AllTime && dataPoints.length > 0) {
    const range = getAllTimeRange(dataPoints);
    return { xAxisType: "datetime", autoSkip: false, ...range };
  }

  const tickConfig = getTimeUnitAndFormat(timespan);
  return {
    xAxisType: "datetime",
    xMin: getXMinForTimespan(timespan),
    xMax: getXMaxForTimespan(timespan),
    ...tickConfig,
  };
}

function getAllTimeRange(dataPoints: TrendWidgetData["dataPoints"]): {
  xMin: Date;
  xMax: Date;
  timeUnit: "day" | "month" | "year";
  timeDisplayFormat: string;
  timeStepSize?: number;
} {
  // Linear scan rather than `Math.min(...arr)` / `Math.max(...arr)`: argument
  // spread has an engine-specific hard cap (~120k in V8) and the server no
  // longer caps the number of data points returned for "All time".
  let oldestMs = Number.POSITIVE_INFINITY;
  let newestMs = Number.NEGATIVE_INFINITY;
  for (const point of dataPoints) {
    const ms = new Date(point.timestamp).getTime();
    if (ms < oldestMs) {
      oldestMs = ms;
    }
    if (ms > newestMs) {
      newestMs = ms;
    }
  }
  const oldest = new Date(oldestMs);
  const newest = new Date(newestMs);
  // Calendar-boundary count (not elapsed time): a Jan 31 → Apr 1 span counts as 3
  // because it crosses 3 month boundaries. Matches the adaptive-label design rule
  // (label day / month / year based on which calendar units the data spans).
  const monthsSpan =
    (newest.getFullYear() - oldest.getFullYear()) * 12 + (newest.getMonth() - oldest.getMonth());

  if (monthsSpan < 3) {
    const xMin = new Date(oldest.getFullYear(), oldest.getMonth(), oldest.getDate() - 1);
    const xMax = new Date(newest.getFullYear(), newest.getMonth(), newest.getDate() + 1);
    const spanDays = Math.ceil((xMax.getTime() - xMin.getTime()) / 86_400_000);
    return {
      xMin,
      xMax,
      timeUnit: "day",
      timeDisplayFormat: "MMM d yyyy",
      timeStepSize: Math.max(1, Math.ceil(spanDays / 6)),
    };
  }
  if (monthsSpan < 12) {
    return {
      xMin: new Date(oldest.getFullYear(), oldest.getMonth(), 1),
      xMax: new Date(newest.getFullYear(), newest.getMonth() + 1, 1),
      timeUnit: "month",
      timeDisplayFormat: "MMM yyyy",
    };
  }
  return {
    xMin: new Date(oldest.getFullYear(), 0, 1),
    xMax: new Date(newest.getFullYear() + 1, 0, 1),
    timeUnit: "year",
    timeDisplayFormat: "yyyy",
  };
}

function getXMaxForTimespan(timespan: TimePeriod): Date | undefined {
  const now = new Date();
  switch (timespan) {
    case TimePeriod.PastMonth:
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    case TimePeriod.Past3Months:
    case TimePeriod.Past6Months:
    case TimePeriod.PastYear:
      return new Date(now.getFullYear(), now.getMonth() + 1, 1);
    case TimePeriod.AllTime:
      // Empty-data fallback only; AllTime with data uses getAllTimeRange.
      return now;
  }
}

function getXMinForTimespan(timespan: TimePeriod): Date | undefined {
  const now = new Date();
  switch (timespan) {
    case TimePeriod.PastMonth:
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
    case TimePeriod.Past3Months:
      return new Date(now.getFullYear(), now.getMonth() - 3, 1);
    case TimePeriod.Past6Months:
      return new Date(now.getFullYear(), now.getMonth() - 6, 1);
    case TimePeriod.PastYear:
      return new Date(now.getFullYear(), now.getMonth() - 12, 1);
    case TimePeriod.AllTime:
      return undefined;
  }
}

function getTimeUnitAndFormat(timespan: TimePeriod): {
  timeUnit: "day" | "month" | "year";
  timeDisplayFormat: string;
  timeStepSize?: number;
  autoSkip?: boolean;
} {
  switch (timespan) {
    case TimePeriod.PastMonth:
      return { timeUnit: "day", timeDisplayFormat: "MMM d", timeStepSize: 6 };
    // Past 3 / 6 Months: render every month boundary (4 / 7 ticks). PastYear
    // would crowd at 13 boundaries so it thins via timeStepSize: 2 below.
    case TimePeriod.Past3Months:
    case TimePeriod.Past6Months:
      return { timeUnit: "month", timeDisplayFormat: "MMM yyyy", autoSkip: false };
    case TimePeriod.PastYear:
      return {
        timeUnit: "month",
        timeDisplayFormat: "MMM yyyy",
        timeStepSize: 2,
        autoSkip: false,
      };
    case TimePeriod.AllTime:
      // Empty-data fallback only; AllTime with data uses getAllTimeRange.
      return { timeUnit: "day", timeDisplayFormat: "MMM d yyyy" };
  }
}
