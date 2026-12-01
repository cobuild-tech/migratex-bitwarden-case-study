/**
 * Framework-free port of `@angular/common`'s `formatDate` and `formatCurrency` (Angular 21).
 *
 * The web vault never calls `registerLocaleData`, so Angular only ever formats with its bundled
 * `en` CLDR data: `en-*` locales fall back to `en` and every other locale throws
 * `Missing locale data for the locale "<id>"`. This module embeds that same `en` data and keeps
 * that behavior, so React output (including U+202F before AM/PM) matches the Angular pipes exactly
 * and callers' existing `en-US` fallbacks still apply. Use it where React mirrors `DatePipe` /
 * `CurrencyPipe`; the `Intl`-based helpers in `./formatting` are the locale-aware alternative.
 */

/** Angular `TranslationWidth`. */
const Width = Object.freeze({
  Narrow: 0,
  Abbreviated: 1,
  Wide: 2,
  Short: 3,
} as const);
type Width = (typeof Width)[keyof typeof Width];

/** Angular `FormStyle`. `en` has no standalone names, so both forms read the format names. */
const Form = Object.freeze({
  Format: 0,
  Standalone: 1,
} as const);
type Form = (typeof Form)[keyof typeof Form];

const NNBSP = " ";

/** Angular's bundled `localeEn` (`@angular/core`), reduced to the fields the formatters read. */
const EN = {
  dayPeriods: [
    ["a", "p"],
    ["AM", "PM"],
    ["AM", "PM"],
  ],
  days: [
    ["S", "M", "T", "W", "T", "F", "S"],
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"],
  ],
  months: [
    ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"],
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ],
  ],
  eras: [
    ["B", "A"],
    ["BC", "AD"],
    ["Before Christ", "Anno Domini"],
  ],
  /** Short, medium, long, full. */
  dateFormats: ["M/d/yy", "MMM d, y", "MMMM d, y", "EEEE, MMMM d, y"],
  timeFormats: [`h:mm${NNBSP}a`, `h:mm:ss${NNBSP}a`, `h:mm:ss${NNBSP}a z`, `h:mm:ss${NNBSP}a zzzz`],
  dateTimeFormat: "{1}, {0}",
  minusSign: "-",
  group: ",",
  decimal: ".",
  exponential: "E",
  infinity: "∞",
  currencyFormat: "¤#,##0.00",
};

/** `CURRENCIES_EN` entries that set a digit count; every other code uses 2. */
const CURRENCY_DIGITS: Record<string, number> = {
  ...Object.fromEntries(
    "ADP AFN ALL BIF BYR CLP DJF ESP GNF IQD IRR ISK ITL JPY KMF KPW KRW LAK LBP LUF MGA MGF MMK MRO PYG RSD RWF SLL SOS STD SYP TMM TRL UGX UYI VND VUV XAF XOF XPF YER ZMK ZWD"
      .split(" ")
      .map((code) => [code, 0]),
  ),
  ...Object.fromEntries("BHD JOD KWD LYD OMR TND".split(" ").map((code) => [code, 3])),
  ...Object.fromEntries(["CLF", "UYW"].map((code) => [code, 4])),
};

export type LocaleDateInput = string | number | Date;

/** Angular `findLocaleData` with only the bundled `en` data registered. */
function assertLocale(locale: string): void {
  const normalized = locale.toLowerCase().replace(/_/g, "-");
  if (normalized.split("-")[0] !== "en") {
    throw new Error(`Missing locale data for the locale "${locale}".`);
  }
}

const NAMED_FORMATS: Record<string, string> = {
  shortDate: EN.dateFormats[0],
  mediumDate: EN.dateFormats[1],
  longDate: EN.dateFormats[2],
  fullDate: EN.dateFormats[3],
  shortTime: EN.timeFormats[0],
  mediumTime: EN.timeFormats[1],
  longTime: EN.timeFormats[2],
  fullTime: EN.timeFormats[3],
};
(["short", "medium", "long", "full"] as const).forEach((width) => {
  NAMED_FORMATS[width] = EN.dateTimeFormat
    .replace("{0}", NAMED_FORMATS[`${width}Time`])
    .replace("{1}", NAMED_FORMATS[`${width}Date`]);
});

const DATE_FORMATS_SPLIT =
  /((?:[^BEGHLMOSWYZabcdhmswyz']+)|(?:'(?:[^']|'')*')|(?:G{1,5}|y{1,4}|Y{1,4}|M{1,5}|L{1,5}|w{1,2}|W{1}|d{1,2}|E{1,6}|c{1,6}|a{1,5}|b{1,5}|B{1,5}|h{1,2}|H{1,2}|m{1,2}|s{1,2}|S{1,3}|z{1,4}|Z{1,5}|O{1,4}))([\s\S]*)/;
const ISO8601_DATE_REGEX =
  /^(\d{4,})-?(\d\d)-?(\d\d)(?:T(\d\d)(?::?(\d\d)(?::?(\d\d)(?:\.(\d+))?)?)?(Z|([+-])(\d\d):?(\d\d))?)?$/;
const MAX_DATE_FORMAT_LENGTH = 256;

type DateFormatter = (date: Date, offset: number) => string;

/**
 * Angular `formatDate(value, format, locale, timezone)`: named formats (`short`, `mediumDate`, …)
 * and CLDR patterns (`MMM d, y`, `yyyyMMddHHmmss`, quoted literals). Throws like Angular for a
 * non-`en` locale, an invalid date or a format longer than 256 characters.
 */
export function formatLocaleDate(
  value: LocaleDateInput,
  format: string,
  locale: string,
  timezone?: string,
): string {
  let date = toDate(value);
  if (format.length > MAX_DATE_FORMAT_LENGTH) {
    throw new Error(
      `Date format is too long. Exceeded maximum length of ${MAX_DATE_FORMAT_LENGTH} characters.`,
    );
  }
  assertLocale(locale);
  let rest = NAMED_FORMATS[format] || format;
  let parts: string[] = [];
  while (rest) {
    const match = DATE_FORMATS_SPLIT.exec(rest);
    if (match) {
      parts = parts.concat(match.slice(1));
      const part = parts.pop();
      if (!part) {
        break;
      }
      rest = part;
    } else {
      parts.push(rest);
      break;
    }
  }
  assertValidDateFormat(parts);

  let offset = date.getTimezoneOffset();
  if (timezone) {
    offset = timezoneToOffset(timezone, offset);
    date = convertTimezoneToLocal(date, timezone);
  }

  return parts
    .map((part) => {
      const formatter = getDateFormatter(part);
      if (formatter) {
        return formatter(date, offset);
      }
      return part === "''" ? "'" : part.replace(/(^'|'$)/g, "").replace(/''/g, "'");
    })
    .join("");
}

function assertValidDateFormat(parts: string[]): void {
  if (parts.some((part) => /^Y+$/.test(part)) && !parts.some((part) => /^w+$/.test(part))) {
    const message = `Suspicious use of week-based year "Y" in date pattern "${parts.join("")}". Did you mean to use calendar year "y" instead?`;
    if (parts.length === 1) {
      // eslint-disable-next-line no-console -- same dev warning Angular prints
      console.error(message);
    } else {
      throw new Error(message);
    }
  }
}

function createDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setFullYear(year, month, day);
  date.setHours(0, 0, 0);
  return date;
}

function padNumber(num: number, digits: number, trim = false, negWrap = false): string {
  let neg = "";
  if (num < 0 || (negWrap && num <= 0)) {
    if (negWrap) {
      num = -num + 1;
    } else {
      num = -num;
      neg = EN.minusSign;
    }
  }
  let text = String(num);
  while (text.length < digits) {
    text = "0" + text;
  }
  if (trim) {
    text = text.slice(text.length - digits);
  }
  return neg + text;
}

const Part = Object.freeze({
  FullYear: 0,
  Month: 1,
  Date: 2,
  Hours: 3,
  Minutes: 4,
  Seconds: 5,
  FractionalSeconds: 6,
  Day: 7,
} as const);
type Part = (typeof Part)[keyof typeof Part];

function getDatePart(part: Part, date: Date): number {
  switch (part) {
    case Part.FullYear:
      return date.getFullYear();
    case Part.Month:
      return date.getMonth();
    case Part.Date:
      return date.getDate();
    case Part.Hours:
      return date.getHours();
    case Part.Minutes:
      return date.getMinutes();
    case Part.Seconds:
      return date.getSeconds();
    case Part.FractionalSeconds:
      return date.getMilliseconds();
    case Part.Day:
      return date.getDay();
  }
}

function dateGetter(name: Part, size: number, offset = 0, trim = false, negWrap = false) {
  return (date: Date): string => {
    let part = getDatePart(name, date);
    if (offset > 0 || part > -offset) {
      part += offset;
    }
    if (name === Part.Hours) {
      if (part === 0 && offset === -12) {
        part = 12;
      }
    } else if (name === Part.FractionalSeconds) {
      return padNumber(part, 3).substring(0, size);
    }
    return padNumber(part, size, trim, negWrap);
  };
}

const Translation = Object.freeze({
  DayPeriods: 0,
  Days: 1,
  Months: 2,
  Eras: 3,
} as const);
type Translation = (typeof Translation)[keyof typeof Translation];

/** `en` names; `en` has no standalone or short-width day-period/month data, so fall back like Angular. */
function lastDefined<T>(data: (T | undefined)[], index: number): T {
  for (let i = index; i > -1; i--) {
    const value = data[i];
    if (value !== undefined) {
      return value;
    }
  }
  throw new Error("Locale data API: locale data undefined");
}

function dateStrGetter(name: Translation, width: Width, _form: Form = Form.Format, extended = false) {
  return (date: Date): string => {
    switch (name) {
      case Translation.Months:
        return lastDefined(EN.months, width)[date.getMonth()];
      case Translation.Days:
        return lastDefined(EN.days, width)[date.getDay()];
      case Translation.DayPeriods:
        if (extended) {
          // Angular `checkFullData`: `en` ships without the extra day-period data.
          throw new Error(
            `Missing extra locale data for the locale "en". Use "registerLocaleData" to load new data. See the "I18n guide" on angular.io to know more.`,
          );
        }
        return lastDefined(EN.dayPeriods, width)[date.getHours() < 12 ? 0 : 1];
      case Translation.Eras:
        return lastDefined(EN.eras, width)[date.getFullYear() <= 0 ? 0 : 1];
    }
  };
}

const ZoneWidth = Object.freeze({
  Short: 0,
  ShortGMT: 1,
  Long: 2,
  Extended: 3,
} as const);
type ZoneWidth = (typeof ZoneWidth)[keyof typeof ZoneWidth];

function timeZoneGetter(width: ZoneWidth): DateFormatter {
  return (_date, offset) => {
    const zone = -1 * offset;
    const hours = zone > 0 ? Math.floor(zone / 60) : Math.ceil(zone / 60);
    const sign = zone >= 0 ? "+" : "";
    const minutes = padNumber(Math.abs(zone % 60), 2);
    switch (width) {
      case ZoneWidth.Short:
        return sign + padNumber(hours, 2) + minutes;
      case ZoneWidth.ShortGMT:
        return "GMT" + sign + padNumber(hours, 1);
      case ZoneWidth.Long:
        return "GMT" + sign + padNumber(hours, 2) + ":" + minutes;
      case ZoneWidth.Extended:
        return offset === 0 ? "Z" : sign + padNumber(hours, 2) + ":" + minutes;
    }
  };
}

const THURSDAY = 4;

function getFirstThursdayOfYear(year: number): Date {
  const firstDayOfYear = createDate(year, 0, 1).getDay();
  return createDate(
    year,
    0,
    1 + (firstDayOfYear <= THURSDAY ? THURSDAY : THURSDAY + 7) - firstDayOfYear,
  );
}

function getThursdayThisIsoWeek(date: Date): Date {
  const day = date.getDay();
  const deltaToThursday = day === 0 ? -3 : THURSDAY - day;
  return createDate(date.getFullYear(), date.getMonth(), date.getDate() + deltaToThursday);
}

function weekGetter(size: number, monthBased = false) {
  return (date: Date): string => {
    let result: number;
    if (monthBased) {
      const daysBeforeFirst = new Date(date.getFullYear(), date.getMonth(), 1).getDay() - 1;
      result = 1 + Math.floor((date.getDate() + daysBeforeFirst) / 7);
    } else {
      const thisThursday = getThursdayThisIsoWeek(date);
      const firstThursday = getFirstThursdayOfYear(thisThursday.getFullYear());
      result = 1 + Math.round((thisThursday.getTime() - firstThursday.getTime()) / 6.048e8);
    }
    return padNumber(result, size);
  };
}

function weekNumberingYearGetter(size: number, trim = false) {
  return (date: Date): string => padNumber(getThursdayThisIsoWeek(date).getFullYear(), size, trim);
}

const DATE_FORMATTERS: Record<string, DateFormatter> = {
  G: dateStrGetter(Translation.Eras, Width.Abbreviated),
  GG: dateStrGetter(Translation.Eras, Width.Abbreviated),
  GGG: dateStrGetter(Translation.Eras, Width.Abbreviated),
  GGGG: dateStrGetter(Translation.Eras, Width.Wide),
  GGGGG: dateStrGetter(Translation.Eras, Width.Narrow),
  y: dateGetter(Part.FullYear, 1, 0, false, true),
  yy: dateGetter(Part.FullYear, 2, 0, true, true),
  yyy: dateGetter(Part.FullYear, 3, 0, false, true),
  yyyy: dateGetter(Part.FullYear, 4, 0, false, true),
  Y: weekNumberingYearGetter(1),
  YY: weekNumberingYearGetter(2, true),
  YYY: weekNumberingYearGetter(3),
  YYYY: weekNumberingYearGetter(4),
  M: dateGetter(Part.Month, 1, 1),
  L: dateGetter(Part.Month, 1, 1),
  MM: dateGetter(Part.Month, 2, 1),
  LL: dateGetter(Part.Month, 2, 1),
  MMM: dateStrGetter(Translation.Months, Width.Abbreviated),
  MMMM: dateStrGetter(Translation.Months, Width.Wide),
  MMMMM: dateStrGetter(Translation.Months, Width.Narrow),
  LLL: dateStrGetter(Translation.Months, Width.Abbreviated, Form.Standalone),
  LLLL: dateStrGetter(Translation.Months, Width.Wide, Form.Standalone),
  LLLLL: dateStrGetter(Translation.Months, Width.Narrow, Form.Standalone),
  w: weekGetter(1),
  ww: weekGetter(2),
  W: weekGetter(1, true),
  d: dateGetter(Part.Date, 1),
  dd: dateGetter(Part.Date, 2),
  c: dateGetter(Part.Day, 1),
  cc: dateGetter(Part.Day, 1),
  ccc: dateStrGetter(Translation.Days, Width.Abbreviated, Form.Standalone),
  cccc: dateStrGetter(Translation.Days, Width.Wide, Form.Standalone),
  ccccc: dateStrGetter(Translation.Days, Width.Narrow, Form.Standalone),
  cccccc: dateStrGetter(Translation.Days, Width.Short, Form.Standalone),
  E: dateStrGetter(Translation.Days, Width.Abbreviated),
  EE: dateStrGetter(Translation.Days, Width.Abbreviated),
  EEE: dateStrGetter(Translation.Days, Width.Abbreviated),
  EEEE: dateStrGetter(Translation.Days, Width.Wide),
  EEEEE: dateStrGetter(Translation.Days, Width.Narrow),
  EEEEEE: dateStrGetter(Translation.Days, Width.Short),
  a: dateStrGetter(Translation.DayPeriods, Width.Abbreviated),
  aa: dateStrGetter(Translation.DayPeriods, Width.Abbreviated),
  aaa: dateStrGetter(Translation.DayPeriods, Width.Abbreviated),
  aaaa: dateStrGetter(Translation.DayPeriods, Width.Wide),
  aaaaa: dateStrGetter(Translation.DayPeriods, Width.Narrow),
  b: dateStrGetter(Translation.DayPeriods, Width.Abbreviated, Form.Standalone, true),
  bb: dateStrGetter(Translation.DayPeriods, Width.Abbreviated, Form.Standalone, true),
  bbb: dateStrGetter(Translation.DayPeriods, Width.Abbreviated, Form.Standalone, true),
  bbbb: dateStrGetter(Translation.DayPeriods, Width.Wide, Form.Standalone, true),
  bbbbb: dateStrGetter(Translation.DayPeriods, Width.Narrow, Form.Standalone, true),
  B: dateStrGetter(Translation.DayPeriods, Width.Abbreviated, Form.Format, true),
  BB: dateStrGetter(Translation.DayPeriods, Width.Abbreviated, Form.Format, true),
  BBB: dateStrGetter(Translation.DayPeriods, Width.Abbreviated, Form.Format, true),
  BBBB: dateStrGetter(Translation.DayPeriods, Width.Wide, Form.Format, true),
  BBBBB: dateStrGetter(Translation.DayPeriods, Width.Narrow, Form.Format, true),
  h: dateGetter(Part.Hours, 1, -12),
  hh: dateGetter(Part.Hours, 2, -12),
  H: dateGetter(Part.Hours, 1),
  HH: dateGetter(Part.Hours, 2),
  m: dateGetter(Part.Minutes, 1),
  mm: dateGetter(Part.Minutes, 2),
  s: dateGetter(Part.Seconds, 1),
  ss: dateGetter(Part.Seconds, 2),
  S: dateGetter(Part.FractionalSeconds, 1),
  SS: dateGetter(Part.FractionalSeconds, 2),
  SSS: dateGetter(Part.FractionalSeconds, 3),
  Z: timeZoneGetter(ZoneWidth.Short),
  ZZ: timeZoneGetter(ZoneWidth.Short),
  ZZZ: timeZoneGetter(ZoneWidth.Short),
  ZZZZZ: timeZoneGetter(ZoneWidth.Extended),
  O: timeZoneGetter(ZoneWidth.ShortGMT),
  OO: timeZoneGetter(ZoneWidth.ShortGMT),
  OOO: timeZoneGetter(ZoneWidth.ShortGMT),
  z: timeZoneGetter(ZoneWidth.ShortGMT),
  zz: timeZoneGetter(ZoneWidth.ShortGMT),
  zzz: timeZoneGetter(ZoneWidth.ShortGMT),
  OOOO: timeZoneGetter(ZoneWidth.Long),
  ZZZZ: timeZoneGetter(ZoneWidth.Long),
  zzzz: timeZoneGetter(ZoneWidth.Long),
};

function getDateFormatter(part: string): DateFormatter | null {
  return Object.prototype.hasOwnProperty.call(DATE_FORMATTERS, part)
    ? DATE_FORMATTERS[part]
    : null;
}

function timezoneToOffset(timezone: string, fallback: number): number {
  const offset = Date.parse("Jan 01, 1970 00:00:00 " + timezone.replace(/:/g, "")) / 60000;
  return isNaN(offset) ? fallback : offset;
}

function convertTimezoneToLocal(date: Date, timezone: string): Date {
  const dateOffset = date.getTimezoneOffset();
  const result = new Date(date.getTime());
  result.setMinutes(result.getMinutes() - (timezoneToOffset(timezone, dateOffset) - dateOffset));
  return result;
}

function isDate(value: unknown): value is Date {
  return value instanceof Date && !isNaN(value.valueOf());
}

function toDate(value: LocaleDateInput): Date {
  if (isDate(value)) {
    return value;
  }
  if (typeof value === "number" && !isNaN(value)) {
    return new Date(value);
  }
  if (typeof value === "string") {
    value = value.trim();
    if (/^(\d{4}(-\d{1,2}(-\d{1,2})?)?)$/.test(value)) {
      const [y, m = 1, d = 1] = value.split("-").map((part) => +part);
      return createDate(y, m - 1, d);
    }
    const parsed = parseFloat(value);
    if (!isNaN(Number(value) - parsed)) {
      return new Date(parsed);
    }
    const match = value.match(ISO8601_DATE_REGEX);
    if (match) {
      return isoStringToDate(match);
    }
  }
  const date = new Date(value);
  if (!isDate(date)) {
    throw new Error(`Unable to convert "${String(value)}" into a date`);
  }
  return date;
}

function isoStringToDate(match: RegExpMatchArray): Date {
  const date = new Date(0);
  let tzHour = 0;
  let tzMin = 0;
  const utc = !!match[8];
  if (match[9]) {
    tzHour = Number(match[9] + match[10]);
    tzMin = Number(match[9] + match[11]);
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  if (utc) {
    date.setUTCFullYear(year, month, day);
  } else {
    date.setFullYear(year, month, day);
  }
  const h = Number(match[4] || 0) - tzHour;
  const m = Number(match[5] || 0) - tzMin;
  const s = Number(match[6] || 0);
  const ms = Math.floor(parseFloat("0." + (match[7] || 0)) * 1000);
  if (utc) {
    date.setUTCHours(h, m, s, ms);
  } else {
    date.setHours(h, m, s, ms);
  }
  return date;
}

const NUMBER_FORMAT_REGEXP = /^(\d+)?\.((\d+)(-(\d+))?)?$/;
const MAX_DIGITS = 22;

interface NumberPattern {
  minInt: number;
  minFrac: number;
  maxFrac: number;
  posPre: string;
  posSuf: string;
  negPre: string;
  negSuf: string;
  gSize: number;
  lgSize: number;
}

interface ParsedNumber {
  digits: number[];
  exponent: number;
  integerLen: number;
}

/**
 * Angular `formatCurrency(value, locale, currency, currencyCode, digitsInfo)`: the `en` pattern
 * `¤#,##0.00`, with `currency` as the symbol, the code's CLDR digit count (2 unless listed) and
 * an optional `digitsInfo` (`"1.2-2"`). Throws like Angular for a non-`en` locale or a bad
 * `digitsInfo`.
 */
export function formatLocaleCurrency(
  value: number,
  locale: string,
  currency: string,
  currencyCode?: string,
  digitsInfo?: string,
): string {
  assertLocale(locale);
  const pattern = parseNumberFormat(EN.currencyFormat);
  pattern.minFrac =
    currencyCode != null && currencyCode in CURRENCY_DIGITS ? CURRENCY_DIGITS[currencyCode] : 2;
  pattern.maxFrac = pattern.minFrac;
  return formatNumber(value, pattern, digitsInfo)
    .replace("¤", currency)
    .replace("¤", "")
    .trim();
}

function parseNumberFormat(format: string): NumberPattern {
  const p: NumberPattern = {
    minInt: 1,
    minFrac: 0,
    maxFrac: 0,
    posPre: "",
    posSuf: "",
    negPre: "",
    negSuf: "",
    gSize: 0,
    lgSize: 0,
  };
  const positive = format.split(";")[0];
  const [integer, fraction = ""] =
    positive.indexOf(".") !== -1
      ? positive.split(".")
      : [
          positive.substring(0, positive.lastIndexOf("0") + 1),
          positive.substring(positive.lastIndexOf("0") + 1),
        ];
  p.posPre = integer.substring(0, integer.indexOf("#"));
  for (let i = 0; i < fraction.length; i++) {
    const ch = fraction.charAt(i);
    if (ch === "0") {
      p.minFrac = p.maxFrac = i + 1;
    } else if (ch === "#") {
      p.maxFrac = i + 1;
    } else {
      p.posSuf += ch;
    }
  }
  const groups = integer.split(",");
  p.gSize = groups[1] ? groups[1].length : 0;
  p.lgSize = groups[2] || groups[1] ? (groups[2] || groups[1]).length : 0;
  // `en` currency has no negative sub-pattern.
  p.negPre = EN.minusSign + p.posPre;
  p.negSuf = p.posSuf;
  return p;
}

function parseIntStrict(text: string): number {
  const result = parseInt(text);
  if (isNaN(result)) {
    throw new Error("Invalid integer literal when parsing " + text);
  }
  return result;
}

/** Angular `formatNumberToLocaleString` with the `en` currency group/decimal symbols. */
function formatNumber(value: number, pattern: NumberPattern, digitsInfo?: string): string {
  let text: string;
  let isZero = false;
  if (!isFinite(value)) {
    text = EN.infinity;
  } else {
    const parsed = parseNumber(value);
    let minInt = pattern.minInt;
    let minFraction = pattern.minFrac;
    let maxFraction = pattern.maxFrac;
    if (digitsInfo) {
      const parts = digitsInfo.match(NUMBER_FORMAT_REGEXP);
      if (parts === null) {
        throw new Error(`${digitsInfo} is not a valid digit info`);
      }
      if (parts[1] != null) {
        minInt = parseIntStrict(parts[1]);
      }
      if (parts[3] != null) {
        minFraction = parseIntStrict(parts[3]);
      }
      if (parts[5] != null) {
        maxFraction = parseIntStrict(parts[5]);
      } else if (parts[3] != null && minFraction > maxFraction) {
        maxFraction = minFraction;
      }
      const maxAllowed = 100;
      if (minInt > maxAllowed || minFraction > maxAllowed || maxFraction > maxAllowed) {
        throw new Error(
          `${digitsInfo} is not a valid digit info. Exceeded maximum limits of ${maxAllowed} digits.`,
        );
      }
    }
    roundNumber(parsed, minFraction, maxFraction);
    let digits = parsed.digits;
    let integerLen = parsed.integerLen;
    let decimals: number[];
    isZero = digits.every((d) => !d);
    for (; integerLen < minInt; integerLen++) {
      digits.unshift(0);
    }
    for (; integerLen < 0; integerLen++) {
      digits.unshift(0);
    }
    if (integerLen > 0) {
      decimals = digits.splice(integerLen, digits.length);
    } else {
      decimals = digits;
      digits = [0];
    }
    const groups: string[] = [];
    if (digits.length >= pattern.lgSize) {
      groups.unshift(digits.splice(-pattern.lgSize, digits.length).join(""));
    }
    while (digits.length > pattern.gSize) {
      groups.unshift(digits.splice(-pattern.gSize, digits.length).join(""));
    }
    if (digits.length) {
      groups.unshift(digits.join(""));
    }
    text = groups.join(EN.group);
    if (decimals.length) {
      text += EN.decimal + decimals.join("");
    }
    if (parsed.exponent) {
      text += EN.exponential + "+" + parsed.exponent;
    }
  }
  return value < 0 && !isZero
    ? pattern.negPre + text + pattern.negSuf
    : pattern.posPre + text + pattern.posSuf;
}

function parseNumber(num: number): ParsedNumber {
  let numStr = Math.abs(num) + "";
  let exponent = 0;
  let digits: number[];
  let integerLen: number;
  let i: number;
  let zeros: number;
  if ((integerLen = numStr.indexOf(".")) > -1) {
    numStr = numStr.replace(".", "");
  }
  if ((i = numStr.search(/e/i)) > 0) {
    if (integerLen < 0) {
      integerLen = i;
    }
    integerLen += +numStr.slice(i + 1);
    numStr = numStr.substring(0, i);
  } else if (integerLen < 0) {
    integerLen = numStr.length;
  }
  for (i = 0; numStr.charAt(i) === "0"; i++) {
    /* skip leading zeros */
  }
  if (i === (zeros = numStr.length)) {
    digits = [0];
    integerLen = 1;
  } else {
    zeros--;
    while (numStr.charAt(zeros) === "0") {
      zeros--;
    }
    integerLen -= i;
    digits = [];
    for (let j = 0; i <= zeros; i++, j++) {
      digits[j] = Number(numStr.charAt(i));
    }
  }
  if (integerLen > MAX_DIGITS) {
    digits = digits.splice(0, MAX_DIGITS - 1);
    exponent = integerLen - 1;
    integerLen = 1;
  }
  return { digits, exponent, integerLen };
}

function roundNumber(parsed: ParsedNumber, minFrac: number, maxFrac: number): void {
  if (minFrac > maxFrac) {
    throw new Error(
      `The minimum number of digits after fraction (${minFrac}) is higher than the maximum (${maxFrac}).`,
    );
  }
  const digits = parsed.digits;
  let fractionLen = digits.length - parsed.integerLen;
  const fractionSize = Math.min(Math.max(minFrac, fractionLen), maxFrac);
  let roundAt = fractionSize + parsed.integerLen;
  const digit = digits[roundAt];
  if (roundAt > 0) {
    digits.splice(Math.max(parsed.integerLen, roundAt));
    for (let j = roundAt; j < digits.length; j++) {
      digits[j] = 0;
    }
  } else {
    fractionLen = Math.max(0, fractionLen);
    parsed.integerLen = 1;
    digits.length = Math.max(1, (roundAt = fractionSize + 1));
    digits[0] = 0;
    for (let i = 1; i < roundAt; i++) {
      digits[i] = 0;
    }
  }
  if (digit >= 5) {
    if (roundAt - 1 < 0) {
      for (let k = 0; k > roundAt; k--) {
        digits.unshift(0);
        parsed.integerLen++;
      }
      digits.unshift(1);
      parsed.integerLen++;
    } else {
      digits[roundAt - 1]++;
    }
  }
  for (; fractionLen < Math.max(0, fractionSize); fractionLen++) {
    digits.push(0);
  }
  let dropTrailingZeros = fractionSize !== 0;
  const minLen = minFrac + parsed.integerLen;
  const carry = digits.reduceRight((carryIn, d, i, all) => {
    d = d + carryIn;
    all[i] = d < 10 ? d : d - 10;
    if (dropTrailingZeros) {
      if (all[i] === 0 && i >= minLen) {
        all.pop();
      } else {
        dropTrailingZeros = false;
      }
    }
    return d >= 10 ? 1 : 0;
  }, 0);
  if (carry) {
    digits.unshift(carry);
    parsed.integerLen++;
  }
}
