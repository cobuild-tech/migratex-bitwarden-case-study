import {
  FormEvent,
  KeyboardEvent,
  MouseEvent as ReactMouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { firstValueFrom, map, take } from "rxjs";

import { LockIcon, VaultIcon, WaveIcon } from "@bitwarden/assets/svg";
import {
  LoginComponentService,
  PasswordPolicies,
} from "@bitwarden/auth/angular";
import {
  LoginEmailServiceAbstraction,
  LoginStrategyServiceAbstraction,
  LoginSuccessHandlerService,
  PasswordLoginCredentials,
} from "@bitwarden/auth/common";
import { InternalPolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { MasterPasswordPolicyOptions } from "@bitwarden/common/admin-console/models/domain/master-password-policy-options";
import { DevicesApiServiceAbstraction } from "@bitwarden/common/auth/abstractions/devices-api.service.abstraction";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { AuthResult } from "@bitwarden/common/auth/models/domain/auth-result";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { PasswordPreloginService } from "@bitwarden/common/auth/password-prelogin";
import { HttpStatusCode } from "@bitwarden/common/enums";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { AppIdService } from "@bitwarden/common/platform/abstractions/app-id.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { DefaultServerSettingsService } from "@bitwarden/common/platform/services/default-server-settings.service";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { AnonLayoutWrapperData, AnonLayoutWrapperDataService, ToastService } from "@bitwarden/components";
import {
  Button,
  Checkbox,
  ControlState,
  FormControl,
  FormField,
  Input,
  Link,
  PasswordInputToggle,
  SubmitForm,
  Tooltip,
  useAutofocus,
  useControlState,
  Validators,
} from "@bitwarden/react-components";
import {
  RouteParams,
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";

export const LoginUiState = Object.freeze({
  EmailEntry: "EmailEntry",
  MasterPasswordEntry: "MasterPasswordEntry",
} as const);
type LoginUiState = (typeof LoginUiState)[keyof typeof LoginUiState];

function controlWithError(control: ControlState, message: string | null): ControlState {
  return message == null
    ? control
    : {
        ...control,
        status: "INVALID",
        errors: { error: { message } },
      };
}

/** `login`, including its email-entry and master-password-entry surfaces. */
export function LoginPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryParams = useQueryParams();
  const initialQuery = useRef<RouteParams>(queryParams);

  const appId = useService(AppIdService);
  const devicesApi = useService(DevicesApiServiceAbstraction);
  const environment = useService(EnvironmentService);
  const layout = useService(AnonLayoutWrapperDataService);
  const loginEmail = useService(LoginEmailServiceAbstraction);
  const loginComponent = useService(LoginComponentService);
  const loginStrategy = useService(LoginStrategyServiceAbstraction);
  const loginSuccessHandler = useService(LoginSuccessHandlerService);
  const log = useService(LogService);
  const organizationInvite = useService(OrganizationInviteService);
  const passwordPrelogin = useService(PasswordPreloginService);
  const passwordStrength = useService(PasswordStrengthServiceAbstraction);
  const policy = useService(InternalPolicyService);
  const ssoLogin = useService(SsoLoginServiceAbstraction);
  const toast = useService(ToastService);
  const validation = useService(ValidationService);

  const [uiState, setUiState] = useState<LoginUiState>(LoginUiState.EmailEntry);
  const uiStateRef = useRef(uiState);
  const [email, setEmail] = useState("");
  const emailRefValue = useRef(email);
  const [masterPassword, setMasterPassword] = useState("");
  const passwordRefValue = useRef(masterPassword);
  const [rememberEmail, setRememberEmail] = useState(false);
  const rememberEmailRef = useRef(rememberEmail);
  useEffect(() => {
    uiStateRef.current = uiState;
    emailRefValue.current = email;
    passwordRefValue.current = masterPassword;
    rememberEmailRef.current = rememberEmail;
  }, [uiState, email, masterPassword, rememberEmail]);
  const [isKnownDevice, setIsKnownDevice] = useState(false);
  const [domainError, setDomainError] = useState<string | null>(null);
  const [passwordServerError, setPasswordServerError] = useState<string | null>(null);
  const [emailTouchVersion, setEmailTouchVersion] = useState(0);
  const [passwordTouchVersion, setPasswordTouchVersion] = useState(0);
  const orgPolicies = useRef<PasswordPolicies | null | undefined>(null);

  const emailState = useControlState({
    value: email,
    validators: [Validators.required, Validators.email],
    touchAllVersion: emailTouchVersion,
  });
  const passwordState = useControlState({
    value: masterPassword,
    validators: [Validators.required, Validators.minLength(Utils.originalMinimumPasswordLength)],
    touchAllVersion: passwordTouchVersion,
  });
  const emailControl = controlWithError(emailState.state, domainError);
  const passwordControl = controlWithError(passwordState.state, passwordServerError);

  const emailInput = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);
  const passwordInput = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(
    null,
  );
  useAutofocus(emailInput as { current: HTMLElement | null });
  useEffect(() => {
    if (uiState === LoginUiState.MasterPasswordEntry) {
      passwordInput.current?.focus();
    }
  }, [uiState]);

  // Angular takes the first cache value, then tracks the current email and global environment.
  const initialSsoRequiredCache$ = useMemo(
    () => ssoLogin.ssoRequiredCache$.pipe(take(1)),
    [ssoLogin],
  );
  const ssoRequiredCache = useObservable(initialSsoRequiredCache$, null);
  const globalEnvironment = useObservable(environment.globalEnvironment$, null);
  const ssoRequired =
    globalEnvironment != null && email !== "" && (ssoRequiredCache?.length ?? 0) > 0
      ? ssoRequiredCache!.some(
          (entry) =>
            entry.email === email.toLowerCase() &&
            entry.webVaultUrl === globalEnvironment.getWebVaultUrl(),
        )
      : false;

  // Wrap every emission so repeated environment objects remain observable, as in Angular.
  const environmentEmission$ = useMemo(
    () => environment.environment$.pipe(map((value) => ({ value }))),
    [environment],
  );
  const environmentEmission = useObservable(environmentEmission$, null);
  const sawInitialEnvironment = useRef(false);
  useEffect(() => {
    if (environmentEmission == null) return;
    if (!sawInitialEnvironment.current) {
      sawInitialEnvironment.current = true;
      return;
    }
    if (uiStateRef.current === LoginUiState.MasterPasswordEntry) {
      setPasswordServerError(null);
      const currentEmail = emailRefValue.current;
      if (currentEmail) void passwordPrelogin.getPreloginData$(currentEmail);
    }
  }, [environmentEmission, passwordPrelogin]);

  const getKnownDevice = async (value: string) => {
    if (!value) {
      setIsKnownDevice(false);
      return;
    }
    try {
      setIsKnownDevice(await devicesApi.getKnownDevice(value, await appId.getAppId()));
    } catch {
      setIsKnownDevice(false);
    }
  };

  const applyOpenInviteTitle = async () => {
    const invite = await organizationInvite.getOpenOrgInvite();
    if (invite != null) {
      layout.setAnonLayoutWrapperData({
        pageTitle: { key: "joinOrganizationName", placeholders: [invite.organizationName] },
      });
    }
  };

  const buildOpenInvitePasswordLayout = async (
    value: string,
  ): Promise<Partial<AnonLayoutWrapperData> | undefined> => {
    const invite = await organizationInvite.getOpenOrgInvite();
    return invite == null
      ? undefined
      : {
          pageTitle: { key: "joinOrganizationName", placeholders: [invite.organizationName] },
          pageSubtitle: value,
          pageIcon: LockIcon,
        };
  };

  const openInviteDomainAllowed = async (value: string): Promise<boolean> => {
    const invite = await organizationInvite.getOpenOrgInvite();
    if (invite == null) return true;
    const result = await organizationInvite.validateOpenOrgInviteEmailDomain(
      invite.organizationId,
      invite.inviteLinkCode,
      value,
    );
    switch (result.kind) {
      case "allowed":
        return true;
      case "not-allowed":
        setDomainError(t("openOrgInviteEmailDomainNotAllowed"));
        return false;
      case "link-invalid":
        await organizationInvite.clearOpenOrgInvite();
        await navigate(["/organization-invite-link-invalid"], {
          queryParams: { orgName: invite.organizationName, returnTo: "login" },
        });
        return false;
      case "unexpected":
        validation.showError(result.errorMessage);
        return true;
    }
  };

  const showEmailEntry = async () => {
    setUiState(LoginUiState.EmailEntry);
    loginComponent.showBackButton(false);
    layout.setAnonLayoutWrapperData({
      pageTitle: { key: "loginPageEmailEntryScreenTitle" },
      pageIcon: VaultIcon,
      pageSubtitle: null,
    });
    await applyOpenInviteTitle();
    setMasterPassword("");
    setPasswordServerError(null);
    setIsKnownDevice(false);
  };

  const showPasswordEntry = async (
    value: string,
    override?: Partial<AnonLayoutWrapperData>,
  ) => {
    passwordState.state.markAsUntouched?.();
    loginComponent.showBackButton(true);
    layout.setAnonLayoutWrapperData(
      override ?? {
        pageTitle: { key: "loginPageMasterPasswordEntryScreenTitle" },
        pageSubtitle: value,
        pageIcon: WaveIcon,
      },
    );
    setUiState(LoginUiState.MasterPasswordEntry);
    await getKnownDevice(value);
  };

  const continueToPassword = async (
    value: string,
    override?: Partial<AnonLayoutWrapperData>,
  ) => {
    setEmailTouchVersion((version) => version + 1);
    const valid = Validators.required({ value }) == null && Validators.email({ value }) == null;
    if (!valid || !(await openInviteDomainAllowed(value))) return;
    const layoutOverride = override ?? (await buildOpenInvitePasswordLayout(value));
    void passwordPrelogin.getPreloginData$(value);
    await showPasswordEntry(value, layoutOverride);
  };

  const continuePressed = async (override?: Partial<AnonLayoutWrapperData>) => {
    history.pushState({}, "", window.location.href);
    await continueToPassword(emailRefValue.current, override);
  };

  const started = useRef(false);
  const initRef = useRef(async () => {
    const params = initialQuery.current;
    const queryEmail = params.email;
    let initialEmail = queryEmail != null && queryEmail.includes("@") ? queryEmail : "";
    if (!initialEmail) {
      const storedEmail = await firstValueFrom(loginEmail.rememberedEmail$);
      if (storedEmail) {
        initialEmail = storedEmail;
        setRememberEmail(true);
        await loginEmail.setLoginEmail(storedEmail);
      } else {
        setRememberEmail(false);
      }
    }
    setEmail(initialEmail);
    emailRefValue.current = initialEmail;
    if (initialEmail) await getKnownDevice(initialEmail);

    const queryResult = await loginComponent.handleQueryParamErrors?.(params);
    if (queryResult?.kind === "redirected") return;
    if (queryResult?.kind === "auto-submit" && queryEmail?.includes("@")) {
      await continuePressed(queryResult.mpEntryLayoutOverride);
    }
    await applyOpenInviteTitle();
  });
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void initRef.current();
  }, []);

  const persistEmailIfValid = async (value: string, remember: boolean) => {
    const valid = Validators.required({ value }) == null && Validators.email({ value }) == null;
    if (valid) {
      await loginEmail.setLoginEmail(value);
      await loginEmail.setRememberedEmailChoice(value, remember);
    } else {
      await loginEmail.clearLoginEmail();
      await loginEmail.clearRememberedEmail();
    }
  };

  const onEmailInput = (event: FormEvent<HTMLInputElement>) => {
    const value = event.currentTarget.value;
    setEmail(value);
    setDomainError(null);
    void persistEmailIfValid(value, rememberEmailRef.current);
  };

  const onRememberEmailInput = (event: FormEvent<HTMLInputElement>) => {
    const checked = event.currentTarget.checked;
    setRememberEmail(checked);
    void persistEmailIfValid(emailRefValue.current, checked);
  };

  const handleEntryKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    if (ssoRequired) void handleSso();
    else void continuePressed();
  };

  const handleSso = async () => {
    setEmailTouchVersion((version) => version + 1);
    const value = emailRefValue.current;
    if (Validators.required({ value }) != null || Validators.email({ value }) != null) return;
    if (!value) {
      log.error("Email is required for SSO");
      return;
    }
    await loginComponent.redirectToSsoLogin(value);
  };

  const passwordChangeRequired = async (
    options: MasterPasswordPolicyOptions | undefined,
  ): Promise<boolean> => {
    try {
      if (options == null) return false;
      const value = passwordRefValue.current;
      if (!value) return false;
      const score = passwordStrength.getPasswordStrength(value, emailRefValue.current)?.score;
      return !policy.evaluateMasterPassword(score, value, options);
    } catch (error) {
      log.error(error);
      return false;
    }
  };

  const handleAuthResult = async (result: AuthResult) => {
    if (result.requiresEncryptionKeyMigration) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("legacyEncryptionUnsupported"),
      });
      return;
    }
    if (result.requiresTwoFactor) {
      await navigate(["2fa"]);
      return;
    }
    if (result.requiresDeviceVerification) {
      await navigate(["device-verification"]);
      return;
    }
    if (result.requiresSso) {
      const value = emailRefValue.current;
      if (!value) {
        toast.showToast({
          variant: "error",
          title: t("errorOccurred"),
          message: t("emailRequiredForSsoLogin"),
        });
        return;
      }
      await loginComponent.redirectToSsoLoginWithOrganizationSsoIdentifier(
        value,
        result.ssoOrganizationIdentifier,
      );
      return;
    }

    await loginSuccessHandler.run(result.userId, result.masterPassword);
    if (
      orgPolicies.current &&
      (await passwordChangeRequired(orgPolicies.current.enforcedPasswordPolicyOptions))
    ) {
      await navigate(["change-password"]);
      return;
    }
    await navigate(["vault"]);
  };

  const submit = async () => {
    setEmailTouchVersion((version) => version + 1);
    setPasswordTouchVersion((version) => version + 1);
    const emailValue = emailRefValue.current;
    const passwordValue = passwordRefValue.current;
    const emailValid =
      Validators.required({ value: emailValue }) == null &&
      Validators.email({ value: emailValue }) == null;
    const passwordValid =
      Validators.required({ value: passwordValue }) == null &&
      Validators.minLength(Utils.originalMinimumPasswordLength)({ value: passwordValue }) == null;
    if (!emailValid || !passwordValid || passwordServerError != null) return;
    if (!emailValue || !passwordValue) {
      log.error("Email and master password are required");
      return;
    }

    orgPolicies.current = loginComponent.getOrgPoliciesFromOrgInvite
      ? await loginComponent.getOrgPoliciesFromOrgInvite(emailValue)
      : null;
    const preloginData = await firstValueFrom(passwordPrelogin.getPreloginData$(emailValue));
    const credentials = new PasswordLoginCredentials(
      emailValue,
      passwordValue,
      undefined,
      orgPolicies.current?.enforcedPasswordPolicyOptions,
      preloginData,
    );
    try {
      await handleAuthResult(await loginStrategy.logIn(credentials));
    } catch (error) {
      log.error(error);
      if (
        error instanceof ErrorResponse &&
        error.statusCode === HttpStatusCode.BadRequest &&
        error.message?.toLowerCase().includes("username or password is incorrect")
      ) {
        const currentEnvironment = await firstValueFrom(environment.environment$);
        setPasswordServerError(
          t(
            "invalidMasterPasswordConfirmEmailAndHost",
            Utils.getHost(currentEnvironment.getWebVaultUrl()),
          ),
        );
      } else {
        validation.showError(error);
      }
    }
  };

  const popHandlerRef = useRef<(event: PopStateEvent) => void>(() => undefined);
  useEffect(() => {
    popHandlerRef.current = (event) => {
      event.preventDefault();
      if (uiStateRef.current === LoginUiState.MasterPasswordEntry) void showEmailEntry();
      else void continueToPassword(emailRefValue.current);
    };
  });
  useEffect(() => {
    const handler = (event: PopStateEvent) => popHandlerRef.current(event);
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);

  const requiredSsoTooltip = ssoRequired ? t("yourOrganizationRequiresSingleSignOn") : "";

  return (
    <SubmitForm onSubmit={submit}>
      <div className={uiState !== LoginUiState.EmailEntry ? "tw-hidden" : undefined}>
        <FormField label={t("emailAddress")} control={emailControl} controlId="email">
          <Input
            id="email"
            type="email"
            ref={emailInput}
            value={email}
            control={emailControl}
            data-testid="login-email-input"
            {...{ appautofocus: "" }}
            onInput={onEmailInput}
            onBlur={emailState.markAsTouched}
            onKeyUp={handleEntryKey}
          />
        </FormField>

        <FormControl label={t("rememberEmail")}>
          <Checkbox
            checked={rememberEmail}
            data-testid="login-remember-email"
            onInput={onRememberEmailInput}
            onKeyUp={handleEntryKey}
          />
        </FormControl>

        <div className="tw-grid tw-gap-3">
          <Tooltip content={requiredSsoTooltip} addTooltipToDescribedby={ssoRequired}>
            <Button
              type="button"
              block
              buttonType="primary"
              data-testid="login-continue-button"
              disabled={ssoRequired}
              onClick={(): void => void continuePressed()}
            >
              {t("continue")}
            </Button>
          </Tooltip>

          <div className="tw-text-center">{t("or")}</div>

          {loginComponent.isLoginWithPasskeySupported() && (
            <Tooltip content={requiredSsoTooltip} addTooltipToDescribedby={ssoRequired}>
              <Button
                type="button"
                block
                buttonType="secondary"
                startIcon="bwi-passkey"
                data-testid="login-with-passkey-button"
                disabled={ssoRequired}
                onClick={(): void => void navigate(["/login-with-passkey"])}
              >
                {t("logInWithPasskey")}
              </Button>
            </Tooltip>
          )}

          <Button
            type="button"
            block
            buttonType={ssoRequired ? "primary" : "secondary"}
            startIcon="bwi-provider"
            data-testid="login-sso-button"
            onClick={(): void => void handleSso()}
          >
            {t("useSingleSignOn")}
          </Button>
        </div>
      </div>

      <div className={uiState !== LoginUiState.MasterPasswordEntry ? "tw-hidden" : undefined}>
        <FormField
          label={t("masterPass")}
          control={passwordControl}
          controlId="masterPassword"
          className="!tw-mb-1"
          suffix={<PasswordInputToggle type="button" />}
        >
          <Input
            id="masterPassword"
            type="password"
            autoComplete="current-password"
            ref={passwordInput}
            value={masterPassword}
            control={passwordControl}
            data-testid="login-master-password-input"
            onInput={(event: FormEvent<HTMLInputElement>) => {
              setMasterPassword(event.currentTarget.value);
              setPasswordServerError(null);
            }}
            onBlur={passwordState.markAsTouched}
          />
        </FormField>

        <Link
          href="#/hint"
          className="tw-inline-block tw-mb-4"
          onClick={(event: ReactMouseEvent<HTMLAnchorElement>) => {
            event.preventDefault();
            void navigate("/hint");
          }}
        >
          {t("hint")}
        </Link>

        <div className="tw-grid tw-gap-3">
          <Button
            type="submit"
            formButton
            block
            buttonType="primary"
            data-testid="login-submit-button"
          >
            {t("logIn")}
          </Button>

          {isKnownDevice && (
            <>
              <div className="tw-text-center">{t("or")}</div>
              <Button
                type="button"
                block
                buttonType="secondary"
                startIcon="bwi-mobile"
                data-testid="login-with-device-button"
                onClick={(): void => void navigate(["/login-with-device"])}
              >
                {t("loginWithDevice")}
              </Button>
            </>
          )}

          <Button
            type="button"
            block
            buttonType="secondary"
            data-testid="login-back-button"
            onClick={(): void => history.back()}
          >
            {t("back")}
          </Button>
        </div>
      </div>
    </SubmitForm>
  );
}

/** The `secondary` outlet under `#/login`. */
export function LoginSecondaryPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const serverSettings = useService(DefaultServerSettingsService);
  const registrationDisabled = useObservable(serverSettings.isUserRegistrationDisabled$, false);
  if (registrationDisabled) return null;
  return (
    <div className="tw-text-center">
      {t("newToBitwarden")} {" "}
      <Link
        href="#/signup"
        data-testid="login-create-account-link"
        onClick={(event: ReactMouseEvent<HTMLAnchorElement>) => {
          event.preventDefault();
          void navigate("/signup");
        }}
      >
        {t("createAccount")}
      </Link>
    </div>
  );
}
