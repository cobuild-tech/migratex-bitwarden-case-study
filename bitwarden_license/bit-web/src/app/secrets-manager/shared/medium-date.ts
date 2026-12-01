import { formatLocaleDate } from "@bitwarden/react-core";

/**
 * Angular `date: "medium"` with the app `LOCALE_ID` (`i18nService.translationLocale`). Browser
 * `Intl` differs from Angular's bundled CLDR data (for `en`, a normal space before AM/PM instead of
 * U+202F), so the React lists use the port of the pipe's formatter (`formatLocaleDate`). The pipe renders an empty value as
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
    return formatLocaleDate(value, "medium", locale || "en-US");
  } catch {
    return formatLocaleDate(value, "medium", "en-US");
  }
}
