import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import { CopyAction, CopyCipherFieldService } from "../services/copy-cipher-field.service";

import { renderWithServices } from "./spec-kit";
import { useCopyCipherField } from "./use-copy-cipher-field";

function CopyButton(props: { action: CopyAction; cipher: CipherView; disabled?: boolean }) {
  const { disabled, copy } = useCopyCipherField(props);
  return (
    <button type="button" disabled={disabled} data-testid="copy" onClick={() => void copy()}>
      copy
    </button>
  );
}

describe("useCopyCipherField (React port of CopyCipherFieldDirective)", () => {
  const copyFieldService = {
    copy: jest.fn().mockResolvedValue(null),
    totpAllowed: jest.fn().mockResolvedValue(true),
  };
  let cipher: CipherView;

  const accountService = mock<AccountService>();
  accountService.activeAccount$ = of({ id: "test-account-id" } as Account);

  beforeEach(() => {
    copyFieldService.copy.mockClear();
    copyFieldService.totpAllowed.mockClear();
    copyFieldService.totpAllowed.mockResolvedValue(true);
    cipher = new CipherView();
    cipher.type = CipherType.Login;
  });

  async function setup(action: CopyAction, disabled = false) {
    const utils = renderWithServices(
      <CopyButton action={action} cipher={cipher} disabled={disabled} />,
      [
        [CopyCipherFieldService, copyFieldService],
        [AccountService, accountService],
        [CipherService, mock<CipherService>()],
      ],
    );
    // Let the async availability check settle.
    await act(async () => {});
    return utils;
  }

  const button = () => screen.getByTestId("copy") as HTMLButtonElement;

  async function click() {
    fireEvent.click(button());
    await act(async () => {});
  }

  describe("disabled state", () => {
    it("is enabled when the field is available", async () => {
      cipher.login.username = "test-username";
      await setup("username");
      expect(button().disabled).toBe(false);
    });

    it("is disabled when the field is not available", async () => {
      await setup("username");
      expect(button().disabled).toBe(true);
    });

    it("is disabled when externally disabled even if the field is available", async () => {
      cipher.login.username = "test-username";
      await setup("username", true);
      expect(button().disabled).toBe(true);
    });

    it("stays disabled for an unavailable field when the external disabled state is toggled off", async () => {
      const { rerender } = await setup("username", true);
      rerender(<CopyButton action="username" cipher={cipher} disabled={false} />);
      await act(async () => {});
      expect(button().disabled).toBe(true);
    });

    it("is disabled for totp when the service does not allow totp", async () => {
      cipher.login.totp = "secret";
      copyFieldService.totpAllowed.mockResolvedValue(false);
      await setup("totp");
      await waitFor(() => expect(button().disabled).toBe(true));
    });
  });

  describe("copy guard", () => {
    // The hook owns the guard (the directive's `hostDisabled` check), so call it directly.
    function GuardProbe(props: { action: CopyAction; cipher: CipherView; disabled?: boolean }) {
      const { copy } = useCopyCipherField(props);
      return (
        <button type="button" data-testid="copy" onClick={() => void copy()}>
          copy
        </button>
      );
    }

    async function setupProbe(disabled: boolean) {
      renderWithServices(<GuardProbe action="username" cipher={cipher} disabled={disabled} />, [
        [CopyCipherFieldService, copyFieldService],
        [AccountService, accountService],
        [CipherService, mock<CipherService>()],
      ]);
      await act(async () => {});
    }

    it("does not copy when the field has no value", async () => {
      await setupProbe(false);
      await click();
      expect(copyFieldService.copy).not.toHaveBeenCalled();
    });

    it("does not copy when externally disabled", async () => {
      cipher.login.username = "test-username";
      await setupProbe(true);
      await click();
      expect(copyFieldService.copy).not.toHaveBeenCalled();
    });
  });

  const cases: Array<[string, (c: CipherView) => void, Array<[CopyAction, string]>]> = [
    [
      "login",
      (c) => {
        c.type = CipherType.Login;
        c.login.username = "test-username";
        c.login.password = "test-password";
        c.login.totp = "test-totp";
      },
      [
        ["username", "test-username"],
        ["password", "test-password"],
        ["totp", "test-totp"],
      ],
    ],
    [
      "identity",
      (c) => {
        c.type = CipherType.Identity;
        c.identity.username = "test-username";
        c.identity.email = "test-email";
        c.identity.phone = "test-phone";
        c.identity.address1 = "test-address-1";
      },
      [
        ["username", "test-username"],
        ["email", "test-email"],
        ["phone", "test-phone"],
        ["address", "test-address-1"],
      ],
    ],
    [
      "card",
      (c) => {
        c.type = CipherType.Card;
        c.card.number = "test-card-number";
        c.card.code = "test-card-code";
      },
      [
        ["cardNumber", "test-card-number"],
        ["securityCode", "test-card-code"],
      ],
    ],
    [
      "secure note",
      (c) => {
        c.type = CipherType.SecureNote;
        c.notes = "test-secure-note";
      },
      [["secureNote", "test-secure-note"]],
    ],
    [
      "ssh key",
      (c) => {
        c.type = CipherType.SshKey;
        c.sshKey.privateKey = "test-private-key";
        c.sshKey.publicKey = "test-public-key";
        c.sshKey.keyFingerprint = "test-key-fingerprint";
      },
      [
        ["privateKey", "test-private-key"],
        ["publicKey", "test-public-key"],
        ["keyFingerprint", "test-key-fingerprint"],
      ],
    ],
    [
      "bank account",
      (c) => {
        c.type = CipherType.BankAccount;
        c.bankAccount.accountNumber = "test-account-number";
        c.bankAccount.routingNumber = "test-routing-number";
        c.bankAccount.pin = "test-pin";
        c.bankAccount.iban = "test-iban";
      },
      [
        ["accountNumber", "test-account-number"],
        ["routingNumber", "test-routing-number"],
        ["pin", "test-pin"],
        ["iban", "test-iban"],
      ],
    ],
  ];

  describe.each(cases)("%s", (_name, seed, fields) => {
    it.each(fields)("copies %s to the clipboard", async (action, value) => {
      seed(cipher);
      await setup(action);
      await click();
      expect(copyFieldService.copy).toHaveBeenCalledWith(value, action, cipher);
    });
  });
});
