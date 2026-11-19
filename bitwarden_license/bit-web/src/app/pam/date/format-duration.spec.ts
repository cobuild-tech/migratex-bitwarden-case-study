import {
  durationLong,
  durationShort,
  formatCompoundDuration,
  formatDuration,
} from "./format-duration";

describe("duration functions", () => {
  const narrow = (value: number, unit: "day" | "hour" | "minute" | "second") =>
    new Intl.NumberFormat("en-US", { style: "unit", unit, unitDisplay: "narrow" }).format(value);

  it("matches every durationLong pipe scenario", () => {
    expect(durationLong("en-US", 60 * 60)).toBe("1 hour");
    expect(durationLong("en-US", 24 * 60 * 60)).toBe("1 day");
    expect(durationLong("en-US", 4 * 60 * 60)).toBe("4 hours");
    expect(durationLong("en-US", 15 * 60)).toBe("15 minutes");
  });

  it("matches every durationShort pipe scenario", () => {
    expect(durationShort("en-US", 24 * 60 * 60)).toBe(narrow(1, "day"));
    expect(durationShort("en-US", 7 * 24 * 60 * 60)).toBe(narrow(7, "day"));
    expect(durationShort("en-US", 60 * 60)).toBe(narrow(1, "hour"));
    expect(durationShort("en-US", 4 * 60 * 60)).toBe(narrow(4, "hour"));
    expect(durationShort("en-US", 15 * 60)).toBe(narrow(15, "minute"));
    expect(durationShort("en-US", 45)).toBe(narrow(45, "second"));
  });
});

describe("formatDuration", () => {
  // Asserts against Intl.NumberFormat's own output, so this doesn't hardcode ICU's wording.
  const expected = (
    value: number,
    unit: "day" | "hour" | "minute" | "second",
    unitDisplay: Intl.NumberFormatOptions["unitDisplay"],
  ) => new Intl.NumberFormat("en-US", { style: "unit", unit, unitDisplay }).format(value);

  it("renders whole-day durations in days", () => {
    expect(formatDuration("en-US", 24 * 60 * 60, "narrow")).toBe(expected(1, "day", "narrow"));
    expect(formatDuration("en-US", 7 * 24 * 60 * 60, "long")).toBe(expected(7, "day", "long"));
  });

  it("renders whole-hour durations in hours", () => {
    expect(formatDuration("en-US", 60 * 60, "narrow")).toBe(expected(1, "hour", "narrow"));
    expect(formatDuration("en-US", 4 * 60 * 60, "long")).toBe(expected(4, "hour", "long"));
  });

  it("renders whole-minute durations in minutes", () => {
    expect(formatDuration("en-US", 15 * 60, "narrow")).toBe(expected(15, "minute", "narrow"));
  });

  it("falls back to seconds for sub-minute durations", () => {
    expect(formatDuration("en-US", 45, "long")).toBe(expected(45, "second", "long"));
  });

  it("keeps the locale and unit display apart in the cache", () => {
    expect(formatDuration("en-US", 60 * 60, "narrow")).not.toBe(
      formatDuration("en-US", 60 * 60, "long"),
    );
    expect(formatDuration("de-DE", 45, "long")).toBe(
      new Intl.NumberFormat("de-DE", {
        style: "unit",
        unit: "second",
        unitDisplay: "long",
      }).format(45),
    );
  });

  it("reuses one Intl.NumberFormat per locale, unit display, and unit", () => {
    const spy = jest.spyOn(Intl, "NumberFormat");
    try {
      formatDuration("fr-FR", 60 * 60, "long");
      formatDuration("fr-FR", 4 * 60 * 60, "long");

      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("formatCompoundDuration", () => {
  it("spells out each whole day, hour and minute", () => {
    expect(formatCompoundDuration("en-US", 42 * 3600 + 15 * 60, "long")).toBe(
      "1 day, 18 hours, 15 minutes",
    );
  });

  it("skips empty units", () => {
    expect(formatCompoundDuration("en-US", 3 * 86400, "long")).toBe("3 days");
    expect(formatCompoundDuration("en-US", 86400 + 60, "long")).toBe("1 day, 1 minute");
  });

  it("falls back to seconds below a minute", () => {
    expect(formatCompoundDuration("en-US", 20, "long")).toBe("20 seconds");
  });
});
