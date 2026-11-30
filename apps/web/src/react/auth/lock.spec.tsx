import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { LogoutService } from "@bitwarden/auth/common";
import { InternalPolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { DeviceTrustServiceAbstraction } from "@bitwarden/common/key-management/device-trust/abstractions/device-trust.service.abstraction";
import { EncryptedMigrator } from "@bitwarden/common/key-management/encrypted-migrator/encrypted-migrator.abstraction";
import { InternalMasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { UserId } from "@bitwarden/common/types/guid";
import { UserKey } from "@bitwarden/common/types/key";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { DialogService, ToastService } from "@bitwarden/react-components";
import {
  BiometricsService,
  BiometricsStatus,
  BiometricStateService,
  KeyService,
  UserAsymmetricKeysRegenerationService,
} from "@bitwarden/key-management";
import {
  LockComponentService,
  UnlockOptions,
  WebAuthnPrfUnlockService,
} from "@bitwarden/key-management-ui";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { UnlockEvent, UnlockMethod, UnlockService } from "@bitwarden/unlock";

import { LockPage } from "./lock";

const userId = "user-id" as UserId;
const secondUserId = "second-user" as UserId;
const userKey = {} as UserKey;
const account = { id: userId, email: "user@example.com" } as Account;
const navigate = jest.fn().mockResolvedValue(true);

const options: UnlockOptions = {
  masterPassword: { enabled: true },
  pin: { enabled: false },
  biometrics: { enabled: false, biometricsStatus: BiometricsStatus.PlatformUnsupported },
  prf: { enabled: false },
};

let activeAccount$: BehaviorSubject<Account | null>;
let unlocked$: Subject<UnlockEvent>;

const services = {
  biometrics: { getBiometricsStatusForUser: jest.fn() },
  biometricState: { resetUserPromptCancelled: jest.fn() },
  deviceTrust: { trustDeviceIfRequired: jest.fn() },
  dialogs: { openSimpleDialog: jest.fn() },
  encryptedMigrator: { runMigrations: jest.fn() },
  keys: { hasUserKey: jest.fn(), userKey$: jest.fn() },
  layout: { setAnonLayoutWrapperData: jest.fn() },
  lockComponent: { getAvailableUnlockOptions$: jest.fn() },
  log: { mark: jest.fn(), error: jest.fn(), warning: jest.fn() },
  logout: { logout: jest.fn() },
  masterPassword: { setForceSetPasswordReason: jest.fn() },
  messaging: { send: jest.fn() },
  passwordStrength: { getPasswordStrength: jest.fn() },
  policy: { masterPasswordPolicyOptions$: jest.fn(), evaluateMasterPassword: jest.fn() },
  prf: { isPrfUnlockAvailable: jest.fn(), unlockVaultWithPrf: jest.fn() },
  sync: { fullSync: jest.fn() },
  toast: { showToast: jest.fn() },
  unlock: { unlockWithMasterPassword: jest.fn(), unlockWithDecryptedUserKey: jest.fn() },
  userKeyRegeneration: { regenerateIfNeeded: jest.fn() },
};

function renderPage() {
  const map = new Map<unknown, unknown>([
    [AccountService, { activeAccount$ }],
    [BiometricsService, services.biometrics],
    [BiometricStateService, services.biometricState],
    [DeviceTrustServiceAbstraction, services.deviceTrust],
    [DialogService, services.dialogs],
    [EncryptedMigrator, services.encryptedMigrator],
    [I18nService, { t: (key: string) => key }],
    [KeyService, services.keys],
    [AnonLayoutWrapperDataService, services.layout],
    [LockComponentService, services.lockComponent],
    [LogService, services.log],
    [LogoutService, services.logout],
    [InternalMasterPasswordServiceAbstraction, services.masterPassword],
    [MessagingService, services.messaging],
    [PasswordStrengthServiceAbstraction, services.passwordStrength],
    [InternalPolicyService, services.policy],
    [SyncService, services.sync],
    [ToastService, services.toast],
    [UnlockService, { ...services.unlock, unlocked$ }],
    [UserAsymmetricKeysRegenerationService, services.userKeyRegeneration],
    [WebAuthnPrfUnlockService, services.prf],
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
          <LockPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

async function ready() {
  return await screen.findByLabelText(/masterPass/);
}

async function submit(password = "correct horse") {
  const input = (await ready()) as HTMLInputElement;
  fireEvent.input(input, { target: { value: password } });
  fireEvent.click(screen.getByText("unlock").closest("button")!);
}

describe("unit 20 lock route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    activeAccount$ = new BehaviorSubject<Account | null>(account);
    unlocked$ = new Subject<UnlockEvent>();
    services.keys.hasUserKey.mockResolvedValue(false);
    services.keys.userKey$.mockReturnValue(of(userKey));
    services.lockComponent.getAvailableUnlockOptions$.mockReturnValue(of(options));
    services.biometrics.getBiometricsStatusForUser.mockResolvedValue(
      BiometricsStatus.PlatformUnsupported,
    );
    services.prf.isPrfUnlockAvailable.mockResolvedValue(false);
    services.prf.unlockVaultWithPrf.mockResolvedValue(userKey);
    services.policy.masterPasswordPolicyOptions$.mockReturnValue(of(undefined));
    services.policy.evaluateMasterPassword.mockReturnValue(true);
    services.passwordStrength.getPasswordStrength.mockReturnValue({ score: 4 });
    services.dialogs.openSimpleDialog.mockResolvedValue(false);
    services.sync.fullSync.mockResolvedValue(true);
  });

  it("loads the account, sets its subtitle and renders the master-password form", async () => {
    const view = renderPage();

    expect(view.container.querySelector(".bwi-spinner")).toBeTruthy();
    const input = (await ready()) as HTMLInputElement;
    expect(input.type).toBe("password");
    expect(input.name).toBe("masterPassword");
    expect(input.inputMode).toBe("verbatim");
    expect(screen.getByText("or")).toBeTruthy();
    expect(screen.getByText("logOut")).toBeTruthy();
    expect(services.layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageSubtitle: "user@example.com",
    });
  });

  it("shows the source required-password toast without attempting unlock", async () => {
    renderPage();
    await ready();
    fireEvent.click(screen.getByText("unlock").closest("button")!);

    await waitFor(() =>
      expect(services.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "masterPasswordRequired",
      }),
    );
    expect(services.unlock.unlockWithMasterPassword).not.toHaveBeenCalled();
  });

  it("runs the complete web continuation after master-password unlock", async () => {
    renderPage();
    await submit();

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["vault"]));
    expect(services.unlock.unlockWithMasterPassword).toHaveBeenCalledWith(userId, "correct horse");
    expect(services.keys.userKey$).toHaveBeenCalledWith(userId);
    expect(services.log.mark).toHaveBeenCalledWith("Vault unlocked");
    expect(services.deviceTrust.trustDeviceIfRequired).toHaveBeenCalledWith(userId);
    expect(services.encryptedMigrator.runMigrations).toHaveBeenCalledWith(userId, "correct horse");
    expect(services.messaging.send).toHaveBeenCalledWith("unlocked");
    expect(services.sync.fullSync).toHaveBeenCalledWith(true);
    expect(services.userKeyRegeneration.regenerateIfNeeded).toHaveBeenCalledWith(userId);
  });

  it("logs and shows invalid-master-password when unlock fails", async () => {
    const error = new Error("bad password");
    services.unlock.unlockWithMasterPassword.mockRejectedValueOnce(error);
    renderPage();
    await submit("wrong");

    await waitFor(() =>
      expect(services.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "invalidMasterPassword",
      }),
    );
    expect(services.log.error).toHaveBeenCalledWith(
      "[MasterPasswordLockComponent] Failed to unlock via master password",
      error,
    );
    expect(services.deviceTrust.trustDeviceIfRequired).not.toHaveBeenCalled();
  });

  it("sets the force-password reason when the unlocked password fails policy", async () => {
    services.policy.masterPasswordPolicyOptions$.mockReturnValue(
      of({ enforceOnLogin: true, minComplexity: 3 }),
    );
    services.policy.evaluateMasterPassword.mockReturnValue(false);
    renderPage();
    await submit("weak password");

    await waitFor(() =>
      expect(services.masterPassword.setForceSetPasswordReason).toHaveBeenCalledWith(
        ForceSetPasswordReason.WeakMasterPassword,
        userId,
      ),
    );
    expect(services.passwordStrength.getPasswordStrength).toHaveBeenCalledWith(
      "weak password",
      "user@example.com",
    );
  });

  it("unlocks through PRF and continues from the non-master-password unlock event", async () => {
    services.prf.isPrfUnlockAvailable.mockResolvedValue(true);
    renderPage();

    fireEvent.click((await screen.findByText("unlockWithPasskey")).closest("button")!);
    await waitFor(() =>
      expect(services.unlock.unlockWithDecryptedUserKey).toHaveBeenCalledWith(
        userId,
        userKey,
        UnlockMethod.Prf,
      ),
    );
    act(() => unlocked$.next({ userId, method: UnlockMethod.Prf }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["vault"]));
    expect(services.encryptedMigrator.runMigrations).toHaveBeenCalledWith(userId, null);
    expect(services.policy.masterPasswordPolicyOptions$).not.toHaveBeenCalled();
  });

  it("silently handles a cancelled PRF prompt", async () => {
    services.prf.isPrfUnlockAvailable.mockResolvedValue(true);
    services.prf.unlockVaultWithPrf.mockRejectedValue(new Error("request canceled"));
    renderPage();

    fireEvent.click((await screen.findByText("unlockWithPasskey")).closest("button")!);
    await waitFor(() => expect(services.prf.unlockVaultWithPrf).toHaveBeenCalledWith(userId));
    expect(services.dialogs.openSimpleDialog).not.toHaveBeenCalled();
    expect(services.unlock.unlockWithDecryptedUserKey).not.toHaveBeenCalled();
  });

  it("logs out and returns to the root only after confirmation", async () => {
    services.dialogs.openSimpleDialog.mockResolvedValue(true);
    renderPage();
    await ready();
    fireEvent.click(screen.getByText("logOut").closest("button")!);

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/"]));
    expect(services.dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "logOut" },
      content: { key: "logOutConfirmation" },
      acceptButtonText: { key: "logOut" },
      type: "warning",
    });
    expect(services.logout.logout).toHaveBeenCalledWith(userId, "userInitiated");
  });

  it("forces logout when the web account has no usable unlock method", async () => {
    services.lockComponent.getAvailableUnlockOptions$.mockReturnValue(
      of({ ...options, masterPassword: { enabled: false } }),
    );
    renderPage();

    await waitFor(() =>
      expect(services.logout.logout).toHaveBeenCalledWith(userId, "noUnlockOptionsAvailable"),
    );
    expect(services.log.warning).toHaveBeenCalledWith(
      "[LockComponent] User cannot unlock again. Logging out!",
    );
  });

  it("reinitializes the screen and continuation for an active-account change", async () => {
    renderPage();
    await ready();
    const second = { id: secondUserId, email: "second@example.com" } as Account;

    act(() => activeAccount$.next(second));

    await waitFor(() =>
      expect(services.layout.setAnonLayoutWrapperData).toHaveBeenLastCalledWith({
        pageSubtitle: "second@example.com",
      }),
    );
    expect(services.lockComponent.getAvailableUnlockOptions$).toHaveBeenCalledWith(secondUserId);
    act(() => unlocked$.next({ userId, method: UnlockMethod.Prf }));
    expect(navigate).not.toHaveBeenCalled();
    act(() => unlocked$.next({ userId: secondUserId, method: UnlockMethod.Prf }));
    await waitFor(() =>
      expect(services.deviceTrust.trustDeviceIfRequired).toHaveBeenCalledWith(secondUserId),
    );
  });
});
