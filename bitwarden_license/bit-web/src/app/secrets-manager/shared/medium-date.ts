import { formatDate } from "@angular/common";

/**
 * Angular `date: "medium"` with the app `LOCALE_ID` (`i18nService.translationLocale`). Browser
 * `Intl` differs from Angular's bundled CLDR data (for `en`, a normal space before AM/PM instead of
 * U+202F), so the React lists use the pipe's own formatter. The pipe renders an empty value as
 * nothing; this returns `""`.
 */
export function formatMediumDate(
  value: string | number | Date | null | undefined,
  locale: string,
): string {
  if (value == null || value === "") {
    return "";
  }
  try {
    return formatDate(value, "medium", locale || "en-US");
  } catch {
    return formatDate(value, "medium", "en-US");
  }
}
