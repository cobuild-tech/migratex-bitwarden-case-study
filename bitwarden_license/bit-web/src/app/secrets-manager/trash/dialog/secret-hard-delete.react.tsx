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

export interface SecretHardDeleteDialogData {
  secretIds: string[];
  organizationId: string;
}

/** React port of the permanent-delete confirmation dialog. */
export function SecretHardDeleteDialog() {
  const { t } = useI18n();
  const data = useDialogData<SecretHardDeleteDialogData>();
  const dialogRef = useDialogRef<string[], SecretHardDeleteDialogData>();
  const secretService = useService(SecretService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const single = data.secretIds.length === 1;

  const deleteSecrets = async () => {
    await secretService.deleteTrashed(data.organizationId, data.secretIds);
    await dialogRef.close(data.secretIds);
    toast.showToast({
      variant: "success",
      title: null,
      message: i18n.t(single ? "hardDeleteSuccessToast" : "hardDeletesSuccessToast"),
    });
  };

  return (
    <SimpleDialog
      title={t(single ? "hardDeleteSecret" : "hardDeleteSecrets")}
      footer={
        <>
          <Button type="button" buttonType="primary" action={deleteSecrets}>
            {t(single ? "deleteSecret" : "deleteSecrets")}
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
      content={<>{t(single ? "hardDeleteSecretConfirmation" : "hardDeleteSecretsConfirmation")}</>}
    />
  );
}
