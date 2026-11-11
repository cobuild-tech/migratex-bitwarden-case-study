import { act, fireEvent, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CardView } from "@bitwarden/common/vault/models/view/card.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import { SecureNoteView } from "@bitwarden/common/vault/models/view/secure-note.view";

import { CopyCipherFieldService } from "../services/copy-cipher-field.service";

import {
  copyableValueCount,
  copyMenuItems,
  singleCopyableItem,
  VaultItemCopyActions,
} from "./item-copy-actions";
import { buttonNamed, buttonsNamed, renderWithServices } from "./spec-kit";

function loginCipher(username?: string, password?: string, totp?: string, viewPassword = true) {
  const cipher = new CipherView();
  cipher.id = "c1";
  cipher.type = CipherType.Login;
  cipher.login = new LoginView();
  cipher.login.username = username as string;
  cipher.login.password = password as string;
  cipher.login.totp = totp as string;
  cipher.viewPassword = viewPassword;
  return cipher;
}

function cardCipher(number?: string, code?: string) {
  const cipher = new CipherView();
  cipher.type = CipherType.Card;
  cipher.card = new CardView();
  cipher.card.number = number as string;
  cipher.card.code = code as string;
  return cipher;
}

function render(cipher: CipherView, showQuickCopyActions = false) {
  const copyService = mock<CopyCipherFieldService>();
  copyService.totpAllowed.mockResolvedValue(true);
  copyService.copy.mockResolvedValue(true);
  const view = renderWithServices(
    <VaultItemCopyActions cipher={cipher} showQuickCopyActions={showQuickCopyActions} />,
    [
      [CopyCipherFieldService, copyService],
      [AccountService, mock<AccountService>()],
      [CipherService, mock<CipherService>()],
    ],
  );
  return { ...view, copyService };
}

describe("item copy rules", () => {
  it("finds the single copyable login field", () => {
    expect(singleCopyableItem(loginCipher("user"), copyMenuItems(loginCipher("user")))).toEqual({
      key: "copyUsername",
      field: "username",
    });
    expect(singleCopyableItem(loginCipher("u", "p"), copyMenuItems(loginCipher("u", "p")))).toBe(
      null,
    );
  });

  it("drops the password entry when the user cannot view passwords", () => {
    const cipher = loginCipher("u", "p", undefined, false);
    expect(copyMenuItems(cipher).map((i) => i.field)).toEqual(["username", "totp"]);
    expect(copyableValueCount(cipher)).toBe(1);
  });

  it("counts card values and lists the card menu in display order", () => {
    expect(copyableValueCount(cardCipher("4111", "123"))).toBe(2);
    expect(copyMenuItems(cardCipher()).map((i) => i.field)).toEqual(["cardNumber", "securityCode"]);
  });
});

describe("VaultItemCopyActions", () => {
  it("copies the only login value with a single labelled button", async () => {
    const { copyService } = render(loginCipher("user"));
    const button = buttonNamed("copyUsername");
    await waitFor(() => expect(button.disabled).toBe(false));
    await act(async () => fireEvent.click(button));
    expect(copyService.copy).toHaveBeenCalledWith("user", "username", expect.anything());
  });

  it("opens a copy menu when several values exist and hides empty entries", async () => {
    const { findByText } = render(loginCipher("user", "pass"));
    fireEvent.click(buttonNamed("copy"));
    const password = await findByText("copyPassword");
    await waitFor(() =>
      expect(password.closest("[bitmenuitem]")!.className).not.toContain("tw-hidden"),
    );
    const totp = await findByText("copyVerificationCode");
    await waitFor(() => expect(totp.closest("[bitmenuitem]")!.className).toContain("tw-hidden"));
  });

  it("disables the menu button when nothing can be copied", () => {
    render(loginCipher());
    const button = buttonNamed("noDetailsToCopy");
    expect(button.disabled || button.getAttribute("aria-disabled") === "true").toBe(true);
  });

  it("shows one quick copy button per field, labelled by availability", () => {
    render(loginCipher("user"), true);
    expect(buttonsNamed("copyUsername")).toHaveLength(1);
    expect(buttonsNamed("noPassword")).toHaveLength(1);
    expect(buttonsNamed("noVerificationCode")).toHaveLength(1);
  });

  it("hides the quick copy password button without view-password access", () => {
    render(loginCipher("user", "pass", undefined, false), true);
    expect(buttonsNamed("copyPassword")).toHaveLength(0);
    expect(buttonsNamed("noPassword")).toHaveLength(0);
  });

  it("copies a secure note through a single button", () => {
    const cipher = new CipherView();
    cipher.type = CipherType.SecureNote;
    cipher.secureNote = new SecureNoteView();
    cipher.notes = "note";
    render(cipher);
    expect(buttonNamed("copyNote")).toBeTruthy();
  });
});
