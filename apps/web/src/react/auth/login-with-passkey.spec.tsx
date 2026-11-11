import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReactElement, StrictMode } from "react";
import { of } from "rxjs";

import { LoginViaWebAuthnComponentService } from "@bitwarden/angular/auth/login-via-webauthn/login-via-webauthn-component.service";
import { SecurityKeyIcon, SecurityKeyWarningIcon } from "@bitwarden/assets/svg";
import { LoginSuccessHandlerService } from "@bitwarden/auth/common";
import { WebAuthnLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/webauthn/webauthn-login.service.abstraction";
import { AuthResult } from "@bitwarden/common/auth/models/domain/auth-result";
import { ClientType } from "@bitwarden/common/enums";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { UserId } from "@bitwarden/common/types/guid";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { KeyService } from "@bitwarden/key-management";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { LoginWithPasskeyPage } from "./login-with-passkey";

const navigate = jest.fn().mockResolvedValue(true);
const layout = { setAnonLayoutWrapperData: jest.fn() };
const validation = { showError: jest.fn() };
const log = { error: jest.fn() };
const loginSuccess = { run: jest.fn().mockResolvedValue(undefined) };
const messaging = { send: jest.fn() };
const platform = { getClientType: jest.fn(() => ClientType.Web) };
const componentConfig = { showTroubleLoggingInText: true, leftAlignDescription: false };
const webAuthn = {
  getCredentialAssertionOptions: jest.fn().mockResolvedValue({ options: true }),
  assertCredential: jest.fn().mockResolvedValue({ assertion: true }),
  logIn: jest.fn(),
};
const keys = { userKey$: jest.fn(() => of(null)) };

function result(twoFactor = false): AuthResult {
  return Object.assign(new AuthResult(), {
    userId: "user-id" as UserId,
    twoFactorProviders: twoFactor ? { 0: {} } : null,
  });
}

function renderWithServices(
  page: ReactElement = <LoginWithPasskeyPage />,
  query: Record<string, string> = {},
) {
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key }],
    [LoginViaWebAuthnComponentService, componentConfig],
    [KeyService, keys],
    [AnonLayoutWrapperDataService, layout],
    [LogService, log],
    [LoginSuccessHandlerService, loginSuccess],
    [MessagingService, messaging],
    [PlatformUtilsService, platform],
    [ValidationService, validation],
    [WebAuthnLoginServiceAbstraction, webAuthn],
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

describe("unit 19 login-with-passkey route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    componentConfig.showTroubleLoggingInText = true;
    componentConfig.leftAlignDescription = false;
    platform.getClientType.mockReturnValue(ClientType.Web);
    webAuthn.getCredentialAssertionOptions.mockResolvedValue({ options: true });
    webAuthn.assertCredential.mockResolvedValue({ assertion: true });
    webAuthn.logIn.mockResolvedValue(result());
    keys.userKey$.mockReturnValue(of(null));
  });

  it("starts the assertion once and renders the configured loading and help content", async () => {
    componentConfig.leftAlignDescription = true;
    renderWithServices();

    expect(screen.getByText("readingPasskeyLoading").className).toContain("tw-self-start");
    expect(screen.getByText("troubleLoggingIn")).toBeTruthy();
    expect(screen.getByText("useDifferentLoginMethod").closest("a")).toBeTruthy();
    await waitFor(() => expect(webAuthn.logIn).toHaveBeenCalledWith({ assertion: true }));
    expect(webAuthn.getCredentialAssertionOptions).toHaveBeenCalledTimes(1);
    expect(webAuthn.assertCredential).toHaveBeenCalledWith({ options: true });
  });

  it("shows assertion errors, switches the layout icon, and retries from the start", async () => {
    const assertionError = new Error("assertion cancelled");
    webAuthn.getCredentialAssertionOptions.mockRejectedValueOnce(assertionError);
    renderWithServices();

    const retry = (await screen.findByText("tryAgain")).closest("button");
    expect(retry).not.toBeNull();
    expect(validation.showError).toHaveBeenCalledWith(assertionError);
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageIcon: SecurityKeyWarningIcon,
    });

    fireEvent.click(retry!);
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({ pageIcon: SecurityKeyIcon });
    expect(screen.getByText("readingPasskeyLoading")).toBeTruthy();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/vault"]));
    expect(webAuthn.getCredentialAssertionOptions).toHaveBeenCalledTimes(2);
  });

  it("rejects passkeys that require two-factor authentication", async () => {
    webAuthn.logIn.mockResolvedValue(result(true));
    renderWithServices();

    await screen.findByText("tryAgain");
    expect(validation.showError).toHaveBeenCalledWith(
      "twoFactorForPasskeysNotSupportedOnClientUpdateToLogIn",
    );
    expect(keys.userKey$).not.toHaveBeenCalled();
    expect(log.error).not.toHaveBeenCalled();
  });

  it("runs the success handler only when the passkey decrypted a user key", async () => {
    keys.userKey$.mockReturnValue(of({ encrypted: false }));
    renderWithServices();

    await waitFor(() => expect(loginSuccess.run).toHaveBeenCalledWith("user-id", null));
    expect(navigate).toHaveBeenCalledWith(["/vault"]);
  });

  it("skips the success handler without a user key and uses the client success route", async () => {
    platform.getClientType.mockReturnValue(ClientType.Browser);
    renderWithServices();

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/tabs/vault"]));
    expect(loginSuccess.run).not.toHaveBeenCalled();
  });

  it("reports identity errors with passkey copy and logs every login failure", async () => {
    const identityError = new ErrorResponse({ Message: "invalid" }, 400);
    webAuthn.logIn.mockRejectedValue(identityError);
    renderWithServices();

    await screen.findByText("tryAgain");
    expect(validation.showError).toHaveBeenCalledWith("invalidPasskeyPleaseTryAgain");
    expect(log.error).toHaveBeenCalledWith(identityError);
  });

  it("logs non-identity login errors without replacing them with validation copy", async () => {
    const unexpected = new Error("network failed");
    webAuthn.logIn.mockRejectedValue(unexpected);
    renderWithServices();

    await screen.findByText("tryAgain");
    expect(validation.showError).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalledWith(unexpected);
  });

  it("reopens and closes a browser popout when requested instead of navigating", async () => {
    platform.getClientType.mockReturnValue(ClientType.Browser);
    const close = jest.spyOn(window, "close").mockImplementation(() => undefined);
    renderWithServices(<LoginWithPasskeyPage />, { autoClosePopout: "true" });

    await waitFor(() => expect(messaging.send).toHaveBeenCalledWith("openPopup"));
    expect(close).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    close.mockRestore();
  });

  it("honors client presentation flags and routes the alternate-login link", async () => {
    componentConfig.showTroubleLoggingInText = false;
    renderWithServices();

    expect(screen.queryByText("troubleLoggingIn")).toBeNull();
    fireEvent.click(screen.getByText("useDifferentLoginMethod"));
    expect(navigate).toHaveBeenCalledWith(["/login"]);
  });
});
