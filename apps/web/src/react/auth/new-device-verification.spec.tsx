import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { of, Subject } from "rxjs";

import { NewDeviceVerificationComponentService } from "@bitwarden/auth/angular";
import {
  LoginStrategyServiceAbstraction,
  LoginStrategySessionTimeoutService,
  LoginSuccessHandlerService,
} from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthResult } from "@bitwarden/common/auth/models/domain/auth-result";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { MasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { UserId } from "@bitwarden/common/types/guid";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { NewDeviceVerificationPage } from "./new-device-verification";

const navigate = jest.fn().mockResolvedValue(true);
const log = { error: jest.fn() };
const i18n = { t: (key: string) => key };
const api = { send: jest.fn() };
const loginSuccess = { run: jest.fn() };
const componentService = { showBackButton: jest.fn(() => true) };
const loginStrategy = {
  getEmail: jest.fn(),
  getMasterPasswordHash: jest.fn(),
  logInNewDeviceVerification: jest.fn(),
};
const accounts = { activeAccount$: of({ id: "user-id" as UserId }) };
const masterPassword = { forceSetPasswordReason$: jest.fn() };
let timeout$: Subject<void>;

function result(twoFactor = false): AuthResult {
  return Object.assign(new AuthResult(), {
    userId: "user-id" as UserId,
    masterPassword: "master",
    twoFactorProviders: twoFactor ? { 0: {} } : null,
  });
}

function renderPage() {
  const services = new Map<unknown, unknown>([
    [I18nService, i18n],
    [LogService, log],
    [ApiService, api],
    [LoginStrategyServiceAbstraction, loginStrategy],
    [LoginSuccessHandlerService, loginSuccess],
    [AccountService, accounts],
    [MasterPasswordServiceAbstraction, masterPassword],
    [NewDeviceVerificationComponentService, componentService],
    [LoginStrategySessionTimeoutService, { loginSessionTimeout$: timeout$ }],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  return render(
    <StrictMode>
      <ServicesProvider locator={locator}>
        <NavigationProvider navigation={{ navigate, params$: of({}), queryParams$: of({}) }}>
          <NewDeviceVerificationPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

const codeInput = () => screen.getByLabelText(/verificationCode/) as HTMLInputElement;
const continueButton = () => screen.getByText("continueLoggingIn").closest("button")!;
const resendButton = () => screen.getByText("resendCode").closest("button")!;

function typeCode(value: string) {
  fireEvent.change(codeInput(), { target: { value } });
}

function paste(text: string) {
  return fireEvent.paste(codeInput(), { clipboardData: { getData: () => text } });
}

describe("unit 19 new-device-verification route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    timeout$ = new Subject<void>();
    componentService.showBackButton.mockReturnValue(true);
    loginStrategy.getEmail.mockResolvedValue("user@example.com");
    loginStrategy.getMasterPasswordHash.mockResolvedValue("hash");
    loginStrategy.logInNewDeviceVerification.mockResolvedValue(result());
    masterPassword.forceSetPasswordReason$.mockReturnValue(of(ForceSetPasswordReason.None));
    loginSuccess.run.mockResolvedValue(undefined);
    api.send.mockResolvedValue(undefined);
  });

  it("renders the verbatim code field, resend link, disabled continue and back button", () => {
    renderPage();

    const input = codeInput();
    expect(input.id).toBe("verificationCode");
    expect(input.name).toBe("verificationCode");
    expect(input.getAttribute("autocomplete")).toBe("off");
    expect(input.getAttribute("inputmode")).toBe("verbatim");
    expect(resendButton().getAttribute("type")).toBe("button");
    expect(resendButton().className).toContain("tw-text-sm");
    expect(continueButton().getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("or")).toBeTruthy();
    expect(screen.getByText("back").closest("button")).toBeTruthy();
    expect(componentService.showBackButton).toHaveBeenCalled();
  });

  it("hides the back button when the client service says so", () => {
    componentService.showBackButton.mockReturnValue(false);
    renderPage();

    expect(screen.queryByText("back")).toBeNull();
    expect(screen.queryByText("or")).toBeNull();
  });

  it("goes back in history from the back button", () => {
    const back = jest.spyOn(history, "back").mockImplementation(() => undefined);
    renderPage();

    fireEvent.click(screen.getByText("back").closest("button")!);
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });

  it("logs in, runs the success handler and navigates to the vault", async () => {
    renderPage();

    typeCode("123456");
    expect(continueButton().getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(continueButton());

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/vault"]));
    expect(loginStrategy.logInNewDeviceVerification).toHaveBeenCalledWith("123456");
    expect(loginSuccess.run).toHaveBeenCalledWith("user-id", "master");
    expect(masterPassword.forceSetPasswordReason$).toHaveBeenCalledWith("user-id");
  });

  it.each([
    ForceSetPasswordReason.WeakMasterPassword,
    ForceSetPasswordReason.AdminForcePasswordReset,
  ])("navigates to change-password for force-set reason %s", async (reason) => {
    masterPassword.forceSetPasswordReason$.mockReturnValue(of(reason));
    renderPage();

    typeCode("123456");
    fireEvent.click(continueButton());

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/change-password"]));
    expect(navigate).not.toHaveBeenCalledWith(["/vault"]);
  });

  it("navigates to 2fa without running the success handler when two-factor is required", async () => {
    loginStrategy.logInNewDeviceVerification.mockResolvedValue(result(true));
    renderPage();

    typeCode("123456");
    fireEvent.click(continueButton());

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/2fa"]));
    expect(loginSuccess.run).not.toHaveBeenCalled();
  });

  it("shows invalidVerificationCode for an invalid OTP and blocks resubmission until edited", async () => {
    const error = { response: { error_description: "Invalid New Device OTP" } };
    loginStrategy.logInNewDeviceVerification.mockRejectedValue(error);
    renderPage();

    typeCode("000000");
    fireEvent.click(continueButton());

    expect(await screen.findByText("invalidVerificationCode")).toBeTruthy();
    expect(log.error).toHaveBeenCalledWith(error);
    expect(continueButton().getAttribute("aria-disabled")).toBe("true");
    expect(codeInput().getAttribute("aria-invalid")).toBe("true");

    typeCode("000001");
    expect(screen.queryByText("invalidVerificationCode")).toBeNull();
    expect(continueButton().getAttribute("aria-disabled")).toBeNull();
  });

  it("shows the server error description, or errorOccurred when there is none", async () => {
    loginStrategy.logInNewDeviceVerification.mockRejectedValueOnce({
      response: { error_description: "Too many attempts" },
    });
    loginStrategy.logInNewDeviceVerification.mockRejectedValueOnce(new Error("network"));
    renderPage();

    typeCode("111111");
    fireEvent.click(continueButton());
    expect(await screen.findByText("Too many attempts")).toBeTruthy();

    typeCode("222222");
    fireEvent.click(continueButton());
    expect(await screen.findByText("errorOccurred")).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("submits a trimmed pasted code even while continue is disabled", async () => {
    renderPage();

    const event = paste("  654321 \n");
    expect(event).toBe(false); // default prevented
    expect(codeInput().value).toBe("654321");

    await waitFor(() =>
      expect(loginStrategy.logInNewDeviceVerification).toHaveBeenCalledWith("654321"),
    );
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/vault"]));
    expect(loginStrategy.logInNewDeviceVerification).toHaveBeenCalledTimes(1);
  });

  it("ignores a blank paste", () => {
    renderPage();

    const event = paste("   ");
    expect(event).toBe(true);
    expect(loginStrategy.logInNewDeviceVerification).not.toHaveBeenCalled();
  });

  it("resends the OTP and disables the link while the request runs", async () => {
    let finish: () => void = () => undefined;
    api.send.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    renderPage();

    fireEvent.click(resendButton());
    await waitFor(() =>
      expect(api.send).toHaveBeenCalledWith(
        "POST",
        "/accounts/resend-new-device-otp",
        { email: "user@example.com", masterPasswordHash: "hash" },
        false,
        false,
      ),
    );
    expect(resendButton().getAttribute("aria-disabled")).toBe("true");

    await act(async () => finish());
    await waitFor(() => expect(resendButton().getAttribute("aria-disabled")).toBeNull());
  });

  it("logs and re-enables resend when the email or password hash is missing", async () => {
    loginStrategy.getMasterPasswordHash.mockResolvedValue(null);
    renderPage();

    fireEvent.click(resendButton());

    await waitFor(() =>
      expect(log.error).toHaveBeenCalledWith(new Error("Missing email or master password hash")),
    );
    expect(api.send).not.toHaveBeenCalled();
    await waitFor(() => expect(resendButton().getAttribute("aria-disabled")).toBeNull());
  });

  it("navigates to authentication-timeout on session timeout and unsubscribes on teardown", () => {
    const view = renderPage();

    act(() => timeout$.next());
    expect(navigate).toHaveBeenCalledWith(["/authentication-timeout"]);

    view.unmount();
    navigate.mockClear();
    timeout$.next();
    expect(navigate).not.toHaveBeenCalled();
  });
});
