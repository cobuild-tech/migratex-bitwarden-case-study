import { useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { InputPasswordFlow } from "@bitwarden/auth/common";
import { PasswordInputResult } from "@bitwarden/auth/angular/input-password/password-input-result";
import { LogoutService } from "@bitwarden/auth/common";
import { DeactivatedOrg } from "@bitwarden/assets/svg";
import {
  InitializeJitPasswordCredentials,
  SetInitialPasswordCredentials,
  SetInitialPasswordService,
  SetInitialPasswordTdeOffboardingCredentials,
  SetInitialPasswordTdeUserWithPermissionCredentials,
  SetInitialPasswordUserType,
} from "@bitwarden/angular/auth/password-management/set-initial-password/set-initial-password.service.abstraction";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { MasterPasswordPolicyOptions } from "@bitwarden/common/admin-console/models/domain/master-password-policy-options";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { assertNonNullish, assertTruthy } from "@bitwarden/common/auth/utils";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { InternalMasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { ToastService } from "@bitwarden/react-components";
import { AnonLayoutWrapperDataService } from "@bitwarden/react-core";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { Button, Callout, DialogService, Icon } from "@bitwarden/react-components";
import { useI18n, useNavigate, useQueryParams, useService } from "@bitwarden/react-core";

import { InputPassword } from "./input-password";

const PRIMARY_CREATE_ACCOUNT = { key: "createAccount" };
const PRIMARY_SET_PASSWORD = { key: "setPassword" };
const SECONDARY_LOG_OUT = { key: "logOut" };

/** React route port of `SetInitialPasswordComponent`; the shared password form remains hosted. */
export function SetInitialPasswordPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const query = useQueryParams();

  const accountService = useService(AccountService);
  const configService = useService(ConfigService);
  const dialogService = useService(DialogService);
  const i18nService = useService(I18nService);
  const layout = useService(AnonLayoutWrapperDataService);
  const legacyCompatKeyService = useService(LegacyCompatKeyService);
  const logService = useService(LogService);
  const logoutService = useService(LogoutService);
  const masterPasswordService = useService(InternalMasterPasswordServiceAbstraction);
  const organizationApiService = useService(OrganizationApiServiceAbstraction);
  const policyApiService = useService(PolicyApiServiceAbstraction);
  const policyService = useService(PolicyService);
  const setInitialPasswordService = useService(SetInitialPasswordService);
  const ssoLoginService = useService(SsoLoginServiceAbstraction);
  const syncService = useService(SyncService);
  const toastService = useService(ToastService);
  const validationService = useService(ValidationService);

  // Angular's `firstValueFrom(activatedRoute.queryParams)` observes the initial snapshot only.
  const [initialQuery] = useState(query);
  const [initializing, setInitializing] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState<string>();
  const [userId, setUserId] = useState<UserId>();
  const [userType, setUserType] = useState<SetInitialPasswordUserType>();
  const [resetPasswordAutoEnroll, setResetPasswordAutoEnroll] = useState<boolean>();
  const [masterPasswordPolicyOptions, setMasterPasswordPolicyOptions] =
    useState<MasterPasswordPolicyOptions | null>(null);

  const state = useRef({
    email: undefined as string | undefined,
    userId: undefined as UserId | undefined,
    userType: undefined as SetInitialPasswordUserType | undefined,
    orgSsoIdentifier: undefined as string | undefined,
    orgId: undefined as string | undefined,
    resetPasswordAutoEnroll: undefined as boolean | undefined,
  });

  const establishUserType = async (activeUserId: UserId) => {
    const reason = await firstValueFrom(
      masterPasswordService.forceSetPasswordReason$(activeUserId),
    );
    let type: SetInitialPasswordUserType | undefined;

    if (reason === ForceSetPasswordReason.TdeOffboardingUntrustedDevice) {
      type = SetInitialPasswordUserType.OFFBOARDED_TDE_ORG_USER_UNTRUSTED_DEVICE;
      layout.setAnonLayoutWrapperData({
        pageTitle: { key: "unableToCompleteLogin" },
        pageIcon: DeactivatedOrg,
      });
    }
    if (reason === ForceSetPasswordReason.SsoNewJitProvisionedUser) {
      type = SetInitialPasswordUserType.JIT_PROVISIONED_MP_ORG_USER;
      layout.setAnonLayoutWrapperData({
        pageTitle: { key: "joinOrganization" },
        pageSubtitle: { key: "finishJoiningThisOrganizationBySettingAMasterPassword" },
      });
    }
    if (reason === ForceSetPasswordReason.TdeUserWithoutPasswordHasPasswordResetPermission) {
      type = SetInitialPasswordUserType.TDE_ORG_USER_RESET_PASSWORD_PERMISSION_REQUIRES_MP;
      layout.setAnonLayoutWrapperData({
        pageTitle: { key: "setMasterPassword" },
        pageSubtitle: { key: "orgPermissionsUpdatedMustSetPassword" },
      });
    }
    if (reason === ForceSetPasswordReason.TdeOffboarding) {
      type = SetInitialPasswordUserType.OFFBOARDED_TDE_ORG_USER;
      layout.setAnonLayoutWrapperData({
        pageTitle: { key: "setMasterPassword" },
        pageSubtitle: { key: "tdeDisabledMasterPasswordRequired" },
      });
    }
    if (reason === ForceSetPasswordReason.None) {
      await navigate(["/"]);
    }

    state.current.userType = type;
    setUserType(type);
    return type;
  };

  const getOrgInfo = async (activeUserId: UserId, type?: SetInitialPasswordUserType) => {
    if (type === SetInitialPasswordUserType.OFFBOARDED_TDE_ORG_USER) {
      setMasterPasswordPolicyOptions(
        (await firstValueFrom(policyService.masterPasswordPolicyOptions$(activeUserId))) ?? null,
      );
      return;
    }

    const identifier =
      initialQuery.identifier ??
      (await ssoLoginService.getActiveUserOrganizationSsoIdentifier(activeUserId));
    state.current.orgSsoIdentifier = identifier;

    if (identifier != null) {
      try {
        const autoEnrollStatus = await organizationApiService.getAutoEnrollStatus(identifier);
        state.current.orgId = autoEnrollStatus.id;
        state.current.resetPasswordAutoEnroll = autoEnrollStatus.resetPasswordEnabled;
        setResetPasswordAutoEnroll(autoEnrollStatus.resetPasswordEnabled);
        setMasterPasswordPolicyOptions(
          await policyApiService.getMasterPasswordPolicyOptsForOrgUser(autoEnrollStatus.id),
        );
      } catch {
        toastService.showToast({
          variant: "error",
          title: "",
          message: i18nService.t("errorOccurred"),
        });
      }
    }
  };

  const init = async () => {
    await syncService.fullSync(true);
    const account = await firstValueFrom(accountService.activeAccount$);
    if (!account?.id) {
      throw new Error("userId not found. Could not determine user type.");
    }
    state.current.userId = account.id;
    state.current.email = account.email;
    setUserId(account.id);
    setEmail(account.email);

    const type = await establishUserType(account.id);
    await getOrgInfo(account.id, type);
    setInitializing(false);
  };
  const initRef = useRef(init);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void initRef.current();
  }, []);

  const showSuccessToastByUserType = () => {
    if (state.current.userType === SetInitialPasswordUserType.JIT_PROVISIONED_MP_ORG_USER) {
      toastService.showToast({
        variant: "success",
        title: "",
        message: i18nService.t("accountSuccessfullyCreated"),
      });
      toastService.showToast({
        variant: "success",
        title: "",
        message: i18nService.t("inviteAccepted"),
      });
    } else {
      toastService.showToast({
        variant: "success",
        title: "",
        message: i18nService.t("masterPasswordSuccessfullySet"),
      });
    }
  };

  const initializeJitPasswordV2 = async (result: PasswordInputResult) => {
    const ctx = "Could not set initial password for SSO JIT master password encryption user.";
    assertTruthy(result.newPassword, "newPassword", ctx);
    assertTruthy(result.salt, "salt", ctx);
    assertTruthy(state.current.orgSsoIdentifier, "orgSsoIdentifier", ctx);
    assertTruthy(state.current.orgId, "orgId", ctx);
    assertTruthy(state.current.userId, "userId", ctx);
    assertNonNullish(result.newPasswordHint, "newPasswordHint", ctx);
    assertNonNullish(state.current.resetPasswordAutoEnroll, "resetPasswordAutoEnroll", ctx);

    try {
      const credentials: InitializeJitPasswordCredentials = {
        newPasswordHint: result.newPasswordHint,
        orgSsoIdentifier: state.current.orgSsoIdentifier,
        orgId: state.current.orgId as OrganizationId,
        resetPasswordAutoEnroll: state.current.resetPasswordAutoEnroll,
        newPassword: result.newPassword,
        salt: result.salt,
      };
      await setInitialPasswordService.initializePasswordJitPasswordUserV2Encryption(
        credentials,
        state.current.userId,
      );
      showSuccessToastByUserType();
      setSubmitting(false);
      await navigate(["vault"]);
    } catch (error) {
      logService.error("Error setting initial password", error);
      validationService.showError(error);
      setSubmitting(false);
    }
  };

  const setInitialPasswordLegacy = async (result: PasswordInputResult) => {
    const ctx = "Could not set initial password.";
    assertTruthy(result.newMasterKey, "newMasterKey", ctx);
    assertTruthy(result.newServerMasterKeyHash, "newServerMasterKeyHash", ctx);
    assertTruthy(result.kdfConfig, "kdfConfig", ctx);
    assertTruthy(result.newPassword, "newPassword", ctx);
    assertTruthy(result.salt, "salt", ctx);
    assertTruthy(state.current.orgSsoIdentifier, "orgSsoIdentifier", ctx);
    assertTruthy(state.current.orgId, "orgId", ctx);
    assertTruthy(state.current.userType, "userType", ctx);
    assertTruthy(state.current.userId, "userId", ctx);
    assertNonNullish(result.newPasswordHint, "newPasswordHint", ctx);
    assertNonNullish(state.current.resetPasswordAutoEnroll, "resetPasswordAutoEnroll", ctx);

    try {
      const credentials: SetInitialPasswordCredentials = {
        newMasterKey: result.newMasterKey,
        newServerMasterKeyHash: result.newServerMasterKeyHash,
        newPasswordHint: result.newPasswordHint,
        kdfConfig: result.kdfConfig,
        orgSsoIdentifier: state.current.orgSsoIdentifier,
        orgId: state.current.orgId,
        resetPasswordAutoEnroll: state.current.resetPasswordAutoEnroll,
        newPassword: result.newPassword,
        salt: result.salt,
      };
      await setInitialPasswordService.setInitialPassword(
        credentials,
        state.current.userType,
        state.current.userId,
      );
      showSuccessToastByUserType();
      setSubmitting(false);
      await navigate(["vault"]);
    } catch (error) {
      logService.error("Error setting initial password", error);
      validationService.showError(error);
      setSubmitting(false);
    }
  };

  const setInitialPasswordTdeUserWithPermission = async (result: PasswordInputResult) => {
    const ctx =
      "Could not set initial password for TDE user with Manage Account Recovery permission.";
    assertTruthy(result.newPassword, "newPassword", ctx);
    assertTruthy(result.salt, "salt", ctx);
    assertNonNullish(result.kdfConfig, "kdfConfig", ctx);
    assertNonNullish(result.newPasswordHint, "newPasswordHint", ctx);
    assertTruthy(state.current.orgSsoIdentifier, "orgSsoIdentifier", ctx);
    assertTruthy(state.current.orgId, "orgId", ctx);
    assertNonNullish(state.current.resetPasswordAutoEnroll, "resetPasswordAutoEnroll", ctx);
    assertTruthy(state.current.userId, "userId", ctx);

    try {
      const credentials: SetInitialPasswordTdeUserWithPermissionCredentials = {
        newPassword: result.newPassword,
        salt: result.salt,
        kdfConfig: result.kdfConfig,
        newPasswordHint: result.newPasswordHint,
        orgSsoIdentifier: state.current.orgSsoIdentifier,
        orgId: state.current.orgId as OrganizationId,
        resetPasswordAutoEnroll: state.current.resetPasswordAutoEnroll,
      };
      await setInitialPasswordService.setInitialPasswordTdeUserWithPermission(
        credentials,
        state.current.userId,
      );
      showSuccessToastByUserType();
      setSubmitting(false);
      await navigate(["vault"]);
    } catch (error) {
      logService.error("Error setting initial password", error);
      validationService.showError(error);
      setSubmitting(false);
    }
  };

  const setInitialPasswordTdeOffboarding = async (result: PasswordInputResult) => {
    const ctx = "Could not set initial password.";
    assertTruthy(result.newPassword, "newPassword", ctx);
    assertTruthy(result.salt, "salt", ctx);
    assertNonNullish(result.kdfConfig, "kdfConfig", ctx);
    assertNonNullish(result.newPasswordHint, "newPasswordHint", ctx);
    assertTruthy(state.current.userId, "userId", ctx);

    try {
      const credentials: SetInitialPasswordTdeOffboardingCredentials = {
        newPassword: result.newPassword,
        salt: result.salt,
        kdfConfig: result.kdfConfig,
        newPasswordHint: result.newPasswordHint,
      };
      await setInitialPasswordService.setInitialPasswordTdeOffboarding(
        credentials,
        state.current.userId,
      );
      showSuccessToastByUserType();
      await logoutService.logout(state.current.userId, "setInitialPassword");
      await navigate(["/"]);
    } catch (error) {
      logService.error("Error setting initial password during TDE offboarding", error);
      validationService.showError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordFormSubmit = async (result: PasswordInputResult) => {
    setSubmitting(true);
    switch (state.current.userType) {
      case SetInitialPasswordUserType.JIT_PROVISIONED_MP_ORG_USER: {
        if (
          await configService.getFeatureFlag(
            FeatureFlag.EnableAccountEncryptionV2JitPasswordRegistration,
          )
        ) {
          await initializeJitPasswordV2(result);
          return;
        }

        const ctx = "Could not set initial password.";
        assertTruthy(result.newPassword, "newPassword", ctx);
        assertNonNullish(result.kdfConfig, "kdfConfig", ctx);
        assertTruthy(state.current.email, "email", ctx);
        result.newMasterKey = await legacyCompatKeyService.makeMasterKey(
          result.newPassword,
          state.current.email.trim().toLowerCase(),
          result.kdfConfig,
        );
        result.newServerMasterKeyHash = await legacyCompatKeyService.hashMasterKey(
          result.newPassword,
          result.newMasterKey,
        );
        await setInitialPasswordLegacy(result);
        break;
      }
      case SetInitialPasswordUserType.TDE_ORG_USER_RESET_PASSWORD_PERMISSION_REQUIRES_MP:
        await setInitialPasswordTdeUserWithPermission(result);
        break;
      case SetInitialPasswordUserType.OFFBOARDED_TDE_ORG_USER:
        await setInitialPasswordTdeOffboarding(result);
        break;
      default:
        logService.error(
          `Unexpected user type: ${state.current.userType}. Could not set initial password.`,
        );
        validationService.showError("Unexpected user type. Could not set initial password.");
    }
  };
  const submitRef = useRef(handlePasswordFormSubmit);
  useEffect(() => {
    submitRef.current = handlePasswordFormSubmit;
  });

  const logout = async () => {
    const confirmed = await dialogService.openSimpleDialog({
      title: { key: "logOut" },
      content: { key: "logOutConfirmation" },
      acceptButtonText: { key: "logOut" },
      type: "warning",
    });
    if (confirmed && state.current.userId != null) {
      await logoutService.logout(state.current.userId, "userInitiated");
    }
  };
  const logoutRef = useRef(logout);
  useEffect(() => {
    logoutRef.current = logout;
  });

  const inputs = useMemo(
    () => ({
      flow: InputPasswordFlow.SetInitialPasswordAuthedUser,
      email,
      userId,
      loading: submitting,
      masterPasswordPolicyOptions,
      primaryButtonText:
        userType === SetInitialPasswordUserType.OFFBOARDED_TDE_ORG_USER
          ? PRIMARY_SET_PASSWORD
          : PRIMARY_CREATE_ACCOUNT,
      secondaryButtonText: SECONDARY_LOG_OUT,
    }),
    [email, masterPasswordPolicyOptions, submitting, userId, userType],
  );
  const outputs = useMemo(
    () => ({
      onPasswordFormSubmit: (result: PasswordInputResult): void => void submitRef.current(result),
      onSecondaryButtonClick: (): void => void logoutRef.current(),
    }),
    [],
  );

  if (initializing) {
    return (
      <div className="tw-flex tw-items-center tw-justify-center">
        <Icon name="bwi-spinner" className="bwi-spin bwi-3x" ariaLabel={t("loading")} />
      </div>
    );
  }

  if (userType === SetInitialPasswordUserType.OFFBOARDED_TDE_ORG_USER_UNTRUSTED_DEVICE) {
    return (
      <>
        <div className="tw-mt-4" />
        <Callout type="warning">{t("loginOnTrustedDeviceOrAskAdminToAssignPassword")}</Callout>
        <Button type="button" block buttonType="secondary" onClick={(): void => void logout()}>
          {t("logOut")}
        </Button>
      </>
    );
  }

  return (
    <>
      {resetPasswordAutoEnroll && (
        <Callout type="warning" title={t("resetPasswordPolicyAutoEnroll")}>
          {t("resetPasswordAutoEnrollInviteWarning")}
        </Callout>
      )}
      <InputPassword {...inputs} {...outputs} />
    </>
  );
}
