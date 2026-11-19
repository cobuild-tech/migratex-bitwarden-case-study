import { useEffect, useState } from "react";

import {
  Button,
  Dialog,
  FormField,
  Input,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { AutofocusInput } from "../../shared/autofocus-input.react";
import { SecretService } from "../secret.service";
import { SecretViewDialogParams } from "./secret-view-dialog.component";

/** Read-only React secret details dialog. */
export function SecretViewDialog() {
  const { t } = useI18n();
  const data = useDialogData<SecretViewDialogParams>();
  const dialogRef = useDialogRef<void, SecretViewDialogParams>();
  const secrets = useService(SecretService);
  const [secret, setSecret] = useState<{ name: string; value: string; note: string }>();

  useEffect(() => {
    let current = true;
    void secrets.getBySecretId(data.secretId).then((value) => current && setSecret(value));
    return () => {
      current = false;
    };
  }, [data.secretId, secrets]);

  return (
    <Dialog
      size="large"
      loading={secret == null}
      title={t("viewSecret")}
      subtitle={secret?.name}
      footer={
        <Button
          type="button"
          buttonType="primary"
          onClick={(): void => {
            void dialogRef.close();
          }}
        >
          {t("close")}
        </Button>
      }
    >
      <div className="tw-flex tw-gap-4 tw-pt-4">
        <FormField className="tw-w-1/3" label={t("name")} readOnly>
          <AutofocusInput readOnly value={secret?.name ?? ""} />
        </FormField>
        <FormField className="tw-w-full" label={t("value")} readOnly>
          <Input as="textarea" readOnly rows={4} value={secret?.value ?? ""} />
        </FormField>
      </div>
      <FormField label={t("notes")} readOnly>
        <Input as="textarea" readOnly rows={4} value={secret?.note ?? ""} />
      </FormField>
    </Dialog>
  );
}
