import { MouseEvent as ReactMouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { LoginViaWebAuthnComponentService } from "@bitwarden/angular/auth/login-via-webauthn/login-via-webauthn-component.service";
import { SecurityKeyIcon, SecurityKeyWarningIcon } from "@bitwarden/assets/svg";
import { LoginSuccessHandlerService } from "@bitwarden/auth/common";
import { WebAuthnLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/webauthn/webauthn-login.service.abstraction";
import { WebAuthnLoginCredentialAssertionView } from "@bitwarden/common/auth/models/view/webauthn-login/webauthn-login-credential-assertion.view";
import { ClientType } from "@bitwarden/common/enums";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { KeyService } from "@bitwarden/key-management";
import { Button, Link, Typography } from "@bitwarden/react-components";
import { useI18n, useNavigate, useQueryParams, useService } from "@bitwarden/react-core";

export type PasskeyLoginState = "assert" | "assertFailed";

const successRoutes: Record<ClientType, string> = {
  [ClientType.Web]: "/vault",
  [ClientType.Browser]: "/tabs/vault",
  [ClientType.Desktop]: "/vault",
  [ClientType.Cli]: "/vault",
};

/** The `#/login-with-passkey` WebAuthn assertion and login flow. */
export function LoginWithPasskeyPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryParams = useQueryParams();
  const shouldAutoClosePopout = useRef(queryParams.autoClosePopout === "true");

  const componentConfig = useService(LoginViaWebAuthnComponentService);
  const keyService = useService(KeyService);
  const layout = useService(AnonLayoutWrapperDataService);
  const log = useService(LogService);
  const loginSuccess = useService(LoginSuccessHandlerService);
  const messaging = useService(MessagingService);
  const platform = useService(PlatformUtilsService);
  const validation = useService(ValidationService);
  const webAuthnLogin = useService(WebAuthnLoginServiceAbstraction);

  const [currentState, setCurrentState] = useState<PasskeyLoginState>("assert");
  const started = useRef(false);

  const setDefaultIcon = useCallback(() => {
    layout.setAnonLayoutWrapperData({ pageIcon: SecurityKeyIcon });
  }, [layout]);

  const setFailureIcon = useCallback(() => {
    layout.setAnonLayoutWrapperData({ pageIcon: SecurityKeyWarningIcon });
  }, [layout]);

  const authenticate = useCallback(async () => {
    let assertion: WebAuthnLoginCredentialAssertionView;
    try {
      const options = await webAuthnLogin.getCredentialAssertionOptions();
      assertion = await webAuthnLogin.assertCredential(options);
    } catch (error) {
      validation.showError(error);
      setCurrentState("assertFailed");
      setFailureIcon();
      return;
    }

    try {
      const authResult = await webAuthnLogin.logIn(assertion);
      if (authResult.requiresTwoFactor) {
        validation.showError(t("twoFactorForPasskeysNotSupportedOnClientUpdateToLogIn"));
        setCurrentState("assertFailed");
        setFailureIcon();
        return;
      }

      const userKey = await firstValueFrom(keyService.userKey$(authResult.userId));
      if (userKey) {
        await loginSuccess.run(authResult.userId, null);
      }

      const clientType = platform.getClientType();
      if (shouldAutoClosePopout.current && clientType === ClientType.Browser) {
        messaging.send("openPopup");
        window.close();
        return;
      }

      await navigate([successRoutes[clientType] || "/vault"]);
    } catch (error) {
      if (error instanceof ErrorResponse) {
        validation.showError(t("invalidPasskeyPleaseTryAgain"));
      }
      log.error(error);
      setCurrentState("assertFailed");
      setFailureIcon();
    }
  }, [
    keyService,
    log,
    loginSuccess,
    messaging,
    navigate,
    platform,
    setFailureIcon,
    t,
    validation,
    webAuthnLogin,
  ]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void authenticate();
  }, [authenticate]);

  const retry = () => {
    setCurrentState("assert");
    setDefaultIcon();
    void authenticate();
  };

  const descriptionClass = componentConfig.leftAlignDescription
    ? "tw-self-start"
    : "tw-text-center";

  return (
    <div className="tw-flex tw-flex-col tw-items-center">
      {currentState === "assert" ? (
        <>
          <Typography as="p" variant="body1" className={descriptionClass}>
            {t("readingPasskeyLoading")}
          </Typography>
          <Button type="button" block loading buttonType="primary" className="tw-mb-4">
            {t("loading")}
          </Button>
        </>
      ) : (
        <>
          <Typography as="p" variant="body1" className={descriptionClass}>
            {t("passkeyAuthenticationFailed")}
          </Typography>
          <Button type="button" block buttonType="primary" className="tw-mb-4" onClick={retry}>
            {t("tryAgain")}
          </Button>
        </>
      )}

      <Typography as="div" variant="body1" className="tw-mb-0 tw-text-center">
        {componentConfig.showTroubleLoggingInText && (
          <>
            {t("troubleLoggingIn")}
            <br />
          </>
        )}
        <Link
          href="#/login"
          onClick={(event: ReactMouseEvent<HTMLAnchorElement>) => {
            event.preventDefault();
            void navigate(["/login"]);
          }}
        >
          {t("useDifferentLoginMethod")}
        </Link>
      </Typography>
    </div>
  );
}
