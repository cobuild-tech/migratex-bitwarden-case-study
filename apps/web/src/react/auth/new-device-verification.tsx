import { ChangeEvent, ClipboardEvent, useEffect, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { NewDeviceVerificationComponentService } from "@bitwarden/auth/angular/new-device-verification/new-device-verification-component.service";
import {
  LoginStrategyServiceAbstraction,
  LoginStrategySessionTimeoutService,
  LoginSuccessHandlerService,
} from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { MasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import {
  Button,
  ControlState,
  FormField,
  Input,
  Link,
  SubmitForm,
  useControlState,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";

const AUTHENTICATION_SESSION_TIMEOUT_ROUTE = "/authentication-timeout";

/** `appInputVerbatim` with its default condition (`""`). */
const verbatimInputAttributes = {
  autoComplete: "off",
  autoCapitalize: "none",
  autoCorrect: "none",
  spellCheck: false,
  inputMode: "verbatim" as "text",
};

/** `codeControl.setErrors({ serverError })`: kept until the value next changes. */
function controlWithServerError(control: ControlState, message: string | null): ControlState {
  return message == null
    ? control
    : { ...control, status: "INVALID", errors: { serverError: { message } } };
}

/** `#/new-device-verification`: React port of `NewDeviceVerificationComponent` (libs/auth). */
export function NewDeviceVerificationPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const api = useService(ApiService);
  const loginStrategy = useService(LoginStrategyServiceAbstraction);
  const log = useService(LogService);
  const i18n = useService(I18nService);
  const loginSuccess = useService(LoginSuccessHandlerService);
  const accounts = useService(AccountService);
  const masterPassword = useService(MasterPasswordServiceAbstraction);
  const componentService = useService(NewDeviceVerificationComponentService);
  const sessionTimeout = useService(LoginStrategySessionTimeoutService);

  // `ngOnInit` reads the client's back-button preference once.
  const [showBackButton] = useState(() => componentService.showBackButton());
  const [disableRequestOTP, setDisableRequestOTP] = useState(false);

  // Form group: `code` (required, updateOn change). The ref lets `submit` read a pasted value
  // before React re-renders.
  const [code, setCodeState] = useState("");
  const codeRef = useRef("");
  const [serverError, setServerError] = useState<string | null>(null);
  const [touchVersion, setTouchVersion] = useState(0);
  const codeState = useControlState({
    value: code,
    validators: [Validators.required],
    touchAllVersion: touchVersion,
  });
  const codeControl = controlWithServerError(codeState.state, serverError);
  const formInvalid = codeControl.status === "INVALID";

  const setCode = (value: string) => {
    codeRef.current = value;
    setCodeState(value);
    // Re-validation on `setValue` drops the server error.
    setServerError(null);
  };

  // Redirect to the timeout route if the session expires.
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax
    const subscription = sessionTimeout.loginSessionTimeout$.subscribe(() => {
      // As in Angular, only a synchronous navigation failure reaches the catch.
      try {
        void navigate([AUTHENTICATION_SESSION_TIMEOUT_ROUTE]);
      } catch (err) {
        log.error(`Failed to navigate to ${AUTHENTICATION_SESSION_TIMEOUT_ROUTE} route`, err);
      }
    });
    return () => subscription.unsubscribe();
  }, [log, navigate, sessionTimeout]);

  const resendOTP = async () => {
    setDisableRequestOTP(true);
    try {
      const email = await loginStrategy.getEmail();
      const masterPasswordHash = await loginStrategy.getMasterPasswordHash();

      if (!email || !masterPasswordHash) {
        throw new Error("Missing email or master password hash");
      }

      await api.send(
        "POST",
        "/accounts/resend-new-device-otp",
        {
          email: email,
          masterPasswordHash: masterPasswordHash,
        },
        false,
        false,
      );
    } catch (e) {
      log.error(e);
    } finally {
      setDisableRequestOTP(false);
    }
  };

  const submit = async (): Promise<void> => {
    const value = codeRef.current;
    if (!value) {
      return;
    }

    try {
      const authResult = await loginStrategy.logInNewDeviceVerification(value);

      if (authResult.requiresTwoFactor) {
        await navigate(["/2fa"]);
        return;
      }

      await loginSuccess.run(authResult.userId, authResult.masterPassword);

      // TODO: PM-22663 use the new service to handle routing.
      const activeUserId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));

      const forceSetPasswordReason = await firstValueFrom(
        masterPassword.forceSetPasswordReason$(activeUserId),
      );

      if (
        forceSetPasswordReason === ForceSetPasswordReason.WeakMasterPassword ||
        forceSetPasswordReason === ForceSetPasswordReason.AdminForcePasswordReset
      ) {
        await navigate(["/change-password"]);
      } else {
        await navigate(["/vault"]);
      }
    } catch (e) {
      log.error(e);
      let errorMessage =
        (e as { response?: { error_description?: string } } | undefined)?.response
          ?.error_description ?? i18n.t("errorOccurred");

      if (errorMessage.includes("Invalid New Device OTP")) {
        errorMessage = i18n.t("invalidVerificationCode");
      }

      setServerError(errorMessage);
      // For Enter key press scenarios the control must be marked touched to show the error.
      setTouchVersion((version) => version + 1);
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pastedText = event.clipboardData?.getData("text")?.trim() ?? "";
    if (!pastedText) {
      return;
    }
    event.preventDefault();
    setCode(pastedText);
    // `formGroupDirective.onSubmit(...)`: submits even while the Continue button is still disabled.
    event.currentTarget.form?.requestSubmit();
  };

  return (
    <SubmitForm onSubmit={submit}>
      <FormField
        label={t("verificationCode")}
        control={codeControl}
        controlId="verificationCode"
        className="!tw-mb-1"
      >
        <Input
          id="verificationCode"
          name="verificationCode"
          type="text"
          value={code}
          control={codeControl}
          {...verbatimInputAttributes}
          onChange={(event: ChangeEvent<HTMLInputElement>) => setCode(event.target.value)}
          onBlur={codeState.markAsTouched}
          onPaste={onPaste}
        />
      </FormField>

      <Link
        as="button"
        type="button"
        linkType="primary"
        className="tw-text-sm"
        disabled={disableRequestOTP}
        onClick={(): void => void resendOTP()}
      >
        {t("resendCode")}
      </Link>

      <div className="tw-grid tw-gap-3 tw-mt-4">
        <Button type="submit" buttonType="primary" block formButton disabled={formInvalid}>
          {t("continueLoggingIn")}
        </Button>

        {showBackButton && (
          <>
            <div className="tw-text-center">{t("or")}</div>

            <Button type="button" buttonType="secondary" block onClick={(): void => history.back()}>
              {t("back")}
            </Button>
          </>
        )}
      </div>
    </SubmitForm>
  );
}
