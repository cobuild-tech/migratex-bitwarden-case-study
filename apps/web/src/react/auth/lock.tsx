import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { firstValueFrom, Subscription } from "rxjs";

import { LogoutService } from "@bitwarden/auth/common";
import { InternalPolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { MasterPasswordPolicyOptions } from "@bitwarden/common/admin-console/models/domain/master-password-policy-options";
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
import { ToastService } from "@bitwarden/react-components";
import { AnonLayoutWrapperDataService } from "@bitwarden/react-core";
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
} from "@bitwarden/key-management-ui/lock/services/lock-component.service";
import { WebAuthnPrfUnlockService } from "@bitwarden/key-management-ui/lock/services/webauthn-prf-unlock.service";
import {
  Button,
  BUTTON_SPINNER_DELAY_MS,
  DialogService,
  FormField,
  Input,
  PasswordInputToggle,
  SubmitForm,
  useAutofocus,
  useControlState,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";
import { UnlockMethod, UnlockService } from "@bitwarden/unlock";

const temporarilyUnavailableBiometrics = [
  BiometricsStatus.HardwareUnavailable,
  BiometricsStatus.DesktopDisconnected,
  BiometricsStatus.NotEnabledInConnectedDesktopApp,
];

type AfterUnlockActions = { passwordEvaluation?: { masterPassword: string } };

/** Web implementation of `#/lock`. Web exposes master-password and WebAuthn PRF unlock only. */
export function LockPage() {
  const { t } = useI18n();
  const navigate = useNavigate();

  const accounts = useService(AccountService);
  const biometrics = useService(BiometricsService);
  const biometricState = useService(BiometricStateService);
  const deviceTrust = useService(DeviceTrustServiceAbstraction);
  const dialogs = useService(DialogService);
  const encryptedMigrator = useService(EncryptedMigrator);
  const i18n = useService(I18nService);
  const keys = useService(KeyService);
  const layout = useService(AnonLayoutWrapperDataService);
  const lockComponent = useService(LockComponentService);
  const log = useService(LogService);
  const logout = useService(LogoutService);
  const masterPasswordService = useService(InternalMasterPasswordServiceAbstraction);
  const messaging = useService(MessagingService);
  const passwordStrength = useService(PasswordStrengthServiceAbstraction);
  const policy = useService(InternalPolicyService);
  const sync = useService(SyncService);
  const toast = useService(ToastService);
  const unlock = useService(UnlockService);
  const userKeyRegeneration = useService(UserAsymmetricKeysRegenerationService);

  const [activeAccount, setActiveAccount] = useState<Account | null>(null);
  const activeAccountRef = useRef<Account | null>(null);
  const [unlockOptions, setUnlockOptions] = useState<UnlockOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const loadingRef = useRef(true);
  const enforcedMasterPasswordOptions = useRef<MasterPasswordPolicyOptions | undefined>(undefined);

  const [masterPassword, setMasterPassword] = useState("");
  const [touchVersion, setTouchVersion] = useState(0);
  const passwordControl = useControlState({
    value: masterPassword,
    validators: [Validators.required],
    touchAllVersion: touchVersion,
  });
  const passwordInput = useRef<HTMLInputElement | null>(null);
  useAutofocus(passwordInput);

  const continueAfterSettingUserKey = useCallback(
    async (afterUnlockActions: AfterUnlockActions = {}) => {
      const account = activeAccountRef.current;
      if (account == null) {
        throw new Error("No active user.");
      }

      log.mark("Vault unlocked");
      await deviceTrust.trustDeviceIfRequired(account.id);
      await biometricState.resetUserPromptCancelled(account.id);

      try {
        await encryptedMigrator.runMigrations(
          account.id,
          afterUnlockActions.passwordEvaluation?.masterPassword ?? null,
        );
      } catch {
        // Unlock must not be blocked by an encrypted-data migration failure.
      }

      messaging.send("unlocked");

      if (afterUnlockActions.passwordEvaluation) {
        try {
          if (enforcedMasterPasswordOptions.current === undefined) {
            enforcedMasterPasswordOptions.current = await firstValueFrom(
              policy.masterPasswordPolicyOptions$(account.id),
            );
          }

          const options = enforcedMasterPasswordOptions.current;
          if (options?.enforceOnLogin) {
            const score = passwordStrength.getPasswordStrength(
              afterUnlockActions.passwordEvaluation.masterPassword,
              account.email,
            )?.score;
            const accepted = policy.evaluateMasterPassword(
              score,
              afterUnlockActions.passwordEvaluation.masterPassword,
              options,
            );
            if (!accepted) {
              await masterPasswordService.setForceSetPasswordReason(
                ForceSetPasswordReason.WeakMasterPassword,
                account.id,
              );
            }
          }
        } catch (error) {
          log.error(error);
        }
      }

      await sync.fullSync(true);
      await userKeyRegeneration.regenerateIfNeeded(account.id);
      await navigate(["vault"]);
    },
    [
      biometricState,
      deviceTrust,
      encryptedMigrator,
      log,
      masterPasswordService,
      messaging,
      navigate,
      passwordStrength,
      policy,
      sync,
      userKeyRegeneration,
    ],
  );

  useEffect(() => {
    let disposed = false;
    let accountRun = 0;
    let unlockedSubscription: Subscription | null = null;

    // Account changes are commands that reset and rebuild the whole unlock flow.
    // eslint-disable-next-line no-restricted-syntax
    const accountSubscription = accounts.activeAccount$.subscribe((account) => {
      const run = ++accountRun;
      unlockedSubscription?.unsubscribe();
      unlockedSubscription = null;
      activeAccountRef.current = account;
      setActiveAccount(account);
      setLoading(true);
      loadingRef.current = true;
      setUnlockOptions(null);
      enforcedMasterPasswordOptions.current = undefined;
      setMasterPassword("");

      if (account == null) {
        return;
      }

      void (async () => {
        if (await keys.hasUserKey(account.id)) {
          if (!disposed && run === accountRun) {
            setLoading(false);
            loadingRef.current = false;
          }
          return;
        }

        layout.setAnonLayoutWrapperData({ pageSubtitle: account.email });
        const options = await firstValueFrom(lockComponent.getAvailableUnlockOptions$(account.id));
        if (disposed || run !== accountRun) return;

        setUnlockOptions(options);

        if (!options?.masterPassword.enabled && !options?.pin.enabled) {
          const canUseBiometrics = [
            BiometricsStatus.Available,
            ...temporarilyUnavailableBiometrics,
          ].includes(await biometrics.getBiometricsStatusForUser(account.id));
          if (!canUseBiometrics) {
            log.warning("[LockComponent] User cannot unlock again. Logging out!");
            await logout.logout(account.id, "noUnlockOptionsAvailable");
            if (!disposed && run === accountRun) {
              setLoading(false);
              loadingRef.current = false;
            }
            return;
          }
        }

        // Unlock events trigger the imperative post-unlock sequence exactly once per account.
        // eslint-disable-next-line no-restricted-syntax
        unlockedSubscription = unlock.unlocked$.subscribe((event) => {
          if (event.userId === account.id && event.method !== UnlockMethod.MasterPassword) {
            unlockedSubscription?.unsubscribe();
            unlockedSubscription = null;
            void continueAfterSettingUserKey();
          }
        });

        setLoading(false);
        loadingRef.current = false;
      })();
    });

    const poll = window.setInterval(() => {
      const account = activeAccountRef.current;
      if (loadingRef.current || account == null) return;
      void firstValueFrom(lockComponent.getAvailableUnlockOptions$(account.id)).then((options) => {
        if (disposed || activeAccountRef.current?.id !== account.id) return;
        setUnlockOptions(options);
      });
    }, 1000);

    return () => {
      disposed = true;
      accountSubscription.unsubscribe();
      unlockedSubscription?.unsubscribe();
      window.clearInterval(poll);
    };
  }, [
    accounts,
    biometrics,
    continueAfterSettingUserKey,
    keys,
    layout,
    lockComponent,
    log,
    logout,
    unlock,
  ]);

  const submitMasterPassword = async () => {
    setTouchVersion((version) => version + 1);
    const account = activeAccountRef.current;
    if (!masterPassword || account == null) {
      toast.showToast({
        variant: "error",
        title: i18n.t("errorOccurred"),
        message: i18n.t("masterPasswordRequired"),
      });
      return;
    }

    await new Promise<void>((resolve) => window.setTimeout(resolve, BUTTON_SPINNER_DELAY_MS));
    await new Promise<void>((resolve) => requestAnimationFrame(() => window.setTimeout(resolve)));

    try {
      await unlock.unlockWithMasterPassword(account.id, masterPassword);
      const userKey = await firstValueFrom(keys.userKey$(account.id));
      if (!userKey) {
        log.error(
          "[MasterPasswordLockComponent] Failed to retrieve user key after master password unlock",
        );
        throw new Error("Failed to retrieve user key");
      }
    } catch (error) {
      log.error("[MasterPasswordLockComponent] Failed to unlock via master password", error);
      toast.showToast({
        variant: "error",
        title: i18n.t("errorOccurred"),
        message: i18n.t("invalidMasterPassword"),
      });
      return;
    }

    // Angular emits this from the master-password child after its unlock try/catch has completed;
    // continuation failures must not be mislabeled as an invalid master password.
    await continueAfterSettingUserKey({ passwordEvaluation: { masterPassword } });
  };

  const logOut = async () => {
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "logOut" },
      content: { key: "logOutConfirmation" },
      acceptButtonText: { key: "logOut" },
      type: "warning",
    });
    const account = activeAccountRef.current;
    if (confirmed && account != null) {
      await logout.logout(account.id, "userInitiated");
      await navigate(["/"]);
    }
  };

  if (loading || unlockOptions == null) {
    return (
      <div className="tw-flex tw-items-center tw-justify-center">
        <i className="bwi bwi-spinner bwi-spin bwi-3x" aria-hidden="true" />
      </div>
    );
  }

  if (!unlockOptions.masterPassword.enabled) {
    return null;
  }

  return (
    <SubmitForm onSubmit={submitMasterPassword}>
      <FormField
        label={t("masterPass")}
        control={passwordControl.state}
        controlId="masterPassword"
        suffix={<PasswordInputToggle type="button" />}
      >
        <Input
          id="masterPassword"
          ref={passwordInput}
          type="password"
          name="masterPassword"
          className="tw-font-mono"
          required
          inputMode={"verbatim" as "text"}
          value={masterPassword}
          control={passwordControl.state}
          onInput={(event: FormEvent<HTMLInputElement>) =>
            setMasterPassword(event.currentTarget.value)
          }
          onBlur={passwordControl.markAsTouched}
        />
      </FormField>

      <div className="tw-flex tw-flex-col tw-space-y-3">
        <Button type="submit" formButton buttonType="primary" block>
          {t("unlock")}
        </Button>
        <p className="tw-text-center">{t("or")}</p>
        <PrfUnlockButton
          accountId={activeAccount?.id ?? null}
          onUnlock={async (userKey) => {
            const account = activeAccountRef.current;
            if (account == null) throw new Error("No active user.");
            await unlock.unlockWithDecryptedUserKey(account.id, userKey, UnlockMethod.Prf);
          }}
        />
        <Button type="button" formButton block onClick={(): void => void logOut()}>
          {t("logOut")}
        </Button>
      </div>
    </SubmitForm>
  );
}

function PrfUnlockButton({
  accountId,
  onUnlock,
}: {
  accountId: UserId | null;
  onUnlock: (userKey: UserKey) => Promise<void>;
}) {
  const { t } = useI18n();
  const dialogs = useService(DialogService);
  const i18n = useService(I18nService);
  const log = useService(LogService);
  const prf = useService(WebAuthnPrfUnlockService);
  const [available, setAvailable] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  useEffect(() => {
    let disposed = false;
    if (accountId == null) return;
    void prf.isPrfUnlockAvailable(accountId).then((value) => {
      if (!disposed) setAvailable(value);
    });
    return () => {
      disposed = true;
    };
  }, [accountId, prf]);

  if (!available || accountId == null) return null;

  const unlockViaPrf = async () => {
    setUnlocking(true);
    let userKey: UserKey;
    try {
      userKey = await prf.unlockVaultWithPrf(accountId);
    } catch (error) {
      log.error("[UnlockViaPrfComponent] Failed to unlock via PRF:", error);
      let errorMessage = i18n.t("unexpectedError");
      if (error instanceof Error) {
        if (error.message.includes("No PRF credentials")) {
          errorMessage = i18n.t("noPrfCredentialsAvailable");
        } else if (error.message.includes("canceled")) {
          setUnlocking(false);
          return;
        }
      }
      try {
        await dialogs.openSimpleDialog({
          title: { key: "error" },
          content: errorMessage,
          acceptButtonText: { key: "ok" },
          type: "danger",
        });
      } finally {
        setUnlocking(false);
      }
      return;
    }

    try {
      // The Angular child emits after its own PRF error boundary. Keep parent unlock failures out
      // of the passkey-specific dialog path.
      await onUnlock(userKey);
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <Button
      type="button"
      formButton
      buttonType="secondary"
      block
      startIcon="bwi-passkey"
      disabled={unlocking}
      loading={unlocking}
      data-testid="unlock-with-passkey-button"
      onClick={(): void => void unlockViaPrf()}
    >
      {t("unlockWithPasskey")}
    </Button>
  );
}
