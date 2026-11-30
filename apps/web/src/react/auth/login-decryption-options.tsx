import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EMPTY, catchError, firstValueFrom, of } from "rxjs";

import { LoginDecryptionOptionsService } from "@bitwarden/auth/angular/login-decryption-options/login-decryption-options.service";
import {
  LogoutService,
  UserDecryptionOptions,
  UserDecryptionOptionsServiceAbstraction,
} from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { PasswordResetEnrollmentServiceAbstraction } from "@bitwarden/common/auth/abstractions/password-reset-enrollment.service.abstraction";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { AccountCryptographicStateService } from "@bitwarden/common/key-management/account-cryptography/account-cryptographic-state.service";
import { DeviceTrustServiceAbstraction } from "@bitwarden/common/key-management/device-trust/abstractions/device-trust.service.abstraction";
import { SharedUnlockSettingsService } from "@bitwarden/common/key-management/shared-unlock";
import { KeysRequest } from "@bitwarden/common/models/request/keys.request";
import { AppIdService } from "@bitwarden/common/platform/abstractions/app-id.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { RegisterSdkService } from "@bitwarden/common/platform/abstractions/sdk/register-sdk.service";
import { SdkLoadService } from "@bitwarden/common/platform/abstractions/sdk/sdk-load.service";
import { asUuid } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { UserId } from "@bitwarden/common/types/guid";
import { DeviceKey, UserKey } from "@bitwarden/common/types/key";
import { ToastService } from "@bitwarden/react-components";
import { AnonLayoutWrapperDataService } from "@bitwarden/react-core";
import { KeyService } from "@bitwarden/key-management";
import { EncString, LegacyCompatKeyService, SymmetricCryptoKey } from "@bitwarden/legacy-crypto";
import { Button, Checkbox, DialogService, FormControl, Icon } from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";
import {
  PureCrypto,
  OrganizationId as SdkOrganizationId,
  UserId as SdkUserId,
} from "@bitwarden/sdk-internal";
import { UnlockService } from "@bitwarden/unlock";

type PageState = "new-user" | "existing-user";

/** React route port of the web TDE decryption-options flow. */
export function LoginDecryptionOptionsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();

  const accountService = useService(AccountService);
  const accountCryptographicStateService = useService(AccountCryptographicStateService);
  const anonLayoutWrapperDataService = useService(AnonLayoutWrapperDataService);
  const apiService = useService(ApiService);
  const appIdService = useService(AppIdService);
  const authService = useService(AuthService);
  const configService = useService(ConfigService);
  const deviceTrustService = useService(DeviceTrustServiceAbstraction);
  const dialogService = useService(DialogService);
  const i18nService = useService(I18nService);
  const keyService = useService(KeyService);
  const legacyCompatKeyService = useService(LegacyCompatKeyService);
  const logService = useService(LogService);
  const loginDecryptionOptionsService = useService(LoginDecryptionOptionsService);
  const logoutService = useService(LogoutService);
  const organizationApiService = useService(OrganizationApiServiceAbstraction);
  const passwordResetEnrollmentService = useService(PasswordResetEnrollmentServiceAbstraction);
  const registerSdkService = useService(RegisterSdkService);
  const sharedUnlockSettingsService = useService(SharedUnlockSettingsService);
  const ssoLoginService = useService(SsoLoginServiceAbstraction);
  const toastService = useService(ToastService);
  const unlockService = useService(UnlockService);
  const userDecryptionOptionsService = useService(UserDecryptionOptionsServiceAbstraction);
  const validationService = useService(ValidationService);

  const [loading, setLoading] = useState(true);
  const [pageState, setPageState] = useState<PageState>();
  const [rememberDevice, setRememberDevice] = useState(true);
  const [sharedUnlockUserId, setSharedUnlockUserId] = useState<UserId>();
  const [approvalOptions, setApprovalOptions] = useState({
    otherDevice: false,
    admin: false,
    masterPassword: false,
  });

  const activeAccountId = useRef<UserId | undefined>(undefined);
  const newUserOrgId = useRef<string | undefined>(undefined);
  const rememberDeviceRef = useRef(true);
  const persistRevision = useRef(0);
  const sharedUnlockHandled = useRef(false);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const persistRememberDevice = (value: boolean) => {
    const revision = ++persistRevision.current;
    void deviceTrustService.setShouldTrustDevice(activeAccountId.current!, value).catch((error) => {
      // switchMap in the source reports only the latest write and stays subscribed after failure;
      // takeUntilDestroyed drops a failure that settles after the page is left.
      if (revision === persistRevision.current && mounted.current) {
        validationService.showError(error);
      }
    });
  };

  const setRememberDeviceValue = (value: boolean) => {
    rememberDeviceRef.current = value;
    setRememberDevice(value);
    persistRememberDevice(value);
  };

  const navigateToVault = useCallback(async () => {
    await navigate(["/vault"]);
  }, [navigate]);

  const handleMissingEmail = async () => {
    toastService.showToast({
      variant: "error",
      title: null,
      message: i18nService.t("activeUserEmailNotFoundLoggingYouOut"),
    });
    await logoutService.logout(activeAccountId.current!, "missingEmailError");
    await navigate(["/"]);
  };

  const loadNewUserData = async () => {
    setPageState("new-user");
    anonLayoutWrapperDataService.setAnonLayoutWrapperData({
      pageTitle: { key: "loggedInExclamation" },
      pageSubtitle: { key: "rememberThisDeviceToMakeFutureLoginsSeamless" },
    });

    let autoEnrollStatus: Awaited<ReturnType<typeof organizationApiService.getAutoEnrollStatus>>;
    try {
      const organizationIdentifier = await ssoLoginService.getActiveUserOrganizationSsoIdentifier(
        activeAccountId.current!,
      );
      if (organizationIdentifier == null) {
        throw new Error(i18nService.t("ssoIdentifierRequired"));
      }
      autoEnrollStatus = await organizationApiService.getAutoEnrollStatus(organizationIdentifier);
    } catch (error) {
      validationService.showError(error);
      autoEnrollStatus = undefined!;
    }

    // Preserve the source's outer error path when auto-enrollment data could not be resolved.
    newUserOrgId.current = autoEnrollStatus.id;
  };

  const loadExistingUserData = (options: UserDecryptionOptions) => {
    setPageState("existing-user");
    anonLayoutWrapperDataService.setAnonLayoutWrapperData({
      pageTitle: { key: "deviceApprovalRequiredV2" },
      pageSubtitle: { key: "selectAnApprovalOptionBelow" },
    });
    setApprovalOptions({
      otherDevice: options.trustedDeviceOption?.hasLoginApprovingDevice || false,
      admin: options.trustedDeviceOption?.hasAdminApproval || false,
      masterPassword: options.hasMasterPassword || false,
    });
    setSharedUnlockUserId(activeAccountId.current);
  };

  const init = async () => {
    activeAccountId.current = (await firstValueFrom(accountService.activeAccount$))?.id;
    // Keep the source's second independent active-account snapshot.
    const email = (await firstValueFrom(accountService.activeAccount$))?.email;

    if (!email) {
      await handleMissingEmail();
      return;
    }

    const storedRememberDevice = await deviceTrustService.getShouldTrustDevice(
      activeAccountId.current!,
    );
    setRememberDeviceValue(storedRememberDevice ?? true);

    try {
      const options = await firstValueFrom(
        userDecryptionOptionsService.userDecryptionOptionsById$(activeAccountId.current!),
      );
      if (!options?.trustedDeviceOption?.hasAdminApproval && !options?.hasMasterPassword) {
        await loadNewUserData();
      } else {
        loadExistingUserData(options);
      }
    } catch (error) {
      validationService.showError(error);
    } finally {
      setLoading(false);
    }
  };
  const initRef = useRef(init);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void initRef.current();
  }, []);

  // The source subscribes without an error handler, so a status-stream error never breaks the page.
  // Contain it here so useObservable cannot rethrow it into a React error boundary.
  const sharedUnlockStatus$ = useMemo(
    () =>
      sharedUnlockUserId
        ? authService.authStatusFor$(sharedUnlockUserId).pipe(
            catchError((error: unknown) => {
              logService.error(error);
              return EMPTY;
            }),
          )
        : of(AuthenticationStatus.Locked),
    [authService, logService, sharedUnlockUserId],
  );
  const sharedUnlockStatus = useObservable(sharedUnlockStatus$, AuthenticationStatus.Locked);
  useEffect(() => {
    if (
      !sharedUnlockUserId ||
      sharedUnlockStatus !== AuthenticationStatus.Unlocked ||
      sharedUnlockHandled.current
    ) {
      return;
    }
    // take(1) in the source: later Unlocked emissions and StrictMode re-runs are ignored.
    sharedUnlockHandled.current = true;
    void (async () => {
      try {
        await deviceTrustService.trustDevice(sharedUnlockUserId);
        await sharedUnlockSettingsService.setUnlockSharingDisabled(sharedUnlockUserId, false);
        await navigateToVault();
      } catch (error) {
        validationService.showError(error);
      }
    })();
  }, [
    deviceTrustService,
    sharedUnlockSettingsService,
    sharedUnlockStatus,
    sharedUnlockUserId,
    validationService,
    navigateToVault,
  ]);

  const persistUnlockSharingChoice = async () => {
    const trustDevice = rememberDeviceRef.current;
    await sharedUnlockSettingsService.setUnlockSharingDisabled(
      activeAccountId.current!,
      !trustDevice,
    );
    if (!trustDevice) {
      await sharedUnlockSettingsService.setAllowSharingUnlockStateWithDesktop(
        false,
        activeAccountId.current!,
      );
      await sharedUnlockSettingsService.setAllowSharingUnlockStateWithWeb(
        false,
        activeAccountId.current!,
      );
    }
  };

  const initAccount = async (
    userId: UserId,
  ): Promise<{ publicKey: string; privateKey: EncString }> => {
    const existingUserKey = await firstValueFrom(keyService.userKey$(userId));
    if (existingUserKey != null) {
      logService.error("Tried to initialize account with existing user key.");
      throw new Error("Cannot initialize account, keys already exist.");
    }

    await SdkLoadService.Ready;
    const userKey = SymmetricCryptoKey.fromSdk(PureCrypto.make_aes256_cbc_hmac_key()) as UserKey;
    const [publicKey, privateKey] = await legacyCompatKeyService.makeKeyPair(userKey);
    if (privateKey.encryptedString == null) {
      throw new Error("Failed to create valid private key.");
    }
    await accountCryptographicStateService.setAccountCryptographicState(
      { V1: { private_key: privateKey.encryptedString } },
      userId,
    );
    await unlockService.unlockWithDecryptedUserKey(userId, userKey);
    return { publicKey, privateKey };
  };

  const initializeUserCrypto = async () => {
    if (pageState !== "new-user") return;

    try {
      await persistUnlockSharingChoice();
      const useSdkV2Creation = await configService.getFeatureFlag(
        FeatureFlag.PM27279_V2RegistrationTdeJit,
      );
      if (useSdkV2Creation) {
        const userId = activeAccountId.current!;
        const organizationId = newUserOrgId.current!;
        const deviceIdentifier = await appIdService.getAppId();
        const orgKeyResponse = await organizationApiService.getKeys(organizationId);
        const registerResult = await firstValueFrom(
          registerSdkService.registerClient$(userId),
        ).then(async (sdk) => {
          if (!sdk) throw new Error("SDK not available");
          using ref = sdk.take();
          return await ref.value
            .auth()
            .registration()
            .post_keys_for_tde_registration({
              org_id: asUuid<SdkOrganizationId>(organizationId),
              org_public_key: orgKeyResponse.publicKey,
              user_id: asUuid<SdkUserId>(userId),
              device_identifier: deviceIdentifier,
              trust_device: rememberDeviceRef.current,
            });
        });
        if ("V1" in registerResult.account_cryptographic_state) {
          throw new Error("Unexpected V1 account cryptographic state");
        }
        await accountCryptographicStateService.setAccountCryptographicState(
          registerResult.account_cryptographic_state,
          userId,
        );
        await deviceTrustService.setDeviceKey(
          userId,
          SymmetricCryptoKey.fromString(registerResult.device_key) as DeviceKey,
        );
        await unlockService.unlockWithDecryptedUserKey(
          userId,
          SymmetricCryptoKey.fromString(registerResult.user_key),
        );
      } else {
        const { publicKey, privateKey } = await initAccount(activeAccountId.current!);
        await apiService.postAccountKeys(new KeysRequest(publicKey, privateKey.encryptedString));
        await passwordResetEnrollmentService.enroll(newUserOrgId.current!);
        if (rememberDeviceRef.current) {
          await deviceTrustService.trustDevice(activeAccountId.current!);
        }
      }

      toastService.showToast({
        variant: "success",
        title: null,
        message: i18nService.t("accountSuccessfullyCreated"),
      });
      toastService.showToast({
        variant: "success",
        title: null,
        message: i18nService.t("inviteAccepted"),
      });
      await loginDecryptionOptionsService.handleCreateUserSuccess();
      await navigateToVault();
    } catch (error) {
      validationService.showError(error);
    }
  };

  const approveFromOtherDevice = async () => {
    await persistUnlockSharingChoice();
    await navigate(["/login-with-device"]);
  };

  const approveWithMasterPassword = async () => {
    await persistUnlockSharingChoice();
    await navigate(["/lock"], { queryParams: { from: "login-initiated" } });
  };

  const requestAdminApproval = async () => {
    await persistUnlockSharingChoice();
    await navigate(["/admin-approval-requested"]);
  };

  const logOut = async () => {
    const confirmed = await dialogService.openSimpleDialog({
      title: { key: "logOut" },
      content: { key: "logOutConfirmation" },
      acceptButtonText: { key: "logOut" },
      type: "warning",
    });
    const userId = (await firstValueFrom(accountService.activeAccount$))?.id;
    if (confirmed) {
      await logoutService.logout(userId!, "userInitiated");
      await navigate(["/"]);
    }
  };

  if (loading) {
    return (
      <div className="tw-text-center">
        <Icon
          name="bwi-spinner"
          className="bwi-spin bwi-2x tw-text-muted"
          ariaLabel={t("loading")}
        />
      </div>
    );
  }

  return (
    <>
      {/* Angular's formGroup directive suppresses native submission; this form has no submit action. */}
      <form onSubmit={(event) => event.preventDefault()}>
        <FormControl label={t("rememberThisDevice")} hint={t("uncheckIfPublicDevice")}>
          <Checkbox
            checked={rememberDevice}
            onChange={(event) => setRememberDeviceValue(event.target.checked)}
          />
        </FormControl>
      </form>

      {pageState === "new-user" && (
        <Button type="button" buttonType="primary" block action={initializeUserCrypto}>
          {t("continue")}
        </Button>
      )}

      {pageState === "existing-user" && (
        <div className="tw-grid tw-gap-3">
          {approvalOptions.otherDevice && (
            <>
              <Button
                type="button"
                buttonType="primary"
                block
                onClick={() => {
                  void approveFromOtherDevice();
                }}
              >
                {t("approveFromYourOtherDevice")}
              </Button>
              {(approvalOptions.masterPassword || approvalOptions.admin) && (
                <div className="tw-text-center">{t("or")}</div>
              )}
            </>
          )}
          {approvalOptions.masterPassword && (
            <Button
              type="button"
              buttonType="secondary"
              block
              onClick={() => {
                void approveWithMasterPassword();
              }}
            >
              {t("useMasterPassword")}
            </Button>
          )}
          {approvalOptions.admin && (
            <Button
              type="button"
              buttonType="secondary"
              block
              onClick={() => {
                void requestAdminApproval();
              }}
            >
              {t("requestAdminApproval")}
            </Button>
          )}
          <Button
            type="button"
            block
            formButton
            onClick={() => {
              void logOut();
            }}
          >
            {t("logOut")}
          </Button>
        </div>
      )}
    </>
  );
}
