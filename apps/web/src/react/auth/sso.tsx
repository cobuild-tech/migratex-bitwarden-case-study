import { FormEvent, useEffect, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { SsoClientType, SsoComponentService } from "@bitwarden/auth/angular";
import {
  LoginStrategyServiceAbstraction,
  LoginSuccessHandlerService,
  SsoLoginCredentials,
  UserDecryptionOptions,
  UserDecryptionOptionsServiceAbstraction,
} from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrgDomainApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain-api.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { ClientType, HttpStatusCode } from "@bitwarden/common/enums";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { InternalMasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { ToastService } from "@bitwarden/components";
import { PasswordGenerationServiceAbstraction } from "@bitwarden/generator-legacy";
import { CryptoFunctionService } from "@bitwarden/legacy-crypto";
import {
  Button,
  ControlState,
  FormField,
  Icon,
  Input,
  SubmitForm,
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

const SSO_CLIENT_TYPES: readonly string[] = [
  ClientType.Web,
  ClientType.Browser,
  ClientType.Desktop,
  ClientType.Cli,
];

function isValidSsoClientType(value: string): value is SsoClientType {
  return SSO_CLIENT_TYPES.includes(value);
}

const passwordOptions = {
  type: "password" as const,
  length: 64,
  uppercase: true,
  lowercase: true,
  numbers: true,
  special: false,
};

function userCompletedSsoAuthentication(query: RouteParams): boolean {
  return query.code != null && query.state != null;
}

function hasParametersFromOtherClientRedirect(query: RouteParams): boolean {
  return (
    query.clientId != null &&
    query.redirectUri != null &&
    query.state != null &&
    query.codeChallenge != null
  );
}

function getOrgIdentifierFromState(state: string): string {
  if (state === null || state === undefined) {
    return "";
  }
  const stateSplit = state.split("_identifier=");
  return stateSplit.length > 1 ? stateSplit[1] : "";
}

function verifyStateMatches(originalStateValue: string, stateValueToCheck: string): boolean {
  if (originalStateValue === null || originalStateValue === undefined) {
    return false;
  }
  if (stateValueToCheck === null || stateValueToCheck === undefined) {
    return false;
  }
  return originalStateValue.split("_identifier=")[0] === stateValueToCheck.split("_identifier=")[0];
}

/** The identifier field, mounted only while not logging in so `appAutofocus` runs on each mount. */
function IdentifierEntry({
  identifier,
  control,
  onIdentifierInput,
  onBlur,
}: {
  identifier: string | null;
  control: ControlState;
  onIdentifierInput: (value: string) => void;
  onBlur: () => void;
}) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);
  useAutofocus(input as { current: HTMLElement | null });

  return (
    <div>
      <FormField label={t("ssoIdentifier")} control={control} controlId="identifier">
        <Input
          id="identifier"
          type="text"
          ref={input}
          value={identifier ?? ""}
          control={control}
          {...{ appautofocus: "" }}
          onInput={(event: FormEvent<HTMLInputElement>) =>
            onIdentifierInput(event.currentTarget.value)
          }
          onBlur={onBlur}
        />
      </FormField>
      <div className="tw-flex tw-gap-2">
        <Button type="submit" formButton buttonType="primary" block>
          {t("continue")}
        </Button>
      </div>
    </div>
  );
}

/**
 * `#/sso`. Engaged both before and after the user authenticates with the IdP:
 * 1. Initialize SSO state (from this client, or from another client's query params) and redirect
 *    to the IdP, automatically when an identifier is known.
 * 2. Handle the IdP callback, verify the pre-login state and exchange the code for a token.
 */
export function SsoPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryParams = useQueryParams();
  const initialQuery = useRef<RouteParams>(queryParams);
  const currentQuery = useRef<RouteParams>(queryParams);
  useEffect(() => {
    currentQuery.current = queryParams;
  }, [queryParams]);

  const accountService = useService(AccountService);
  const apiService = useService(ApiService);
  const cryptoFunction = useService(CryptoFunctionService);
  const environment = useService(EnvironmentService);
  const keyConnector = useService(KeyConnectorService);
  const log = useService(LogService);
  const loginStrategy = useService(LoginStrategyServiceAbstraction);
  const loginSuccessHandler = useService(LoginSuccessHandlerService);
  const masterPassword = useService(InternalMasterPasswordServiceAbstraction);
  const orgDomainApi = useService(OrgDomainApiServiceAbstraction);
  const passwordGeneration = useService(PasswordGenerationServiceAbstraction);
  const platform = useService(PlatformUtilsService);
  const ssoComponent = useService(SsoComponentService);
  const ssoLogin = useService(SsoLoginServiceAbstraction);
  const toast = useService(ToastService);
  const userDecryptionOptions = useService(UserDecryptionOptionsServiceAbstraction);
  const validation = useService(ValidationService);

  const [loggingIn, setLoggingIn] = useState(false);
  const [identifierValue, setIdentifierValue] = useState<string | null>(null);
  const identifierControlValue = useRef<string | null>(null);
  const setIdentifierControl = (value: string | null) => {
    identifierControlValue.current = value;
    setIdentifierValue(value);
  };
  const identifierState = useControlState({
    value: identifierValue,
    validators: [Validators.required],
  });

  // Component fields. The client id is resolved once, as in the Angular constructor.
  const redirectUri = useRef<string | undefined>(undefined);
  const identifier = useRef<string | undefined>(undefined);
  const ssoState = useRef<string | undefined>(undefined);
  const codeChallenge = useRef<string | undefined>(undefined);
  const email = useRef<string | null | undefined>(undefined);
  const clientId = useRef<SsoClientType | undefined | null>(null);
  if (clientId.current === null) {
    const clientType = platform.getClientType();
    clientId.current = isValidSsoClientType(clientType) ? clientType : undefined;
  }

  // Use the global environment because the user-scoped environment is not set until
  // authentication is complete. Every emission replaces the redirect URI, as the Angular
  // constructor subscription does.
  const globalEnvironment = useObservable(environment.globalEnvironment$, null);
  useEffect(() => {
    if (globalEnvironment != null) {
      redirectUri.current = globalEnvironment.getWebVaultUrl() + "/sso-connector.html";
    }
  }, [globalEnvironment]);

  const buildAuthorizeUrl = async (token?: string): Promise<string> => {
    let challenge = codeChallenge.current;
    let state = ssoState.current;

    // Initialize the challenge and state unless another client passed them in, in which case they
    // are verified on that client rather than here.
    if (challenge == null) {
      const codeVerifier = await passwordGeneration.generatePassword(passwordOptions);
      const codeVerifierHash = await cryptoFunction.hash(codeVerifier, "sha256");
      challenge = Utils.fromArrayToUrlB64(codeVerifierHash)!;
      await ssoLogin.setCodeVerifier(codeVerifier);
    }

    if (state == null) {
      state = await passwordGeneration.generatePassword(passwordOptions);
    }

    state += `_identifier=${identifier.current}`;

    // Saved on web even when generated on the initiating client, to verify after the IdP redirect.
    await ssoLogin.setSsoState(state);

    const env = await firstValueFrom(environment.globalEnvironment$);

    return (
      env.getIdentityUrl() +
      "/connect/authorize?" +
      "client_id=" +
      clientId.current +
      "&redirect_uri=" +
      encodeURIComponent(redirectUri.current ?? "") +
      "&" +
      "response_type=code&scope=api offline_access&" +
      "state=" +
      state +
      "&code_challenge=" +
      challenge +
      "&" +
      "code_challenge_method=S256&response_mode=query&" +
      "domain_hint=" +
      encodeURIComponent(identifier.current ?? "") +
      "&ssoToken=" +
      encodeURIComponent(token ?? "")
    );
  };

  /** Redirects the user to `/connect/authorize` on IdentityServer to begin SSO. */
  const submitSso = async () => {
    if (identifier.current == null || identifier.current === "") {
      toast.showToast({
        variant: "error",
        title: t("ssoValidationFailed"),
        message: t("ssoIdentifierRequired"),
      });
      return;
    }

    if (clientId.current == null) {
      throw new Error("Client ID is required");
    }

    const response = await apiService.preValidateSso(identifier.current);
    const authorizeUrl = await buildAuthorizeUrl(response.token);
    platform.launchUri(authorizeUrl, { sameWindow: true });
  };

  const submit = async (): Promise<void> => {
    const value = identifierControlValue.current;
    // `Validators.required`: null and the empty string are missing; whitespace is a value.
    if (value == null || value === "") {
      return;
    }

    const autoSubmit = currentQuery.current.identifier != null;

    identifier.current = value ?? "";
    await ssoLogin.setOrganizationSsoIdentifier(identifier.current);
    ssoComponent.setDocumentCookies?.();

    try {
      await submitSso();
    } catch (error) {
      if (autoSubmit) {
        await navigate(["/login"]);
      } else {
        validation.showError(error);
      }
    }
  };

  const handleTrustedDeviceEncryptionEnabled = async (
    userDecryptionOpts: UserDecryptionOptions,
  ): Promise<void> => {
    const userId = (await firstValueFrom(accountService.activeAccount$))?.id;
    if (!userId) {
      return;
    }

    // TDE offboarding takes precedence.
    if (
      !userDecryptionOpts.hasMasterPassword &&
      userDecryptionOpts.trustedDeviceOption?.isTdeOffboarding
    ) {
      await masterPassword.setForceSetPasswordReason(ForceSetPasswordReason.TdeOffboarding, userId);
    } else if (
      !userDecryptionOpts.hasMasterPassword &&
      userDecryptionOpts.trustedDeviceOption?.hasManageResetPasswordPermission
    ) {
      // The auth guard redirects to set password after decryption; navigating now would create a
      // new user key before decryption.
      await masterPassword.setForceSetPasswordReason(
        ForceSetPasswordReason.TdeUserWithoutPasswordHasPasswordResetPermission,
        userId,
      );
    }

    if (ssoComponent?.closeWindow) {
      await ssoComponent.closeWindow();
    } else {
      await navigate(["login-initiated"]);
    }
  };

  const handleLoginError = (error: unknown) => {
    log.error(error);
    if (error instanceof Error && error.message === "Key Connector error") {
      toast.showToast({ variant: "error", title: "", message: t("ssoKeyConnectorError") });
    }
  };

  /** Auth Code + PKCE: present the IdP code and the code verifier to get a token. */
  const logIn = async (code: string, codeVerifier: string, orgSsoIdentifier: string) => {
    setLoggingIn(true);
    try {
      const credentials = new SsoLoginCredentials(
        code,
        codeVerifier,
        redirectUri.current ?? "",
        orgSsoIdentifier,
        email.current ?? undefined,
      );
      const authResult = await loginStrategy.logIn(credentials);
      if (authResult.requiresTwoFactor) {
        await navigate(["2fa"], { queryParams: { identifier: orgSsoIdentifier, sso: "true" } });
        return;
      }

      await loginSuccessHandler.run(authResult.userId, null);

      // Saved for the TDE flows; it can't be set before 2FA because there is no account in state.
      await ssoLogin.setActiveUserOrganizationSsoIdentifier(orgSsoIdentifier, authResult.userId);

      if (
        (await firstValueFrom(keyConnector.requiresDomainConfirmation$(authResult.userId))) != null
      ) {
        await navigate(["confirm-key-connector-domain"]);
        return;
      }

      // User decryption options aren't available until 2FA is complete.
      const userDecryptionOpts = await firstValueFrom(
        userDecryptionOptions.userDecryptionOptionsById$(authResult.userId),
      );

      // Angular gates on truthiness first, so a null option is not TDE.
      if (userDecryptionOpts.trustedDeviceOption) {
        await handleTrustedDeviceEncryptionEnabled(userDecryptionOpts);
        return;
      }

      // Without TDE, a user with neither a master password nor key connector must set one.
      if (
        !userDecryptionOpts.hasMasterPassword &&
        userDecryptionOpts.keyConnectorOption === undefined
      ) {
        await navigate(["set-initial-password"], {
          queryParams: { identifier: orgSsoIdentifier },
        });
        return;
      }

      await navigate(["lock"]);
    } catch (error) {
      handleLoginError(error);
    }
  };

  const handleTokenRequestForAuthenticatedUser = async (query: RouteParams) => {
    // Set in state before starting SSO.
    const codeVerifier = await ssoLogin.getCodeVerifier();
    const stateFromPrelogin = await ssoLogin.getSsoState();

    // Reset them so they can't be used again.
    await ssoLogin.setCodeVerifier("");
    await ssoLogin.setSsoState("");

    if (query.redirectUri != null) {
      redirectUri.current = query.redirectUri;
    }

    if (
      query.code != null &&
      codeVerifier != null &&
      stateFromPrelogin != null &&
      verifyStateMatches(stateFromPrelogin, query.state ?? "")
    ) {
      await logIn(query.code, codeVerifier, getOrgIdentifierFromState(query.state ?? ""));
    }
  };

  const handleGetClaimedDomainByEmailError = (error: unknown) => {
    if (error instanceof ErrorResponse && error.statusCode !== HttpStatusCode.NotFound) {
      // A 404 is the valid "no claimed domain" case.
      validation.showError(error);
    }
  };

  const initializeIdentifierFromEmailOrStorage = async () => {
    if (email.current) {
      setLoggingIn(true);
      try {
        const response = await orgDomainApi.getVerifiedOrgDomainsByEmail(email.current);
        if (response.data.length > 0) {
          setIdentifierControl(response.data[0].organizationIdentifier);
          await submit();
          return;
        }
      } catch (error) {
        handleGetClaimedDomainByEmailError(error);
      }
      setLoggingIn(false);
    }

    // Populate, but don't submit, the identifier stored from the last SSO attempt.
    const storedIdentifier = await ssoLogin.getOrganizationSsoIdentifier();
    if (storedIdentifier != null) {
      setIdentifierControl(storedIdentifier);
    }
  };

  const initialize = async () => {
    const query = initialQuery.current;

    // Web provides the email via state set on login; clients that delegate SSO to web pass it as a
    // query param. The CLI flow provides neither.
    email.current = query.email ?? (await ssoLogin.getSsoEmail());

    if (userCompletedSsoAuthentication(query)) {
      await handleTokenRequestForAuthenticatedUser(query);
      return;
    }

    if (hasParametersFromOtherClientRedirect(query)) {
      redirectUri.current = query.redirectUri ?? "";
      ssoState.current = query.state ?? "";
      codeChallenge.current = query.codeChallenge ?? "";
      const requestedClientId = query.clientId ?? "";
      if (isValidSsoClientType(requestedClientId)) {
        clientId.current = requestedClientId;
      } else {
        throw new Error(`Invalid SSO client type: ${query.clientId}`);
      }
    }

    // Integrations can link here with an identifier to simulate IdP-initiated SSO.
    if (query.identifier != null) {
      setIdentifierControl(query.identifier);
      setLoggingIn(true);
      await submit();
      return;
    }

    await initializeIdentifierFromEmailOrStorage();
  };

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Like Angular's async `ngOnInit`, a rejection (an invalid redirecting client) is unhandled.
    void initialize();
    // `ngOnInit` runs once with the services and query params of the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <SubmitForm onSubmit={submit} className="tw-container">
      {loggingIn ? (
        <div>
          <Icon name="bwi-spinner" className="bwi-spin" ariaLabel={t("loading")} />
          {t("loading")}
        </div>
      ) : (
        <IdentifierEntry
          identifier={identifierValue}
          control={identifierState.state}
          onIdentifierInput={setIdentifierControl}
          onBlur={identifierState.markAsTouched}
        />
      )}
    </SubmitForm>
  );
}
