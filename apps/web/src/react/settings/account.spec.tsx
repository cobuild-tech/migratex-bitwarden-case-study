import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, ReactElement } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { AccountDeletionService } from "@bitwarden/angular/auth/account-deletion/account-deletion.service";
import { LogoutService, UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountApiService } from "@bitwarden/common/auth/abstractions/account-api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { TwoFactorProviderType } from "@bitwarden/common/auth/enums/two-factor-provider-type";
import { VerificationType } from "@bitwarden/common/auth/enums/verification-type";
import { ChangeEmailService } from "@bitwarden/common/auth/services/change-email/change-email.service";
import { TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { KeyService } from "@bitwarden/key-management";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import {
  AccountPage,
  AvatarSelectionModel,
  ChangeEmail,
  DeauthorizeSessionsDialog,
  SetAccountVerifyDevicesDialog,
  userName,
  VerifyEmail,
} from "./account";

jest.mock("../angular-component-host", () => ({ AngularComponentHost: () => null }));
jest.mock("../../app/vault/settings/purge-vault.component", () => ({
  PurgeVaultComponent: { open: jest.fn(() => ({ closed: of(undefined) })) },
}));

const t = (key: string, ...args: unknown[]) =>
  [key, ...args.filter((a) => a != null && a !== "")].join(":");

function setup(
  ui: ReactElement,
  {
    claimed = false,
    hasMasterPassword = true,
    verifyDevices = true,
    providers = [] as { type: number; enabled: boolean }[],
    serverOptions = { masterPassword: true, otp: false },
    selfService = false,
    emailVerified = false,
  } = {},
) {
  const api = {
    getProfile: jest.fn().mockResolvedValue({ id: "user-1", name: "Jane", email: "j@x.com" }),
    putProfile: jest.fn().mockResolvedValue(undefined),
    postSecurityStamp: jest.fn().mockResolvedValue(undefined),
    refreshIdentityToken: jest.fn().mockResolvedValue(undefined),
    postAccountVerifyEmail: jest.fn().mockResolvedValue(undefined),
  };
  const verifyDevices$ = new BehaviorSubject(verifyDevices);
  const accounts = {
    activeAccount$: of({ id: "user-1", email: "j@x.com" }),
    accountVerifyNewDeviceLogin$: verifyDevices$,
    setAccountVerifyNewDeviceLogin: jest.fn().mockResolvedValue(undefined),
    setAccountEmail: jest.fn().mockResolvedValue(undefined),
  };
  const dialogs = { open: jest.fn(() => ({ closed: of(undefined) })) };
  const angularDialogs = {};
  const toast = { showToast: jest.fn() };
  const log = { error: jest.fn() };
  const logout = { logout: jest.fn().mockResolvedValue(undefined) };
  const userVerification = {
    getAvailableVerificationOptions: jest.fn().mockResolvedValue({
      client: { masterPassword: false, pin: false, biometrics: false },
      server: serverOptions,
    }),
    requestOTP: jest.fn().mockResolvedValue(undefined),
    buildRequest: jest.fn().mockResolvedValue({ masterPasswordHash: "hash" }),
  };
  const accountApi = { setVerifyDevices: jest.fn().mockResolvedValue(undefined) };
  const changeEmail = {
    requestEmailToken: jest.fn().mockResolvedValue(undefined),
    confirmEmailChange: jest.fn().mockResolvedValue(undefined),
  };
  const accountDeletion = { openDeleteAccountFlow: jest.fn().mockResolvedValue(undefined) };
  const tokens = { getEmailVerified: jest.fn().mockResolvedValue(emailVerified) };
  const services = new Map<unknown, unknown>([
    [I18nService, { t, locale$: of("en-US"), translationLocale: "en-US" }],
    [ApiService, api],
    [AccountService, accounts],
    [DialogService, dialogs],
    [AngularDialogService, angularDialogs],
    [ToastService, toast],
    [LogService, log],
    [LogoutService, logout],
    [UserVerificationService, userVerification],
    [AccountApiService, accountApi],
    [ChangeEmailService, changeEmail],
    [AccountDeletionService, accountDeletion],
    [TokenService, tokens],
    [
      TwoFactorService,
      { getEnabledTwoFactorProviders: jest.fn().mockResolvedValue({ data: providers }) },
    ],
    [
      OrganizationService,
      {
        organizations$: () =>
          of([{ id: "org-1", name: "Acme", userIsClaimedByOrganization: claimed }]),
      },
    ],
    [
      UserDecryptionOptionsServiceAbstraction,
      { hasMasterPasswordById$: () => of(hasMasterPassword) },
    ],
    [
      ConfigService,
      { getFeatureFlag$: () => of(false), getFeatureFlag: () => Promise.resolve(selfService) },
    ],
    [KeyService, { userPublicKey$: () => of(new Uint8Array([1, 2])) }],
    [LegacyCompatKeyService, { getFingerprint: jest.fn().mockResolvedValue(["alpha", "beta"]) }],
    [AvatarService, { avatarColor$: of(null), setAvatarColor: jest.fn() }],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      if (!services.has(token)) throw new Error(`Missing test service: ${String(token)}`);
      return services.get(token) as T;
    },
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  const navigate = jest.fn().mockResolvedValue(true);
  render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(
        NavigationProvider,
        { navigation: { navigate, params$: of({}), queryParams$: of({}) } },
        ui,
      ),
    ),
  );
  return {
    api,
    accounts,
    dialogs,
    toast,
    log,
    logout,
    userVerification,
    accountApi,
    changeEmail,
    accountDeletion,
    verifyDevices$,
  };
}

function inDialog(ui: ReactElement, close = jest.fn().mockResolvedValue({ closed: true })) {
  return {
    close,
    ui: createElement(DialogScope, { dialogRef: { close } as never, data: undefined }, ui),
  };
}

describe("userName", () => {
  it("prefers the name and falls back to email", () => {
    expect(userName({ name: "Jane", email: "j@x.com" })).toBe("Jane");
    expect(userName({ name: " ", email: "j@x.com" })).toBe("j@x.com");
    expect(userName({})).toBeNull();
  });
});

describe("AccountPage", () => {
  it("shows the profile, fingerprint, change email, and danger zone", async () => {
    setup(createElement(AccountPage));
    expect(await screen.findByDisplayValue("Jane")).toBeTruthy();
    expect(await screen.findByText("alpha-beta")).toBeTruthy();
    expect(screen.getByText("changeEmail")).toBeTruthy();
    expect(screen.getByText("turnOffNewDeviceLoginProtection")).toBeTruthy();
    expect(screen.getByText("purgeVault")).toBeTruthy();
    expect(screen.getByText("deleteAccount")).toBeTruthy();
  });

  it("hides purge, delete, and change email for claimed accounts without a master password", async () => {
    setup(createElement(AccountPage), { claimed: true, hasMasterPassword: false });
    expect(await screen.findByText("accountIsOwnedMessage:Acme")).toBeTruthy();
    expect(screen.queryByText("purgeVault")).toBeNull();
    expect(screen.queryByText("deleteAccount")).toBeNull();
    expect(screen.queryByText("changeEmail")).toBeNull();
  });

  it("shows the turn-on button when new device protection is off", async () => {
    setup(createElement(AccountPage), { verifyDevices: false });
    expect(await screen.findByText("turnOnNewDeviceLoginProtection")).toBeTruthy();
  });

  it("delegates delete account to AccountDeletionService", async () => {
    const { accountDeletion } = setup(createElement(AccountPage));
    fireEvent.click(await screen.findByText("deleteAccount"));
    await waitFor(() => expect(accountDeletion.openDeleteAccountFlow).toHaveBeenCalled());
  });

  it("opens the deauthorize and device protection dialogs", async () => {
    const { dialogs } = setup(createElement(AccountPage));
    fireEvent.click(await screen.findByText("deauthorizeSessions"));
    fireEvent.click(screen.getByText("turnOffNewDeviceLoginProtection"));
    await waitFor(() => expect(dialogs.open).toHaveBeenCalledTimes(2));
    expect(dialogs.open).toHaveBeenNthCalledWith(1, DeauthorizeSessionsDialog);
    expect(dialogs.open).toHaveBeenNthCalledWith(2, SetAccountVerifyDevicesDialog);
  });

  it("saves the profile name", async () => {
    const { api, toast } = setup(createElement(AccountPage));
    const input = await screen.findByDisplayValue("Jane");
    fireEvent.change(input, { target: { value: "Janet" } });
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(api.putProfile).toHaveBeenCalled());
    expect(api.putProfile.mock.calls[0][0].name).toBe("Janet");
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "accountUpdated",
      }),
    );
  });
});

describe("ChangeEmail", () => {
  async function fillStep1() {
    fireEvent.change(document.getElementById("change-email_input_masterPassword")!, {
      target: { value: "pw" },
    });
    fireEvent.change(document.getElementById("change-email_input_newEmail")!, {
      target: { value: " New@Example.com " },
    });
  }

  it("shows the two-factor email warning", async () => {
    setup(createElement(ChangeEmail), {
      providers: [{ type: TwoFactorProviderType.Email, enabled: true }],
    });
    expect(await screen.findByText("changeEmailTwoFactorWarning")).toBeTruthy();
  });

  it("does not submit when step 1 is invalid", async () => {
    const { changeEmail } = setup(createElement(ChangeEmail));
    await act(async () => {});
    fireEvent.click(screen.getByText("continue"));
    await act(async () => {});
    expect(changeEmail.requestEmailToken).not.toHaveBeenCalled();
  });

  it("requests a token, then confirms and logs out", async () => {
    const { changeEmail, logout, toast } = setup(createElement(ChangeEmail));
    await act(async () => {});
    await fillStep1();
    fireEvent.click(screen.getByText("continue"));
    await waitFor(() =>
      expect(changeEmail.requestEmailToken).toHaveBeenCalledWith("pw", "new@example.com", "user-1"),
    );
    expect(await screen.findByText("loggedOutWarning")).toBeTruthy();

    // Missing token: no confirm.
    fireEvent.click(screen.getByText("changeEmail"));
    await act(async () => {});
    expect(changeEmail.confirmEmailChange).not.toHaveBeenCalled();

    fireEvent.change(document.getElementById("change-email_input_token")!, {
      target: { value: "123" },
    });
    fireEvent.click(screen.getByText("changeEmail"));
    await waitFor(() =>
      expect(changeEmail.confirmEmailChange).toHaveBeenCalledWith(
        "pw",
        "new@example.com",
        "123",
        "user-1",
      ),
    );
    await waitFor(() => expect(logout.logout).toHaveBeenCalledWith("user-1", "emailChanged"));
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "emailChanged",
      message: "logBackIn",
    });
  });

  it("updates the account email without logout when self-service is on", async () => {
    const { accounts, logout } = setup(createElement(ChangeEmail), { selfService: true });
    await act(async () => {});
    await fillStep1();
    fireEvent.click(screen.getByText("continue"));
    const token = await waitFor(() => {
      const el = document.getElementById("change-email_input_token");
      if (!el) throw new Error("no token input");
      return el;
    });
    fireEvent.change(token, { target: { value: "123" } });
    fireEvent.click(screen.getByText("changeEmail"));
    await waitFor(() =>
      expect(accounts.setAccountEmail).toHaveBeenCalledWith("user-1", "new@example.com"),
    );
    expect(logout.logout).not.toHaveBeenCalled();
  });

  it("cancel resets to step 1", async () => {
    setup(createElement(ChangeEmail));
    await act(async () => {});
    await fillStep1();
    fireEvent.click(screen.getByText("continue"));
    fireEvent.click(await screen.findByText("cancel"));
    expect(await screen.findByText("continue")).toBeTruthy();
    expect(
      (document.getElementById("change-email_input_masterPassword") as HTMLInputElement).value,
    ).toBe("");
  });
});

describe("DeauthorizeSessionsDialog", () => {
  async function submitWith(env: ReturnType<typeof setup>) {
    fireEvent.change(await screen.findByLabelText(/masterPass/), { target: { value: "pw" } });
    fireEvent.click(screen.getAllByText("deauthorizeSessions").at(-1)!);
    await act(async () => {});
    return env;
  }

  it("posts the security stamp and logs out", async () => {
    const env = setup(inDialog(createElement(DeauthorizeSessionsDialog)).ui);
    await submitWith(env);
    await waitFor(() => expect(env.api.postSecurityStamp).toHaveBeenCalled());
    expect(env.userVerification.buildRequest).toHaveBeenCalledWith({
      type: VerificationType.MasterPassword,
      secret: "pw",
    });
    await waitFor(() =>
      expect(env.logout.logout).toHaveBeenCalledWith("user-1", "deauthorizedSessions"),
    );
  });

  it("swallows and logs errors without logout", async () => {
    const env = setup(inDialog(createElement(DeauthorizeSessionsDialog)).ui);
    env.api.postSecurityStamp.mockRejectedValue(new Error("boom"));
    await submitWith(env);
    await waitFor(() => expect(env.log.error).toHaveBeenCalled());
    expect(env.logout.logout).not.toHaveBeenCalled();
  });

  it("requests an OTP on load for users without a master password", async () => {
    const env = setup(inDialog(createElement(DeauthorizeSessionsDialog)).ui, {
      serverOptions: { masterPassword: false, otp: true },
    });
    await waitFor(() => expect(env.userVerification.requestOTP).toHaveBeenCalled());
    expect(await screen.findByText("enterVerificationCodeSentToEmail")).toBeTruthy();
  });
});

describe("SetAccountVerifyDevicesDialog", () => {
  it("turns protection off, closes, and toasts", async () => {
    const { close, ui } = inDialog(createElement(SetAccountVerifyDevicesDialog));
    const env = setup(ui);
    expect(await screen.findByText("turnOffNewDeviceLoginProtectionWarning")).toBeTruthy();
    fireEvent.change(await screen.findByLabelText(/masterPass/), { target: { value: "pw" } });
    fireEvent.click(screen.getByText("disable"));
    await waitFor(() => expect(env.accountApi.setVerifyDevices).toHaveBeenCalled());
    expect(env.accountApi.setVerifyDevices.mock.calls[0][0].verifyDevices).toBe(false);
    expect(env.accounts.setAccountVerifyNewDeviceLogin).toHaveBeenCalledWith("user-1", false);
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(env.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "accountNewDeviceLoginProtectionSaved",
    });
  });

  it("shows the invalid secret error on a 400", async () => {
    const { ui } = inDialog(createElement(SetAccountVerifyDevicesDialog));
    const env = setup(ui, { verifyDevices: false });
    env.accountApi.setVerifyDevices.mockRejectedValue(new ErrorResponse({ message: "bad" }, 400));
    fireEvent.change(await screen.findByLabelText(/masterPass/), { target: { value: "pw" } });
    fireEvent.click(screen.getByText("enable"));
    expect(await screen.findByText("incorrectPassword")).toBeTruthy();
  });
});

describe("VerifyEmail", () => {
  it("emits verified when the refreshed token is verified", async () => {
    const onVerified = jest.fn();
    const env = setup(createElement(VerifyEmail, { onVerified }), { emailVerified: true });
    fireEvent.click(screen.getByText("sendEmail"));
    await waitFor(() => expect(onVerified).toHaveBeenCalledWith(true));
    expect(env.api.postAccountVerifyEmail).not.toHaveBeenCalled();
  });

  it("sends the verification email otherwise", async () => {
    const env = setup(createElement(VerifyEmail));
    fireEvent.click(screen.getByText("sendEmail"));
    await waitFor(() => expect(env.api.postAccountVerifyEmail).toHaveBeenCalled());
  });
});

describe("AvatarSelectionModel", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("selects, toggles off, and debounces custom colors", () => {
    const changes = new Subject<void>();
    const model = new AvatarSelectionModel(t, () => changes.next());
    model.setSelection("#007C95");
    expect(model.currentSelection).toBe("#007c95");
    expect(model.palette[0].selected).toBe(true);

    model.setSelection("#007c95");
    expect(model.currentSelection).toBeNull();
    expect(model.palette.some((c) => c.selected)).toBe(false);

    model.setSelection("#123456");
    expect(model.customColorSelected).toBe(false);
    jest.advanceTimersByTime(200);
    expect(model.customColorSelected).toBe(true);
    expect(model.currentSelection).toBe("#123456");
  });

  it("keeps the previous selection when the custom picker opens with no color", () => {
    const model = new AvatarSelectionModel(t, () => {});
    model.setSelection("#007c95");
    model.showCustomPicker();
    expect(model.customColorSelected).toBe(true);
    expect(model.currentSelection).toBe("#007c95");
  });
});
