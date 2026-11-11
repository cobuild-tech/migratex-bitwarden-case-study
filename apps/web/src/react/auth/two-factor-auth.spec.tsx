import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import {
  DuoLaunchAction,
  TwoFactorAuthComponentCacheService,
  TwoFactorAuthComponentService,
  TwoFactorAuthDuoComponentService,
  TwoFactorAuthEmailComponentCacheService,
  TwoFactorAuthWebAuthnComponentService,
} from "@bitwarden/auth/angular";
import {
  EmailCodeSentIcon,
  TwoFactorAuthAuthenticatorIcon,
  TwoFactorAuthDuoIcon,
  TwoFactorAuthWebAuthnIcon,
} from "@bitwarden/assets/svg";
import {
  LoginStrategyServiceAbstraction,
  LoginStrategySessionTimeoutService,
  LoginSuccessHandlerService,
  UserDecryptionOptionsServiceAbstraction,
} from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { TwoFactorProviderType } from "@bitwarden/common/auth/enums/two-factor-provider-type";
import { AuthResult } from "@bitwarden/common/auth/models/domain/auth-result";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { WebAuthnIFrame } from "@bitwarden/common/auth/webauthn-iframe";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { InternalMasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { AppIdService } from "@bitwarden/common/platform/abstractions/app-id.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { UserId } from "@bitwarden/common/types/guid";
import { AnonLayoutWrapperDataService, ToastService } from "@bitwarden/components";
import { DialogScope, DialogService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { TwoFactorAuthPage, TwoFactorOptionsDialog } from "./two-factor-auth";

jest.mock("@bitwarden/common/auth/webauthn-iframe", () => ({
  WebAuthnIFrame: jest.fn().mockImplementation(() => ({
    init: jest.fn(),
    stop: jest.fn(),
    cleanup: jest.fn(),
  })),
}));

const T = TwoFactorProviderType;
const t = (key: string, ...args: unknown[]) => {
  const values = args.filter((arg) => arg !== undefined);
  return values.length ? `${key}:${values.join(",")}` : key;
};

const navigate = jest.fn().mockResolvedValue(true);
const layout = { setAnonLayoutWrapperData: jest.fn() };
const log = { error: jest.fn(), info: jest.fn() };
const toast = { showToast: jest.fn() };
const platform = { supportsWebAuthn: jest.fn(() => true), launchUri: jest.fn() };
const sessionTimeout$ = new Subject<void>();
const loginStrategy = {
  logInTwoFactor: jest.fn(),
  getEmail: jest.fn(),
  getMasterPasswordHash: jest.fn(),
  getSsoEmail2FaSessionToken: jest.fn(),
  getAccessCode: jest.fn(),
  getAuthRequestId: jest.fn(),
};
const twoFactor = {
  getProviders: jest.fn(),
  getDefaultProvider: jest.fn(),
  getSupportedProviders: jest.fn(),
  postTwoFactorEmail: jest.fn(),
};
const decryptionOptions = { userDecryptionOptionsById$: jest.fn() };
const ssoLogin = { setActiveUserOrganizationSsoIdentifier: jest.fn().mockResolvedValue(undefined) };
const masterPassword = {
  forceSetPasswordReason$: jest.fn(),
  setForceSetPasswordReason: jest.fn().mockResolvedValue(undefined),
};
const account = { activeAccount$: of({ id: "user-id" }) };
const componentService: {
  shouldCheckForWebAuthnQueryParamResponse: jest.Mock;
  determineDuoLaunchAction: jest.Mock;
  extendPopupWidthIfRequired?: jest.Mock;
  removePopupWidthExtension?: jest.Mock;
} = {
  shouldCheckForWebAuthnQueryParamResponse: jest.fn(() => false),
  determineDuoLaunchAction: jest.fn(() => DuoLaunchAction.DIRECT_LAUNCH),
};
const duo2faResult$ = new Subject<{ code: string; state: string; token: string }>();
const duoService = {
  listenForDuo2faResult$: jest.fn(() => duo2faResult$),
  launchDuoFrameless: jest.fn().mockResolvedValue(undefined),
};
const webAuthnService = { shouldOpenWebAuthnInNewTab: jest.fn(() => false) };
const environment = {
  environment$: new BehaviorSubject({ getWebVaultUrl: () => "https://vault.example" }),
};
const loginSuccess = { run: jest.fn().mockResolvedValue(undefined) };
const auth = { activeAccountStatus$: of(AuthenticationStatus.Unlocked) };
const keyConnector = { requiresDomainConfirmation$: jest.fn() };
const appId = { getAppId: jest.fn().mockResolvedValue("app-id") };
const dialogs = { open: jest.fn() };

let cachedData: Record<string, unknown> | null = null;
const cache = {
  getCachedData: jest.fn(() => cachedData),
  cacheData: jest.fn((data) => {
    cachedData = data;
  }),
  clearCachedData: jest.fn(() => {
    cachedData = null;
  }),
};
let emailCached: { emailSent: boolean } | null = null;
const emailCache = {
  getCachedData: jest.fn(() => emailCached),
  cacheData: jest.fn((data) => {
    emailCached = data;
  }),
};

function providers(...types: TwoFactorProviderType[]) {
  const data: Record<number, Record<string, string>> = {
    [T.Email]: { Email: "u***@example.com" },
    [T.Duo]: { AuthUrl: "https://duo.example/frameless" },
    [T.OrganizationDuo]: { AuthUrl: "https://duo.example/org" },
    [T.WebAuthn]: { challenge: "c" },
  };
  return new Map(types.map((type) => [type, data[type] ?? {}]));
}

function authResult(extra: Partial<AuthResult> = {}): AuthResult {
  return Object.assign(new AuthResult(), { userId: "user-id" as UserId, ...extra });
}

function locatorFor(services: Map<unknown, unknown>): ServiceLocator {
  return {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
}

function renderPage(query: Record<string, string> = {}, params: Record<string, string> = {}) {
  const services = new Map<unknown, unknown>([
    [I18nService, { t }],
    [AccountService, account],
    [AnonLayoutWrapperDataService, layout],
    [AppIdService, appId],
    [AuthService, auth],
    [DialogService, dialogs],
    [EnvironmentService, environment],
    [InternalMasterPasswordServiceAbstraction, masterPassword],
    [KeyConnectorService, keyConnector],
    [LogService, log],
    [LoginStrategyServiceAbstraction, loginStrategy],
    [LoginStrategySessionTimeoutService, { loginSessionTimeout$: sessionTimeout$ }],
    [LoginSuccessHandlerService, loginSuccess],
    [PlatformUtilsService, platform],
    [SsoLoginServiceAbstraction, ssoLogin],
    [ToastService, toast],
    [TwoFactorAuthComponentCacheService, cache],
    [TwoFactorAuthComponentService, componentService],
    [TwoFactorAuthDuoComponentService, duoService],
    [TwoFactorAuthEmailComponentCacheService, emailCache],
    [TwoFactorAuthWebAuthnComponentService, webAuthnService],
    [TwoFactorService, twoFactor],
    [UserDecryptionOptionsServiceAbstraction, decryptionOptions],
  ]);
  return render(
    <StrictMode>
      <ServicesProvider locator={locatorFor(services)}>
        <NavigationProvider navigation={{ navigate, params$: of(params), queryParams$: of(query) }}>
          <TwoFactorAuthPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

async function codeInput(): Promise<HTMLInputElement> {
  return (await screen.findByLabelText(/verificationCode/)) as HTMLInputElement;
}

function checkbox(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>('input[type="checkbox"]');
}

function continueButton(): HTMLButtonElement {
  return screen.getByText("continueLoggingIn").closest("button") as HTMLButtonElement;
}

async function submitCode(code: string) {
  fireEvent.change(await codeInput(), { target: { value: code } });
  fireEvent.click(continueButton());
}

describe("unit 19 two-factor route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    cachedData = null;
    emailCached = null;
    delete componentService.extendPopupWidthIfRequired;
    delete componentService.removePopupWidthExtension;
    componentService.determineDuoLaunchAction.mockReturnValue(DuoLaunchAction.DIRECT_LAUNCH);
    componentService.shouldCheckForWebAuthnQueryParamResponse.mockReturnValue(false);
    webAuthnService.shouldOpenWebAuthnInNewTab.mockReturnValue(false);
    twoFactor.getDefaultProvider.mockResolvedValue(T.Authenticator);
    twoFactor.getProviders.mockResolvedValue(providers(T.Authenticator, T.Email));
    twoFactor.postTwoFactorEmail.mockResolvedValue(undefined);
    loginStrategy.logInTwoFactor.mockResolvedValue(authResult());
    loginStrategy.getEmail.mockResolvedValue("user@example.com");
    loginStrategy.getMasterPasswordHash.mockResolvedValue("hash");
    loginStrategy.getSsoEmail2FaSessionToken.mockResolvedValue(null);
    loginStrategy.getAccessCode.mockResolvedValue(null);
    loginStrategy.getAuthRequestId.mockResolvedValue(null);
    keyConnector.requiresDomainConfirmation$.mockReturnValue(of(null));
    decryptionOptions.userDecryptionOptionsById$.mockReturnValue(of({ hasMasterPassword: true }));
    masterPassword.forceSetPasswordReason$.mockReturnValue(of(ForceSetPasswordReason.None));
    auth.activeAccountStatus$ = of(AuthenticationStatus.Unlocked);
  });

  it("initializes the default provider, caches it and sets the authenticator layout", async () => {
    componentService.extendPopupWidthIfRequired = jest.fn().mockResolvedValue(undefined);
    renderPage();

    expect(document.querySelector('bit-icon[aria-label="loading"]')).toBeTruthy();
    expect(await codeInput()).toBeTruthy();
    expect(twoFactor.getDefaultProvider).toHaveBeenCalledWith(true);
    expect(cache.cacheData).toHaveBeenCalledWith({ selectedProviderType: T.Authenticator });
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageSubtitle: "enterTheCodeFromYourAuthenticatorApp",
      pageIcon: TwoFactorAuthAuthenticatorIcon,
    });
    expect(componentService.extendPopupWidthIfRequired).toHaveBeenCalledWith(T.Authenticator);
    expect(screen.getByText("selectAnotherMethod")).toBeTruthy();
    expect(screen.getByText("dontAskAgainOnThisDeviceFor30Days")).toBeTruthy();
    expect(screen.getByText("useYourRecoveryCode")).toBeTruthy();
  });

  it("restores the cached token, remember value and provider without choosing a default", async () => {
    cachedData = { token: "123456", remember: true, selectedProviderType: T.Authenticator };
    twoFactor.getProviders.mockResolvedValue(providers(T.Authenticator));
    renderPage();

    expect((await codeInput()).value).toBe("123456");
    expect((checkbox() as HTMLInputElement).checked).toBe(true);
    expect(twoFactor.getDefaultProvider).not.toHaveBeenCalled();
    expect(screen.queryByText("selectAnotherMethod")).toBeNull();
  });

  it("picks WebAuthn when the client checks for a webAuthnResponse route param", async () => {
    componentService.shouldCheckForWebAuthnQueryParamResponse.mockReturnValue(true);
    twoFactor.getProviders.mockResolvedValue(providers(T.WebAuthn, T.Authenticator));
    renderPage({}, { webAuthnResponse: "response" });

    await waitFor(() =>
      expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
        pageSubtitle: "followTheStepsBelowToFinishLoggingInWithSecurityKey",
        pageIcon: TwoFactorAuthWebAuthnIcon,
      }),
    );
    expect(twoFactor.getDefaultProvider).not.toHaveBeenCalled();
  });

  it("validates an empty token on submit without logging in", async () => {
    renderPage();
    await codeInput();
    fireEvent.click(continueButton());

    expect(await screen.findByText(/inputRequired/)).toBeTruthy();
    expect(loginStrategy.logInTwoFactor).not.toHaveBeenCalled();
  });

  it("submits the trimmed token, caches the form and navigates to the vault", async () => {
    renderPage({ identifier: "acme" });
    await codeInput();
    fireEvent.click(checkbox()!);
    await submitCode(" 123456 ");

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["vault"], {
        queryParams: { identifier: "acme" },
      }),
    );
    const request = loginStrategy.logInTwoFactor.mock.calls[0][0];
    expect(request).toMatchObject({ provider: T.Authenticator, token: "123456", remember: true });
    expect(cache.cacheData).toHaveBeenCalledWith({
      token: "123456",
      remember: true,
      selectedProviderType: T.Authenticator,
    });
    expect(cache.clearCachedData).toHaveBeenCalled();
    expect(loginSuccess.run).toHaveBeenCalledWith("user-id", undefined);
    expect(ssoLogin.setActiveUserOrganizationSsoIdentifier).toHaveBeenCalledWith("acme", "user-id");
  });

  it("shows invalidVerificationCode when the token is rejected", async () => {
    loginStrategy.logInTwoFactor.mockRejectedValue(new Error("bad"));
    renderPage();
    await submitCode("000000");

    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "invalidVerificationCode",
      }),
    );
    expect(log.error).toHaveBeenCalledWith("Error submitting two factor token");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("stops on legacy encryption after clearing the cache", async () => {
    loginStrategy.logInTwoFactor.mockResolvedValue(
      authResult({ requiresEncryptionKeyMigration: true }),
    );
    renderPage();
    await submitCode("123456");

    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "legacyEncryptionUnsupported" }),
      ),
    );
    expect(cache.clearCachedData).toHaveBeenCalled();
    expect(loginSuccess.run).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ["lock", AuthenticationStatus.Locked, ForceSetPasswordReason.None],
    ["change-password", AuthenticationStatus.Unlocked, ForceSetPasswordReason.WeakMasterPassword],
    [
      "change-password",
      AuthenticationStatus.Unlocked,
      ForceSetPasswordReason.AdminForcePasswordReset,
    ],
  ])("routes to %s", async (route, status, reason) => {
    auth.activeAccountStatus$ = of(status);
    masterPassword.forceSetPasswordReason$.mockReturnValue(of(reason));
    renderPage();
    await submitCode("123456");

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith([route], { queryParams: { identifier: undefined } }),
    );
  });

  it("routes to key connector domain confirmation", async () => {
    keyConnector.requiresDomainConfirmation$.mockReturnValue(of({ keyConnectorUrl: "x" }));
    renderPage();
    await submitCode("123456");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["confirm-key-connector-domain"]));
    expect(decryptionOptions.userDecryptionOptionsById$).not.toHaveBeenCalled();
  });

  it("routes SSO-to-2FA TDE users to login-initiated, flagging offboarding", async () => {
    decryptionOptions.userDecryptionOptionsById$.mockReturnValue(
      of({ hasMasterPassword: false, trustedDeviceOption: { isTdeOffboarding: true } }),
    );
    renderPage({ sso: "true", identifier: "acme" });
    await submitCode("123456");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["login-initiated"]));
    expect(masterPassword.setForceSetPasswordReason).toHaveBeenCalledWith(
      ForceSetPasswordReason.TdeOffboarding,
      "user-id",
    );
  });

  it("flags reset-password permission for TDE users without a master password", async () => {
    decryptionOptions.userDecryptionOptionsById$.mockReturnValue(
      of({
        hasMasterPassword: false,
        trustedDeviceOption: { hasManageResetPasswordPermission: true },
      }),
    );
    renderPage({ sso: "true" });
    await submitCode("123456");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["login-initiated"]));
    expect(masterPassword.setForceSetPasswordReason).toHaveBeenCalledWith(
      ForceSetPasswordReason.TdeUserWithoutPasswordHasPasswordResetPermission,
      "user-id",
    );
  });

  it("treats a null trusted-device option as TDE only in the SSO flow", async () => {
    decryptionOptions.userDecryptionOptionsById$.mockReturnValue(
      of({ hasMasterPassword: true, trustedDeviceOption: null }),
    );
    renderPage({ sso: "true" });
    await submitCode("123456");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["login-initiated"]));
  });

  it("requires users without a password or key connector to set one", async () => {
    decryptionOptions.userDecryptionOptionsById$.mockReturnValue(of({ hasMasterPassword: false }));
    renderPage({ identifier: "acme" });
    await submitCode("123456");

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["set-initial-password"], {
        queryParams: { identifier: "acme" },
      }),
    );
  });

  it("submits on paste and caches typed tokens on keyup", async () => {
    renderPage();
    const input = await codeInput();
    fireEvent.change(input, { target: { value: "12" } });
    fireEvent.keyUp(input);
    expect(cache.cacheData).toHaveBeenLastCalledWith({
      token: "12",
      remember: false,
      selectedProviderType: T.Authenticator,
    });

    fireEvent.paste(input, { clipboardData: { getData: () => " 654321 " } });

    await waitFor(() => expect(loginStrategy.logInTwoFactor).toHaveBeenCalledTimes(1));
    expect(loginStrategy.logInTwoFactor.mock.calls[0][0]).toMatchObject({ token: "654321" });
  });

  it("submits once when Enter is pressed in the authenticator code field", async () => {
    renderPage();
    const input = await codeInput();
    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(loginStrategy.logInTwoFactor).toHaveBeenCalledTimes(1));
  });

  it("sends the email code on first load and resends with a toast", async () => {
    twoFactor.getDefaultProvider.mockResolvedValue(T.Email);
    renderPage();
    await codeInput();

    await waitFor(() => expect(twoFactor.postTwoFactorEmail).toHaveBeenCalledTimes(1));
    expect(twoFactor.postTwoFactorEmail.mock.calls[0][0]).toMatchObject({
      email: "user@example.com",
      masterPasswordHash: "hash",
      ssoEmail2FaSessionToken: "",
      deviceIdentifier: "app-id",
      authRequestAccessCode: "",
      authRequestId: "",
    });
    expect(emailCache.cacheData).toHaveBeenCalledWith({ emailSent: true });
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageSubtitle: "enterTheCodeSentToYourEmail",
      pageIcon: EmailCodeSentIcon,
    });

    fireEvent.click(screen.getByText("resendCode"));
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        title: "",
        message: "verificationCodeEmailSent:u***@example.com",
      }),
    );
  });

  it("does not resend the email when the cache says it was sent, and toasts a lost session", async () => {
    emailCached = { emailSent: true };
    twoFactor.getDefaultProvider.mockResolvedValue(T.Email);
    loginStrategy.getEmail.mockResolvedValue(null);
    renderPage();
    await codeInput();
    await act(async () => {});

    expect(twoFactor.postTwoFactorEmail).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("resendCode"));
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "sessionTimeout",
      }),
    );
  });

  it("launches Duo directly and submits each Duo result", async () => {
    twoFactor.getDefaultProvider.mockResolvedValue(T.Duo);
    twoFactor.getProviders.mockResolvedValue(providers(T.Duo, T.Authenticator));
    renderPage();

    fireEvent.click(await screen.findByText("launchDuo"));
    await waitFor(() =>
      expect(duoService.launchDuoFrameless).toHaveBeenCalledWith("https://duo.example/frameless"),
    );
    expect(screen.queryByText("continueLoggingIn")).toBeNull();
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageSubtitle: "duoTwoFactorRequiredPageSubtitle",
      pageIcon: TwoFactorAuthDuoIcon,
    });

    act(() => duo2faResult$.next({ code: "c", state: "s", token: "c|s" }));
    await waitFor(() => expect(loginStrategy.logInTwoFactor).toHaveBeenCalledTimes(1));
    expect(loginStrategy.logInTwoFactor.mock.calls[0][0]).toMatchObject({
      provider: T.Duo,
      token: "c|s",
      remember: false,
    });
  });

  it("toasts a missing Duo URL and hides remember for the single-action popout", async () => {
    twoFactor.getDefaultProvider.mockResolvedValue(T.OrganizationDuo);
    twoFactor.getProviders.mockResolvedValue(new Map([[T.OrganizationDuo, {}]]));
    renderPage();
    fireEvent.click(await screen.findByText("launchDuo"));

    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "",
        message: "duoHealthCheckResultsInNullAuthUrlError",
      }),
    );
    expect(duoService.launchDuoFrameless).not.toHaveBeenCalled();
  });

  it("uses the Duo popout action without the remember checkbox", async () => {
    componentService.determineDuoLaunchAction.mockReturnValue(DuoLaunchAction.SINGLE_ACTION_POPOUT);
    const popout = jest.fn().mockResolvedValue(undefined);
    Object.assign(duoService, { openTwoFactorAuthDuoPopout: popout });
    twoFactor.getDefaultProvider.mockResolvedValue(T.Duo);
    twoFactor.getProviders.mockResolvedValue(providers(T.Duo));
    renderPage();

    fireEvent.click(await screen.findByText("popoutExtension"));
    await waitFor(() => expect(popout).toHaveBeenCalled());
    expect(checkbox()).toBeNull();
    delete (duoService as Partial<typeof duoService & { openTwoFactorAuthDuoPopout: unknown }>)
      .openTwoFactorAuthDuoPopout;
  });

  it("builds the WebAuthn iframe, submits its token and cleans up on unmount", async () => {
    jest.useFakeTimers();
    try {
      twoFactor.getDefaultProvider.mockResolvedValue(T.WebAuthn);
      twoFactor.getProviders.mockResolvedValue(providers(T.WebAuthn));
      const view = renderPage();
      await act(async () => {
        await Promise.resolve();
      });
      await act(async () => {
        jest.advanceTimersByTime(600);
      });

      const ctor = WebAuthnIFrame as unknown as jest.Mock;
      await waitFor(() => expect(ctor).toHaveBeenCalled());
      const instance = ctor.mock.results[ctor.mock.results.length - 1].value;
      const args = ctor.mock.calls[ctor.mock.calls.length - 1];
      expect(args[1]).toBe("https://vault.example");
      expect(args[2]).toBe(false);
      expect(document.getElementById("webauthn_iframe")?.className).toContain("tw-hidden");
      expect(screen.queryByText("continueLoggingIn")).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(600);
        await Promise.resolve();
      });
      await waitFor(() => expect(instance.init).toHaveBeenCalledWith({ challenge: "c" }));

      act(() => args[7]("ready"));
      expect(document.getElementById("webauthn_iframe")?.className).not.toContain("tw-hidden");

      act(() => args[6]("cancelled"));
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "webauthnCancelOrTimeout",
      });

      act(() => args[5]("webauthn-token"));
      await waitFor(() =>
        expect(loginStrategy.logInTwoFactor.mock.calls[0][0]).toMatchObject({
          provider: T.WebAuthn,
          token: "webauthn-token",
          remember: false,
        }),
      );

      view.unmount();
      expect(instance.stop).toHaveBeenCalled();
      expect(instance.cleanup).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it("submits a WebAuthn new-tab response from route params and hides remember", async () => {
    webAuthnService.shouldOpenWebAuthnInNewTab.mockReturnValue(true);
    twoFactor.getDefaultProvider.mockResolvedValue(T.WebAuthn);
    twoFactor.getProviders.mockResolvedValue(providers(T.WebAuthn));
    renderPage({}, { webAuthnResponse: "tab-token", remember: "true" });

    await waitFor(() => expect(loginStrategy.logInTwoFactor).toHaveBeenCalledTimes(1));
    expect(loginStrategy.logInTwoFactor.mock.calls[0][0]).toMatchObject({
      token: "tab-token",
      remember: true,
    });
    expect(screen.getByText("openInNewTab")).toBeTruthy();
    expect(checkbox()).toBeNull();
  });

  it("switches provider from the options dialog and resets the form", async () => {
    dialogs.open.mockReturnValue({ closed: of({ type: T.Email }) });
    renderPage();
    fireEvent.change(await codeInput(), { target: { value: "123" } });

    fireEvent.click(screen.getByText("selectAnotherMethod"));

    expect(await screen.findByText("resendCode")).toBeTruthy();
    expect(dialogs.open).toHaveBeenCalledWith(TwoFactorOptionsDialog);
    expect((await codeInput()).value).toBe("");
    expect(cache.cacheData).toHaveBeenLastCalledWith(
      expect.objectContaining({ token: "", remember: false, selectedProviderType: T.Email }),
    );
  });

  it("keeps the provider when the options dialog is cancelled", async () => {
    dialogs.open.mockReturnValue({ closed: of(undefined) });
    renderPage();
    await codeInput();
    fireEvent.click(screen.getByText("selectAnotherMethod"));
    await act(async () => {});

    expect(screen.queryByText("resendCode")).toBeNull();
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledTimes(1);
  });

  it("opens the web vault recovery page", async () => {
    renderPage();
    await codeInput();
    fireEvent.click(screen.getByText("useYourRecoveryCode"));

    await waitFor(() =>
      expect(platform.launchUri).toHaveBeenCalledWith("https://vault.example/#/recover-2fa"),
    );
  });

  it("navigates to the authentication timeout page on each session timeout", async () => {
    renderPage();
    await codeInput();
    act(() => sessionTimeout$.next());

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["authentication-timeout"]));
  });

  it("removes the popup width extension on teardown", async () => {
    componentService.removePopupWidthExtension = jest.fn();
    const view = renderPage();
    await codeInput();
    view.unmount();

    expect(componentService.removePopupWidthExtension).toHaveBeenCalled();
  });
});

describe("TwoFactorOptionsDialog", () => {
  it("lists supported providers by sort order and closes with the chosen type", async () => {
    twoFactor.getSupportedProviders.mockResolvedValue([
      { type: T.Email, name: "Email", description: "email-desc", sort: 2 },
      { type: T.Authenticator, name: "Authenticator", description: "auth-desc", sort: 1 },
    ]);
    const close = jest.fn().mockResolvedValue({ closed: true });
    const ref = { close, disableClose: false, isDrawer: false, ariaModal: true };
    render(
      <ServicesProvider
        locator={locatorFor(
          new Map<unknown, unknown>([
            [I18nService, { t }],
            [TwoFactorService, twoFactor],
          ]),
        )}
      >
        <DialogScope dialogRef={ref as never}>
          <TwoFactorOptionsDialog />
        </DialogScope>
      </ServicesProvider>,
    );

    await screen.findByText("Email");
    const items = Array.from(document.querySelectorAll("button[bit-item-content]"));
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Authenticator"),
      expect.stringContaining("Email"),
    ]);
    expect(twoFactor.getSupportedProviders).toHaveBeenCalledWith(window);
    expect(screen.getByText("selectTwoStepLoginMethod")).toBeTruthy();

    fireEvent.click(screen.getByText("Email"));
    expect(close).toHaveBeenCalledWith({ type: T.Email });

    fireEvent.click(screen.getByText("cancel"));
    expect(close).toHaveBeenLastCalledWith();
  });
});
