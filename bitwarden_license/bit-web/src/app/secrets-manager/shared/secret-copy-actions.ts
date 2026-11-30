import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";

import { SecretService } from "../secrets/secret.service";

/** Copies a secret's name and confirms with a toast. */
export function copySecretName(
  name: string,
  platformUtilsService: PlatformUtilsService,
  i18nService: I18nService,
): void {
  platformUtilsService.copyToClipboard(name);
  platformUtilsService.showToast(
    "success",
    null,
    i18nService.t("valueCopied", i18nService.t("name")),
  );
}

/** Fetches and copies a secret's value; a fetch failure is logged without the value. */
export async function copySecretValue(
  id: string,
  platformUtilsService: PlatformUtilsService,
  i18nService: I18nService,
  secretService: SecretService,
  logService: LogService,
): Promise<void> {
  try {
    const value = await secretService.getBySecretId(id).then((secret) => secret.value);
    platformUtilsService.copyToClipboard(value);
    platformUtilsService.showToast(
      "success",
      null,
      i18nService.t("valueCopied", i18nService.t("value")),
    );
  } catch {
    logService.info("Error fetching secret value.");
  }
}

/** Copies a secret's id and confirms with a toast. */
export function copySecretUuid(
  id: string,
  platformUtilsService: PlatformUtilsService,
  i18nService: I18nService,
): void {
  platformUtilsService.copyToClipboard(id);
  platformUtilsService.showToast(
    "success",
    null,
    i18nService.t("valueCopied", i18nService.t("uuid")),
  );
}
