import { ChangeEvent, FormEvent, useState } from "react";
import { firstValueFrom } from "rxjs";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import {
  Button,
  ControlState,
  Dialog,
  DialogRef,
  DialogService,
  FormField,
  Hint,
  IconButton,
  Input,
  PasswordInputToggle,
  Select,
  SelectOption,
  ToastService,
  Typography,
  useControlState,
  useDialogData,
  useDialogRef,
  ValidatorFn,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { onePasswordSignInDomains } from "../../components/onepassword/onepassword-sign-in-domains";
import {
  OnePasswordImportSummary,
  OnePasswordSignInDomain,
  OnePasswordTwoFactorUi,
  onePasswordErrorDisplay,
} from "../../sdk";
import { ImportServiceAbstraction } from "../../services";

// ---------------------------------------------------------------------------------------------
// Validators (`onepassword-validators.ts`, for React control state)
// ---------------------------------------------------------------------------------------------

export function requiredWithMessage(message: string): ValidatorFn {
  return (control) =>
    Validators.required(control) == null ? null : { requiredWithMessage: { message } };
}

export function trimmedEmailWithMessage(message: string): ValidatorFn {
  return (control) => {
    const value: unknown = control.value;
    return typeof value === "string" && Validators.email({ value: value.trim() }) != null
      ? { trimmedEmail: { message } }
      : null;
  };
}

const subdomainPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function subdomainWithMessage(message: string): ValidatorFn {
  return (control) => {
    const value: unknown = control.value;
    if (typeof value !== "string" || value.trim() === "") return null;
    return subdomainPattern.test(value.trim()) ? null : { subdomain: { message } };
  };
}

// ---------------------------------------------------------------------------------------------
// Credentials prompt
// ---------------------------------------------------------------------------------------------

export interface OnePasswordSecretKeyAndPassword {
  secretKey: string;
  password: string;
}
export interface OnePasswordCredentialsRejection {
  field?: keyof OnePasswordSecretKeyAndPassword;
  message: string;
}
export interface OnePasswordCredentialsPromptData {
  email: string;
  signIn: (
    entered: OnePasswordSecretKeyAndPassword,
  ) => Promise<OnePasswordCredentialsRejection | undefined>;
}

/** React port of `OnePasswordCredentialsPromptComponent`. Closes with `undefined`. */
export function OnePasswordCredentialsPromptDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<undefined>();
  const data = useDialogData<OnePasswordCredentialsPromptData>();
  const toast = useService(ToastService);
  const [secretKey, setSecretKey] = useState("");
  const [password, setPassword] = useState("");
  // `updateOn: "submit"`: validation runs against the values last submitted.
  const [submittedValues, setSubmittedValues] = useState({ secretKey: "", password: "" });
  const [touchAll, setTouchAll] = useState(0);
  const [busy, setBusy] = useState(false);
  const [rejection, setRejection] = useState<
    (Required<OnePasswordCredentialsRejection> & OnePasswordSecretKeyAndPassword) | undefined
  >();

  const rejectionValidator =
    (field: keyof OnePasswordSecretKeyAndPassword): ValidatorFn =>
    () =>
      rejection?.field === field &&
      submittedValues.secretKey === rejection.secretKey &&
      submittedValues.password === rejection.password
        ? { rejected: { message: rejection.message } }
        : null;

  const secretKeyControl = useControlState({
    value: submittedValues.secretKey,
    validators: [
      requiredWithMessage(t("secretKeyIsRequired")),
      Validators.required,
      rejectionValidator("secretKey"),
    ],
    touchAllVersion: touchAll,
  });
  const passwordControl = useControlState({
    value: submittedValues.password,
    validators: [
      requiredWithMessage(t("passwordIsRequired")),
      Validators.required,
      rejectionValidator("password"),
    ],
    touchAllVersion: touchAll,
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const entered = { secretKey, password };
    setSubmittedValues(entered);
    setTouchAll((value) => value + 1);
    if (!secretKey || !password) return;
    if (
      rejection != null &&
      entered.secretKey === rejection.secretKey &&
      entered.password === rejection.password
    ) {
      return;
    }
    setBusy(true);
    try {
      const result = await data.signIn(entered);
      if (result?.field != null) {
        setRejection({ field: result.field, message: result.message, ...entered });
      } else if (result != null) {
        toast.showToast({ variant: "error", message: result.message });
      }
    } finally {
      setBusy(false);
    }
  };
  const cancel = () => {
    void ref.close(undefined);
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t("secretKeyAndPassword")}
        subtitle={data.email}
        headerEnd={
          <IconButton
            type="button"
            icon="bwi-close"
            buttonType="primaryGhost"
            size="default"
            label={t("close")}
            id="onepassword-credentials-prompt_button_close"
            disabled={busy}
            onClick={cancel}
          />
        }
        footer={
          <>
            <Button
              buttonType="primary"
              type="submit"
              id="onepassword-credentials-prompt_button_continue"
              loading={busy}
            >
              <span>{t("continue")}</span>
            </Button>
            <Button
              buttonType="secondary"
              type="button"
              id="onepassword-credentials-prompt_button_cancel"
              disabled={busy}
              onClick={cancel}
            >
              <span>{t("cancel")}</span>
            </Button>
          </>
        }
      >
        <Typography as="p" variant="body1">
          {t("secretKeyAndPasswordDesc")}
        </Typography>
        <FormField
          label={t("secretKey")}
          control={secretKeyControl.state}
          controlId="onepassword-credentials-prompt_input_secret-key"
          suffix={
            <PasswordInputToggle id="onepassword-credentials-prompt_button_toggle-secret-key" />
          }
        >
          <Input
            autoFocus
            type="password"
            id="onepassword-credentials-prompt_input_secret-key"
            value={secretKey}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setSecretKey(event.currentTarget.value)
            }
          />
        </FormField>
        <FormField
          disableMargin
          label={t("password")}
          control={passwordControl.state}
          controlId="onepassword-credentials-prompt_input_password"
          suffix={
            <PasswordInputToggle id="onepassword-credentials-prompt_button_toggle-password" />
          }
        >
          <Input
            type="password"
            id="onepassword-credentials-prompt_input_password"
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

// ---------------------------------------------------------------------------------------------
// Two-factor prompt
// ---------------------------------------------------------------------------------------------

export interface OnePasswordTwoFactorPromptData {
  email: string;
  submitCode: (code: string) => Promise<boolean>;
}

/** React port of `OnePasswordTwoFactorPromptComponent`. Closes with `undefined`. */
export function OnePasswordTwoFactorPromptDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<undefined>();
  const data = useDialogData<OnePasswordTwoFactorPromptData>();
  const [code, setCode] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [refusedCode, setRefusedCode] = useState<string | undefined>();
  const [touchAll, setTouchAll] = useState(0);
  const [busy, setBusy] = useState(false);
  const control = useControlState({
    value: submitted,
    validators: [
      requiredWithMessage(t("verificationCodeRequired")),
      Validators.required,
      ({ value }) =>
        refusedCode != null && value === refusedCode
          ? { codeRefused: { message: t("enterValidVerificationCode") } }
          : null,
    ],
    touchAllVersion: touchAll,
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setSubmitted(code);
    setTouchAll((value) => value + 1);
    if (!code || (refusedCode != null && code === refusedCode)) return;
    setBusy(true);
    try {
      if (await data.submitCode(code)) {
        setRefusedCode(code);
      }
    } finally {
      setBusy(false);
    }
  };
  const cancel = () => {
    void ref.close(undefined);
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t("twoFactorAuthentication")}
        subtitle={data.email}
        headerEnd={
          <IconButton
            type="button"
            icon="bwi-close"
            buttonType="primaryGhost"
            size="default"
            label={t("close")}
            id="onepassword-two-factor-prompt_button_close"
            disabled={busy}
            onClick={cancel}
          />
        }
        footer={
          <>
            <Button
              buttonType="primary"
              type="submit"
              id="onepassword-two-factor-prompt_button_continue"
              loading={busy}
            >
              <span>{t("continue")}</span>
            </Button>
            <Button
              buttonType="secondary"
              type="button"
              id="onepassword-two-factor-prompt_button_cancel"
              disabled={busy}
              onClick={cancel}
            >
              <span>{t("cancel")}</span>
            </Button>
          </>
        }
      >
        <Typography as="p" variant="body1">
          {t("enterTheCodeFromYourAuthenticatorApp")}
        </Typography>
        <FormField
          disableMargin
          label={t("verificationCode")}
          control={control.state}
          controlId="onepassword-two-factor-prompt_input_code"
        >
          <Input
            autoFocus
            type="text"
            id="onepassword-two-factor-prompt_input_code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            // `appInputStripSpaces`
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setCode(event.currentTarget.value.replace(/\s/g, ""))
            }
          />
        </FormField>
      </Dialog>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------
// Import runner (`OnePasswordDirectImportService`, opening the React dialogs)
// ---------------------------------------------------------------------------------------------

export interface OnePasswordAccount {
  email: string;
  subdomain: string;
  domain: OnePasswordSignInDomain;
}

export function describeOnePasswordError(error: unknown, t: (key: string) => string) {
  const { field, messageKey } = onePasswordErrorDisplay(error);
  return { field, message: t(messageKey) };
}

export async function onePasswordSignsInWithPassword(
  importService: ImportServiceAbstraction,
  account: OnePasswordAccount,
): Promise<boolean> {
  const offered = await importService.onePasswordSignInMethods(account.email, {
    subdomain: account.subdomain,
    domain: account.domain,
  });
  return offered.password;
}

class TwoFactorPrompt {
  private dialog: DialogRef<undefined> | undefined;
  private answer: ((code: string | undefined) => void) | undefined;
  private reportRefused: ((refused: boolean) => void) | undefined;
  private cancelledByUser = false;

  readonly ui: OnePasswordTwoFactorUi = {
    provideTotp: () =>
      new Promise((resolve) => {
        this.answer = resolve;
        if (this.dialog == null) {
          this.open();
        } else {
          this.report(true);
        }
      }),
  };

  constructor(
    private readonly dialogs: DialogService,
    private readonly email: string,
    private readonly onOpen: () => void,
  ) {}

  get opened() {
    return this.dialog != null;
  }
  get cancelled() {
    return this.cancelledByUser;
  }

  close(): void {
    this.report(false);
    void this.dialog?.close();
  }

  private open(): void {
    this.onOpen();
    this.dialog = this.dialogs.open<undefined, OnePasswordTwoFactorPromptData>(
      OnePasswordTwoFactorPromptDialog,
      {
        data: {
          email: this.email,
          submitCode: (code) =>
            new Promise<boolean>((resolve) => {
              this.reportRefused = resolve;
              this.respond(code);
            }),
        },
        disableClose: true,
      },
    );
    void firstValueFrom(this.dialog.closed).then(() => {
      if (this.answer != null) {
        this.cancelledByUser = true;
        this.respond(undefined);
      }
    });
  }

  private respond(code: string | undefined): void {
    const answer = this.answer;
    this.answer = undefined;
    answer?.(code);
  }

  private report(refused: boolean): void {
    const reportRefused = this.reportRefused;
    this.reportRefused = undefined;
    reportRefused?.(refused);
  }
}

/** `OnePasswordDirectImportService.handleImport` with the React prompts. */
export function runOnePasswordImport(
  dialogs: DialogService,
  importService: ImportServiceAbstraction,
  t: (key: string) => string,
  account: OnePasswordAccount,
  organizationId: OrganizationId | undefined,
  selectedImportTarget: FolderView | CollectionView | undefined,
  canAccessImportExport: boolean,
): Promise<OnePasswordImportSummary | undefined> {
  return new Promise((resolve, reject) => {
    let signingIn = false;
    const twoFactor = new TwoFactorPrompt(
      dialogs,
      account.email,
      () => void credentialsDialog.close(),
    );

    const signIn = async (
      entered: OnePasswordSecretKeyAndPassword,
    ): Promise<OnePasswordCredentialsRejection | undefined> => {
      signingIn = true;
      let settle: () => void;
      try {
        const summary = await importService.importOnePassword(
          {
            credentials: {
              username: account.email,
              password: entered.password,
              account_key: entered.secretKey.trim(),
              sign_in_address: { subdomain: account.subdomain, domain: account.domain },
            },
            twoFactorUi: twoFactor.ui,
          },
          organizationId,
          selectedImportTarget,
          canAccessImportExport,
        );
        settle = () => resolve(summary);
      } catch (error) {
        if (twoFactor.cancelled) {
          settle = () => resolve(undefined);
        } else {
          const { field, message } = describeOnePasswordError(error, t);
          if ((field === "secretKey" || field === "secretKeyAndPassword") && !twoFactor.opened) {
            signingIn = false;
            return { field: field === "secretKey" ? field : undefined, message };
          }
          settle = () => reject(error);
        }
      }
      void credentialsDialog.close();
      twoFactor.close();
      settle();
      return undefined;
    };

    const credentialsDialog = dialogs.open<undefined, OnePasswordCredentialsPromptData>(
      OnePasswordCredentialsPromptDialog,
      { data: { email: account.email, signIn }, disableClose: true },
    );
    void firstValueFrom(credentialsDialog.closed).then(() => {
      if (!signingIn) resolve(undefined);
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Fields (`<import-onepassword>`)
// ---------------------------------------------------------------------------------------------

export function OnePasswordFields({
  email,
  onEmailChange,
  emailControl,
  subdomain,
  onSubdomainChange,
  subdomainControl,
  domain,
  onDomainChange,
}: {
  email: string;
  onEmailChange: (value: string) => void;
  emailControl: ControlState;
  subdomain: string;
  onSubdomainChange: (value: string) => void;
  subdomainControl: ControlState;
  domain: OnePasswordSignInDomain;
  onDomainChange: (value: OnePasswordSignInDomain) => void;
}) {
  const { t } = useI18n();
  return (
    <div>
      <FormField
        label={t("onePasswordEmail")}
        control={emailControl}
        controlId="import-onepassword_input_email"
        hint={<Hint>{t("onePasswordEmailHint")}</Hint>}
      >
        <Input
          type="email"
          id="import-onepassword_input_email"
          value={email}
          onChange={(event: ChangeEvent<HTMLInputElement>) => onEmailChange(event.target.value)}
        />
      </FormField>
      <FormField
        label={t("signInAddress")}
        control={subdomainControl}
        controlId="import-onepassword_input_subdomain"
      >
        <Input
          type="text"
          id="import-onepassword_input_subdomain"
          value={subdomain}
          onChange={(event: ChangeEvent<HTMLInputElement>) => onSubdomainChange(event.target.value)}
        />
      </FormField>
      <FormField disableMargin label={t("domain")}>
        <Select
          id="import-onepassword_bit-select_domain"
          value={domain}
          onChange={(value) => onDomainChange(value ?? "Global")}
        >
          {onePasswordSignInDomains.map((option) => (
            <SelectOption key={option.value} value={option.value} label={option.label} />
          ))}
        </Select>
      </FormField>
    </div>
  );
}
