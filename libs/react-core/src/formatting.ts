type DateFormat = "short" | "shortDate" | "medium" | string;

/** Framework-free replacement for the small `@angular/common` formatting surface used by React. */
export function formatDate(
  value: string | number | Date,
  format: DateFormat,
  locale = "en-US",
): string {
  const date = value instanceof Date ? value : new Date(value);

  if (format === "YYYY-MM-ddThh:mm") {
    const parts = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((candidate) => candidate.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
  }

  if (format === "MM/dd/yyyy" || format === "MM/DD/YYYY") {
    return new Intl.DateTimeFormat(locale, {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
    }).format(date);
  }

  if (format === "shortDate") {
    return new Intl.DateTimeFormat(locale, { dateStyle: "short" }).format(date);
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: format === "short" ? "short" : "medium",
    ...(format === "short" || format === "medium" ? { timeStyle: format } : {}),
  }).format(date);
}

export function formatCurrency(
  value: number,
  locale: string,
  currency: string,
  currencyCode = "USD",
  digitsInfo?: string,
): string {
  const code = /^[A-Z]{3}$/.test(currencyCode)
    ? currencyCode
    : (currencyCode.match(/[A-Z]{3}/)?.[0] ?? currency.match(/[A-Z]{3}/)?.[0] ?? "USD");
  const digits = digitsInfo?.match(/^\d+\.(\d+)-(\d+)$/);
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: code,
    currencyDisplay: "symbol",
    ...(digits
      ? {
          minimumFractionDigits: Number(digits[1]),
          maximumFractionDigits: Number(digits[2]),
        }
      : {}),
  });

  return formatter
    .formatToParts(value)
    .map((part) => (part.type === "currency" ? currency : part.value))
    .join("");
}

export function getCurrencySymbol(
  currency: string,
  display: "wide" | "narrow" = "wide",
  locale = "en-US",
): string {
  const parts = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    currencyDisplay: display === "narrow" ? "narrowSymbol" : "symbol",
  }).formatToParts(0);
  return parts.find((part) => part.type === "currency")?.value ?? currency;
}

export function formatUserName(user?: { name?: string; email?: string } | null): string | null {
  if (user == null || (user.name == null && user.email == null)) {
    return null;
  }
  return user.name == null || user.name.trim() === "" ? (user.email ?? null) : user.name;
}
