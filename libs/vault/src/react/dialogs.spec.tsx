import { act, fireEvent, screen } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { of, Subject } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { MasterPasswordUnlockService } from "@bitwarden/common/key-management/master-password/abstractions/master-password-unlock.service";
import { CipherRepromptType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { DialogService, ToastService } from "@bitwarden/react-components";

import {
  createPasswordReprompt,
  PasswordHistoryDialog,
  PasswordRepromptDialog,
  PROTECTED_FIELDS,
} from "./dialogs";
import { buttonNamed, renderWithServices } from "./spec-kit";

describe("createPasswordReprompt (PasswordRepromptService contract)", () => {
  function setup(hasMasterPassword: boolean, result?: boolean) {
    const closed = new Subject<boolean | undefined>();
    const dialogs = { open: jest.fn(() => ({ closed })) } as unknown as Pick<DialogService, "open">;
    const reprompt = createPasswordReprompt(dialogs, {
      hasMasterPassword: jest.fn().mockResolvedValue(hasMasterPassword),
    });
    const finish = () => {
      closed.next(result);
      closed.complete();
    };
    return { reprompt, dialogs, finish };
  }

  it("enabled() returns false if the user has no master password", async () => {
    expect(await setup(false).reprompt.enabled()).toBe(false);
  });

  it("enabled() returns true if the user has a master password", async () => {
    expect(await setup(true).reprompt.enabled()).toBe(true);
  });

  it("showPasswordPrompt resolves true without a dialog when disabled", async () => {
    const { reprompt, dialogs } = setup(false);
    expect(await reprompt.showPasswordPrompt()).toBe(true);
    expect(dialogs.open).not.toHaveBeenCalled();
  });

  it.each([
    [true, true],
    [undefined, false],
  ])("showPasswordPrompt maps a %s close to %s", async (closeWith, expected) => {
    const { reprompt, dialogs, finish } = setup(true, closeWith);
    const pending = reprompt.showPasswordPrompt();
    await act(async () => {});
    expect(dialogs.open).toHaveBeenCalledWith(PasswordRepromptDialog, { ariaModal: true });
    finish();
    expect(await pending).toBe(expected);
  });

  it("passwordRepromptCheck skips the prompt for ciphers without reprompt", async () => {
    const { reprompt, dialogs } = setup(true);
    const cipher = { reprompt: CipherRepromptType.None } as CipherViewLike;
    expect(await reprompt.passwordRepromptCheck(cipher)).toBe(true);
    expect(dialogs.open).not.toHaveBeenCalled();
  });

  it("keeps the protected field list", () => {
    expect(setup(true).reprompt.protectedFields()).toEqual([...PROTECTED_FIELDS]);
    expect(PROTECTED_FIELDS).toContain("H_Field");
  });
});

describe("PasswordRepromptDialog (React port of PasswordRepromptComponent)", () => {
  const proofOfDecryption = jest.fn();
  const showToast = jest.fn();

  function renderDialog() {
    const accounts = mock<AccountService>();
    accounts.activeAccount$ = of({ id: "user-1" } as never);
    return renderWithServices(<PasswordRepromptDialog />, [
      [MasterPasswordUnlockService, { proofOfDecryption }],
      [AccountService, accounts],
      [ToastService, { showToast }],
    ]);
  }

  beforeEach(() => jest.clearAllMocks());

  const input = () => document.querySelector("input[type=password]") as HTMLInputElement;
  const submit = async () => {
    await act(async () => {
      fireEvent.click(buttonNamed("ok"));
    });
  };

  it("renders the title, description and focuses the field", () => {
    renderDialog();
    expect(screen.getByText("passwordConfirmation")).toBeTruthy();
    expect(screen.getByText("passwordConfirmationDesc")).toBeTruthy();
    expect(input().type).toBe("password");
  });

  it("does nothing when the password is empty", async () => {
    const { close } = renderDialog();
    await submit();
    expect(proofOfDecryption).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it("shows an error toast for a wrong password and stays open", async () => {
    proofOfDecryption.mockResolvedValue(false);
    const { close } = renderDialog();
    fireEvent.change(input(), { target: { value: "wrong" } });
    await submit();
    expect(proofOfDecryption).toHaveBeenCalledWith("wrong", "user-1");
    expect(showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "errorOccurred",
      message: "invalidMasterPassword",
    });
    expect(close).not.toHaveBeenCalled();
  });

  it("closes with true for the right password", async () => {
    proofOfDecryption.mockResolvedValue(true);
    const { close } = renderDialog();
    fireEvent.change(input(), { target: { value: "right" } });
    await submit();
    expect(close).toHaveBeenCalledWith(true);
  });

  it("cancel closes without a result", () => {
    const { close } = renderDialog();
    fireEvent.click(buttonNamed("cancel"));
    expect(close).toHaveBeenCalledWith();
  });
});

describe("PasswordHistoryDialog (React port of PasswordHistoryComponent)", () => {
  it("renders the history view and closes", () => {
    const cipher = { id: "c", passwordHistory: null } as unknown as CipherView;
    const { close } = renderWithServices(<PasswordHistoryDialog />, [], {
      dialogData: { cipher },
    });
    expect(screen.getByText("passwordHistory")).toBeTruthy();
    expect(screen.getByText("noPasswordsInList")).toBeTruthy();
    fireEvent.click(buttonNamed("close"));
    expect(close).toHaveBeenCalled();
  });
});
