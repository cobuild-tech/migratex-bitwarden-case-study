import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReactElement } from "react";
import { of } from "rxjs";

import {
  LoginStrategyServiceAbstraction,
  LoginSuccessHandlerService,
  PasswordLoginCredentials,
} from "@bitwarden/auth/common";
import { TwoFactorProviderType } from "@bitwarden/common/auth/enums/two-factor-provider-type";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { RecoverTwoFactorPage } from "./recover-two-factor";

const navigate = jest.fn().mockResolvedValue(true);
const loginStrategy = { logIn: jest.fn() };
const loginSuccess = { run: jest.fn().mockResolvedValue(undefined) };
const toast = { showToast: jest.fn() };
const log = { error: jest.fn() };
const validation = { showError: jest.fn() };

function renderPage(page: ReactElement = <RecoverTwoFactorPage />) {
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key }],
    [LoginStrategyServiceAbstraction, loginStrategy],
    [LoginSuccessHandlerService, loginSuccess],
    [ToastService, toast],
    [LogService, log],
    [ValidationService, validation],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(serviceToken: abstract new (...args: never[]) => T) =>
      services.get(serviceToken) as T,
    getOptional: <T,>(serviceToken: abstract new (...args: never[]) => T) =>
      (services.get(serviceToken) ?? null) as T | null,
  };
  return render(
    <ServicesProvider locator={locator}>
      <NavigationProvider navigation={{ navigate, params$: of({}), queryParams$: of({}) }}>
        {page}
      </NavigationProvider>
    </ServicesProvider>,
  );
}

function fillForm(
  values = {
    email: "  USER@Example.COM  ",
    password: "master password",
    code: " AB CD\nEF ",
  },
) {
  fireEvent.change(screen.getByLabelText(/emailAddress/), { target: { value: values.email } });
  fireEvent.change(screen.getByLabelText(/masterPass/), { target: { value: values.password } });
  fireEvent.change(screen.getByLabelText(/recoveryCodeTitle/), {
    target: { value: values.code },
  });
}

function errorResponse(message: string) {
  const error = new ErrorResponse("error", 400);
  error.message = message;
  return error;
}

describe("unit 18 package b recover two-step", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loginStrategy.logIn.mockResolvedValue({ userId: "user-id" });
  });

  it("normalizes the email and recovery code, completes login, and opens two-factor settings", async () => {
    renderPage();
    fillForm();
    fireEvent.submit(screen.getByText("submit").closest("form")!);

    await waitFor(() => expect(loginStrategy.logIn).toHaveBeenCalledTimes(1));
    const credentials = loginStrategy.logIn.mock.calls[0][0] as PasswordLoginCredentials;
    expect(credentials).toEqual(
      expect.objectContaining({
        email: "user@example.com",
        masterPassword: "master password",
        twoFactor: {
          provider: TwoFactorProviderType.RecoveryCode,
          token: "abcdef",
          remember: false,
        },
      }),
    );
    await waitFor(() =>
      expect(loginSuccess.run).toHaveBeenCalledWith("user-id", "master password"),
    );
    expect(toast.showToast).toHaveBeenNthCalledWith(1, {
      variant: "success",
      title: "",
      message: "youHaveBeenLoggedIn",
    });
    expect(toast.showToast).toHaveBeenNthCalledWith(2, {
      variant: "success",
      title: "",
      message: "twoStepRecoverDisabled",
    });
    expect(navigate).toHaveBeenCalledWith("/settings/security/two-factor");
  });

  it("requires all three fields before attempting login", async () => {
    renderPage();
    fireEvent.submit(screen.getByText("submit").closest("form")!);

    expect(await screen.findAllByText("inputRequired")).toHaveLength(3);
    expect(loginStrategy.logIn).not.toHaveBeenCalled();
  });

  it("shows an invalid recovery code inline and clears it on any form change", async () => {
    loginStrategy.logIn.mockRejectedValueOnce(errorResponse("Two-step token is invalid"));
    renderPage();
    fillForm();
    fireEvent.submit(screen.getByText("submit").closest("form")!);

    expect(await screen.findByText("invalidRecoveryCode")).not.toBeNull();
    expect(log.error).toHaveBeenCalledWith(
      "Error logging in automatically: ",
      "Two-step token is invalid",
    );

    fireEvent.change(screen.getByLabelText(/emailAddress/), {
      target: { value: "changed@example.com" },
    });
    await waitFor(() => expect(screen.queryByText("invalidRecoveryCode")).toBeNull());
  });

  it("recovers two-step for an SSO-required account, then redirects to login", async () => {
    loginStrategy.logIn.mockRejectedValueOnce(
      errorResponse("Two-factor recovery has been performed. SSO authentication is required."),
    );
    renderPage();
    expect(screen.getByText("cancel").closest("a")!.getAttribute("href")).toBe("#/login");
    fillForm();
    fireEvent.submit(screen.getByText("submit").closest("form")!);

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/login"));
    expect(toast.showToast).toHaveBeenNthCalledWith(1, {
      variant: "success",
      title: "",
      message: "twoStepRecoverDisabled",
    });
    expect(toast.showToast).toHaveBeenNthCalledWith(2, {
      variant: "error",
      title: "",
      message: "ssoLoginIsRequired",
    });
    expect(log.error).not.toHaveBeenCalled();
  });

  it("sends other identity errors to ValidationService", async () => {
    loginStrategy.logIn.mockRejectedValueOnce(errorResponse("Some other error"));
    renderPage();
    fillForm();
    fireEvent.submit(screen.getByText("submit").closest("form")!);

    await waitFor(() => expect(validation.showError).toHaveBeenCalledWith("Some other error"));
    expect(log.error).toHaveBeenCalledWith("Error logging in automatically: ", "Some other error");
    expect(screen.queryByText("invalidRecoveryCode")).toBeNull();
  });

  it("logs and validates non-identity failures", async () => {
    const error = new Error("Generic error");
    loginStrategy.logIn.mockRejectedValueOnce(error);
    renderPage();
    fillForm();
    fireEvent.submit(screen.getByText("submit").closest("form")!);

    await waitFor(() => expect(validation.showError).toHaveBeenCalledWith(error));
    expect(log.error).toHaveBeenCalledWith("Error logging in automatically: ", error);
  });
});
