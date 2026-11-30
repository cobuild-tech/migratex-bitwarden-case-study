import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReactElement, StrictMode } from "react";
import { BehaviorSubject, of } from "rxjs";

import { LoginComponentService } from "@bitwarden/auth/angular";
import {
  LoginEmailServiceAbstraction,
  LoginStrategyServiceAbstraction,
  LoginSuccessHandlerService,
  PasswordLoginCredentials,
} from "@bitwarden/auth/common";
import { InternalPolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { DevicesApiServiceAbstraction } from "@bitwarden/common/auth/abstractions/devices-api.service.abstraction";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { AuthResult } from "@bitwarden/common/auth/models/domain/auth-result";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { PasswordPreloginService } from "@bitwarden/common/auth/password-prelogin";
import { HttpStatusCode } from "@bitwarden/common/enums";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { AppIdService } from "@bitwarden/common/platform/abstractions/app-id.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DefaultServerSettingsService } from "@bitwarden/common/platform/services/default-server-settings.service";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { ToastService } from "@bitwarden/react-components";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { LoginPage, LoginSecondaryPage } from "./login";

const navigate = jest.fn().mockResolvedValue(true);
const layout = { setAnonLayoutWrapperData: jest.fn() };
const loginEmail = {
  rememberedEmail$: of(null),
  setLoginEmail: jest.fn().mockResolvedValue(undefined),
  setRememberedEmailChoice: jest.fn().mockResolvedValue(undefined),
  clearLoginEmail: jest.fn().mockResolvedValue(undefined),
  clearRememberedEmail: jest.fn().mockResolvedValue(undefined),
};
const loginComponent = {
  getOrgPoliciesFromOrgInvite: jest.fn().mockResolvedValue(null),
  isLoginWithPasskeySupported: jest.fn(() => true),
  redirectToSsoLogin: jest.fn().mockResolvedValue(undefined),
  redirectToSsoLoginWithOrganizationSsoIdentifier: jest.fn().mockResolvedValue(undefined),
  showBackButton: jest.fn(),
  handleQueryParamErrors: jest.fn().mockResolvedValue({ kind: "none" }),
};
const loginStrategy = { logIn: jest.fn() };
const loginSuccess = { run: jest.fn().mockResolvedValue(undefined) };
const devices = { getKnownDevice: jest.fn().mockResolvedValue(false) };
const invitations = {
  getOpenOrgInvite: jest.fn().mockResolvedValue(null),
  validateOpenOrgInviteEmailDomain: jest.fn(),
  clearOpenOrgInvite: jest.fn().mockResolvedValue(undefined),
};
const prelogin = { getPreloginData$: jest.fn(() => of({ kdf: "data" })) };
const validation = { showError: jest.fn() };
const toast = { showToast: jest.fn() };
const log = { error: jest.fn() };
const policy = { evaluateMasterPassword: jest.fn(() => true) };
const passwordStrength = { getPasswordStrength: jest.fn(() => ({ score: 3 })) };
const appId = { getAppId: jest.fn().mockResolvedValue("device-id") };
const webEnvironment = { getWebVaultUrl: () => "https://vault.example.com" };
let environment$: BehaviorSubject<typeof webEnvironment>;
let globalEnvironment$: BehaviorSubject<typeof webEnvironment>;
let ssoRequired$: BehaviorSubject<{ email: string; webVaultUrl: string }[] | null>;

function authResult(overrides: Partial<AuthResult> = {}): AuthResult {
  return Object.assign(new AuthResult(), {
    userId: "user-id",
    masterPassword: "master-password",
    requiresEncryptionKeyMigration: false,
    requiresDeviceVerification: false,
    twoFactorProviders: null,
    ...overrides,
  });
}

function renderWithServices(
  page: ReactElement,
  {
    query = {},
    rememberedEmail = null,
    registrationDisabled = false,
    ssoRequired = null,
  }: {
    query?: Record<string, string>;
    rememberedEmail?: string | null;
    registrationDisabled?: boolean;
    ssoRequired?: { email: string; webVaultUrl: string }[] | null;
  } = {},
) {
  environment$ = new BehaviorSubject(webEnvironment);
  globalEnvironment$ = new BehaviorSubject(webEnvironment);
  ssoRequired$ = new BehaviorSubject(ssoRequired);
  loginEmail.rememberedEmail$ = of(rememberedEmail);
  const services = new Map<unknown, unknown>([
    [
      I18nService,
      {
        t: (key: string, ...values: unknown[]) =>
          [key, ...values.filter((value) => value != null).map(String)].join(":"),
      },
    ],
    [AppIdService, appId],
    [DevicesApiServiceAbstraction, devices],
    [EnvironmentService, { environment$, globalEnvironment$ }],
    [AnonLayoutWrapperDataService, layout],
    [LoginEmailServiceAbstraction, loginEmail],
    [LoginComponentService, loginComponent],
    [LoginStrategyServiceAbstraction, loginStrategy],
    [LoginSuccessHandlerService, loginSuccess],
    [LogService, log],
    [OrganizationInviteService, invitations],
    [PasswordPreloginService, prelogin],
    [PasswordStrengthServiceAbstraction, passwordStrength],
    [InternalPolicyService, policy],
    [SsoLoginServiceAbstraction, { ssoRequiredCache$: ssoRequired$ }],
    [ToastService, toast],
    [ValidationService, validation],
    [DefaultServerSettingsService, { isUserRegistrationDisabled$: of(registrationDisabled) }],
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
          {page}
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

const emailInput = () => screen.getByTestId("login-email-input") as HTMLInputElement;
const passwordInput = () => screen.getByTestId("login-master-password-input") as HTMLInputElement;

/** The page's async init sets the remembered email; typing before it finishes would be overwritten. */
async function initialized() {
  await waitFor(() => expect(loginComponent.handleQueryParamErrors).toHaveBeenCalled());
}

async function goToPassword(email = "person@example.com") {
  await initialized();
  fireEvent.input(emailInput(), { target: { value: email } });
  fireEvent.click(screen.getByTestId("login-continue-button"));
  await waitFor(() => expect(loginComponent.showBackButton).toHaveBeenCalledWith(true));
}

describe("unit 19 login route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loginComponent.isLoginWithPasskeySupported.mockReturnValue(true);
    loginComponent.handleQueryParamErrors.mockResolvedValue({ kind: "none" });
    loginComponent.getOrgPoliciesFromOrgInvite.mockResolvedValue(null);
    devices.getKnownDevice.mockResolvedValue(false);
    invitations.getOpenOrgInvite.mockResolvedValue(null);
    prelogin.getPreloginData$.mockImplementation(() => of({ kdf: "data" }));
    policy.evaluateMasterPassword.mockReturnValue(true);
    loginStrategy.logIn.mockResolvedValue(authResult());
  });

  it("prefills a valid query email instead of the remembered email and initializes once", async () => {
    renderWithServices(<LoginPage />, {
      query: { email: "query@example.com" },
      rememberedEmail: "remembered@example.com",
    });
    await waitFor(() => expect(emailInput().value).toBe("query@example.com"));
    expect(loginEmail.setLoginEmail).not.toHaveBeenCalledWith("remembered@example.com");
    expect(loginComponent.handleQueryParamErrors).toHaveBeenCalledTimes(1);
    expect(devices.getKnownDevice).toHaveBeenCalledWith("query@example.com", "device-id");
  });

  it("auto-progresses query-error flows with their supplied password-step layout", async () => {
    const override = {
      pageTitle: { key: "joinOrganizationName", placeholders: ["Acme"] },
      pageSubtitle: { key: "acceptInviteWithMasterPassword" },
    };
    loginComponent.handleQueryParamErrors.mockResolvedValue({
      kind: "auto-submit",
      mpEntryLayoutOverride: override,
    });
    renderWithServices(<LoginPage />, { query: { email: "query@example.com" } });
    await waitFor(() => expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith(override));
    expect(loginComponent.showBackButton).toHaveBeenCalledWith(true);
  });

  it("loads and persists a remembered email when the query has no usable email", async () => {
    renderWithServices(<LoginPage />, {
      query: { email: "not-an-email" },
      rememberedEmail: "remembered@example.com",
    });
    await waitFor(() => expect(emailInput().value).toBe("remembered@example.com"));
    expect((screen.getByTestId("login-remember-email") as HTMLInputElement).checked).toBe(true);
    expect(loginEmail.setLoginEmail).toHaveBeenCalledWith("remembered@example.com");
  });

  it("persists valid email edits and clears persisted state for invalid edits", async () => {
    renderWithServices(<LoginPage />);
    fireEvent.input(emailInput(), { target: { value: "valid@example.com" } });
    await waitFor(() =>
      expect(loginEmail.setRememberedEmailChoice).toHaveBeenCalledWith("valid@example.com", false),
    );
    fireEvent.input(emailInput(), { target: { value: "invalid" } });
    await waitFor(() => expect(loginEmail.clearLoginEmail).toHaveBeenCalled());
    expect(loginEmail.clearRememberedEmail).toHaveBeenCalled();
  });

  it("validates email on continue, then switches layout, prefetches and focuses password", async () => {
    renderWithServices(<LoginPage />);
    fireEvent.click(screen.getByTestId("login-continue-button"));
    await waitFor(() => expect(emailInput().getAttribute("aria-invalid")).toBe("true"));

    await goToPassword();
    expect(prelogin.getPreloginData$).toHaveBeenCalledWith("person@example.com");
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith(
      expect.objectContaining({
        pageTitle: { key: "loginPageMasterPasswordEntryScreenTitle" },
        pageSubtitle: "person@example.com",
      }),
    );
    expect(document.activeElement).toBe(passwordInput());
  });

  it("enforces a stashed open-invite domain and keeps the organization title", async () => {
    invitations.getOpenOrgInvite.mockResolvedValue({
      organizationId: "org-id",
      organizationName: "Acme",
      inviteLinkCode: "code",
    });
    invitations.validateOpenOrgInviteEmailDomain.mockResolvedValue({ kind: "not-allowed" });
    renderWithServices(<LoginPage />);
    await waitFor(() =>
      expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
        pageTitle: { key: "joinOrganizationName", placeholders: ["Acme"] },
      }),
    );
    fireEvent.input(emailInput(), { target: { value: "person@example.com" } });
    fireEvent.click(screen.getByTestId("login-continue-button"));
    await waitFor(() =>
      expect(screen.getByText("openOrgInviteEmailDomainNotAllowed")).toBeTruthy(),
    );
    expect(loginComponent.showBackButton).not.toHaveBeenCalledWith(true);
  });

  it("routes an invalid open-invite link to the shared terminal page", async () => {
    invitations.getOpenOrgInvite.mockResolvedValue({
      organizationId: "org-id",
      organizationName: "Acme",
      inviteLinkCode: "code",
    });
    invitations.validateOpenOrgInviteEmailDomain.mockResolvedValue({ kind: "link-invalid" });
    renderWithServices(<LoginPage />);
    fireEvent.input(emailInput(), { target: { value: "person@example.com" } });
    fireEvent.click(screen.getByTestId("login-continue-button"));
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["/organization-invite-link-invalid"], {
        queryParams: { orgName: "Acme", returnTo: "login" },
      }),
    );
    expect(invitations.clearOpenOrgInvite).toHaveBeenCalled();
  });

  it("locks password and passkey actions when cached policy requires SSO", async () => {
    renderWithServices(<LoginPage />, {
      ssoRequired: [{ email: "person@example.com", webVaultUrl: "https://vault.example.com" }],
    });
    await initialized();
    fireEvent.input(emailInput(), { target: { value: "PERSON@example.com" } });
    await waitFor(() =>
      expect(screen.getByTestId("login-continue-button").getAttribute("aria-disabled")).toBe(
        "true",
      ),
    );
    fireEvent.keyUp(emailInput(), { key: "Enter" });
    await waitFor(() =>
      expect(loginComponent.redirectToSsoLogin).toHaveBeenCalledWith("PERSON@example.com"),
    );
  });

  it("shows login-with-device only for a known device", async () => {
    devices.getKnownDevice.mockResolvedValue(true);
    renderWithServices(<LoginPage />);
    await goToPassword();
    await waitFor(() => expect(screen.getByTestId("login-with-device-button")).toBeTruthy());
    fireEvent.click(screen.getByTestId("login-with-device-button"));
    expect(navigate).toHaveBeenCalledWith(["/login-with-device"]);
  });

  it("refreshes password prelogin data when the environment changes on the password step", async () => {
    renderWithServices(<LoginPage />);
    await goToPassword();
    prelogin.getPreloginData$.mockClear();
    act(() => environment$.next({ getWebVaultUrl: () => "https://eu.example.com" }));
    await waitFor(() =>
      expect(prelogin.getPreloginData$).toHaveBeenCalledWith("person@example.com"),
    );
  });

  it("returns to an untouched password field on back then forward", async () => {
    renderWithServices(<LoginPage />);
    await goToPassword();
    fireEvent.submit(screen.getByTestId("login-submit-button").closest("form")!);
    await waitFor(() => expect(passwordInput().getAttribute("aria-invalid")).toBe("true"));

    fireEvent.popState(window);
    await waitFor(() => expect(loginComponent.showBackButton).toHaveBeenCalledWith(false));
    fireEvent.popState(window);
    await waitFor(() => expect(loginComponent.showBackButton).toHaveBeenLastCalledWith(true));
    expect(passwordInput().getAttribute("aria-invalid")).toBeNull();
  });

  it("logs in with prefetched data, runs success handling and navigates to vault", async () => {
    renderWithServices(<LoginPage />);
    await goToPassword();
    fireEvent.input(passwordInput(), { target: { value: "correct horse battery staple" } });
    fireEvent.submit(screen.getByTestId("login-submit-button").closest("form")!);

    await waitFor(() => expect(loginStrategy.logIn).toHaveBeenCalled());
    const credentials = loginStrategy.logIn.mock.calls[0][0] as PasswordLoginCredentials;
    expect(credentials.email).toBe("person@example.com");
    expect(credentials.masterPassword).toBe("correct horse battery staple");
    expect(credentials.preFetchedPreloginData).toEqual({ kdf: "data" });
    expect(loginSuccess.run).toHaveBeenCalledWith("user-id", "master-password");
    expect(navigate).toHaveBeenCalledWith(["vault"]);
  });

  it.each([
    ["two factor", { twoFactorProviders: { 0: {} } }, ["2fa"]],
    ["device verification", { requiresDeviceVerification: true }, ["device-verification"]],
  ])("routes the %s authentication result", async (_name, overrides, destination) => {
    loginStrategy.logIn.mockResolvedValue(authResult(overrides as Partial<AuthResult>));
    renderWithServices(<LoginPage />);
    await goToPassword();
    fireEvent.input(passwordInput(), { target: { value: "correct horse battery staple" } });
    fireEvent.submit(screen.getByTestId("login-submit-button").closest("form")!);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(destination));
    expect(loginSuccess.run).not.toHaveBeenCalled();
  });

  it("redirects an SSO-required token result with its organization identifier", async () => {
    loginStrategy.logIn.mockResolvedValue(authResult({ ssoOrganizationIdentifier: "org-sso-id" }));
    renderWithServices(<LoginPage />);
    await goToPassword();
    fireEvent.input(passwordInput(), { target: { value: "correct horse battery staple" } });
    fireEvent.submit(screen.getByTestId("login-submit-button").closest("form")!);
    await waitFor(() =>
      expect(loginComponent.redirectToSsoLoginWithOrganizationSsoIdentifier).toHaveBeenCalledWith(
        "person@example.com",
        "org-sso-id",
      ),
    );
  });

  it("shows the host-specific inline error for incorrect credentials", async () => {
    loginStrategy.logIn.mockRejectedValue(
      new ErrorResponse(
        { Message: "Username or password is incorrect" },
        HttpStatusCode.BadRequest,
      ),
    );
    renderWithServices(<LoginPage />);
    await goToPassword();
    fireEvent.input(passwordInput(), { target: { value: "incorrect password" } });
    fireEvent.submit(screen.getByTestId("login-submit-button").closest("form")!);
    await waitFor(() =>
      expect(
        screen.getByText("invalidMasterPasswordConfirmEmailAndHost:vault.example.com"),
      ).toBeTruthy(),
    );
    expect(validation.showError).not.toHaveBeenCalled();

    fireEvent.submit(screen.getByTestId("login-submit-button").closest("form")!);
    await waitFor(() => expect(loginStrategy.logIn).toHaveBeenCalledTimes(1));

    fireEvent.input(passwordInput(), { target: { value: "different incorrect password" } });
    fireEvent.submit(screen.getByTestId("login-submit-button").closest("form")!);
    await waitFor(() => expect(loginStrategy.logIn).toHaveBeenCalledTimes(2));
  });

  it("rejects legacy encryption without running login-success side effects", async () => {
    loginStrategy.logIn.mockResolvedValue(authResult({ requiresEncryptionKeyMigration: true }));
    renderWithServices(<LoginPage />);
    await goToPassword();
    fireEvent.input(passwordInput(), { target: { value: "correct horse battery staple" } });
    fireEvent.submit(screen.getByTestId("login-submit-button").closest("form")!);
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "legacyEncryptionUnsupported",
      }),
    );
    expect(loginSuccess.run).not.toHaveBeenCalled();
  });

  it("forces a password change when invite policy rejects the logged-in password", async () => {
    loginComponent.getOrgPoliciesFromOrgInvite.mockResolvedValue({
      policies: [],
      isPolicyAndAutoEnrollEnabled: false,
      enforcedPasswordPolicyOptions: { minLength: 30 },
    });
    policy.evaluateMasterPassword.mockReturnValue(false);
    renderWithServices(<LoginPage />);
    await goToPassword();
    fireEvent.input(passwordInput(), { target: { value: "correct horse battery staple" } });
    fireEvent.submit(screen.getByTestId("login-submit-button").closest("form")!);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["change-password"]));
  });

  it("renders the create-account secondary outlet only when registration is enabled", () => {
    const enabled = renderWithServices(<LoginSecondaryPage />);
    expect(screen.getByTestId("login-create-account-link").getAttribute("href")).toBe("#/signup");
    enabled.unmount();
    renderWithServices(<LoginSecondaryPage />, { registrationDisabled: true });
    expect(screen.queryByTestId("login-create-account-link")).toBeNull();
  });
});
