import { act, screen } from "@testing-library/react";
import { of } from "rxjs";

import { TotpService } from "@bitwarden/common/vault/abstractions/totp.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import { renderWithServices } from "./spec-kit";
import { formatTotpCode, toTotpInfo, TotpCountdown } from "./totp-countdown";

describe("TotpCountdown (React port of BitTotpCountdownComponent)", () => {
  const mockCipher1 = { id: "cipher-id", login: { totp: "totp-secret" } } as CipherView;
  const mockCipher2 = { id: "cipher-id-2", login: { totp: "totp-secret-2" } } as CipherView;
  const response1 = { code: "123456", period: 30 };
  const response2 = { code: "987654", period: 10 };

  const totpService = {
    getCode$: jest.fn((totp: string) => of(totp === "totp-secret" ? response1 : response2)),
  };

  beforeEach(() => totpService.getCode$.mockClear());

  async function setup(cipher: CipherView, onSendCopyCode = jest.fn()) {
    const utils = renderWithServices(
      <TotpCountdown cipher={cipher} onSendCopyCode={onSendCopyCode} />,
      [[TotpService, totpService]],
    );
    await act(async () => {});
    return { ...utils, onSendCopyCode };
  }

  it("initializes the TOTP info from the service", async () => {
    const { onSendCopyCode } = await setup(mockCipher1);
    expect(totpService.getCode$).toHaveBeenCalledWith("totp-secret");
    expect(onSendCopyCode).toHaveBeenCalledWith({
      totpCode: "123456",
      totpCodeFormatted: "123 456",
    });
  });

  it("emits sendCopyCode when a TOTP code is available", async () => {
    const { onSendCopyCode } = await setup(mockCipher1);
    expect(onSendCopyCode).toHaveBeenCalledTimes(1);
  });

  it("updates when the cipher changes", async () => {
    const { rerender, onSendCopyCode } = await setup(mockCipher1);
    rerender(<TotpCountdown cipher={mockCipher2} onSendCopyCode={onSendCopyCode} />);
    await act(async () => {});
    expect(onSendCopyCode).toHaveBeenLastCalledWith({
      totpCode: "987654",
      totpCodeFormatted: "987 654",
    });
  });

  it("renders nothing without a TOTP secret", async () => {
    const { container } = await setup({ id: "x", login: {} } as CipherView);
    expect(container.textContent).toBe("");
  });

  it("maps seconds, dash offset and the low state like the Angular component", () => {
    // 25s into a 30s period: 5s left, low.
    const info = toTotpInfo(response1, 25_000);
    expect(info).toMatchObject({ totpSec: 5, totpLow: true, totpDash: 50 });
    expect(toTotpInfo(response1, 3_000)).toMatchObject({ totpSec: 27, totpLow: false });
    expect(formatTotpCode("1234")).toBe("1234");
    expect(formatTotpCode("12345678")).toBe("1234 5678");
  });

  it("shows the remaining seconds", async () => {
    await setup(mockCipher1);
    expect(screen.getByText(/^\d+$/)).toBeTruthy();
  });
});
