import { formatLocaleCurrency, formatLocaleDate } from "./locale-format";

/**
 * Expected values were produced by `@angular/common` 21 `formatDate` / `formatCurrency` (with
 * only the bundled `en` locale data, as in the web vault). Dates are built from local parts so the
 * results do not depend on the machine's time zone.
 */
describe("formatLocaleDate", () => {
  const date = new Date(2024, 1, 9, 14, 5, 7, 89);
  const nnbsp = " ";

  it.each([
    ["short", `2/9/24, 2:05${nnbsp}PM`],
    ["medium", `Feb 9, 2024, 2:05:07${nnbsp}PM`],
    ["shortDate", "2/9/24"],
    ["mediumDate", "Feb 9, 2024"],
    ["longDate", "February 9, 2024"],
    ["fullDate", "Friday, February 9, 2024"],
    ["mediumTime", `2:05:07${nnbsp}PM`],
    ["yyyyMMdd", "20240209"],
    ["yyyyMMddHHmmss", "20240209140507"],
    ["MMMM d, y", "February 9, 2024"],
    ["MMM. d, y", "Feb. 9, 2024"],
    ["MM/dd/yyyy", "02/09/2024"],
    ["y-MM-dd'T'HH:mm:ss.SSS", "2024-02-09T14:05:07.089"],
    ["EEEEEE ccc GGGG w W", "Fr Fri Anno Domini 6 2"],
    ["'it''s' hh:mm aaaa", "it's 02:05 PM"],
  ])("formats %p like Angular", (format, expected) => {
    expect(formatLocaleDate(date, format, "en-US")).toBe(expected);
  });

  it("renders midnight as 12 AM", () => {
    expect(formatLocaleDate(new Date(2024, 0, 1, 0, 30), "h:mm a", "en")).toBe("12:30 AM");
  });

  it("parses date-only strings as local dates", () => {
    expect(formatLocaleDate("2024-03", "mediumDate", "en-US")).toBe("Mar 1, 2024");
  });

  it("uses the en data for any en-* locale", () => {
    expect(formatLocaleDate(date, "mediumDate", "en_GB")).toBe("Feb 9, 2024");
  });

  it("throws for locales Angular has no data for", () => {
    expect(() => formatLocaleDate(date, "mediumDate", "fr")).toThrow(
      'Missing locale data for the locale "fr".',
    );
  });

  it("throws for invalid dates", () => {
    expect(() => formatLocaleDate("garbage", "mediumDate", "en-US")).toThrow(
      'Unable to convert "garbage" into a date',
    );
  });
});

describe("formatLocaleCurrency", () => {
  it.each([
    [1234.5, "$", "$", undefined, "$1,234.50"],
    [-1234.567, "$", "USD", undefined, "-$1,234.57"],
    [2.675, "$", "$", undefined, "$2.68"],
    [999.995, "$", "$", undefined, "$1,000.00"],
    [33.333333, "$", "$", "1.2-2", "$33.33"],
    [1234.5, "$", "USD", "1.0-0", "$1,235"],
    [1234.5, "¥", "JPY", undefined, "¥1,235"],
    [1.5, "KD", "KWD", undefined, "KD1.500"],
    [-0.001, "$", "$", undefined, "$0.00"],
  ])("formats %p (%p, %p, %p) like Angular", (value, symbol, code, digits, expected) => {
    expect(formatLocaleCurrency(value, "en-US", symbol, code, digits)).toBe(expected);
  });

  it("throws for locales Angular has no data for", () => {
    expect(() => formatLocaleCurrency(1, "de", "$", "$")).toThrow(
      'Missing locale data for the locale "de".',
    );
  });

  it("throws for invalid digit info", () => {
    expect(() => formatLocaleCurrency(1, "en-US", "$", "$", "bad")).toThrow(
      "bad is not a valid digit info",
    );
  });
});
