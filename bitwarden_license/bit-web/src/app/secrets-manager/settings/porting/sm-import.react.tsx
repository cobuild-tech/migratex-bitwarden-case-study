import { FormEvent, useState } from "react";

import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import {
  Button,
  DialogService,
  FileUpload,
  FormField,
  ToastService,
} from "@bitwarden/react-components";
import { useI18n, useParams, useService } from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { SecretsManagerImportErrorDialog } from "../dialog/sm-import-error-dialog.react";
import { SecretsManagerImportError } from "../models/error/sm-import-error";
import { SecretsManagerPortingApiService } from "../services/sm-porting-api.service";

export function readImportFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsText(file, "utf-8");
    reader.onload = (event) => resolve(String(event.target?.result ?? ""));
    reader.onerror = () => reject(reader.error);
  });
}

/** React route for `#/sm/:organizationId/settings/import`. */
export function SecretsManagerImportPage() {
  const { t } = useI18n();
  const { organizationId = "" } = useParams();
  const api = useService(SecretsManagerPortingApiService);
  const log = useService(LogService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const [file, setFile] = useState<File | null>(null);
  const [pastedContents, setPastedContents] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    let importContents = pastedContents.trim();
    if (file) {
      try {
        const contents = await readImportFile(file);
        if (contents != null) importContents = contents;
      } catch (error) {
        log.error(error);
      }
    }

    if (!importContents) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("selectFile"),
      });
      return;
    }

    try {
      await api.import(organizationId, importContents);
      toast.showToast({ variant: "success", title: null, message: t("importSuccess") });
      setFile(null);
      setPastedContents("");
    } catch (error: unknown) {
      if (error instanceof SecretsManagerImportError && error.lines?.length > 0) {
        dialogs.open(SecretsManagerImportErrorDialog, { data: { error } });
        return;
      }
      const message =
        error instanceof Error && !Utils.isNullOrWhitespace(error.message)
          ? error.message
          : t("errorReadingImportFile");
      toast.showToast({ variant: "error", title: t("errorOccurred"), message });
      log.error(error);
    }
  };

  return (
    <>
      <WebHeader title={t("importNoun")} />
      <form onSubmit={(event) => void submit(event)} className="tw-max-w-xl">
        <FileUpload
          value={file}
          onChange={setFile}
          accept="application/JSON"
          label={t("fileUpload")}
          hint={`${t("acceptedFormats")} Bitwarden (json)`}
        />
        <div className="tw-my-4">{t("or")}</div>
        <FormField
          controlId="pastedContents"
          label={t("copyPasteImportContents")}
          hint={`${t("acceptedFormats")} Bitwarden (json)`}
        >
          <textarea
            id="pastedContents"
            name="FileContents"
            className="tw-w-full"
            value={pastedContents}
            onChange={(event) => setPastedContents(event.currentTarget.value)}
          />
        </FormField>
        <Button type="submit" buttonType="primary" formButton>
          {t("importVerb")}
        </Button>
      </form>
    </>
  );
}
