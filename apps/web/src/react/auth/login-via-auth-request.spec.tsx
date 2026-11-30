import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReactElement } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { LoginViaAuthRequestCacheService } from "@bitwarden/auth/angular";
import {
  AuthRequestApiServiceAbstraction,
  AuthRequestServiceAbstraction,
  LoginEmailServiceAbstraction,
  LoginStrategyServiceAbstraction,
  LoginSuccessHandlerService,
} from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AnonymousHubService } from "@bitwarden/common/auth/abstractions/anonymous-hub.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthRequestType } from "@bitwarden/common/auth/enums/auth-request-type";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { AdminAuthRequestStorable } from "@bitwarden/common/auth/models/domain/admin-auth-req-storable";
import { AuthResult } from "@bitwarden/common/auth/models/domain/auth-result";
import { AuthRequestResponse } from "@bitwarden/common/auth/models/response/auth-request.response";
import { ClientType } from "@bitwarden/common/enums";
import { DeviceTrustServiceAbstraction } from "@bitwarden/common/key-management/device-trust/abstractions/device-trust.service.abstraction";
import { AppIdService } from "@bitwarden/common/platform/abstractions/app-id.service";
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

import { AdminApprovalRequestedPage, LoginWithDevicePage } from "./login-via-auth-request";

const userId = "user-id" as UserId;
const privateKey = new Uint8Array([4, 5, 6]);
const publicKey = new Uint8Array([1, 2, 3]);
const navigate = jest.fn().mockResolvedValue(true);
const push$ = new Subject<string>();
const environment$ = new BehaviorSubject({ getWebVaultUrl: () => "https://vault.example" });

const account = { activeAccount$: of({ id: userId, email: "person@example.com" }) };
const hub = {
  createHubConnection: jest.fn().mockResolvedValue(undefined),
  stopHubConnection: jest.fn().mockResolvedValue(undefined),
};
const api = {
  postAuthRequest: jest.fn().mockResolvedValue({ id: "request-id" }),
  postAdminAuthRequest: jest.fn().mockResolvedValue({ id: "admin-id" }),
  getAuthRequest: jest.fn(),
  getAuthResponse: jest.fn(),
};
const authRequests = {
  authRequestPushNotification$: push$,
  getFingerprintPhrase: jest.fn().mockResolvedValue("alpha-beta-gamma"),
  getAdminAuthRequest: jest.fn().mockResolvedValue(null),
  setAdminAuthRequest: jest.fn().mockResolvedValue(undefined),
  clearAdminAuthRequest: jest.fn().mockResolvedValue(undefined),
  setUserKeyAfterDecryptingSharedUserKey: jest.fn().mockResolvedValue(undefined),
  decryptPubKeyEncryptedUserKey: jest.fn().mockResolvedValue({ key: "user-key" }),
};
const cache = {
  cacheLoginView: jest.fn(),
  clearCacheLoginView: jest.fn(),
  getCachedLoginViaAuthRequestView: jest.fn().mockReturnValue(null),
};
const crypto = {
  rsaGenerateKeyPair: jest.fn().mockResolvedValue([publicKey, privateKey]),
  rsaExtractPublicKey: jest.fn().mockResolvedValue(publicKey),
};
const deviceTrust = { trustDeviceIfRequired: jest.fn().mockResolvedValue(undefined) };
const log = { error: jest.fn(), info: jest.fn() };
const loginStrategy = { logIn: jest.fn() };
const loginSuccess = { run: jest.fn().mockResolvedValue(undefined) };
const passwordGeneration = { generatePassword: jest.fn().mockResolvedValue("access-code") };
const platform = { getClientType: jest.fn(() => ClientType.Web) };
const toast = { showToast: jest.fn() };
const validation = { showError: jest.fn() };

function authResult(twoFactor = false): AuthResult {
  return Object.assign(new AuthResult(), {
    userId,
    twoFactorProviders: twoFactor ? { 0: {} } : null,
  });
}

function response(overrides: Partial<AuthRequestResponse> = {}): AuthRequestResponse {
  return {
    id: "request-id",
    key: "encrypted-user-key",
    isAnswered: false,
    isExpired: false,
    requestApproved: false,
    ...overrides,
  } as AuthRequestResponse;
}

function renderPage(
  page: ReactElement,
  options: {
    status?: AuthenticationStatus;
    loginEmail?: string | null;
    activeAccount?: { id: UserId; email?: string } | null;
  } = {},
) {
  const services = new Map<unknown, unknown>();
  // Preserve an explicit null account while keeping the default concise.
  services.set(
    AccountService,
    options.activeAccount === undefined ? account : { activeAccount$: of(options.activeAccount) },
  );
  services.set(AnonymousHubService, hub);
  services.set(AppIdService, { getAppId: jest.fn().mockResolvedValue("app-id") });
  services.set(AuthRequestApiServiceAbstraction, api);
  services.set(AuthRequestServiceAbstraction, authRequests);
  services.set(AuthService, {
    activeAccountStatus$: of(options.status ?? AuthenticationStatus.LoggedOut),
  });
  services.set(CryptoFunctionService, crypto);
  services.set(DeviceTrustServiceAbstraction, deviceTrust);
  services.set(EnvironmentService, { environment$ });
  services.set(I18nService, { t: (key: string) => key });
  services.set(LogService, log);
  services.set(LoginEmailServiceAbstraction, {
    loginEmail$: of(options.loginEmail === undefined ? "person@example.com" : options.loginEmail),
  });
  services.set(LoginStrategyServiceAbstraction, loginStrategy);
  services.set(LoginSuccessHandlerService, loginSuccess);
  services.set(LoginViaAuthRequestCacheService, cache);
  services.set(PasswordGenerationServiceAbstraction, passwordGeneration);
  services.set(PlatformUtilsService, platform);
  services.set(ToastService, toast);
  services.set(ValidationService, validation);

  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  return render(
    <ServicesProvider locator={locator}>
      <NavigationProvider navigation={{ navigate, params$: of({}), queryParams$: of({}) }}>
        {page}
      </NavigationProvider>
    </ServicesProvider>,
  );
}

describe("unit 19 login with device and admin approval routes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    platform.getClientType.mockReturnValue(ClientType.Web);
    api.postAuthRequest.mockResolvedValue({ id: "request-id" });
    api.postAdminAuthRequest.mockResolvedValue({ id: "admin-id" });
    api.getAuthRequest.mockResolvedValue(response());
    api.getAuthResponse.mockResolvedValue(response());
    authRequests.getAdminAuthRequest.mockResolvedValue(null);
    authRequests.getFingerprintPhrase.mockResolvedValue("alpha-beta-gamma");
    cache.getCachedLoginViaAuthRequestView.mockReturnValue(null);
    loginStrategy.logIn.mockResolvedValue(authResult());
  });

  it("creates and displays a standard device request", async () => {
    renderPage(<LoginWithDevicePage />);

    expect(await screen.findByText("notificationSentDeviceComplete")).toBeTruthy();
    expect(screen.getByText("alpha-beta-gamma")).toBeTruthy();
    expect(api.postAuthRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "person@example.com",
        deviceIdentifier: "app-id",
        type: AuthRequestType.AuthenticateAndUnlock,
        accessCode: "access-code",
      }),
    );
    expect(cache.cacheLoginView).toHaveBeenCalledWith("request-id", privateKey, "access-code");
    expect(hub.createHubConnection).toHaveBeenCalledWith("request-id");
  });

  it("falls back to the active-account email and reports a completely missing email", async () => {
    renderPage(<LoginWithDevicePage />, { loginEmail: null });
    await screen.findByText("notificationSentDeviceComplete");
    expect(api.postAuthRequest).toHaveBeenCalledWith(
      expect.objectContaining({ email: "person@example.com" }),
    );

    jest.clearAllMocks();
    renderPage(<LoginWithDevicePage />, {
      loginEmail: null,
      activeAccount: { id: userId },
    });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/login"]));
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "error",
      message: "userEmailMissing",
    });
  });

  it("reveals resend after twelve seconds and replaces the pending request", async () => {
    jest.useFakeTimers();
    renderPage(<LoginWithDevicePage />);
    await act(async () => Promise.resolve());
    await act(async () => Promise.resolve());

    act(() => jest.advanceTimersByTime(12_000));
    fireEvent.click(screen.getByText("resendNotification"));
    await act(async () => Promise.resolve());
    expect(api.postAuthRequest).toHaveBeenCalledTimes(2);
  });

  it("uses an approval push to complete unauthenticated login", async () => {
    api.getAuthResponse.mockResolvedValue(response({ requestApproved: true, isAnswered: true }));
    renderPage(<LoginWithDevicePage />);
    await screen.findByText("notificationSentDeviceComplete");

    act(() => push$.next("request-id"));
    await waitFor(() => expect(loginStrategy.logIn).toHaveBeenCalled());
    expect(api.getAuthResponse).toHaveBeenCalledWith("request-id", "access-code");
    expect(authRequests.decryptPubKeyEncryptedUserKey).toHaveBeenCalledWith(
      "encrypted-user-key",
      privateKey,
    );
    expect(cache.clearCacheLoginView).toHaveBeenCalled();
    expect(loginSuccess.run).toHaveBeenCalledWith(userId, null);
    expect(navigate).toHaveBeenCalledWith(["vault"]);
  });

  it("restores a cached standard request and reconnects without creating another", async () => {
    cache.getCachedLoginViaAuthRequestView.mockReturnValue({
      id: "cached-id",
      privateKey: Utils.fromArrayToB64(privateKey),
      accessCode: "cached-code",
    });
    api.getAuthResponse.mockResolvedValue(response({ id: "cached-id" }));
    renderPage(<LoginWithDevicePage />);

    expect(await screen.findByText("alpha-beta-gamma")).toBeTruthy();
    expect(crypto.rsaExtractPublicKey).toHaveBeenCalledWith(privateKey);
    expect(api.getAuthResponse).toHaveBeenCalledWith("cached-id", "cached-code");
    expect(hub.createHubConnection).toHaveBeenCalledWith("cached-id");
    expect(api.postAuthRequest).not.toHaveBeenCalled();
  });

  it("replaces a denied standard request", async () => {
    api.getAuthResponse.mockResolvedValue(response({ requestApproved: false, isAnswered: true }));
    renderPage(<LoginWithDevicePage />);
    await screen.findByText("notificationSentDeviceComplete");

    act(() => push$.next("request-id"));
    await waitFor(() => expect(api.postAuthRequest).toHaveBeenCalledTimes(2));
    expect(cache.clearCacheLoginView).toHaveBeenCalled();
  });

  it("routes an approved standard request to two-factor when required", async () => {
    api.getAuthResponse.mockResolvedValue(response({ requestApproved: true, isAnswered: true }));
    loginStrategy.logIn.mockResolvedValue(authResult(true));
    renderPage(<LoginWithDevicePage />);
    await screen.findByText("notificationSentDeviceComplete");

    act(() => push$.next("request-id"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["2fa"]));
    expect(loginSuccess.run).not.toHaveBeenCalled();
  });

  it("completes the authenticated SSO trusted-device flow and links back to login initiated", async () => {
    api.getAuthRequest.mockResolvedValue(response({ requestApproved: true, isAnswered: true }));
    renderPage(<LoginWithDevicePage />, {
      status: AuthenticationStatus.Locked,
      loginEmail: null,
    });
    await screen.findByText("notificationSentDeviceComplete");
    expect(screen.getByText("viewAllLogInOptions").closest("a")?.getAttribute("href")).toBe(
      "#/login-initiated",
    );

    act(() => push$.next("request-id"));
    await waitFor(() =>
      expect(authRequests.setUserKeyAfterDecryptingSharedUserKey).toHaveBeenCalledWith(
        expect.objectContaining({ requestApproved: true }),
        privateKey,
        userId,
      ),
    );
    expect(deviceTrust.trustDeviceIfRequired).toHaveBeenCalledWith(userId);
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "loginApproved",
    });
  });

  it("creates a new admin approval request and displays the admin pending state", async () => {
    renderPage(<AdminApprovalRequestedPage />, { status: AuthenticationStatus.Locked });

    expect(await screen.findByText("youWillBeNotifiedOnceTheRequestIsApproved")).toBeTruthy();
    expect(api.postAdminAuthRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "person@example.com",
        type: AuthRequestType.AdminApproval,
      }),
    );
    expect(authRequests.setAdminAuthRequest).toHaveBeenCalledWith(
      expect.objectContaining({ id: "admin-id", privateKey }),
      userId,
    );
    expect(hub.createHubConnection).toHaveBeenCalledWith("admin-id");
  });

  it("shows the shared non-web device-management copy and hides login options in browser", async () => {
    platform.getClientType.mockReturnValue(ClientType.Desktop);
    const desktop = renderPage(<LoginWithDevicePage />);
    expect(await screen.findByText("notificationSentDeviceAnchor")).toBeTruthy();
    expect(
      screen.getByText("notificationSentDeviceAnchor").closest("a")?.getAttribute("href"),
    ).toBe("https://vault.example/#/settings/security/device-management");
    desktop.unmount();

    platform.getClientType.mockReturnValue(ClientType.Browser);
    renderPage(<LoginWithDevicePage />);
    await screen.findByText("notificationSentDeviceAnchor");
    expect(screen.queryByText("viewAllLogInOptions")).toBeNull();
  });

  it("immediately completes an already-approved admin request", async () => {
    authRequests.getAdminAuthRequest.mockResolvedValue(
      new AdminAuthRequestStorable({ id: "approved-id", privateKey }),
    );
    api.getAuthRequest.mockResolvedValue(
      response({ id: "approved-id", requestApproved: true, isAnswered: true }),
    );
    renderPage(<AdminApprovalRequestedPage />, { status: AuthenticationStatus.Locked });

    await waitFor(() => expect(deviceTrust.trustDeviceIfRequired).toHaveBeenCalledWith(userId));
    expect(authRequests.clearAdminAuthRequest).toHaveBeenCalledWith(userId);
    expect(loginSuccess.run).toHaveBeenCalledWith(userId, null);
    expect(navigate).toHaveBeenCalledWith(["vault"]);
  });

  it("resumes a pending admin request using its private key", async () => {
    authRequests.getAdminAuthRequest.mockResolvedValue(
      new AdminAuthRequestStorable({ id: "stored-admin-id", privateKey }),
    );
    api.getAuthRequest.mockResolvedValue(response({ id: "stored-admin-id" }));
    renderPage(<AdminApprovalRequestedPage />, { status: AuthenticationStatus.Locked });

    expect(await screen.findByText("alpha-beta-gamma")).toBeTruthy();
    expect(crypto.rsaExtractPublicKey).toHaveBeenCalledWith(privateKey);
    expect(hub.createHubConnection).toHaveBeenCalledWith("stored-admin-id");
    expect(api.postAdminAuthRequest).not.toHaveBeenCalled();
  });

  it("replaces a denied admin request and cleans up the hub and view cache on unmount", async () => {
    authRequests.getAdminAuthRequest.mockResolvedValue(
      new AdminAuthRequestStorable({ id: "denied-id", privateKey }),
    );
    api.getAuthRequest.mockResolvedValue(
      response({ id: "denied-id", isAnswered: true, requestApproved: false }),
    );
    const view = renderPage(<AdminApprovalRequestedPage />, {
      status: AuthenticationStatus.Locked,
    });

    await screen.findByText("youWillBeNotifiedOnceTheRequestIsApproved");
    expect(authRequests.clearAdminAuthRequest).toHaveBeenCalledWith(userId);
    expect(api.postAdminAuthRequest).toHaveBeenCalled();

    view.unmount();
    expect(hub.stopHubConnection).toHaveBeenCalled();
    expect(cache.clearCacheLoginView).toHaveBeenCalled();
  });
});
