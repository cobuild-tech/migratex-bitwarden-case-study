import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { BehaviorSubject, of } from "rxjs";

import { SsoComponentService } from "@bitwarden/auth/angular";
import {
  LoginStrategyServiceAbstraction,
  LoginSuccessHandlerService,
  SsoLoginCredentials,
  UserDecryptionOptionsServiceAbstraction,
} from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrgDomainApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain-api.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { AuthResult } from "@bitwarden/common/auth/models/domain/auth-result";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { ClientType } from "@bitwarden/common/enums";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { InternalMasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { UserId } from "@bitwarden/common/types/guid";
import { ToastService } from "@bitwarden/react-components";
import { PasswordGenerationServiceAbstraction } from "@bitwarden/generator-legacy";
import { CryptoFunctionService } from "@bitwarden/legacy-crypto";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { SsoPage } from "./sso";

const HASH = new Uint8Array([1, 2, 3, 4]);
const CHALLENGE = Utils.fromArrayToUrlB64(HASH);

function environmentValue(vault = "https://vault.example") {
  return {
    getWebVaultUrl: () => vault,
    getIdentityUrl: () => "https://identity.example",
  };
}

const navigate = jest.fn().mockResolvedValue(true);
const globalEnvironment$ = new BehaviorSubject(environmentValue());
const environment = { globalEnvironment$ };
const ssoLogin = {
  getSsoEmail: jest.fn(),
  getCodeVerifier: jest.fn(),
  getSsoState: jest.fn(),
  setCodeVerifier: jest.fn().mockResolvedValue(undefined),
  setSsoState: jest.fn().mockResolvedValue(undefined),
  setOrganizationSsoIdentifier: jest.fn().mockResolvedValue(undefined),
  getOrganizationSsoIdentifier: jest.fn(),
  setActiveUserOrganizationSsoIdentifier: jest.fn().mockResolvedValue(undefined),
};
const loginStrategy = { logIn: jest.fn() };
const loginSuccess = { run: jest.fn().mockResolvedValue(undefined) };
const orgDomainApi = { getVerifiedOrgDomainsByEmail: jest.fn() };
const validation = { showError: jest.fn() };
const platform = { getClientType: jest.fn(() => ClientType.Web), launchUri: jest.fn() };
const api = {
  preValidateSso: jest.fn(),
};
const cryptoFunction = { hash: jest.fn() };
const passwordGeneration = { generatePassword: jest.fn() };
const log = { error: jest.fn() };
const decryptionOptions = { userDecryptionOptionsById$: jest.fn() };
const masterPassword = { setForceSetPasswordReason: jest.fn().mockResolvedValue(undefined) };
const account = { activeAccount$: of({ id: "user-id" }) };
const toast = { showToast: jest.fn() };
const ssoComponent: { setDocumentCookies: jest.Mock; closeWindow?: jest.Mock } = {
  setDocumentCookies: jest.fn(),
};
const keyConnector = { requiresDomainConfirmation$: jest.fn() };

function authResult(twoFactor = false): AuthResult {
  return Object.assign(new AuthResult(), {
    userId: "user-id" as UserId,
    twoFactorProviders: twoFactor ? { 0: {} } : null,
  });
}

function renderSso(query: Record<string, string> = {}) {
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key }],
    [AccountService, account],
    [ApiService, api],
    [CryptoFunctionService, cryptoFunction],
    [EnvironmentService, environment],
    [KeyConnectorService, keyConnector],
    [LogService, log],
    [LoginStrategyServiceAbstraction, loginStrategy],
    [LoginSuccessHandlerService, loginSuccess],
    [InternalMasterPasswordServiceAbstraction, masterPassword],
    [OrgDomainApiServiceAbstraction, orgDomainApi],
    [PasswordGenerationServiceAbstraction, passwordGeneration],
    [PlatformUtilsService, platform],
    [SsoComponentService, ssoComponent],
    [SsoLoginServiceAbstraction, ssoLogin],
    [ToastService, toast],
    [UserDecryptionOptionsServiceAbstraction, decryptionOptions],
    [ValidationService, validation],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  return render(
    <StrictMode>
      <ServicesProvider locator={locator}>
        <NavigationProvider navigation={{ navigate, params$: of({}), queryParams$: of(query) }}>
          <SsoPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

function identifierInput(): HTMLInputElement {
  return screen.getByLabelText(/ssoIdentifier/) as HTMLInputElement;
}

function authorizeUrl(): URL {
  expect(platform.launchUri).toHaveBeenCalledTimes(1);
  const [url, options] = platform.launchUri.mock.calls[0];
  expect(options).toEqual({ sameWindow: true });
  return new URL(url);
}

const callbackQuery = { code: "idp-code", state: "prelogin-state_identifier=acme" };

describe("unit 19 sso route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete ssoComponent.closeWindow;
    globalEnvironment$.next(environmentValue());
    platform.getClientType.mockReturnValue(ClientType.Web);
    ssoLogin.getSsoEmail.mockResolvedValue(null);
    ssoLogin.getOrganizationSsoIdentifier.mockResolvedValue(null);
    ssoLogin.getCodeVerifier.mockResolvedValue("verifier");
    ssoLogin.getSsoState.mockResolvedValue("prelogin-state_identifier=acme");
    api.preValidateSso.mockResolvedValue({ token: "sso token" });
    cryptoFunction.hash.mockResolvedValue(HASH);
    passwordGeneration.generatePassword
      .mockResolvedValueOnce("generated-verifier")
      .mockResolvedValueOnce("generated-state");
    loginStrategy.logIn.mockResolvedValue(authResult());
    keyConnector.requiresDomainConfirmation$.mockReturnValue(of(null));
    decryptionOptions.userDecryptionOptionsById$.mockReturnValue(
      of({
        hasMasterPassword: true,
        trustedDeviceOption: undefined,
        keyConnectorOption: undefined,
      }),
    );
  });

  it("prefills the stored identifier without submitting and focuses the field", async () => {
    ssoLogin.getOrganizationSsoIdentifier.mockResolvedValue("stored-org");
    renderSso();

    await waitFor(() => expect(identifierInput().value).toBe("stored-org"));
    expect(document.activeElement).toBe(identifierInput());
    expect(api.preValidateSso).not.toHaveBeenCalled();
    expect(orgDomainApi.getVerifiedOrgDomainsByEmail).not.toHaveBeenCalled();
  });

  it("does nothing when submitted without an identifier", async () => {
    renderSso();
    await waitFor(() => expect(ssoLogin.getOrganizationSsoIdentifier).toHaveBeenCalled());

    fireEvent.submit(identifierInput().closest("form")!);
    await Promise.resolve();
    expect(ssoLogin.setOrganizationSsoIdentifier).not.toHaveBeenCalled();
    expect(api.preValidateSso).not.toHaveBeenCalled();
  });

  it("builds the PKCE authorize redirect for a manually entered identifier", async () => {
    renderSso();
    fireEvent.input(identifierInput(), { target: { value: "acme" } });
    fireEvent.click(screen.getByText("continue").closest("button")!);

    await waitFor(() => expect(platform.launchUri).toHaveBeenCalled());
    expect(ssoLogin.setOrganizationSsoIdentifier).toHaveBeenCalledWith("acme");
    expect(ssoComponent.setDocumentCookies).toHaveBeenCalledTimes(1);
    expect(api.preValidateSso).toHaveBeenCalledWith("acme");
    expect(cryptoFunction.hash).toHaveBeenCalledWith("generated-verifier", "sha256");
    expect(ssoLogin.setCodeVerifier).toHaveBeenCalledWith("generated-verifier");
    expect(ssoLogin.setSsoState).toHaveBeenCalledWith("generated-state_identifier=acme");

    const url = authorizeUrl();
    expect(url.origin + url.pathname).toBe("https://identity.example/connect/authorize");
    expect(url.searchParams.get("client_id")).toBe(ClientType.Web);
    expect(url.searchParams.get("redirect_uri")).toBe("https://vault.example/sso-connector.html");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("api offline_access");
    expect(url.searchParams.get("state")).toBe("generated-state_identifier=acme");
    expect(url.searchParams.get("code_challenge")).toBe(CHALLENGE);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("response_mode")).toBe("query");
    expect(url.searchParams.get("domain_hint")).toBe("acme");
    expect(url.searchParams.get("ssoToken")).toBe("sso token");
  });

  it("uses the latest global environment for the redirect URI", async () => {
    renderSso();
    act(() => globalEnvironment$.next(environmentValue("https://eu.vault.example")));
    fireEvent.input(identifierInput(), { target: { value: "acme" } });
    fireEvent.submit(identifierInput().closest("form")!);

    await waitFor(() => expect(platform.launchUri).toHaveBeenCalled());
    expect(authorizeUrl().searchParams.get("redirect_uri")).toBe(
      "https://eu.vault.example/sso-connector.html",
    );
  });

  it("shows manual submit failures in place", async () => {
    const failure = new Error("pre-validate failed");
    api.preValidateSso.mockRejectedValue(failure);
    renderSso();
    fireEvent.input(identifierInput(), { target: { value: "acme" } });
    fireEvent.submit(identifierInput().closest("form")!);

    await waitFor(() => expect(validation.showError).toHaveBeenCalledWith(failure));
    expect(navigate).not.toHaveBeenCalled();
    expect(identifierInput().value).toBe("acme");
  });

  it("auto-submits a query identifier behind the spinner and returns to login on failure", async () => {
    api.preValidateSso.mockRejectedValue(new Error("unknown org"));
    renderSso({ identifier: "linked-org" });

    expect(await screen.findByText("loading")).toBeTruthy();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/login"]));
    expect(ssoLogin.setOrganizationSsoIdentifier).toHaveBeenCalledWith("linked-org");
    expect(validation.showError).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/ssoIdentifier/)).toBeNull();
  });

  it("auto-submits the first claimed domain for the login email", async () => {
    ssoLogin.getSsoEmail.mockResolvedValue("user@acme.example");
    orgDomainApi.getVerifiedOrgDomainsByEmail.mockResolvedValue({
      data: [{ organizationIdentifier: "claimed-org" }, { organizationIdentifier: "other" }],
    });
    renderSso();

    await waitFor(() => expect(platform.launchUri).toHaveBeenCalled());
    expect(orgDomainApi.getVerifiedOrgDomainsByEmail).toHaveBeenCalledWith("user@acme.example");
    expect(authorizeUrl().searchParams.get("domain_hint")).toBe("claimed-org");
    expect(screen.getByText("loading")).toBeTruthy();
    expect(ssoLogin.getOrganizationSsoIdentifier).not.toHaveBeenCalled();
  });

  it("prefers the query email and treats a missing claimed domain as normal", async () => {
    ssoLogin.getSsoEmail.mockResolvedValue("state@acme.example");
    ssoLogin.getOrganizationSsoIdentifier.mockResolvedValue("stored-org");
    orgDomainApi.getVerifiedOrgDomainsByEmail.mockRejectedValue(
      new ErrorResponse({ Message: "not found" }, 404),
    );
    renderSso({ email: "query@acme.example" });

    await waitFor(() => expect(identifierInput().value).toBe("stored-org"));
    expect(orgDomainApi.getVerifiedOrgDomainsByEmail).toHaveBeenCalledWith("query@acme.example");
    expect(ssoLogin.getSsoEmail).not.toHaveBeenCalled();
    expect(validation.showError).not.toHaveBeenCalled();
    expect(api.preValidateSso).not.toHaveBeenCalled();
  });

  it("shows other claimed-domain errors and still offers the form", async () => {
    const serverError = new ErrorResponse({ Message: "boom" }, 500);
    ssoLogin.getSsoEmail.mockResolvedValue("user@acme.example");
    orgDomainApi.getVerifiedOrgDomainsByEmail.mockRejectedValue(serverError);
    renderSso();

    await waitFor(() => expect(validation.showError).toHaveBeenCalledWith(serverError));
    expect(await screen.findByLabelText(/ssoIdentifier/)).toBeTruthy();
  });

  it("uses the PKCE values from a client that delegated SSO to web", async () => {
    renderSso({
      clientId: ClientType.Desktop,
      redirectUri: "bitwarden://sso-callback",
      state: "desktop-state",
      codeChallenge: "desktop-challenge",
      identifier: "acme",
    });

    await waitFor(() => expect(platform.launchUri).toHaveBeenCalled());
    expect(passwordGeneration.generatePassword).not.toHaveBeenCalled();
    expect(ssoLogin.setCodeVerifier).not.toHaveBeenCalled();
    expect(ssoLogin.setSsoState).toHaveBeenCalledWith("desktop-state_identifier=acme");
    const url = authorizeUrl();
    expect(url.searchParams.get("client_id")).toBe(ClientType.Desktop);
    expect(url.searchParams.get("redirect_uri")).toBe("bitwarden://sso-callback");
    expect(url.searchParams.get("code_challenge")).toBe("desktop-challenge");
  });

  it("does not exchange the code when the returned state does not match", async () => {
    renderSso({ code: "idp-code", state: "tampered_identifier=acme" });

    await waitFor(() => expect(ssoLogin.setSsoState).toHaveBeenCalledWith(""));
    expect(ssoLogin.setCodeVerifier).toHaveBeenCalledWith("");
    expect(loginStrategy.logIn).not.toHaveBeenCalled();
    expect(identifierInput()).toBeTruthy();
  });

  it("exchanges a matching callback code and sends a standard user to lock", async () => {
    ssoLogin.getSsoEmail.mockResolvedValue("user@acme.example");
    renderSso({ ...callbackQuery, redirectUri: "https://custom/sso-connector.html" });

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["lock"]));
    const credentials = loginStrategy.logIn.mock.calls[0][0] as SsoLoginCredentials;
    expect(credentials).toBeInstanceOf(SsoLoginCredentials);
    expect(credentials).toMatchObject({
      code: "idp-code",
      codeVerifier: "verifier",
      redirectUrl: "https://custom/sso-connector.html",
      orgId: "acme",
      email: "user@acme.example",
    });
    expect(loginSuccess.run).toHaveBeenCalledWith("user-id", null);
    expect(ssoLogin.setActiveUserOrganizationSsoIdentifier).toHaveBeenCalledWith("acme", "user-id");
    expect(screen.getByText("loading")).toBeTruthy();
  });

  it("routes two-factor logins before running the success handler", async () => {
    loginStrategy.logIn.mockResolvedValue(authResult(true));
    renderSso(callbackQuery);

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["2fa"], {
        queryParams: { identifier: "acme", sso: "true" },
      }),
    );
    expect(loginSuccess.run).not.toHaveBeenCalled();
  });

  it("routes key connector domain confirmation", async () => {
    keyConnector.requiresDomainConfirmation$.mockReturnValue(of({ keyConnectorUrl: "kc" }));
    renderSso(callbackQuery);

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["confirm-key-connector-domain"]));
    expect(decryptionOptions.userDecryptionOptionsById$).not.toHaveBeenCalled();
  });

  it("flags TDE offboarding and sends trusted-device users to login-initiated", async () => {
    decryptionOptions.userDecryptionOptionsById$.mockReturnValue(
      of({
        hasMasterPassword: false,
        trustedDeviceOption: { isTdeOffboarding: true, hasManageResetPasswordPermission: true },
      }),
    );
    renderSso(callbackQuery);

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["login-initiated"]));
    expect(masterPassword.setForceSetPasswordReason).toHaveBeenCalledTimes(1);
    expect(masterPassword.setForceSetPasswordReason).toHaveBeenCalledWith(
      ForceSetPasswordReason.TdeOffboarding,
      "user-id",
    );
  });

  it("flags reset-permission TDE users and closes the window when the client can", async () => {
    ssoComponent.closeWindow = jest.fn().mockResolvedValue(undefined);
    decryptionOptions.userDecryptionOptionsById$.mockReturnValue(
      of({
        hasMasterPassword: false,
        trustedDeviceOption: { isTdeOffboarding: false, hasManageResetPasswordPermission: true },
      }),
    );
    renderSso(callbackQuery);

    await waitFor(() => expect(ssoComponent.closeWindow).toHaveBeenCalled());
    expect(masterPassword.setForceSetPasswordReason).toHaveBeenCalledWith(
      ForceSetPasswordReason.TdeUserWithoutPasswordHasPasswordResetPermission,
      "user-id",
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it("requires an initial password without a master password or key connector", async () => {
    decryptionOptions.userDecryptionOptionsById$.mockReturnValue(
      of({
        hasMasterPassword: false,
        trustedDeviceOption: undefined,
        keyConnectorOption: undefined,
      }),
    );
    renderSso(callbackQuery);

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["set-initial-password"], {
        queryParams: { identifier: "acme" },
      }),
    );
  });

  it("treats a null trusted-device option as a non-TDE login", async () => {
    decryptionOptions.userDecryptionOptionsById$.mockReturnValue(
      of({ hasMasterPassword: true, trustedDeviceOption: null, keyConnectorOption: undefined }),
    );
    renderSso(callbackQuery);

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["lock"]));
    expect(masterPassword.setForceSetPasswordReason).not.toHaveBeenCalled();
  });

  it("logs login failures and shows the key connector error copy", async () => {
    const failure = new Error("Key Connector error");
    loginStrategy.logIn.mockRejectedValue(failure);
    renderSso(callbackQuery);

    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "",
        message: "ssoKeyConnectorError",
      }),
    );
    expect(log.error).toHaveBeenCalledWith(failure);
    expect(navigate).not.toHaveBeenCalled();
  });
});
