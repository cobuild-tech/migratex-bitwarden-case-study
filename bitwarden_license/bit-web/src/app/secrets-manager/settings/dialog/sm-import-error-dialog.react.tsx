import {
  Button,
  Dialog,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { SecretsManagerImportErrorDialogOperation } from "./sm-import-error-dialog.component";

/** React port of the Secrets Manager import validation-error dialog. */
export function SecretsManagerImportErrorDialog() {
  const { t } = useI18n();
  const data = useDialogData<SecretsManagerImportErrorDialogOperation>();
  const dialogRef = useDialogRef<void, SecretsManagerImportErrorDialogOperation>();
  const lines = data.error?.lines ?? [];

  return (
    <Dialog
      title={t("importError")}
      size="large"
      footer={
        <Button type="button" buttonType="primary" onClick={(): void => void dialogRef.close()}>
          {t("ok")}
        </Button>
      }
    >
      <div>{t("resolveTheErrorsBelowAndTryAgain")}</div>
      <Table
        data={lines}
        header={
          <TableRow>
            <TableHeaderCell>{t("name")}</TableHeaderCell>
            <TableHeaderCell>{t("description")}</TableHeaderCell>
          </TableRow>
        }
      >
        {(errorLines) =>
          errorLines.map((line) => (
            <TableRow key={`${line.type}-${line.id}-${line.key}`}>
              <TableCell className="tw-whitespace-nowrap">
                [{line.id}] [{line.type}] {line.key}
              </TableCell>
              <TableCell>{line.errorMessage}</TableCell>
            </TableRow>
          ))
        }
      </Table>
    </Dialog>
  );
}
