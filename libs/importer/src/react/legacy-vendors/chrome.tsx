import { useEffect, useState } from "react";

import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ControlState, FormField, Select, SelectOption } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import {
  ChromiumLoginImportResult,
  chromiumLoginsToCsv,
} from "../../components/chrome/chromium-login-csv";
import { ImportType } from "../../models";

export type ChromiumProfileOption = { id: string; name: string };
export type LoadProfilesFromBrowser = (browser: string) => Promise<ChromiumProfileOption[]>;
export type ImportFromBrowser = (
  browser: string,
  profile: string,
) => Promise<ChromiumLoginImportResult[]>;

/** `ImportChromeComponent.getBrowserName`. */
export function chromiumBrowserName(format: ImportType): string {
  switch (format) {
    case "edgecsv":
      return "Microsoft Edge";
    case "operacsv":
      return "Opera";
    case "bravecsv":
      return "Brave";
    case "vivaldicsv":
      return "Vivaldi";
    case "arccsv":
      return "Arc";
    default:
      return "Chrome";
  }
}

/** `ImportChromeComponent.translateValidationError`: the message as-is, or `errorOccurred`. */
export function chromiumErrorMessage(error: unknown, t: (key: string) => string): string {
  const message = typeof error === "string" ? error : (error as Error | undefined)?.message;
  return message ?? t("errorOccurred");
}

/**
 * `ImportChromeComponent.validateAndEmitData`: imports from the browser profile and resolves with
 * the CSV, or with the validation error message for the profile field.
 */
export async function loadChromiumCsv(
  importFromBrowser: ImportFromBrowser,
  format: ImportType,
  profile: string,
  t: (key: string) => string,
  log: LogService,
): Promise<{ csv: string } | { error: string }> {
  try {
    const logins = await importFromBrowser(chromiumBrowserName(format), profile);
    const result = chromiumLoginsToCsv(logins);
    if ("csv" in result) return result;
    if (result.errorKey === "errorOccurred") {
      log.error("Chromium importer failure:", result.failureDetail);
    }
    return { error: t(result.errorKey) };
  } catch (error) {
    log.error(`Chromium importer error: ${error}`);
    return { error: chromiumErrorMessage(error, t) };
  }
}

/** `<import-chrome>`: the browser profile picker. */
export function ChromeFields({
  format,
  profile,
  onProfileChange,
  control,
  onLoadProfilesFromBrowser,
  onError,
}: {
  format: ImportType;
  profile: string;
  onProfileChange: (value: string) => void;
  control: ControlState;
  onLoadProfilesFromBrowser?: LoadProfilesFromBrowser;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const log = useService(LogService);
  const [profiles, setProfiles] = useState<ChromiumProfileOption[]>([]);

  useEffect(() => {
    let active = true;
    if (onLoadProfilesFromBrowser == null) return;
    onLoadProfilesFromBrowser(chromiumBrowserName(format))
      .then((values) => {
        if (active) setProfiles(values);
      })
      .catch((error: unknown) => {
        log.error("Error loading profiles from browser:", error);
        if (active) onError(chromiumErrorMessage(error, t));
      });
    return () => {
      active = false;
    };
    // Loaded once per mount, like `ngOnInit`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <FormField label={t("browserProfile")} control={control}>
        <Select value={profile || null} onChange={(value) => onProfileChange(value ?? "")}>
          {profiles.map((option) => (
            <SelectOption key={option.id} value={option.id} label={option.name} />
          ))}
        </Select>
      </FormField>
    </div>
  );
}
