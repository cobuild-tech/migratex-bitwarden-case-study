import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  Button,
  SimpleDialog,
  DialogService,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { SecretListView } from "../../models/view/secret-list.view";
import {
  BulkOperationStatus,
  BulkStatusDetails,
  BulkStatusDialog,
} from "../../shared/dialogs/bulk-dialogs.react";
import { SecretService } from "../secret.service";

export interface SecretDeleteDialogData {
  secrets: SecretListView[];
}

/** React port of the soft-delete confirmation dialog. */
export function SecretDeleteDialog() {
  const { t } = useI18n();
  const data = useDialogData<SecretDeleteDialogData>();
  const dialogRef = useDialogRef<boolean, SecretDeleteDialogData>();
  const secrets = useService(SecretService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const single = data.secrets.length === 1;

  const deleteSecrets = async () => {
    const responses = await secrets.delete(data.secrets);
    const failures = responses.filter((response) => response.errorMessage);
    if (failures.length > 0) {
      dialogs.open<void, BulkStatusDetails>(BulkStatusDialog, {
        data: {
          title: "deleteSecrets",
          subTitle: "secrets",
          columnTitle: "name",
          message: "bulkDeleteSecretsErrorMessage",
          details: failures as BulkOperationStatus[],
        },
      });
      await dialogRef.close(true);
      return;
    }

    toast.showToast({
      variant: "success",
      title: null,
      message: i18n.t(single ? "softDeleteSuccessToast" : "softDeletesSuccessToast"),
    });
    await dialogRef.close(true);
  };

  return (
    <SimpleDialog
      title={t(single ? "deleteSecret" : "deleteSecrets")}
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
      content={
        <>
          {single && <div>{t("softDeleteSecretWarning")}</div>}
          {t("deleteItemConfirmation")}
        </>
      }
    />
  );
}
