import { formatCurrency, formatDate } from "@angular/common";

/**
 * Angular `DatePipe.transform(value, format)` with the app locale. The pipe returns `null` for
 * an empty value; this returns `""`, which renders the same.
 */
export function formatBillingDate(
  value: string | number | Date | null | undefined,
  format: string,
  locale: string,
): string {
  if (value == null || value === "") {
    return "";
  }
  try {
    return formatDate(value, format, locale || "en-US");
  } catch {
    return formatDate(value, format, "en-US");
  }
}

/**
 * Angular `CurrencyPipe.transform(value, "$", "symbol", digitsInfo)`. With the code `"$"` the
 * pipe uses `"$"` as the symbol and two digits unless `digitsInfo` says otherwise.
 */
export function formatDollars(
  value: number | null | undefined,
  locale: string,
  digitsInfo?: string,
): string {
  if (value == null) {
    return "";
  }
  try {
    return formatCurrency(value, locale || "en-US", "$", "$", digitsInfo);
  } catch {
    return formatCurrency(value, "en-US", "$", "$", digitsInfo);
  }
}
