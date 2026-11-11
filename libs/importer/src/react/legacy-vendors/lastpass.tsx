import { ChangeEvent, FormEvent, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  Button,
  Checkbox,
  Dialog,
  DialogRef,
  DialogService,
  FormControl,
  FormField,
  Hint,
  Input,
  PasswordInputToggle,
  ControlState,
  useControlState,
  useDialogData,
  useDialogRef,
  Validators,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { LastPassLoginSession } from "../../components/lastpass/lastpass-login-session";
import { OobResult, OtpResult } from "../../importers/lastpass/access/models";

export { lastPassValidationErrorI18nKey } from "../../components/lastpass/lastpass-validation-error";

// ---------------------------------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------------------------------

/** React port of `LastPassPasswordPromptComponent`. Closes with the password, or `undefined`. */
export function LastPassPasswordPromptDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<string>();
  const [password, setPassword] = useState("");
  const [touchAll, setTouchAll] = useState(0);
  const control = useControlState({
    value: password,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouchAll((value) => value + 1);
    if (control.state.status !== "VALID") return;
    void ref.close(password);
  };
  return (
    <form noValidate onSubmit={submit}>
      <Dialog
        title={t("lastPassAuthRequired")}
        footer={
          <>
            <Button buttonType="primary" type="submit">
              <span>{t("submit")}</span>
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
        <FormField
          className="!tw-mb-0"
          label={t("lastPassMasterPassword")}
          control={control.state}
          hint={<Hint>{t("confirmIdentity")}</Hint>}
          suffix={<PasswordInputToggle />}
        >
          <Input
            autoFocus
            type="password"
            value={password}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setPassword(event.currentTarget.value)
            }
          />
        </FormField>
      </Dialog>
    </form>
  );
}

export type LastPassMultifactorPromptVariant = "otp" | "oob" | "yubikey";
export type LastPassMultifactorPromptData = { variant: LastPassMultifactorPromptVariant };

/** React port of `LastPassMultifactorPromptComponent`. Closes with the passcode, or `"cancel"`/`undefined`. */
export function LastPassMultifactorPromptDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<string>();
  const { variant } = useDialogData<LastPassMultifactorPromptData>();
  const [passcode, setPasscode] = useState("");
  const [touchAll, setTouchAll] = useState(0);
  const control = useControlState({
    value: passcode,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });
  const descriptionKey =
    variant === "oob"
      ? "lastPassOOBDesc"
      : variant === "yubikey"
        ? "lastPassYubikeyDesc"
        : "lastPassMFADesc";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouchAll((value) => value + 1);
    if (control.state.status !== "VALID") return;
    void ref.close(passcode);
  };
  return (
    <form noValidate onSubmit={submit}>
      <Dialog
        title={t("lastPassMFARequired")}
        footer={
          <>
            <Button buttonType="primary" type="submit">
              <span>{t("continue")}</span>
            </Button>
            {/* `bitDialogClose="cancel"`: the dialog closes with the string "cancel". */}
            <Button
              buttonType="secondary"
              type="button"
              onClick={() => {
                void ref.close("cancel");
              }}
            >
              <span>{t("cancel")}</span>
            </Button>
          </>
        }
      >
        <p>{t(descriptionKey)}</p>
        <FormField
          className="!tw-mb-0"
          label={t("passcode")}
          control={control.state}
          hint={<Hint>{t("confirmIdentity")}</Hint>}
        >
          <Input
            autoFocus
            type="text"
            value={passcode}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setPasscode(event.currentTarget.value)
            }
          />
        </FormField>
      </Dialog>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------
// Session: the legacy dialog-driven flow, backed by the React dialogs
// ---------------------------------------------------------------------------------------------

/**
 * `LastPassDirectImportService.handleImport` opens Angular dialogs when no session is passed. The
 * React page passes this session instead, which reproduces the legacy dialog flow (password
 * prompt, MFA prompt, "awaiting SSO" dialog) with React dialogs and keeps its failure semantics:
 * a rejected password or code ends the import rather than re-prompting.
 */
export function createLastPassDialogSession(
  dialogs: DialogService,
  t: (key: string) => string,
): LastPassLoginSession {
  let mfaDialogRef: DialogRef<string, LastPassMultifactorPromptData> | undefined;
  let ssoDialogRef: DialogRef<boolean> | undefined;

  const openMfaDialog = (variant: LastPassMultifactorPromptVariant) => {
    mfaDialogRef = dialogs.open<string, LastPassMultifactorPromptData>(
      LastPassMultifactorPromptDialog,
      { data: { variant } },
    );
    return firstValueFrom(mfaDialogRef.closed);
  };
  const otp = async (variant: "otp" | "yubikey") =>
    new OtpResult((await openMfaDialog(variant)) as string, false);
  const oob = async () => new OobResult(false, (await openMfaDialog("oob")) as string, false);

  return {
    userLeft: false,
    async promptForPassword({ previousPasswordRejected }) {
      if (previousPasswordRejected) {
        // Legacy flow: a wrong password ends the import with "Invalid password".
        throw "Invalid password";
      }
      const ref = dialogs.open<string>(LastPassPasswordPromptDialog);
      // Legacy quirk kept: a dismissed prompt hands `undefined` to the login.
      return (await firstValueFrom(ref.closed)) as string;
    },
    rejectSubmittedCode: () => false,
    prepareSso: () => Promise.resolve(),
    waitForSsoCancel() {
      ssoDialogRef = dialogs.openSimpleDialogRef({
        title: t("awaitingSSO"),
        content: t("awaitingSSODesc"),
        type: "warning",
        icon: "bwi-key",
        acceptButtonText: t("cancel"),
        cancelButtonText: null,
      });
      return firstValueFrom(ssoDialogRef.closed).then(() => {
        throw Error("SSO auth cancelled");
      });
    },
    completeSso() {
      void ssoDialogRef?.close();
    },
    provideGoogleAuthPasscode: () => otp("otp"),
    provideMicrosoftAuthPasscode: () => otp("otp"),
    provideYubikeyPasscode: () => otp("yubikey"),
    approveLastPassAuth: oob,
    approveDuo: oob,
    approveSalesforceAuth: oob,
    closeMFADialog() {
      void mfaDialogRef?.close();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Fields (`<import-lastpass>`)
// ---------------------------------------------------------------------------------------------

export function LastPassFields({
  email,
  onEmailChange,
  includeSharedFolders,
  onIncludeSharedFoldersChange,
  control,
  importing,
}: {
  email: string;
  onEmailChange: (value: string) => void;
  includeSharedFolders: boolean;
  onIncludeSharedFoldersChange: (value: boolean) => void;
  control: ControlState;
  importing: boolean;
}) {
  const { t } = useI18n();
  return (
    <div>
      <FormField
        label={t("lastPassEmail")}
        control={control}
        // Angular always projects the `<bit-hint>`; it is empty until the import starts.
        hint={<Hint>{importing ? t("importingYourAccount") : null}</Hint>}
      >
        <Input
          type="text"
          value={email}
          onChange={(event: ChangeEvent<HTMLInputElement>) => onEmailChange(event.target.value)}
        />
      </FormField>
      <FormControl label={t("includeSharedFolders")}>
        <Checkbox
          id="import-lastpass_input_includeSharedFolders"
          checked={includeSharedFolders}
          onChange={(event) => onIncludeSharedFoldersChange(event.target.checked)}
        />
      </FormControl>
    </div>
  );
}

export const lastPassEmailValidators = [Validators.required, Validators.email];
