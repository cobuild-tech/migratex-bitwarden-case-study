import { ChangeEvent, HTMLAttributes, ReactNode, useEffect, useRef, useState } from "react";

import { BitSvg } from "@bitwarden/assets/svg";
import {
  Badge,
  Checkbox,
  ControlState,
  FormControl,
  FormControlGroup,
  FormField,
  Hint,
  IconTile,
  Input,
  Label,
  Link,
  PasswordInputToggle,
  Popover,
  PopoverTrigger,
  RadioButton,
  Select,
  Spinner,
  Svg,
  Typography,
  ValidationErrors,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import {
  KeeperInlineAuthUi,
  KeeperInlineScreen,
} from "../../components/import-controls/direct/keeper/keeper-inline-auth-ui";
import {
  LastPassInlineAuthUi,
  LastPassInlineScreen,
} from "../../components/import-controls/direct/lastpass/lastpass-inline-auth-ui";
import { KEEPER_REGION_OPTIONS } from "../../components/keeper/keeper-region-options";
import {
  DeviceApprovalChannel,
  DnaMethod,
  DuoMethod,
  TwoFactorMethod,
} from "../../importers/keeper/access";

import { DirectImport } from "./use-direct-import";

/** `appInputVerbatim`. */
const VERBATIM = {
  autoComplete: "off",
  autoCapitalize: "none",
  autoCorrect: "none",
  spellCheck: false,
  inputMode: "verbatim" as HTMLAttributes<HTMLElement>["inputMode"],
};

/** A `ControlState` for a field whose touched/dirty flags the login card manages itself, the way
 *  the Angular card drives `markAsTouched`/`markAsPristine`/`reset`. */
function fieldState(
  errors: ValidationErrors | null,
  touched: boolean,
  disabled: boolean,
  setTouched: (touched: boolean) => void,
): ControlState {
  return {
    status: disabled ? "DISABLED" : errors ? "INVALID" : "VALID",
    touched,
    dirty: false,
    errors: disabled ? null : errors,
    required: true,
    requiredTrue: false,
    markAsUntouched: () => setTouched(false),
  };
}

/** A text field the login card answers from: value, touched, and "pristine since rejected". */
function useLoginField() {
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const [dirty, setDirty] = useState(false);
  return {
    value,
    touched,
    dirty,
    setTouched,
    change: (next: string) => {
      setValue(next);
      setDirty(true);
    },
    reset: () => {
      setValue("");
      setTouched(false);
      setDirty(false);
    },
    /** `markAsPristine(); markAsTouched()` keeping the value. */
    keepRejected: () => {
      setDirty(false);
      setTouched(true);
    },
  };
}

function Waiting({ titleKey, bodyKey }: { titleKey?: string; bodyKey?: string }) {
  const { t } = useI18n();
  return (
    <div
      className="tw-flex tw-flex-col tw-items-center tw-gap-2 tw-pt-4 tw-text-center"
      role="status"
      tabIndex={-1}
    >
      <Spinner size="base" />
      <div>
        {titleKey && (
          <Typography as="p" variant="body1" noMargin className="tw-mb-3 tw-font-semibold">
            {t(titleKey)}
          </Typography>
        )}
        {bodyKey && (
          <Typography as="p" variant="body1" noMargin className="tw-mb-0">
            {t(bodyKey)}
          </Typography>
        )}
      </div>
    </div>
  );
}

function MethodPicker<T extends number>({
  labelKey,
  idPrefix,
  methods,
  labelFn,
  value,
  onChange,
  disabled,
}: {
  labelKey: string;
  idPrefix: string;
  methods: readonly T[];
  labelFn: (method: T) => string;
  value: number | null;
  onChange: (value: number) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  return (
    <FormControlGroup
      as="bit-radio-group"
      block
      label={t(labelKey)}
      value={value}
      disabled={disabled}
      onChange={(next) => onChange(next as number)}
    >
      {methods.map((method) => (
        <RadioButton
          key={method}
          className="tw-block"
          value={method}
          id={`${idPrefix}${method}`}
          label={t(labelFn(method))}
        />
      ))}
    </FormControlGroup>
  );
}

function approvalLabel(method: DeviceApprovalChannel): string {
  switch (method) {
    case DeviceApprovalChannel.Email:
      return "email";
    case DeviceApprovalChannel.KeeperPush:
      return "keeperPush";
    case DeviceApprovalChannel.TwoFactor:
      return "twoFactorMethod";
    case DeviceApprovalChannel.AdminApproval:
      return "adminApproval";
    case DeviceApprovalChannel.KeeperDna:
      return "keeperDna";
    default:
      return "email";
  }
}

function twoFactorLabel(method: TwoFactorMethod): string {
  switch (method) {
    case TwoFactorMethod.Totp:
      return "authenticatorAppTotp";
    case TwoFactorMethod.Sms:
      return "textMessageSms";
    case TwoFactorMethod.Duo:
      return "duoSecurity";
    case TwoFactorMethod.Rsa:
      return "rsaSecurId";
    case TwoFactorMethod.Backup:
      return "backupCodes";
    case TwoFactorMethod.U2f:
      return "securityKeyU2f";
    case TwoFactorMethod.WebAuthn:
      return "securityKeyWebAuthn";
    case TwoFactorMethod.KeeperPush:
      return "keeperPush";
    case TwoFactorMethod.KeeperDna:
      return "keeperDna";
    default:
      return "unknownMethod";
  }
}

function duoLabel(method: DuoMethod): string {
  switch (method) {
    case DuoMethod.Push:
      return "duoPush";
    case DuoMethod.Sms:
      return "textMessageSms";
    case DuoMethod.Voice:
      return "phoneCall";
    case DuoMethod.Passcode:
      return "passcode";
    default:
      return "unknownMethod";
  }
}

function dnaLabel(method: DnaMethod): string {
  switch (method) {
    case DnaMethod.Push:
      return "pushNotification";
    case DnaMethod.Code:
      return "enterCodeManually";
    default:
      return "unknownMethod";
  }
}

function isCodeStage(stage: KeeperInlineScreen): boolean {
  return (
    (stage.kind === "approvalCode" && stage.variant === "email") ||
    (stage.kind === "twoFactorCode" && stage.needsInput)
  );
}

/** Moves focus to the prompt's first field (or its status) when the prompt changes; the card has
 *  to do it itself, or focus is left on a Continue button that has just been disabled. */
function useFocusPrompt(
  host: React.RefObject<HTMLDivElement | null>,
  stage: unknown,
  selector: string,
) {
  useEffect(() => {
    host.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [host, stage, selector]);
}

/** React port of `importer-controls-keeper-login`: renders one Keeper login prompt and answers it
 *  when the card's Continue lands on `KeeperInlineAuthUi.answer()`. */
export function KeeperLogin({
  ui,
  stage,
  busy,
}: {
  ui: KeeperInlineAuthUi;
  stage: KeeperInlineScreen;
  busy: boolean;
}) {
  const { t } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const [method, setMethod] = useState<number | null>(null);
  const code = useLoginField();
  const password = useLoginField();
  const ssoToken = useLoginField();
  const [codeRejected, setCodeRejected] = useState(false);
  const [passwordRejected, setPasswordRejected] = useState(false);

  // A rejected code or password is shown on its field; a fresh prompt starts empty. A rejected
  // code stays in the field so the user can see what they entered; the password is cleared.
  const [seenStage, setSeenStage] = useState<KeeperInlineScreen | null>(null);
  if (seenStage !== stage) {
    setSeenStage(stage);
    // Preselects the first method, as the legacy dialog did.
    if (
      stage.kind === "selectApproval" ||
      stage.kind === "selectTwoFactor" ||
      stage.kind === "selectDuo" ||
      stage.kind === "selectDna"
    ) {
      setMethod(stage.methods[0] ?? null);
    }
    const codeWasRejected =
      isCodeStage(stage) && (stage.kind === "approvalCode" || stage.kind === "twoFactorCode")
        ? stage.previousCodeRejected
        : false;
    const passwordWasRejected = stage.kind === "password" && stage.previousPasswordRejected;
    setCodeRejected(codeWasRejected);
    setPasswordRejected(passwordWasRejected);
    password.reset();
    if (codeWasRejected) {
      code.keepRejected();
    } else {
      code.reset();
    }
    if (passwordWasRejected) {
      password.setTouched(true);
    }
    ssoToken.reset();
  }

  // The password and token have already been handed over, so they aren't left in the form while
  // the request runs.
  const [seenBusy, setSeenBusy] = useState(busy);
  if (seenBusy !== busy) {
    setSeenBusy(busy);
    if (busy) {
      password.reset();
      ssoToken.reset();
    }
  }

  const codeErrors: ValidationErrors | null =
    codeRejected && !code.dirty
      ? { keeperCodeRejected: { message: t("keeperLoginCodeInvalid") } }
      : code.value.trim().length > 0
        ? null
        : { keeperCodeRequired: { message: t("verificationCodeRequired") } };
  const passwordErrors: ValidationErrors | null =
    passwordRejected && !password.dirty
      ? { keeperPasswordRejected: { message: t("keeperLoginPasswordInvalid") } }
      : password.value.length > 0
        ? null
        : { keeperPasswordRequired: { message: t("keeperLoginPasswordRequired") } };
  const ssoErrors: ValidationErrors | null =
    ssoToken.value.trim().length > 0
      ? null
      : { keeperSsoTokenRequired: { message: t("inputRequired") } };

  const codeDisabled = busy || !isCodeStage(stage);
  const passwordDisabled = busy || stage.kind !== "password";
  const ssoDisabled = busy || stage.kind !== "ssoToken";

  /** Answers the prompt that is showing from its field. An invalid field is only marked. */
  const answer = () => {
    const answerField = (
      field: ReturnType<typeof useLoginField>,
      errors: ValidationErrors | null,
      disabled: boolean,
      toValue: (value: string) => string,
    ) => {
      if (!disabled && errors != null) {
        field.setTouched(true);
        return;
      }
      ui.submit(toValue(field.value));
    };
    switch (stage.kind) {
      case "selectApproval":
      case "selectTwoFactor":
      case "selectDuo":
      case "selectDna":
        if (method != null) {
          ui.submit(method);
        }
        break;
      case "approvalCode":
        if (stage.variant === "email") {
          answerField(code, codeErrors, codeDisabled, (value) => value.trim());
        }
        break;
      case "twoFactorCode":
        if (stage.needsInput) {
          answerField(code, codeErrors, codeDisabled, (value) => value.trim());
        } else {
          // Push-style second factor: Continue confirms the user approved it on their device.
          ui.submit("");
        }
        break;
      case "password":
        answerField(password, passwordErrors, passwordDisabled, (value) => value);
        break;
      case "ssoToken":
        answerField(ssoToken, ssoErrors, ssoDisabled, (value) => value.trim());
        break;
    }
  };
  const answerRef = useRef(answer);
  useEffect(() => {
    answerRef.current = answer;
  });
  useEffect(() => {
    ui.registerAnswerer(() => answerRef.current());
    return () => ui.registerAnswerer(undefined);
  }, [ui]);

  useFocusPrompt(
    host,
    stage,
    'input[type="radio"]:checked, input:not([type="radio"]):not([type="hidden"]):not([disabled]), [role="status"]',
  );

  const codeField = (canResend: boolean) => (
    <FormField
      className="tw-max-w-sm"
      label={t("verificationCode")}
      controlId="importer-controls_input_keeper-code"
      control={fieldState(codeErrors, code.touched, codeDisabled, code.setTouched)}
      hint={
        canResend ? (
          // The field swaps its hint for an error while the code is invalid, so the link returns
          // as soon as the user types.
          <Hint>
            <Link
              as="button"
              type="button"
              linkType="primary"
              className="tw-text-xs"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => ui.resend()}
              id="importer-controls_button_keeper-resend-code"
            >
              {t("resendCode")}
            </Link>
          </Hint>
        ) : undefined
      }
    >
      <Input
        type="text"
        {...VERBATIM}
        value={code.value}
        disabled={codeDisabled}
        onBlur={() => code.setTouched(true)}
        onChange={(event: ChangeEvent<HTMLInputElement>) => code.change(event.target.value)}
      />
    </FormField>
  );

  let content: ReactNode = null;
  switch (stage.kind) {
    case "selectApproval":
      content = (
        <MethodPicker
          labelKey="keeperLoginApprovalMethod"
          idPrefix="importer-controls_radio_keeper-approval-"
          methods={stage.methods}
          labelFn={approvalLabel}
          value={method}
          onChange={setMethod}
          disabled={busy}
        />
      );
      break;
    case "approvalCode":
      content =
        stage.variant === "email" ? (
          codeField(true)
        ) : stage.variant === "admin" ? (
          <Waiting titleKey="adminApprovalRequested" bodyKey="keeperLoginAdminRequestedDesc" />
        ) : (
          <Waiting titleKey="keeperPushSent" bodyKey="keeperLoginPushSentDesc" />
        );
      break;
    case "selectTwoFactor":
      content = (
        <MethodPicker
          labelKey="selectTwoFactorMethod"
          idPrefix="importer-controls_radio_keeper-two-factor-"
          methods={stage.methods}
          labelFn={twoFactorLabel}
          value={method}
          onChange={setMethod}
          disabled={busy}
        />
      );
      break;
    case "twoFactorCode":
      content = stage.needsInput ? (
        codeField(stage.canResend)
      ) : (
        <Typography as="p" variant="body1">
          {t("mfaPushDesc")}
        </Typography>
      );
      break;
    case "selectDuo":
      content = (
        <>
          <Typography as="p" variant="body1" className="tw-mb-2">
            {stage.phoneNumber}
          </Typography>
          <MethodPicker
            labelKey="duoVerification"
            idPrefix="importer-controls_radio_keeper-duo-"
            methods={stage.methods}
            labelFn={duoLabel}
            value={method}
            onChange={setMethod}
            disabled={busy}
          />
        </>
      );
      break;
    case "duoPush":
      content = <Waiting titleKey="duoVerification" bodyKey="duoPushWaiting" />;
      break;
    case "selectDna":
      content = (
        <MethodPicker
          labelKey="keeperDnaVerification"
          idPrefix="importer-controls_radio_keeper-dna-"
          methods={stage.methods}
          labelFn={dnaLabel}
          value={method}
          onChange={setMethod}
          disabled={busy}
        />
      );
      break;
    case "dnaPush":
      content = <Waiting titleKey="keeperLoginDnaSent" bodyKey="keeperLoginDnaSentDesc" />;
      break;
    case "ssoToken":
      content = (
        <>
          <Typography as="p" variant="body2">
            {t("keeperSsoDesc")}
          </Typography>
          <FormField
            className="tw-max-w-sm"
            controlId="importer-controls_input_keeper-sso-token"
            control={fieldState(ssoErrors, ssoToken.touched, ssoDisabled, ssoToken.setTouched)}
            label={
              <>
                {t("ssoToken")}
                <PopoverTrigger
                  position="above-center"
                  popover={
                    <Popover title={t("ssoAuthRequired")}>
                      <p>{t("keeperSsoDesc")}</p>
                    </Popover>
                  }
                >
                  <Link
                    as="button"
                    type="button"
                    className="tw-border-none tw-bg-transparent tw-text-primary-600 tw-p-0"
                    title={t("ssoAuthRequired")}
                    aria-label={t("ssoAuthRequired")}
                    startIcon="bwi-question-circle"
                  />
                </PopoverTrigger>
              </>
            }
          >
            <Input
              type="text"
              {...VERBATIM}
              value={ssoToken.value}
              disabled={ssoDisabled}
              onBlur={() => ssoToken.setTouched(true)}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                ssoToken.change(event.target.value)
              }
            />
          </FormField>
        </>
      );
      break;
    case "password":
      content = (
        <FormField
          className="tw-max-w-sm"
          label={t("masterPassword")}
          controlId="importer-controls_input_keeper-password"
          control={fieldState(
            passwordErrors,
            password.touched,
            passwordDisabled,
            password.setTouched,
          )}
          suffix={<PasswordInputToggle />}
        >
          <Input
            type="password"
            {...VERBATIM}
            value={password.value}
            disabled={passwordDisabled}
            onBlur={() => password.setTouched(true)}
            onChange={(event: ChangeEvent<HTMLInputElement>) => password.change(event.target.value)}
          />
        </FormField>
      );
      break;
  }

  // Inert while a request is in flight, so the field can't be edited or resubmitted.
  return (
    <div ref={host} className="tw-contents" inert={busy}>
      {content}
    </div>
  );
}

/** React port of `importer-controls-lastpass-login`. */
export function LastPassLogin({
  ui,
  stage,
  busy,
}: {
  ui: LastPassInlineAuthUi;
  stage: LastPassInlineScreen;
  busy: boolean;
}) {
  const { t } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const code = useLoginField();
  const password = useLoginField();
  const [codeRejected, setCodeRejected] = useState(false);
  const [passwordRejected, setPasswordRejected] = useState(false);

  const [seenStage, setSeenStage] = useState<LastPassInlineScreen | null>(null);
  if (seenStage !== stage) {
    setSeenStage(stage);
    const codeWasRejected = stage.kind === "code" && stage.previousCodeRejected;
    const passwordWasRejected = stage.kind === "password" && stage.previousPasswordRejected;
    setCodeRejected(codeWasRejected);
    setPasswordRejected(passwordWasRejected);
    password.reset();
    if (codeWasRejected) {
      code.keepRejected();
    } else {
      code.reset();
    }
    if (passwordWasRejected) {
      password.setTouched(true);
    }
  }

  const [seenBusy, setSeenBusy] = useState(busy);
  if (seenBusy !== busy) {
    setSeenBusy(busy);
    if (busy) {
      password.reset();
    }
  }

  const codeErrors: ValidationErrors | null =
    codeRejected && !code.dirty
      ? { lastPassCodeRejected: { message: t("lastPassLoginCodeInvalid") } }
      : code.value.trim().length > 0
        ? null
        : { lastPassCodeRequired: { message: t("verificationCodeRequired") } };
  const passwordErrors: ValidationErrors | null =
    passwordRejected && !password.dirty
      ? { lastPassPasswordRejected: { message: t("lastPassLoginPasswordInvalid") } }
      : password.value.length > 0
        ? null
        : { lastPassPasswordRequired: { message: t("lastPassLoginPasswordRequired") } };
  const codeDisabled = busy || stage.kind !== "code";
  const passwordDisabled = busy || stage.kind !== "password";

  const answer = () => {
    if (stage.kind === "password") {
      if (!passwordDisabled && passwordErrors != null) {
        password.setTouched(true);
        return;
      }
      ui.submit(password.value);
    } else if (stage.kind === "code") {
      if (!codeDisabled && codeErrors != null) {
        code.setTouched(true);
        return;
      }
      ui.submit(code.value.trim());
    }
  };
  const answerRef = useRef(answer);
  useEffect(() => {
    answerRef.current = answer;
  });
  useEffect(() => {
    ui.registerAnswerer(() => answerRef.current());
    return () => ui.registerAnswerer(undefined);
  }, [ui]);

  useFocusPrompt(host, stage, 'input:not([type="hidden"]):not([disabled]), [role="status"]');

  return (
    <div ref={host} className="tw-contents" inert={busy}>
      {stage.kind === "sso" && (
        <div
          className="tw-flex tw-flex-col tw-items-center tw-gap-2 tw-pt-4 tw-text-center"
          role="status"
          tabIndex={-1}
        >
          <Spinner size="base" />
          <Typography as="p" variant="body1" noMargin className="tw-mb-0 tw-font-semibold">
            {t("lastPassLoginWaitingForSso")}
          </Typography>
          <Typography as="p" variant="body1" noMargin className="tw-mb-0 tw-max-w-sm">
            {t("lastPassLoginWaitingForSsoDesc")}
          </Typography>
        </div>
      )}
      {stage.kind === "password" && (
        <FormField
          className="tw-max-w-sm"
          label={t("masterPassword")}
          controlId="importer-controls_input_lastpass-password"
          control={fieldState(
            passwordErrors,
            password.touched,
            passwordDisabled,
            password.setTouched,
          )}
          suffix={<PasswordInputToggle />}
        >
          <Input
            type="password"
            {...VERBATIM}
            value={password.value}
            disabled={passwordDisabled}
            onBlur={() => password.setTouched(true)}
            onChange={(event: ChangeEvent<HTMLInputElement>) => password.change(event.target.value)}
          />
        </FormField>
      )}
      {stage.kind === "code" && (
        <FormField
          className="tw-max-w-sm"
          label={t("verificationCode")}
          controlId="importer-controls_input_lastpass-code"
          control={fieldState(codeErrors, code.touched, codeDisabled, code.setTouched)}
        >
          <Input
            type="text"
            {...VERBATIM}
            value={code.value}
            disabled={codeDisabled}
            onBlur={() => code.setTouched(true)}
            onChange={(event: ChangeEvent<HTMLInputElement>) => code.change(event.target.value)}
          />
        </FormField>
      )}
    </div>
  );
}

const INTRO_ROWS = [
  {
    icon: "bwi-lock",
    title: "importDataSecureByDesignTitleV2",
    body: "importDataSecureByDesignBodyV2",
  },
  { icon: "bwi-eye", title: "importDataLoginInfoTitleV2", body: "importDataLoginInfoBodyV2" },
  {
    icon: "bwi-download",
    title: "importDataAutomaticTransferTitle",
    body: "importDataAutomaticTransferBody",
  },
] as const;

/** React port of `importer-controls-direct`: the intro page, then the vendor's credential fields
 *  and inline login prompts. */
export function DirectImportPanel({
  direct,
  importType,
  vendorName,
  vendorIcon,
}: {
  direct: DirectImport;
  importType: string;
  vendorName: string;
  vendorIcon?: BitSvg;
}) {
  const { t } = useI18n();
  const host = useRef<HTMLDivElement>(null);

  // Back on the form after a login ends (a failure, or leaving): put focus on the Email field.
  const loginShowing = direct.keeperStage.kind !== "idle" || direct.lastPassStage.kind !== "idle";
  const loginWasShowing = useRef(false);
  useEffect(() => {
    if (loginWasShowing.current && !loginShowing) {
      const emailId = direct.isLastPass
        ? "#importer-controls_input_lastpass-email"
        : "#importer-controls_input_keeper-email";
      host.current?.querySelector<HTMLElement>(emailId)?.focus();
    }
    loginWasShowing.current = loginShowing;
  }, [loginShowing, direct.isLastPass]);

  if (direct.step === "intro") {
    return (
      <div ref={host} className="tw-contents">
        <Typography
          as="h2"
          variant="h2"
          noMargin
          className="tw-mb-0 tw-flex tw-items-center tw-gap-2 !tw-text-fg-heading"
        >
          {t("importDataDirectTitle")}
          <Badge variant="success" size="small" startIcon={null}>
            {t("fastest")}
          </Badge>
        </Typography>
        <Typography as="p" variant="body1" className="tw-text-fg-body tw-mb-4">
          {t("importDataDirectSubtitlePrefix")}{" "}
          <span className="tw-font-semibold">{vendorName}</span>{" "}
          {t("importDataDirectSubtitleSuffix")}
        </Typography>
        <div className="tw-flex tw-flex-col tw-gap-4">
          {INTRO_ROWS.map((row) => (
            <div key={row.icon} className="tw-flex tw-min-h-11 tw-items-center tw-gap-4">
              <IconTile icon={row.icon} aria-hidden="true" />
              <div>
                <Typography as="h3" variant="h6" noMargin className="tw-mb-0 !tw-text-fg-heading">
                  {t(row.title)}
                </Typography>
                <Typography as="p" variant="body2" noMargin className="tw-text-fg-body tw-mb-0">
                  {row.icon === "bwi-eye" ? t(row.body, vendorName) : t(row.body)}
                </Typography>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const keeperIdle = direct.keeperScreen.kind === "idle";
  const lastPassIdle = direct.lastPassScreen.kind === "idle";

  return (
    <div ref={host} className="tw-contents">
      {importType === "keeper" || direct.isLastPass ? (
        <div className="tw-flex tw-items-center tw-gap-4 tw-mb-4">
          {vendorIcon && <Svg content={vendorIcon} className="tw-size-12" />}
          <div>
            <Typography as="h2" variant="h2" noMargin className="tw-mb-0 !tw-text-fg-heading">
              {t("importDataLoginTitle", vendorName)}
            </Typography>
            <Typography as="p" variant="body1" noMargin className="tw-text-fg-body tw-mb-0">
              {t(direct.subtitleKey ?? "importDataLoginSubtitle")}
            </Typography>
          </div>
        </div>
      ) : (
        <>
          <div className="tw-flex tw-items-center tw-gap-2">
            {vendorIcon && <Svg content={vendorIcon} className="tw-size-6" />}
            <Typography as="h2" variant="h2" noMargin>
              {t("importDataLoginTitle", vendorName)}
            </Typography>
          </div>
          <Typography as="p" variant="body1" className="tw-text-fg-body-subtle tw-mt-1">
            {t("importDataLoginSubtitle")}
          </Typography>
        </>
      )}

      {importType === "keeper" && (
        <>
          {/* Hidden, not removed: matches Angular, which keeps the email's login error. */}
          <div hidden={!keeperIdle}>
            <FormField
              className="tw-max-w-sm"
              label={t("email")}
              controlId="importer-controls_input_keeper-email"
              control={direct.keeperEmail.control.state}
            >
              <Input
                type="text"
                autoFocus
                value={direct.keeperEmail.value}
                disabled={direct.keeperEmail.control.state.status === "DISABLED"}
                onBlur={direct.keeperEmail.control.markAsTouched}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  direct.keeperEmail.setValue(event.target.value)
                }
              />
            </FormField>
            <FormField
              className="tw-max-w-sm"
              label={t("keeperLoginServerLabel")}
              controlId="importer-controls_select_keeper-region"
            >
              <Select
                id="importer-controls_select_keeper-region"
                value={direct.keeperRegion}
                items={KEEPER_REGION_OPTIONS.map((region) => ({
                  value: region.value,
                  label: region.label,
                }))}
                onChange={(value) => value != null && direct.setKeeperRegion(value)}
              />
            </FormField>
          </div>
          {!keeperIdle && (
            <KeeperLogin
              ui={direct.keeperUi}
              stage={direct.keeperScreen}
              busy={direct.keeperBusy}
            />
          )}
        </>
      )}
      {importType === "lastpasscsv" && (
        <>
          {/* Hidden, not removed: matches Angular, which keeps the email's login error. */}
          <div hidden={!lastPassIdle}>
            <FormField
              className="tw-max-w-sm"
              label={t("email")}
              controlId="importer-controls_input_lastpass-email"
              control={direct.lastPassEmail.control.state}
            >
              <Input
                type="text"
                autoFocus
                value={direct.lastPassEmail.value}
                disabled={direct.lastPassEmail.control.state.status === "DISABLED"}
                onBlur={direct.lastPassEmail.control.markAsTouched}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  direct.lastPassEmail.setValue(event.target.value)
                }
              />
            </FormField>
            <FormControl disableMargin label={<Label>{t("includeSharedFolders")}</Label>}>
              <Checkbox
                id="importer-controls_input_include-shared-folders"
                checked={direct.includeSharedFolders}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  direct.setIncludeSharedFolders(event.target.checked)
                }
              />
            </FormControl>
          </div>
          {!lastPassIdle && (
            <LastPassLogin
              ui={direct.lastPassUi}
              stage={direct.lastPassScreen}
              busy={direct.lastPassBusy}
            />
          )}
        </>
      )}
    </div>
  );
}
