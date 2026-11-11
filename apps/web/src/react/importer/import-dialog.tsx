import { useState } from "react";

import { LegacyImport } from "@bitwarden/importer-react";
import { Button, Dialog, useDialogData, useDialogRef } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { useImportDialogs } from "./import-pages";

export type ImportVaultDialogData = {
  /** Pre-selects an organization in the import form */
  defaultOrganizationId?: string;
  /** Pre-selects a collection; only applied when defaultOrganizationId is also set */
  defaultCollectionId?: string;
};

/** React port of the vault's `ImportDialogComponent` host around the legacy import form. */
export function ImportVaultDialog() {
  const { t } = useI18n();
  const ref = useDialogRef();
  const data = useDialogData<ImportVaultDialogData | undefined>();
  const dialogs = useImportDialogs();
  const [loading, setLoading] = useState(false);
  const [disabled, setDisabled] = useState(false);
  return (
    <Dialog
      title={t("importNoun")}
      size="large"
      background="alt"
      loading={loading}
      footer={
        <>
          <Button
            form="import_form_importForm"
            type="submit"
            buttonType="primary"
            disabled={disabled || loading}
            loading={loading}
          >
            {t("importVerb")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            disabled={loading}
            onClick={() => {
              void ref.close();
            }}
          >
            {t("cancel")}
          </Button>
        </>
      }
    >
      <LegacyImport
        embedded
        defaultOrganizationId={data?.defaultOrganizationId}
        defaultCollectionId={data?.defaultOrganizationId ? data.defaultCollectionId : undefined}
        requestPassword={dialogs.requestPassword}
        onError={dialogs.showError}
        onLoadingChange={setLoading}
        onDisabledChange={setDisabled}
        onResult={(completion) => dialogs.showCompletion(completion)}
        onComplete={async () => {
          await ref.close();
        }}
      />
    </Dialog>
  );
}
