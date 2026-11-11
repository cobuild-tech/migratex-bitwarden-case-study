import { ChangeEvent, FormEvent, useMemo, useState } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import {
  Button,
  Dialog,
  FormField,
  Input,
  PasswordInputToggle,
  Table,
  TableCell,
  TableRow,
  useControlState,
  useDialogData,
  useDialogRef,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";

import { ImportResult, SdkImportSummary } from "../models";
import { ImportRecordError, ImportRecordErrorReason } from "../models/import-record-error";

/** `th[bitCell]`: the attribute and classes `TableCell` gives `td`. */
const bitCell = { bitcell: "", className: "tw-p-3 has-[[biticonbutton]]:tw-py-1" };

function HeaderRow({ columns }: { columns: [string, string] }) {
  return (
    <tr>
      <th {...bitCell}>{columns[0]}</th>
      <th {...bitCell}>{columns[1]}</th>
    </tr>
  );
}

// ---------------------------------------------------------------------------------------------
// Password prompts (file-password-prompt / sshkey-password-prompt)
// ---------------------------------------------------------------------------------------------

type PasswordPromptKeys = {
  title: string;
  description: string;
  label: string;
  submit: string;
};

function PasswordPrompt({ keys }: { keys: PasswordPromptKeys }) {
  const { t } = useI18n();
  const ref = useDialogRef<string>();
  const [password, setPassword] = useState("");
  const [touchAll, setTouchAll] = useState(0);
  const control = useControlState({
    value: password,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });

  // `bitSubmit`: mark the form touched, then close with the value only when valid.
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouchAll((value) => value + 1);
    if (control.state.status !== "VALID") return;
    void ref.close(password);
  };

  return (
    <form noValidate onSubmit={submit}>
      <Dialog
        title={t(keys.title)}
        footer={
          <>
            <Button buttonType="primary" type="submit">
              <span>{t(keys.submit)}</span>
            </Button>
            <Button
              buttonType="secondary"
              type="button"
              onClick={() => {
                void ref.close();
              }}
            >
              <span>{t("cancel")}</span>
            </Button>
          </>
        }
      >
        {t(keys.description)}
        <FormField
          className="tw-mt-6"
          label={t(keys.label)}
          control={control.state}
          suffix={<PasswordInputToggle />}
        >
          <Input
            autoFocus
            type="password"
            value={password}
            onBlur={control.markAsTouched}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              // `appInputVerbatim`: no trimming.
              setPassword(event.currentTarget.value);
            }}
          />
        </FormField>
      </Dialog>
    </form>
  );
}

/** React port of `FilePasswordPromptComponent`. Closes with the password, or `undefined`. */
export function FilePasswordPromptDialog() {
  return (
    <PasswordPrompt
      keys={{
        title: "confirmVaultImport",
        description: "confirmVaultImportDesc",
        label: "confirmFilePassword",
        submit: "importVerb",
      }}
    />
  );
}

/** React port of `SshKeyPasswordPromptComponent`. Closes with the password, or `undefined`. */
export function SshKeyPasswordPromptDialog() {
  return (
    <PasswordPrompt
      keys={{
        title: "enterSshKeyPassword",
        description: "enterSshKeyPasswordDesc",
        label: "confirmSshKeyPassword",
        submit: "importSshKey",
      }}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// Import error
// ---------------------------------------------------------------------------------------------

export type ErrorListItem = { type: string; message: string };

export function errorListItems(error: Error): ErrorListItem[] {
  const split = error.message.split("\n\n");
  if (split.length == 1) {
    return [{ type: "", message: error.message }];
  }
  return split.map((line) => ({ type: "", message: line }));
}

/** React port of `ImportErrorDialogComponent`; data is the `Error` to list. */
export function ImportErrorDialog() {
  const { t } = useI18n();
  const ref = useDialogRef();
  const error = useDialogData<Error>();
  const rows = useMemo(() => errorListItems(error), [error]);
  return (
    <Dialog
      title={t("importError")}
      footer={
        <Button
          buttonType="primary"
          type="button"
          onClick={() => {
            void ref.close();
          }}
        >
          {t("ok")}
        </Button>
      }
    >
      <span>
        <div>{t("resolveTheErrorsBelowAndTryAgain")}</div>
        <Table data={rows} header={<HeaderRow columns={[t("name"), t("description")]} />}>
          {(items) =>
            items.map((row, index) => (
              <TableRow key={index}>
                <TableCell>{row.type}</TableCell>
                <TableCell>{row.message}</TableCell>
              </TableRow>
            ))
          }
        </Table>
      </span>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Import success
// ---------------------------------------------------------------------------------------------

export type ImportSuccessDialogData = {
  importResult?: ImportResult;
  sdkSummary?: SdkImportSummary;
  returnUrl?: string;
  returnLabel?: string;
};

export type ResultList = { icon: string; type: string; count: number };

const CIPHER_TYPE_ROWS: { type: CipherType; icon: string; label: string }[] = [
  { type: CipherType.Login, icon: "globe", label: "typeLogin" },
  { type: CipherType.Card, icon: "credit-card", label: "typeCard" },
  { type: CipherType.Identity, icon: "id-card", label: "typeIdentity" },
  { type: CipherType.SecureNote, icon: "sticky-note", label: "typeSecureNote" },
  { type: CipherType.SshKey, icon: "key", label: "typeSshKey" },
  { type: CipherType.BankAccount, icon: "bank", label: "typeBankAccount" },
  { type: CipherType.DriversLicense, icon: "id-card", label: "typeDriversLicense" },
  { type: CipherType.Passport, icon: "passport", label: "typePassport" },
];

export function importSuccessRows(data: ImportSuccessDialogData): ResultList[] {
  const list: ResultList[] = [];
  if (data.sdkSummary != null) {
    const summary = data.sdkSummary;
    for (const row of CIPHER_TYPE_ROWS) {
      const count = summary.ciphers
        .filter((c) => c.type === row.type)
        .reduce((total, c) => total + c.count, 0);
      if (count > 0) list.push({ icon: row.icon, type: row.label, count });
    }
    if (summary.folders > 0) {
      list.push({ icon: "folder", type: "folders", count: summary.folders });
    }
    if (summary.collections > 0) {
      list.push({ icon: "collection", type: "collections", count: summary.collections });
    }
    return list;
  }
  const result = data.importResult;
  if (result == null) return list;
  for (const row of CIPHER_TYPE_ROWS) {
    const count = result.ciphers.filter((c) => c.type === row.type).length;
    if (count > 0) list.push({ icon: row.icon, type: row.label, count });
  }
  const folderCount = result.folders.length - (result.targetFolderIncluded ? 1 : 0);
  if (folderCount > 0) list.push({ icon: "folder", type: "folders", count: folderCount });
  const collectionCount = result.collections.length - (result.targetCollectionIncluded ? 1 : 0);
  if (collectionCount > 0) {
    list.push({ icon: "collection", type: "collections", count: collectionCount });
  }
  return list;
}

function totalImported(data: ImportSuccessDialogData): number {
  if (data.sdkSummary != null) {
    return data.sdkSummary.ciphers.reduce((total, c) => total + c.count, 0);
  }
  return data.importResult?.ciphers.length ?? 0;
}

function ReturnOrCloseButton({
  data,
  onAcknowledge,
  closeLabel,
  returnResult,
}: {
  data: { returnUrl?: string; returnLabel?: string };
  onAcknowledge: () => void;
  closeLabel: string;
  /** Close result of the return button: `undefined` for success (Angular `navigateBack()`), `true` for skipped items. */
  returnResult: true | undefined;
}) {
  const ref = useDialogRef();
  const navigate = useNavigate();
  if (data.returnUrl && data.returnLabel) {
    return (
      <Button
        data-testid="return-button"
        buttonType="primary"
        type="button"
        endIcon="bwi-arrow-right"
        onClick={() => {
          void ref.close(returnResult);
          void navigate(data.returnUrl!);
        }}
      >
        {data.returnLabel}
      </Button>
    );
  }
  return (
    <Button data-testid="ok-button" buttonType="primary" type="button" onClick={onAcknowledge}>
      {closeLabel}
    </Button>
  );
}

/** React port of `ImportSuccessDialogComponent`. */
export function ImportSuccessDialog() {
  const { t } = useI18n();
  const ref = useDialogRef();
  const data = useDialogData<ImportSuccessDialogData>();
  const rows = useMemo(
    () => (data.importResult != null || data.sdkSummary != null ? importSuccessRows(data) : []),
    [data],
  );
  return (
    <Dialog
      title={t("importSuccess")}
      footer={
        <ReturnOrCloseButton
          data={data}
          closeLabel={t("ok")}
          returnResult={undefined}
          onAcknowledge={() => void ref.close()}
        />
      }
    >
      <div>
        <span>{t("importSuccessNumberOfItems", totalImported(data))}</span>
        <Table data={rows} header={<HeaderRow columns={[t("type"), t("total")]} />}>
          {(items) =>
            items.map((row, index) => (
              <TableRow key={index}>
                <TableCell>
                  <i className={`bwi bwi-fw bwi-${row.icon}`} aria-hidden="true"></i> {t(row.type)}
                </TableCell>
                <TableCell>{row.count}</TableCell>
              </TableRow>
            ))
          }
        </Table>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Skipped items (partial import result)
// ---------------------------------------------------------------------------------------------

export type ImportSkippedItemsDialogData = {
  errors: ImportRecordError[];
  returnUrl?: string;
  returnLabel?: string;
};

const REASON_I18N_KEYS: Record<ImportRecordErrorReason, string> = {
  [ImportRecordErrorReason.SshKeyParseFailed]: "importSkipReasonSshKeyParse",
  [ImportRecordErrorReason.UnsupportedType]: "importSkipReasonUnsupportedType",
  [ImportRecordErrorReason.UnsupportedFeature]: "importSkipReasonGeneric",
  [ImportRecordErrorReason.FolderDecryptionFailed]: "importSkipReasonGeneric",
  [ImportRecordErrorReason.Error]: "importSkipReasonGeneric",
};

/** React port of `ImportSkippedItemsDialogComponent`. Closes with `true`. */
export function ImportSkippedItemsDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<boolean>();
  const data = useDialogData<ImportSkippedItemsDialogData>();
  const rows = useMemo(
    () =>
      data.errors.map((error) => ({
        id: error.id?.trim() ? error.id : "—",
        reason: t(REASON_I18N_KEYS[error.reason]),
      })),
    [data.errors, t],
  );
  const titleKey =
    data.errors.length === 1 ? "importPartialErrorTitleSingular" : "importPartialErrorTitle";
  return (
    <Dialog
      title={t(titleKey, data.errors.length)}
      footer={
        <ReturnOrCloseButton
          data={data}
          closeLabel={t("close")}
          returnResult={true}
          onAcknowledge={() => void ref.close(true)}
        />
      }
    >
      <div>
        <p>{t("importPartialErrorDescription")}</p>
        <Table data={rows} header={<HeaderRow columns={[t("identifier"), t("description")]} />}>
          {(items) =>
            items.map((row, index) => (
              <TableRow key={index}>
                <TableCell>{row.id}</TableCell>
                <TableCell>{row.reason}</TableCell>
              </TableRow>
            ))
          }
        </Table>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Keeper partial import confirmation
// ---------------------------------------------------------------------------------------------

export type PartialImportDialogData = { errors: ImportRecordError[]; canImport: boolean };

const KEEPER_TYPE_I18N_KEYS: Record<string, string> = {
  login: "typeLogin",
  bankCard: "typeCard",
  bankAccount: "bankAccount",
  address: "address",
  contact: "contact",
  file: "file",
  photo: "photo",
  encryptedNotes: "typeSecureNote",
  ssnCard: "ssnCard",
  databaseCredentials: "databaseCredentials",
  serverCredentials: "serverCredentials",
  sshKeys: "typeSshKey",
  softwareLicense: "softwareLicense",
  healthInsurance: "healthInsurance",
  membership: "membership",
  passport: "passport",
  driverLicense: "driverLicense",
  birthCertificate: "birthCertificate",
  general: "general",
  wifiCredentials: "wifiCredentials",
};

export function partialImportRows(
  errors: ImportRecordError[],
  t: (key: string) => string,
): { type: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const error of errors) {
    const type =
      error.reason === ImportRecordErrorReason.FolderDecryptionFailed
        ? t("folder")
        : t((error.type ? KEEPER_TYPE_I18N_KEYS[error.type] : undefined) ?? "other");
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return Array.from(counts, ([type, count]) => ({ type, count }));
}

/** React port of Keeper's `PartialImportDialogComponent`. Closes with `true` (continue) or `false`. */
export function PartialImportDialog() {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const ref = useDialogRef<boolean>();
  const data = useDialogData<PartialImportDialogData>();
  const rows = useMemo(
    () => partialImportRows(data.errors, (key) => i18n.t(key)),
    [data.errors, i18n],
  );
  return (
    <Dialog
      title={t("importPartialErrorTitle", data.errors.length)}
      footer={
        <>
          {data.canImport && (
            <Button
              buttonType="primary"
              type="button"
              onClick={() => {
                void ref.close(true);
              }}
            >
              {t("continue")}
            </Button>
          )}
          <Button
            buttonType="secondary"
            type="button"
            onClick={() => {
              void ref.close(false);
            }}
          >
            {t("cancel")}
          </Button>
        </>
      }
    >
      <div>
        <p>{t("importPartialErrorDescription")}</p>
        <Table data={rows} header={<HeaderRow columns={[t("type"), t("items")]} />}>
          {(items) =>
            items.map((row, index) => (
              <TableRow key={index}>
                <TableCell>{row.type}</TableCell>
                <TableCell>{row.count}</TableCell>
              </TableRow>
            ))
          }
        </Table>
      </div>
    </Dialog>
  );
}
