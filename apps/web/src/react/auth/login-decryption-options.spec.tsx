import "core-js/proposals/explicit-resource-management";

jest.mock("@bitwarden/common/platform/abstractions/sdk/sdk.service", () => ({
  asUuid: (value: unknown) => value,
}));

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { BehaviorSubject, of, throwError } from "rxjs";

import { LoginDecryptionOptionsService } from "@bitwarden/auth/angular";
import { LogoutService, UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { PasswordResetEnrollmentServiceAbstraction } from "@bitwarden/common/auth/abstractions/password-reset-enrollment.service.abstraction";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { AccountCryptographicStateService } from "@bitwarden/common/key-management/account-cryptography/account-cryptographic-state.service";
import { DeviceTrustServiceAbstraction } from "@bitwarden/common/key-management/device-trust/abstractions/device-trust.service.abstraction";
import { SharedUnlockSettingsService } from "@bitwarden/common/key-management/shared-unlock";
import { AppIdService } from "@bitwarden/common/platform/abstractions/app-id.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { RegisterSdkService } from "@bitwarden/common/platform/abstractions/sdk/register-sdk.service";
import { SdkLoadService } from "@bitwarden/common/platform/abstractions/sdk/sdk-load.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { makeSymmetricCryptoKey } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { UserKey } from "@bitwarden/common/types/key";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { KeyService } from "@bitwarden/key-management";
import { LegacyCompatKeyService, SymmetricCryptoKey } from "@bitwarden/legacy-crypto";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { PureCrypto } from "@bitwarden/sdk-internal";
import { UnlockService } from "@bitwarden/unlock";

import { LoginDecryptionOptionsPage } from "./login-decryption-options";

const userId = "user-id" as UserId;
const orgId = "organization-id";
const account = {
  id: userId,
  email: "user@example.com",
  name: "User",
  emailVerified: true,
  creationDate: new Date(),
};
const navigate = jest.fn().mockResolvedValue(true);
const authStatus = new BehaviorSubject(AuthenticationStatus.Locked);

const services = {
  account: { activeAccount$: of(account) },
  accountCrypto: { setAccountCryptographicState: jest.fn() },
  api: { postAccountKeys: jest.fn() },
  appId: { getAppId: jest.fn() },
  auth: { authStatusFor$: jest.fn() },
  config: { getFeatureFlag: jest.fn() },
  deviceTrust: {
    getShouldTrustDevice: jest.fn(),
    setShouldTrustDevice: jest.fn(),
    trustDevice: jest.fn(),
    setDeviceKey: jest.fn(),
  },
  dialogs: { openSimpleDialog: jest.fn() },
  key: { userKey$: jest.fn() },
  layout: { setAnonLayoutWrapperData: jest.fn() },
  legacyCrypto: { makeKeyPair: jest.fn() },
  log: { error: jest.fn() },
  loginOptions: { handleCreateUserSuccess: jest.fn() },
  logout: { logout: jest.fn() },
  organizationApi: { getAutoEnrollStatus: jest.fn(), getKeys: jest.fn() },
  passwordReset: { enroll: jest.fn() },
  registerSdk: { registerClient$: jest.fn() },
  sharedUnlock: {
    setUnlockSharingDisabled: jest.fn(),
    setAllowSharingUnlockStateWithDesktop: jest.fn(),
    setAllowSharingUnlockStateWithWeb: jest.fn(),
  },
  sso: { getActiveUserOrganizationSsoIdentifier: jest.fn() },
  toast: { showToast: jest.fn() },
  unlock: { unlockWithDecryptedUserKey: jest.fn() },
  userOptions: { userDecryptionOptionsById$: jest.fn() },
  validation: { showError: jest.fn() },
};

function renderPage() {
  const map = new Map<unknown, unknown>([
    [AccountService, services.account],
    [AccountCryptographicStateService, services.accountCrypto],
    [AnonLayoutWrapperDataService, services.layout],
    [ApiService, services.api],
    [AppIdService, services.appId],
    [AuthService, services.auth],
    [ConfigService, services.config],
    [DeviceTrustServiceAbstraction, services.deviceTrust],
    [DialogService, services.dialogs],
    [I18nService, { t: (key: string) => key }],
    [KeyService, services.key],
    [LegacyCompatKeyService, services.legacyCrypto],
    [LogService, services.log],
    [LoginDecryptionOptionsService, services.loginOptions],
    [LogoutService, services.logout],
    [OrganizationApiServiceAbstraction, services.organizationApi],
    [PasswordResetEnrollmentServiceAbstraction, services.passwordReset],
    [RegisterSdkService, services.registerSdk],
    [SharedUnlockSettingsService, services.sharedUnlock],
    [SsoLoginServiceAbstraction, services.sso],
    [ToastService, services.toast],
    [UnlockService, services.unlock],
    [UserDecryptionOptionsServiceAbstraction, services.userOptions],
    [ValidationService, services.validation],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => map.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (map.get(token) ?? null) as T | null,
  };

  return render(
    <StrictMode>
      <ServicesProvider locator={locator}>
        <NavigationProvider navigation={{ navigate, params$: of({}), queryParams$: of({}) }}>
          <LoginDecryptionOptionsPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

function existingUserOptions() {
  return {
    trustedDeviceOption: {
      hasAdminApproval: true,
      hasLoginApprovingDevice: true,
      hasManageResetPasswordPermission: false,
      isTdeOffboarding: false,
    },
    hasMasterPassword: true,
    keyConnectorOption: undefined,
  };
}

function newUserOptions() {
  return {
    trustedDeviceOption: {
      hasAdminApproval: false,
      hasLoginApprovingDevice: false,
      hasManageResetPasswordPermission: false,
      isTdeOffboarding: false,
    },
    hasMasterPassword: false,
    keyConnectorOption: undefined,
  };
}

async function renderNewUser() {
  services.userOptions.userDecryptionOptionsById$.mockReturnValue(of(newUserOptions()));
  renderPage();
  await screen.findByText("continue");
}

function clickButton(label: string) {
  const button = screen.getByText(label).closest("button");
  if (!button) throw new Error(`Button not found: ${label}`);
  fireEvent.click(button);
}

function getRememberDeviceCheckbox() {
  const checkbox = screen
    .getByText("rememberThisDevice")
    .closest("label")
    ?.querySelector("input[type=checkbox]");
  if (!(checkbox instanceof HTMLInputElement))
    throw new Error("Remember-device checkbox not found");
  return checkbox;
}

describe("unit 20 login-initiated route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    authStatus.next(AuthenticationStatus.Locked);
    services.account.activeAccount$ = of(account);
    services.auth.authStatusFor$.mockReturnValue(authStatus);
    services.deviceTrust.getShouldTrustDevice.mockResolvedValue(true);
    services.deviceTrust.setShouldTrustDevice.mockResolvedValue(undefined);
    services.sharedUnlock.setUnlockSharingDisabled.mockResolvedValue(undefined);
    services.sso.getActiveUserOrganizationSsoIdentifier.mockResolvedValue("organization-sso-id");
    services.organizationApi.getAutoEnrollStatus.mockResolvedValue({ id: orgId });
    services.loginOptions.handleCreateUserSuccess.mockResolvedValue(undefined);
    services.dialogs.openSimpleDialog.mockResolvedValue(false);
    services.userOptions.userDecryptionOptionsById$.mockReturnValue(of(existingUserOptions()));
    Object.defineProperty(SdkLoadService, "Ready", {
      value: Promise.resolve(),
      configurable: true,
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it("renders every available approval option and the persisted remember-device choice", async () => {
    services.deviceTrust.getShouldTrustDevice.mockResolvedValue(false);
    renderPage();

    expect(await screen.findByText("approveFromYourOtherDevice")).toBeTruthy();
    expect(screen.getByText("useMasterPassword")).toBeTruthy();
    expect(screen.getByText("requestAdminApproval")).toBeTruthy();
    expect(screen.getByText("logOut")).toBeTruthy();
    expect(screen.getByText("or")).toBeTruthy();
    expect(getRememberDeviceCheckbox().checked).toBe(false);
    expect(services.layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageTitle: { key: "deviceApprovalRequiredV2" },
      pageSubtitle: { key: "selectAnApprovalOptionBelow" },
    });
    expect(services.deviceTrust.setShouldTrustDevice).toHaveBeenCalledWith(userId, false);
  });

  it("persists the unlock-sharing choice before each approval navigation", async () => {
    renderPage();
    await screen.findByText("approveFromYourOtherDevice");

    await act(async () => clickButton("approveFromYourOtherDevice"));
    expect(services.sharedUnlock.setUnlockSharingDisabled).toHaveBeenLastCalledWith(userId, false);
    expect(navigate).toHaveBeenLastCalledWith(["/login-with-device"]);

    await act(async () => clickButton("useMasterPassword"));
    expect(navigate).toHaveBeenLastCalledWith(["/lock"], {
      queryParams: { from: "login-initiated" },
    });

    await act(async () => clickButton("requestAdminApproval"));
    expect(navigate).toHaveBeenLastCalledWith(["/admin-approval-requested"]);
  });

  it("reports a failed remember-device write and persists later toggles", async () => {
    services.deviceTrust.setShouldTrustDevice.mockRejectedValueOnce(new Error("persist failed"));
    renderPage();
    await screen.findByText("rememberThisDevice");
    const checkbox = getRememberDeviceCheckbox();
    await waitFor(() =>
      expect(services.validation.showError).toHaveBeenCalledWith(new Error("persist failed")),
    );

    fireEvent.click(checkbox);
    await waitFor(() =>
      expect(services.deviceTrust.setShouldTrustDevice).toHaveBeenLastCalledWith(userId, false),
    );
  });

  it("drops a remember-device write failure that settles after the page unmounts", async () => {
    let rejectWrite: (error: Error) => void = () => undefined;
    services.deviceTrust.setShouldTrustDevice.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectWrite = reject;
        }),
    );
    const { unmount } = renderPage();
    await screen.findByText("rememberThisDevice");

    unmount();
    await act(async () => rejectWrite(new Error("late failure")));

    expect(services.validation.showError).not.toHaveBeenCalled();
  });

  it("suppresses native submission of the remember-device form", async () => {
    renderPage();
    await screen.findByText("rememberThisDevice");
    const form = getRememberDeviceCheckbox().closest("form")!;
    const event = new Event("submit", { bubbles: true, cancelable: true });

    act(() => {
      form.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
  });

  it("reports a missing SSO identifier and still offers JIT continuation", async () => {
    services.sso.getActiveUserOrganizationSsoIdentifier.mockResolvedValue(undefined);
    services.userOptions.userDecryptionOptionsById$.mockReturnValue(of(newUserOptions()));
    renderPage();

    await screen.findByText("continue");
    expect(services.organizationApi.getAutoEnrollStatus).not.toHaveBeenCalled();
    // The source reports the identifier error, then the outer catch reports reading `.id` of
    // the undefined auto-enroll status.
    expect(services.validation.showError).toHaveBeenCalledWith(new Error("ssoIdentifierRequired"));
    expect(services.validation.showError).toHaveBeenCalledTimes(2);
  });

  it("trusts the device and navigates when shared unlock supplies the user key", async () => {
    renderPage();
    await screen.findByText("useMasterPassword");

    act(() => authStatus.next(AuthenticationStatus.Unlocked));
    await waitFor(() => expect(services.deviceTrust.trustDevice).toHaveBeenCalledWith(userId));
    expect(services.sharedUnlock.setUnlockSharingDisabled).toHaveBeenLastCalledWith(userId, false);
    expect(navigate).toHaveBeenCalledWith(["/vault"]);
  });

  it("does not trust the device while shared unlock remains locked", async () => {
    renderPage();
    await screen.findByText("useMasterPassword");

    expect(services.auth.authStatusFor$).toHaveBeenCalledWith(userId);
    expect(services.deviceTrust.trustDevice).not.toHaveBeenCalled();
  });

  it("handles shared unlock once even if the status emits Unlocked again", async () => {
    renderPage();
    await screen.findByText("useMasterPassword");

    act(() => authStatus.next(AuthenticationStatus.Unlocked));
    act(() => authStatus.next(AuthenticationStatus.Locked));
    act(() => authStatus.next(AuthenticationStatus.Unlocked));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/vault"]));
    expect(services.deviceTrust.trustDevice).toHaveBeenCalledTimes(1);
  });

  it("keeps the approval options rendered when the auth-status stream errors", async () => {
    const error = new Error("status failed");
    services.auth.authStatusFor$.mockReturnValue(throwError(() => error));
    renderPage();

    expect(await screen.findByText("useMasterPassword")).toBeTruthy();
    expect(screen.getByText("logOut")).toBeTruthy();
    expect(services.log.error).toHaveBeenCalledWith(error);
    expect(services.deviceTrust.trustDevice).not.toHaveBeenCalled();
  });

  it("logs out with the missing-email reason and keeps the loading state", async () => {
    services.account.activeAccount$ = of({ ...account, email: "" });
    renderPage();

    await waitFor(() =>
      expect(services.logout.logout).toHaveBeenCalledWith(userId, "missingEmailError"),
    );
    expect(services.toast.showToast).toHaveBeenCalledWith({
      variant: "error",
      title: null,
      message: "activeUserEmailNotFoundLoggingYouOut",
    });
    expect(navigate).toHaveBeenCalledWith(["/"]);
    expect(screen.getByLabelText("loading")).toBeTruthy();
  });

  it("logs out only after confirmation", async () => {
    renderPage();
    await screen.findByText("logOut");

    await act(async () => clickButton("logOut"));
    expect(services.logout.logout).not.toHaveBeenCalled();

    services.dialogs.openSimpleDialog.mockResolvedValue(true);
    await act(async () => clickButton("logOut"));
    expect(services.logout.logout).toHaveBeenCalledWith(userId, "userInitiated");
    expect(navigate).toHaveBeenLastCalledWith(["/"]);
  });

  it("creates a JIT account with SDK v2 and performs the web success flow", async () => {
    const deviceKey = Buffer.from(new Uint8Array(32).fill(5)).toString("base64");
    const userKey = Buffer.from(new Uint8Array(64).fill(7)).toString("base64");
    const dispose = jest.fn();
    const postKeys = jest.fn().mockResolvedValue({
      account_cryptographic_state: {
        V2: {
          private_key: "private-key",
          signed_public_key: "signed-public-key",
          signing_key: "signing-key",
          security_state: null,
        },
      },
      device_key: deviceKey,
      user_key: userKey,
    });
    services.config.getFeatureFlag.mockResolvedValue(true);
    services.appId.getAppId.mockResolvedValue("device-id");
    services.organizationApi.getKeys.mockResolvedValue({ publicKey: "organization-public-key" });
    services.registerSdk.registerClient$.mockReturnValue(
      of({
        take: () => ({
          value: {
            auth: () => ({ registration: () => ({ post_keys_for_tde_registration: postKeys }) }),
          },
          [Symbol.dispose]: dispose,
        }),
      }),
    );
    await renderNewUser();

    await act(async () => clickButton("continue"));

    expect(postKeys).toHaveBeenCalledWith({
      org_id: orgId,
      org_public_key: "organization-public-key",
      user_id: userId,
      device_identifier: "device-id",
      trust_device: true,
    });
    expect(dispose).toHaveBeenCalled();
    expect(services.accountCrypto.setAccountCryptographicState).toHaveBeenCalledWith(
      expect.objectContaining({ V2: expect.objectContaining({ private_key: "private-key" }) }),
      userId,
    );
    expect(services.deviceTrust.setDeviceKey).toHaveBeenCalledWith(
      userId,
      expect.any(SymmetricCryptoKey),
    );
    expect(services.unlock.unlockWithDecryptedUserKey).toHaveBeenCalledWith(
      userId,
      expect.any(SymmetricCryptoKey),
    );
    expect(services.toast.showToast).toHaveBeenNthCalledWith(1, {
      variant: "success",
      title: null,
      message: "accountSuccessfullyCreated",
    });
    expect(services.toast.showToast).toHaveBeenNthCalledWith(2, {
      variant: "success",
      title: null,
      message: "inviteAccepted",
    });
    expect(services.loginOptions.handleCreateUserSuccess).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(["/vault"]);
    expect(services.sharedUnlock.setUnlockSharingDisabled.mock.invocationCallOrder[0]).toBeLessThan(
      services.unlock.unlockWithDecryptedUserKey.mock.invocationCallOrder[0],
    );
  });

  it("disables both shared-unlock directions when the device is not remembered", async () => {
    services.config.getFeatureFlag.mockResolvedValue(true);
    services.appId.getAppId.mockResolvedValue("device-id");
    services.organizationApi.getKeys.mockResolvedValue({ publicKey: "organization-public-key" });
    const deviceKey = Buffer.from(new Uint8Array(32).fill(5)).toString("base64");
    const userKey = Buffer.from(new Uint8Array(64).fill(7)).toString("base64");
    services.registerSdk.registerClient$.mockReturnValue(
      of({
        take: () => ({
          value: {
            auth: () => ({
              registration: () => ({
                post_keys_for_tde_registration: jest.fn().mockResolvedValue({
                  account_cryptographic_state: { V2: {} },
                  device_key: deviceKey,
                  user_key: userKey,
                }),
              }),
            }),
          },
          [Symbol.dispose]: jest.fn(),
        }),
      }),
    );
    await renderNewUser();
    fireEvent.click(getRememberDeviceCheckbox());

    await act(async () => clickButton("continue"));

    expect(services.sharedUnlock.setUnlockSharingDisabled).toHaveBeenLastCalledWith(userId, true);
    expect(services.sharedUnlock.setAllowSharingUnlockStateWithDesktop).toHaveBeenCalledWith(
      false,
      userId,
    );
    expect(services.sharedUnlock.setAllowSharingUnlockStateWithWeb).toHaveBeenCalledWith(
      false,
      userId,
    );
  });

  it("does not clear allow-sharing settings when the device is remembered", async () => {
    services.config.getFeatureFlag.mockResolvedValue(false);
    const privateKey = { encryptedString: "encrypted-private-key" };
    const generatedUserKey = makeSymmetricCryptoKey<UserKey>(64);
    jest.spyOn(PureCrypto, "make_aes256_cbc_hmac_key").mockReturnValue({} as never);
    jest.spyOn(SymmetricCryptoKey, "fromSdk").mockReturnValue(generatedUserKey);
    services.key.userKey$.mockReturnValue(of(null));
    services.legacyCrypto.makeKeyPair.mockResolvedValue(["public-key", privateKey]);
    await renderNewUser();

    await act(async () => clickButton("continue"));

    expect(services.sharedUnlock.setAllowSharingUnlockStateWithDesktop).not.toHaveBeenCalled();
    expect(services.sharedUnlock.setAllowSharingUnlockStateWithWeb).not.toHaveBeenCalled();
  });

  it("creates a JIT account through the legacy registration branch in source order", async () => {
    services.config.getFeatureFlag.mockResolvedValue(false);
    const privateKey = { encryptedString: "encrypted-private-key" };
    const generatedUserKey = makeSymmetricCryptoKey<UserKey>(64);
    jest.spyOn(PureCrypto, "make_aes256_cbc_hmac_key").mockReturnValue({} as never);
    jest.spyOn(SymmetricCryptoKey, "fromSdk").mockReturnValue(generatedUserKey);
    services.key.userKey$.mockReturnValue(of(null));
    services.legacyCrypto.makeKeyPair.mockResolvedValue(["public-key", privateKey]);
    await renderNewUser();

    await act(async () => clickButton("continue"));

    expect(services.legacyCrypto.makeKeyPair).toHaveBeenCalledWith(generatedUserKey);
    expect(services.accountCrypto.setAccountCryptographicState).toHaveBeenCalledWith(
      { V1: { private_key: "encrypted-private-key" } },
      userId,
    );
    expect(services.unlock.unlockWithDecryptedUserKey).toHaveBeenCalledWith(
      userId,
      generatedUserKey,
    );
    expect(services.api.postAccountKeys).toHaveBeenCalledWith(
      expect.objectContaining({
        publicKey: "public-key",
        encryptedPrivateKey: "encrypted-private-key",
      }),
    );
    expect(services.passwordReset.enroll).toHaveBeenCalledWith(orgId);
    expect(services.deviceTrust.trustDevice).toHaveBeenCalledWith(userId);
    expect(services.sharedUnlock.setUnlockSharingDisabled.mock.invocationCallOrder[0]).toBeLessThan(
      services.unlock.unlockWithDecryptedUserKey.mock.invocationCallOrder[0],
    );
  });

  it("does not initialize a legacy account that already has a user key", async () => {
    services.config.getFeatureFlag.mockResolvedValue(false);
    services.key.userKey$.mockReturnValue(of(makeSymmetricCryptoKey<UserKey>(64)));
    await renderNewUser();

    await act(async () => clickButton("continue"));

    expect(services.log.error).toHaveBeenCalledWith(
      "Tried to initialize account with existing user key.",
    );
    expect(services.unlock.unlockWithDecryptedUserKey).not.toHaveBeenCalled();
    expect(services.api.postAccountKeys).not.toHaveBeenCalled();
    expect(services.validation.showError).toHaveBeenCalledWith(
      new Error("Cannot initialize account, keys already exist."),
    );
  });

  it("does not unlock when legacy key-pair generation returns an invalid private key", async () => {
    services.config.getFeatureFlag.mockResolvedValue(false);
    services.key.userKey$.mockReturnValue(of(null));
    jest.spyOn(PureCrypto, "make_aes256_cbc_hmac_key").mockReturnValue({} as never);
    jest.spyOn(SymmetricCryptoKey, "fromSdk").mockReturnValue(makeSymmetricCryptoKey<UserKey>(64));
    services.legacyCrypto.makeKeyPair.mockResolvedValue(["public-key", { encryptedString: null }]);
    await renderNewUser();

    await act(async () => clickButton("continue"));

    expect(services.unlock.unlockWithDecryptedUserKey).not.toHaveBeenCalled();
    expect(services.api.postAccountKeys).not.toHaveBeenCalled();
    expect(services.validation.showError).toHaveBeenCalledWith(
      new Error("Failed to create valid private key."),
    );
  });
});
