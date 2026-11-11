import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogScope } from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { KeyRotationTrustInfoDialog } from "./key-rotation-trust-info.react";

function setup(close = jest.fn().mockResolvedValue({ closed: true })) {
  const log = { error: jest.fn() };
  const services = new Map<unknown, unknown>([
    [
      I18nService,
      { t: (key: string, value?: string | number) => (value == null ? key : `${key}:${value}`) },
    ],
    [LogService, log],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  const ref = { close, isDrawer: false, ariaModal: true, disableClose: false };
  render(
    <ServicesProvider locator={locator}>
      <DialogScope
        dialogRef={ref as never}
        data={{ orgName: "Acme", numberOfEmergencyAccessUsers: 2 }}
      >
        <KeyRotationTrustInfoDialog />
      </DialogScope>
    </ServicesProvider>,
  );
  return { close, log };
}

describe("KeyRotationTrustInfoDialog", () => {
  it("shows both trust warnings and continues with true", async () => {
    const { close } = setup();
    expect(screen.getByText("userkeyRotationDisclaimerAccountRecoveryOrgsText:Acme")).toBeTruthy();
    expect(screen.getByText("userkeyRotationDisclaimerEmergencyAccessText:2")).toBeTruthy();
    fireEvent.click(screen.getByText("continue").closest("button")!);
    await waitFor(() => expect(close).toHaveBeenCalledWith(true));
  });

  it("logs a close failure", async () => {
    const error = new Error("close failed");
    const { log } = setup(jest.fn().mockRejectedValue(error));
    fireEvent.click(screen.getByText("continue").closest("button")!);
    await waitFor(() => expect(log.error).toHaveBeenCalledWith(error));
  });
});
