import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { UserVerificationFormInput } from "./user-verification-form-input";

const t = (key: string) => key;

function setup(requestOtpOnMount: boolean) {
  const requestOTP = jest.fn().mockResolvedValue(undefined);
  const services = new Map<unknown, unknown>([
    [I18nService, { t }],
    [
      UserVerificationService,
      {
        getAvailableVerificationOptions: jest.fn().mockResolvedValue({
          client: { masterPassword: false, pin: false, biometrics: false },
          server: { masterPassword: false, otp: true },
        }),
        requestOTP,
      },
    ],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  render(
    <ServicesProvider locator={locator}>
      <UserVerificationFormInput
        onChange={jest.fn()}
        invalidSecret={false}
        onInvalidSecretChange={jest.fn()}
        requestOtpOnMount={requestOtpOnMount}
      />
    </ServicesProvider>,
  );
  return requestOTP;
}

describe("UserVerificationFormInput OTP request modes", () => {
  it("keeps the newer auto-request behavior by default", async () => {
    const requestOTP = setup(true);
    await waitFor(() => expect(requestOTP).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("enterVerificationCodeSentToEmail")).toBeTruthy();
  });

  it("reproduces the legacy explicit Send code flow for passkey dialogs", async () => {
    const requestOTP = setup(false);
    expect(await screen.findByText("sendVerificationCode")).toBeTruthy();
    expect(requestOTP).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("sendCode"));
    await waitFor(() => expect(requestOTP).toHaveBeenCalledTimes(1));
    expect(screen.getByText("codeSent")).toBeTruthy();
  });
});
