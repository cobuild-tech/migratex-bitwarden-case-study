import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  Button,
  SimpleDialog,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { SecretService } from "../../secrets/secret.service";

export interface SecretRestoreDialogData {
  secretIds: string[];
  organizationId: string;
}

/** React port of the trashed-secret restore confirmation dialog. */
export function SecretRestoreDialog() {
  const { t } = useI18n();
  const data = useDialogData<SecretRestoreDialogData>();
  const dialogRef = useDialogRef<string[], SecretRestoreDialogData>();
  const secretService = useService(SecretService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const single = data.secretIds.length === 1;
  const title = single ? "restoreSecret" : "restoreSecrets";

  const restore = async () => {
    await secretService.restoreTrashed(data.organizationId, data.secretIds);
    await dialogRef.close(data.secretIds);
    toast.showToast({
      variant: "success",
      title: null,
      message: i18n.t(single ? "secretRestoredSuccessToast" : "secretsRestoredSuccessToast"),
    });
  };

  return (
    <SimpleDialog
      title={t(title)}
      footer={
        <>
          <Button type="button" buttonType="primary" action={restore}>
            {t(title)}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={(): void => {
              void dialogRef.close();
            }}
          >
            {t("close")}
          </Button>
        </>
      }
      content={<>{t(single ? "restoreSecretPrompt" : "restoreSecretsPrompt")}</>}
    />
  );
}
