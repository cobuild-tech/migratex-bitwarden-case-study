import { ChangeEvent, ComponentProps, ReactNode, useRef, useState } from "react";

import {
  LoginStrategyServiceAbstraction,
  LoginSuccessHandlerService,
  PasswordLoginCredentials,
} from "@bitwarden/auth/common";
import { TwoFactorProviderType } from "@bitwarden/common/auth/enums/two-factor-provider-type";
import { TokenTwoFactorRequest } from "@bitwarden/common/auth/models/request/identity-token/token-two-factor.request";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import {
  Button,
  ControlState,
  FormField,
  Input,
  Link,
  SubmitForm,
  Typography,
  useAutofocus,
  useControlState,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";

function RouterButton({
  to,
  children,
  ...props
}: { to: string; children: ReactNode } & Omit<
  Extract<ComponentProps<typeof Button>, { as: "a" }>,
  "as" | "href"
>) {
  const navigate = useNavigate();
  return (
    <Button
      {...props}
      as="a"
      href={`#${to}`}
      onClick={(event) => {
        event.preventDefault();
        void navigate(to);
      }}
    >
      {children}
    </Button>
  );
}

/** `recover-2fa`: disable two-step login with a single-use recovery code, then log in. */
export function RecoverTwoFactorPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const loginStrategy = useService(LoginStrategyServiceAbstraction);
  const loginSuccessHandler = useService(LoginSuccessHandlerService);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const validation = useService(ValidationService);

  const [email, setEmail] = useState("");
  const [masterPassword, setMasterPassword] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryCodeError, setRecoveryCodeError] = useState<string | null>(null);
  const [touchAll, setTouchAll] = useState(0);
  const emailControl = useControlState({
    value: email,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });
  const passwordControl = useControlState({
    value: masterPassword,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });
  const recoveryControl = useControlState({
    value: recoveryCode,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });
  const recoveryControlState: ControlState = recoveryCodeError
    ? {
        ...recoveryControl.state,
        status: "INVALID",
        touched: true,
        errors: { invalidRecoveryCode: { message: recoveryCodeError } },
      }
    : recoveryControl.state;
  const emailRef = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);
  useAutofocus(emailRef as { current: HTMLElement | null });

  const clearRecoveryError = () => setRecoveryCodeError(null);
  const submit = async () => {
    setTouchAll((version) => version + 1);
    // Angular's required validator considers whitespace to be a value.
    if (email === "" || masterPassword === "" || recoveryCode === "") {
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedRecoveryCode = recoveryCode.replace(/\s/g, "").toLowerCase();
    const twoFactorRequest = new TokenTwoFactorRequest(
      TwoFactorProviderType.RecoveryCode,
      normalizedRecoveryCode,
      false,
    );
    const credentials = new PasswordLoginCredentials(
      normalizedEmail,
      masterPassword,
      twoFactorRequest,
    );

    try {
      const authResult = await loginStrategy.logIn(credentials);
      toast.showToast({ variant: "success", title: "", message: t("youHaveBeenLoggedIn") });
      toast.showToast({ variant: "success", title: "", message: t("twoStepRecoverDisabled") });
      await loginSuccessHandler.run(authResult.userId, masterPassword);
      await navigate("/settings/security/two-factor");
    } catch (error: unknown) {
      if (error instanceof ErrorResponse) {
        if (
          error.message.includes(
            "Two-factor recovery has been performed. SSO authentication is required.",
          )
        ) {
          toast.showToast({
            variant: "success",
            title: "",
            message: t("twoStepRecoverDisabled"),
          });
          toast.showToast({ variant: "error", title: "", message: t("ssoLoginIsRequired") });
          await navigate("/login");
          return;
        }

        log.error("Error logging in automatically: ", error.message);
        if (error.message.includes("Two-step token is invalid")) {
          setRecoveryCodeError(t("invalidRecoveryCode"));
        } else {
          validation.showError(error.message);
        }
        return;
      }

      log.error("Error logging in automatically: ", error);
      validation.showError(error);
    }
  };

  return (
    <SubmitForm onSubmit={submit}>
      <Typography as="div" variant="body1">
        {t("logInBelowUsingYourSingleUseRecoveryCode")}{" "}
        <Link
          href="https://bitwarden.com/help/lost-two-step-device/"
          target="_blank"
          rel="noreferrer"
        >
          {t("learnMore")}
        </Link>
      </Typography>
      <FormField label={t("emailAddress")} control={emailControl.state}>
        <Input
          ref={emailRef}
          {...{ appautofocus: "" }}
          type="text"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={email}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            clearRecoveryError();
            setEmail(event.target.value);
          }}
          onBlur={emailControl.markAsTouched}
        />
      </FormField>
      <FormField label={t("masterPass")} control={passwordControl.state}>
        <Input
          type="password"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode={"verbatim" as "text"}
          value={masterPassword}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            clearRecoveryError();
            setMasterPassword(event.target.value);
          }}
          onBlur={passwordControl.markAsTouched}
        />
      </FormField>
      <FormField label={t("recoveryCodeTitle")} control={recoveryControlState}>
        <Input
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode={"verbatim" as "text"}
          value={recoveryCode}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            clearRecoveryError();
            setRecoveryCode(event.target.value);
          }}
          onBlur={recoveryControl.markAsTouched}
        />
      </FormField>
      <div className="tw-flex tw-gap-2">
        <Button type="submit" buttonType="primary" block formButton>
          {t("submit")}
        </Button>
        <RouterButton to="/login" buttonType="secondary" block>
          {t("cancel")}
        </RouterButton>
      </div>
    </SubmitForm>
  );
}
