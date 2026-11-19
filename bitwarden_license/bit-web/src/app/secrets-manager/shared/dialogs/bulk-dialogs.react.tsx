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

export interface BulkConfirmationDetails {
  title: string;
  columnTitle: string;
  message: string;
  details: BulkConfirmationStatus[];
}

export interface BulkConfirmationStatus {
  id: string;
  name: string;
  description: string;
}

// Keep the numeric values used by the Angular dialog and its callers.
export enum BulkConfirmationResult {
  Continue,
  Cancel,
}

export interface BulkStatusDetails {
  title: string;
  subTitle: string;
  columnTitle: string;
  message: string;
  details: BulkOperationStatus[];
}

export class BulkOperationStatus {
  id!: string;
  name!: string;
  errorMessage?: string;
}

function invalidConfirmation(data: BulkConfirmationDetails | undefined) {
  return !data?.title || !data.columnTitle || !data.message || !(data.details?.length >= 1);
}

function invalidStatus(data: BulkStatusDetails | undefined) {
  return (
    !data?.title ||
    !data.subTitle ||
    !data.columnTitle ||
    !data.message ||
    !(data.details?.length >= 1)
  );
}

/** React port of the shared Secrets Manager bulk confirmation dialog. */
export function BulkConfirmationDialog() {
  const { t } = useI18n();
  const data = useDialogData<BulkConfirmationDetails>();
  const dialogRef = useDialogRef<BulkConfirmationResult, BulkConfirmationDetails>();

  if (invalidConfirmation(data)) {
    void dialogRef.close();
    throw new Error(
      "The bulk confirmation dialog was not called with the appropriate operation values.",
    );
  }

  return (
    <Dialog
      title={t(data.title)}
      footer={
        <>
          <Button
            type="button"
            buttonType="primary"
            formButton
            onClick={(): void => void dialogRef.close(BulkConfirmationResult.Continue)}
          >
            {t("continue")}
          </Button>
          <Button type="button" buttonType="secondary" onClick={(): void => void dialogRef.close()}>
            {t("cancel")}
          </Button>
        </>
      }
    >
      {t(data.message)}
      <Table
        data={data.details}
        header={
          <TableRow>
            <TableHeaderCell>{t(data.columnTitle)}</TableHeaderCell>
            <TableHeaderCell>{t("description")}</TableHeaderCell>
          </TableRow>
        }
      >
        {(details) =>
          details.map((detail) => (
            <TableRow key={detail.id}>
              <TableCell>{detail.name}</TableCell>
              <TableCell>{t(detail.description)}</TableCell>
            </TableRow>
          ))
        }
      </Table>
    </Dialog>
  );
}

/** React port of the shared Secrets Manager failed-bulk-operation dialog. */
export function BulkStatusDialog() {
  const { t } = useI18n();
  const data = useDialogData<BulkStatusDetails>();
  const dialogRef = useDialogRef<void, BulkStatusDetails>();

  if (invalidStatus(data)) {
    void dialogRef.close();
    throw new Error("The bulk status dialog was not called with the appropriate operation values.");
  }

  return (
    <Dialog
      title={t(data.title)}
      subtitle={`${data.details.length} ${t(data.subTitle)}`}
      footer={
        <Button type="button" buttonType="primary" onClick={(): void => void dialogRef.close()}>
          {t("close")}
        </Button>
      }
    >
      {t(data.message)}
      <Table
        data={data.details}
        header={
          <TableRow>
            <TableHeaderCell>{t(data.columnTitle)}</TableHeaderCell>
            <TableHeaderCell>{t("error")}</TableHeaderCell>
          </TableRow>
        }
      >
        {(details) =>
          details.map((detail) => (
            <TableRow key={detail.id}>
              <TableCell>{detail.name}</TableCell>
              <TableCell>{detail.errorMessage}</TableCell>
            </TableRow>
          ))
        }
      </Table>
    </Dialog>
  );
}
