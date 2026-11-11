import { ChangeEvent, ClipboardEvent, useEffect, useMemo, useRef, useState } from "react";

import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { VerificationType } from "@bitwarden/common/auth/enums/verification-type";
import { UserVerificationOptions } from "@bitwarden/common/auth/types/user-verification-options";
import { VerificationWithSecret } from "@bitwarden/common/auth/types/verification";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import {
  Button,
  FormField,
  Icon,
  Input,
  Link,
  PasswordInputToggle,
  ValidatorFn,
  Validators,
  useAutofocus,
  useBitField,
  useBitForm,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

const emptyOptions: UserVerificationOptions = {
  client: { masterPassword: false, pin: false, biometrics: false },
  server: { masterPassword: false, otp: false },
};

export type UserVerificationFormInputProps = {
  /** `registerOnChange`: receives the verification on every secret change. */
  onChange: (verification: VerificationWithSecret) => void;
  /** `[(invalidSecret)]` */
  invalidSecret: boolean;
  onInvalidSecretChange: (value: boolean) => void;
  /** `(pasteSubmit)`: only in OTP mode. */
  onPasteSubmit?: () => void;
  /** Old `app-user-verification` dialogs show an explicit Send code action instead. */
  requestOtpOnMount?: boolean;
  /** Parent form submit count, used to reproduce `markAllAsTouched()`. */
  validationRequest?: number;
  /** `setDisabledState` */
  disabled?: boolean;
};

/**
 * React port of `app-user-verification-form-input` (libs/auth), server mode only: the web
 * account dialogs never use the client (PIN, biometrics) mode. The Angular component stays for
 * every other caller.
 */
export function UserVerificationFormInput({
  onChange,
  invalidSecret,
  onInvalidSecretChange,
  onPasteSubmit,
  requestOtpOnMount = true,
  validationRequest = 0,
  disabled = false,
}: UserVerificationFormInputProps) {
  const { t } = useI18n();
  const userVerification = useService(UserVerificationService);

  const [options, setOptions] = useState<UserVerificationOptions>(emptyOptions);
  const [disableRequestOTP, setDisableRequestOTP] = useState(false);
  const [sentInitialCode, setSentInitialCode] = useState(false);
  const [sentCode, setSentCode] = useState(false);
  const [initialized, setInitialized] = useState(false);

  // `appAutofocus` on the master password field: retries until focused, so a field that mounts
  // while its dialog container is still hidden still takes focus.
  const secretInput = useRef<HTMLInputElement>(null);
  useAutofocus(secretInput, options.server.masterPassword);
  const onChangeRef = useRef(onChange);
  const onInvalidRef = useRef(onInvalidSecretChange);
  useEffect(() => {
    onChangeRef.current = onChange;
    onInvalidRef.current = onInvalidSecretChange;
  });

  const form = useBitForm<{ secret: string | null }>({
    mode: "all",
    defaultValues: { secret: "" },
  });

  const invalidSecretMessage = options.server.masterPassword
    ? t("incorrectPassword")
    : t("incorrectCode");
  const validators = useMemo<ValidatorFn[]>(
    () => [
      Validators.required,
      () => (invalidSecret ? { invalidSecret: { message: invalidSecretMessage } } : null),
    ],
    [invalidSecret, invalidSecretMessage],
  );
  const secret = useBitField({ control: form.control, name: "secret", validators });

  // The `invalidSecret` setter marks the secret as touched and re-validates it.
  const markTouched = secret.field.onBlur;
  // Angular's setter only runs when the parent changes the input, never at creation, so the
  // untouched field must not show "Input is required." when the dialog opens.
  const invalidSecretMounted = useRef(false);
  useEffect(() => {
    if (!invalidSecretMounted.current) {
      invalidSecretMounted.current = true;
      return;
    }
    if (invalidSecret) {
      markTouched();
    }
    void form.trigger("secret");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidSecret]);

  useEffect(() => {
    if (validationRequest > 0) {
      markTouched();
      void form.trigger("secret");
    }
    // `markTouched` and the form object are stable react-hook-form adapters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validationRequest]);

  const optionsRef = useRef(options);

  const processSecretChanges = (value: string | null) => {
    onInvalidRef.current(false);
    onChangeRef.current({
      type: optionsRef.current.server.masterPassword
        ? VerificationType.MasterPassword
        : VerificationType.OTP,
      secret: Utils.isNullOrWhitespace(value) ? null : value,
    } as VerificationWithSecret);
  };

  const requestOTP = async () => {
    if (optionsRef.current.server.masterPassword) {
      return;
    }
    setDisableRequestOTP(true);
    try {
      await userVerification.requestOTP();
      setSentCode(true);
      setSentInitialCode(true);
      if (requestOtpOnMount) {
        setTimeout(() => setSentCode(false), 3000);
      }
    } finally {
      setDisableRequestOTP(false);
    }
  };

  useEffect(() => {
    let current = true;
    void userVerification.getAvailableVerificationOptions("server").then((loaded) => {
      if (!current) return;
      optionsRef.current = loaded;
      setOptions(loaded);
      if (loaded.server.otp && requestOtpOnMount) {
        void requestOTP();
      }
      processSecretChanges(form.getValues("secret"));
      setInitialized(true);
    });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userVerification]);

  const setSecret = (value: string) => {
    secret.field.onChange(value);
    if (initialized) {
      processSecretChanges(value);
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    if (!options.server.otp) return;
    const pasted = event.clipboardData?.getData("text")?.trim() ?? "";
    if (!pasted) return;
    event.preventDefault();
    setSecret(pasted);
    onPasteSubmit?.();
  };

  const isDisabled = disabled;

  return (
    <>
      {options.server.masterPassword && (
        <FormField
          disableMargin
          label={t("masterPass")}
          hint={t("confirmIdentity")}
          control={secret.control}
          controlId="masterPassword"
          suffix={<PasswordInputToggle type="button" />}
        >
          <Input
            id="masterPassword"
            type="password"
            name="MasterPasswordHash"
            ref={secretInput}
            {...{ appautofocus: "" }}
            disabled={isDisabled}
            value={secret.field.value ?? ""}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setSecret(e.currentTarget.value)}
            onBlur={secret.field.onBlur}
          />
        </FormField>
      )}
      {options.server.otp && (
        <>
          {requestOtpOnMount ? (
            !sentInitialCode ? (
              <div className="tw-mb-6">
                <Icon name="bwi-spinner" className="bwi-spin" ariaLabel={t("loading")} />
              </div>
            ) : (
              <div className="tw-mb-6">
                {t("enterVerificationCodeSentToEmail")}
                <p className="tw-mb-0">
                  <Link
                    as="button"
                    type="button"
                    linkType="primary"
                    disabled={disableRequestOTP || isDisabled}
                    onClick={() => void requestOTP()}
                  >
                    {t("resendCode")}
                  </Link>
                  {sentCode && (
                    <span className="tw-ml-2 tw-text-success" role="alert">
                      <Icon name="bwi-check-circle" /> {t("codeSent")}
                    </span>
                  )}
                </p>
              </div>
            )
          ) : (
            <div className="tw-mb-6">
              <label className="tw-block">{t("sendVerificationCode")}</label>
              <Button
                type="button"
                action={requestOTP}
                autoFocus
                disabled={disableRequestOTP || isDisabled}
              >
                {t("sendCode")}
              </Button>
              {sentCode && (
                <span className="tw-ml-2 tw-text-success" role="alert">
                  <Icon name="bwi-check-circle" /> {t("codeSent")}
                </span>
              )}
            </div>
          )}
          <FormField
            disableMargin
            label={t("verificationCode")}
            hint={t("confirmIdentity")}
            control={secret.control}
            controlId="verificationCode"
          >
            <Input
              id="verificationCode"
              type="text"
              name="verificationCode"
              disabled={isDisabled}
              value={secret.field.value ?? ""}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setSecret(e.currentTarget.value)}
              onBlur={secret.field.onBlur}
              onPaste={onPaste}
            />
          </FormField>
        </>
      )}
    </>
  );
}
