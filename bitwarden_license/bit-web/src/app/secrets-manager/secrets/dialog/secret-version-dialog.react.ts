import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService, ToastService } from "@bitwarden/react-components";

import { SecretService } from "../secret.service";

import { SecretVersionDialogParams } from "./secret-version.component";
import { SecretVersionDialog } from "./secret-version.react";

export type SecretVersionDialogDependencies = {
  dialogs: DialogService;
  secrets: SecretService;
  i18n: I18nService;
  log: LogService;
  toast: ToastService;
};

/** React counterpart of `SecretVersionDialogService.openVersionHistory`. */
export async function openSecretVersionHistory(
  dependencies: SecretVersionDialogDependencies,
  organizationId: OrganizationId,
  secretId: string,
): Promise<void> {
  let secret;
  try {
    secret = await dependencies.secrets.getBySecretId(secretId);
  } catch (error) {
    dependencies.log.error("Retrieving secret failed", error);
    dependencies.toast.showToast({
      variant: "error",
      message: dependencies.i18n.t("errorOccurred"),
    });
    return;
  }

  await dependencies.dialogs.openDrawer<void, SecretVersionDialogParams>(SecretVersionDialog, {
    data: {
      organizationId,
      secretId,
      name: secret.name,
      currentValue: secret.value,
      revisionDate: secret.revisionDate,
      canWrite: secret.write,
    },
  });
}
