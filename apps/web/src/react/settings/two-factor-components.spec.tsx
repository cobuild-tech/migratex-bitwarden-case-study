import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ComponentType, ReactElement } from "react";
import { of } from "rxjs";

import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { TwoFactorProviderType } from "@bitwarden/common/auth/enums/two-factor-provider-type";
import { TwoFactorProviders, TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import {
  TwoFactorAuthenticatorDialog,
  TwoFactorDuoDialog,
  TwoFactorEmailDialog,
  TwoFactorRecoveryDialog,
  TwoFactorSetupPage,
  TwoFactorWebAuthnDialog,
  TwoFactorYubiKeyDialog,
} from "./two-factor";

jest.mock("../angular-component-host", () => ({ AngularComponentHost: () => null }));

const t = (key: string, ...args: unknown[]) => [key, ...args].join(":");

function setup(ui: ReactElement, policy = true) {
  const twoFactor = {
    getEnabledTwoFactorProviders: jest.fn().mockResolvedValue({
      data: [{ type: TwoFactorProviderType.Email, enabled: true }],
    }),
  };
  const dialogs = { open: jest.fn(), openSimpleDialog: jest.fn() };
  const toast = { showToast: jest.fn() };
  const services = new Map<unknown, unknown>([
    [I18nService, { t }],
    [TwoFactorService, twoFactor],
    [AccountService, { activeAccount$: of({ id: "user-1", email: "user@example.com" }) }],
    [BillingAccountProfileStateService, { hasPremiumFromAnySource$: jest.fn(() => of(false)) }],
    [PolicyService, { policyAppliesToUser$: jest.fn(() => of(policy)) }],
    [DialogService, dialogs],
    [ToastService, toast],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  render(<ServicesProvider locator={locator}>{ui}</ServicesProvider>);
  return { twoFactor, dialogs, toast };
}

describe("TwoFactorSetupPage", () => {
  beforeEach(() => {
    for (const [type, details] of Object.entries(TwoFactorProviders)) {
      if (!details) continue;
      details.name = `provider-${type}`;
      details.description = `description-${type}`;
    }
  });

  it("loads personal providers in configured order and applies enabled status", async () => {
    setup(<TwoFactorSetupPage />);
    expect(await screen.findByText(/^twoStepLoginPolicyUserWarning/)).toBeTruthy();
    const names = screen.getAllByText(/^provider-/).map((node) => node.textContent);
    expect(names).toEqual([
      `provider-${TwoFactorProviderType.Email}`,
      `provider-${TwoFactorProviderType.Authenticator}`,
      `provider-${TwoFactorProviderType.WebAuthn}`,
      `provider-${TwoFactorProviderType.Yubikey}`,
      `provider-${TwoFactorProviderType.Duo}`,
    ]);
    expect(screen.queryByText(`provider-${TwoFactorProviderType.OrganizationDuo}`)).toBeNull();
  });

  it("does not show the policy warning when the policy does not apply", async () => {
    setup(<TwoFactorSetupPage />, false);
    await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
    expect(screen.queryByText(/^twoStepLoginPolicyUserWarning/)).toBeNull();
  });
});

describe("TwoFactorRecoveryDialog", () => {
  it("shows the formatted recovery code and prints the original layout", () => {
    const write = jest.fn();
    const print = jest.fn();
    const close = jest.fn();
    const popup = { document: { write }, print, close, onafterprint: null };
    jest.spyOn(window, "open").mockReturnValue(popup as never);
    const ref = {
      close: jest.fn(),
      disableClose: false,
      isDrawer: false,
      ariaModal: true,
    };
    setup(
      <DialogScope dialogRef={ref as never} data={{ response: { response: { code: "abcd1234" } } }}>
        <TwoFactorRecoveryDialog />
      </DialogScope>,
    );
    expect(screen.getByText("ABCD 1234")).toBeTruthy();
    screen.getByText(/^printCode/).click();
    expect(write).toHaveBeenCalledWith(expect.stringContaining("ABCD 1234"));
    expect(print).toHaveBeenCalled();
  });
});

function providerDialog(
  component: ComponentType,
  data: unknown,
  twoFactor: Record<string, jest.Mock>,
  confirm = true,
) {
  const dialogs = { open: jest.fn(), openSimpleDialog: jest.fn().mockResolvedValue(confirm) };
  const toast = { showToast: jest.fn() };
  const close = jest.fn().mockResolvedValue({ closed: true });
  const services = new Map<unknown, unknown>([
    [I18nService, { t }],
    [TwoFactorService, twoFactor],
    [AccountService, { activeAccount$: of({ id: "user-1", email: "user@example.com" }) }],
    [DialogService, dialogs],
    [ToastService, toast],
    [PlatformUtilsService, { launchUri: jest.fn() }],
    [LogService, { error: jest.fn() }],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  const ref = { close, disableClose: false, isDrawer: false, ariaModal: true };
  const Component = component;
  render(
    <ServicesProvider locator={locator}>
      <DialogScope dialogRef={ref as never} data={data}>
        <Component />
      </DialogScope>
    </ServicesProvider>,
  );
  return { close, dialogs, toast };
}

describe("two-factor provider dialogs", () => {
  it("enables Authenticator with the token, key, and verification token", async () => {
    window.QRious = jest.fn() as never;
    const put = jest.fn().mockResolvedValue({ authenticator: { enabled: true, key: "new-key" } });
    const onUpdated = jest.fn();
    const result = providerDialog(
      TwoFactorAuthenticatorDialog,
      {
        response: { userVerificationToken: "uv", authenticator: { enabled: false, key: "key" } },
        secret: "secret",
        verificationType: 0,
        onUpdated,
      },
      { putTwoFactorAuthenticator: put },
    );
    fireEvent.change(screen.getByLabelText(/^twoStepAuthenticatorEnterCodeV2/), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByText(/^enable/));
    await waitFor(() => expect(put).toHaveBeenCalled());
    expect(put.mock.calls[0][0]).toMatchObject({
      token: "123456",
      key: "key",
      userVerificationToken: "uv",
    });
    expect(onUpdated).toHaveBeenCalledWith(true);
    expect(result.close).toHaveBeenCalledWith(true);
  });

  it("sends and confirms an Email code with the same address", async () => {
    const setupEmail = jest.fn().mockResolvedValue(undefined);
    const put = jest.fn().mockResolvedValue({ email: { enabled: true, email: "new@example.com" } });
    const onUpdated = jest.fn();
    providerDialog(
      TwoFactorEmailDialog,
      {
        response: { userVerificationToken: "uv", email: { enabled: false, email: "" } },
        secret: "secret",
        verificationType: 0,
        onUpdated,
      },
      { postTwoFactorEmailSetup: setupEmail, putTwoFactorEmail: put },
    );
    const email = await screen.findByLabelText(/^1. twoFactorEmailEnterEmail/);
    fireEvent.change(email, { target: { value: "new@example.com" } });
    fireEvent.click(screen.getByText(/^sendEmail/));
    await waitFor(() => expect(setupEmail).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText(/^2. twoFactorEmailEnterCode/), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByText(/^enable/));
    await waitFor(() => expect(put).toHaveBeenCalled());
    expect(put.mock.calls[0][0]).toMatchObject({
      token: "654321",
      email: "new@example.com",
      userVerificationToken: "uv",
    });
  });

  it("keeps Duo enabled and closes when disable confirmation is declined", async () => {
    const remove = jest.fn();
    const onUpdated = jest.fn();
    const result = providerDialog(
      TwoFactorDuoDialog,
      {
        response: {
          userVerificationToken: "uv",
          duo: { enabled: true, clientId: "id", clientSecret: "secret", host: "api.duo.test" },
        },
        secret: "secret",
        verificationType: 0,
        onUpdated,
      },
      { deleteTwoFactorDuo: remove },
      false,
    );
    fireEvent.click(screen.getByText(/^disable/));
    await waitFor(() => expect(result.close).toHaveBeenCalledWith(true));
    expect(remove).not.toHaveBeenCalled();
    expect(onUpdated).toHaveBeenCalledWith(true);
  });

  it("removes a WebAuthn credential only when more than one is configured", async () => {
    const remove = jest.fn().mockResolvedValue({
      webAuthn: { enabled: true, keys: [{ id: 2, name: "second", migrated: false }] },
    });
    providerDialog(
      TwoFactorWebAuthnDialog,
      {
        response: {
          userVerificationToken: "uv",
          webAuthn: {
            enabled: true,
            keys: [
              { id: 1, name: "first" },
              { id: 2, name: "second" },
            ],
          },
        },
        secret: "secret",
        verificationType: 0,
        onUpdated: jest.fn(),
      },
      { deleteTwoFactorWebAuthn: remove },
    );
    fireEvent.click(screen.getAllByText(/^remove/)[0]);
    await waitFor(() => expect(remove).toHaveBeenCalled());
    expect(remove.mock.calls[0][0]).toMatchObject({ id: 1, userVerificationToken: "uv" });
  });

  it("saves five YubiKey slots and NFC state", async () => {
    const put = jest.fn().mockResolvedValue({
      yubiKey: {
        enabled: true,
        key1: "new-key",
        key2: "",
        key3: "",
        key4: "",
        key5: "",
        nfc: true,
      },
    });
    providerDialog(
      TwoFactorYubiKeyDialog,
      {
        response: {
          userVerificationToken: "uv",
          yubiKey: { enabled: false, key1: "", key2: "", key3: "", key4: "", key5: "", nfc: false },
        },
        secret: "secret",
        verificationType: 0,
        onUpdated: jest.fn(),
      },
      { putTwoFactorYubiKey: put },
    );
    // `padRight("")` is a retained Angular quirk: empty slots initially look occupied.
    fireEvent.click(screen.getAllByLabelText(/^remove/)[0]);
    const firstKey = document.querySelector<HTMLInputElement>('input[type="password"]');
    if (!firstKey) throw new Error("YubiKey input not found");
    fireEvent.change(firstKey, { target: { value: "new-key" } });
    fireEvent.click(screen.getByText(/^save/));
    await waitFor(() => expect(put).toHaveBeenCalled());
    expect(put.mock.calls[0][0]).toMatchObject({
      key1: "new-key",
      key2: "",
      nfc: true,
      userVerificationToken: "uv",
    });
  });
});
