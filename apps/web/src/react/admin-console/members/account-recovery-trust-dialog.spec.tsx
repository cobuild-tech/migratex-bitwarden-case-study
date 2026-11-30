import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { DialogScope } from "@bitwarden/react-components";

import { renderWithServices } from "../../billing/billing-test-utils";

import { AccountRecoveryTrustDialog } from "./account-recovery-trust-dialog";

const data = { name: "Acme", orgId: "org-1", publicKey: new Uint8Array([1, 2, 3]) };

function renderDialog(getFingerprint = jest.fn().mockResolvedValue(["alpha", "beta"])) {
  const ref = { close: jest.fn().mockResolvedValue({ closed: true }) };
  const logService = { error: jest.fn() };
  renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref as never, data },
      createElement(AccountRecoveryTrustDialog),
    ),
    [
      [LegacyCompatKeyService, { getFingerprint }],
      [LogService, logService],
    ],
  );
  return { ref, getFingerprint, logService };
}

describe("AccountRecoveryTrustDialog", () => {
  it("shows the organization name and its fingerprint phrase", async () => {
    const { getFingerprint } = renderDialog();

    expect(screen.getByText("Acme")).toBeTruthy();
    expect(await screen.findByText("alpha-beta")).toBeTruthy();
    expect(getFingerprint).toHaveBeenCalledWith("org-1", data.publicKey);
  });

  it("closes with true on trust", async () => {
    const { ref } = renderDialog();
    await screen.findByText("alpha-beta");

    await act(async () => {
      fireEvent.click(screen.getByText("trust"));
    });

    await waitFor(() => expect(ref.close).toHaveBeenCalledWith(true));
  });

  it("closes without a result on do not trust", async () => {
    const { ref } = renderDialog();
    await screen.findByText("alpha-beta");

    fireEvent.click(screen.getByText("doNotTrust"));

    expect(ref.close).toHaveBeenCalledWith();
  });

  it("logs a fingerprint failure and still lets the user trust", async () => {
    const error = new Error("boom");
    const { ref, logService } = renderDialog(jest.fn().mockRejectedValue(error));

    await waitFor(() => expect(logService.error).toHaveBeenCalledWith(error));
    await act(async () => {
      fireEvent.click(screen.getByText("trust"));
    });

    await waitFor(() => expect(ref.close).toHaveBeenCalledWith(true));
  });
});
