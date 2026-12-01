import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { OrganizationManagementPreferencesService } from "@bitwarden/common/admin-console/abstractions/organization-management-preferences/organization-management-preferences.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { DialogScope } from "@bitwarden/react-components";

import { renderWithServices } from "../../billing/billing-test-utils";

import { UserConfirmDialog } from "./user-confirm-dialog";

const data = { name: "Alice", userId: "user-1", publicKey: new Uint8Array([1, 2, 3]) };

function renderDialog(getFingerprint = jest.fn().mockResolvedValue(["alpha", "beta", "gamma"])) {
  const ref = { close: jest.fn().mockResolvedValue({ closed: true }) };
  const set = jest.fn().mockResolvedValue(undefined);
  const logService = { error: jest.fn() };
  renderWithServices(
    createElement(DialogScope, { dialogRef: ref as never, data }, createElement(UserConfirmDialog)),
    [
      [LegacyCompatKeyService, { getFingerprint }],
      [LogService, logService],
      [OrganizationManagementPreferencesService, { autoConfirmFingerPrints: { set } }],
    ],
  );
  return { ref, set, getFingerprint, logService };
}

describe("UserConfirmDialog", () => {
  it("shows the member name and fingerprint phrase", async () => {
    const { getFingerprint } = renderDialog();

    expect(screen.getByText("Alice")).toBeTruthy();
    expect(await screen.findByText("alpha-beta-gamma")).toBeTruthy();
    expect(getFingerprint).toHaveBeenCalledWith("user-1", data.publicKey);
  });

  it("confirms without saving the preference by default", async () => {
    const { ref, set } = renderDialog();
    await screen.findByText("alpha-beta-gamma");

    await act(async () => {
      fireEvent.click(screen.getByText("confirm"));
    });

    await waitFor(() => expect(ref.close).toHaveBeenCalledWith(true));
    expect(set).not.toHaveBeenCalled();
  });

  it("saves 'don't ask again' before confirming", async () => {
    const { ref, set } = renderDialog();
    await screen.findByText("alpha-beta-gamma");

    const checkbox = screen
      .getByText("dontAskFingerprintAgain")
      .closest("bit-form-control")!
      .querySelector("input[type=checkbox]")!;
    fireEvent.click(checkbox);
    await act(async () => {
      fireEvent.click(screen.getByText("confirm"));
    });

    await waitFor(() => expect(ref.close).toHaveBeenCalledWith(true));
    expect(set).toHaveBeenCalledWith(true);
  });

  it("logs a fingerprint failure and still allows confirming", async () => {
    const error = new Error("boom");
    const { ref, logService } = renderDialog(jest.fn().mockRejectedValue(error));

    await waitFor(() => expect(logService.error).toHaveBeenCalledWith(error));
    await act(async () => {
      fireEvent.click(screen.getByText("confirm"));
    });

    await waitFor(() => expect(ref.close).toHaveBeenCalledWith(true));
  });

  it("closes without a result on cancel", () => {
    const { ref } = renderDialog();

    fireEvent.click(screen.getByText("cancel"));

    expect(ref.close).toHaveBeenCalledWith();
  });
});
