import { useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  ChangePasswordService,
  InvalidCurrentPasswordError,
} from "@bitwarden/angular/auth/password-management/change-password/change-password.service.abstraction";
import { InputPasswordFlow, LogoutService } from "@bitwarden/auth/common";
import { PasswordInputResult } from "@bitwarden/auth/angular/input-password/password-input-result";
import { LockIcon } from "@bitwarden/assets/svg";
import { MasterPasswordPolicyOptions } from "@bitwarden/common/admin-console/models/domain/master-password-policy-options";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { InternalMasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { UserId } from "@bitwarden/common/types/guid";
import { ToastService, Callout, DialogService, Icon } from "@bitwarden/react-components";
import {
  AnonLayoutWrapperDataService,
  useI18n,
  useNavigate,
  useService,
} from "@bitwarden/react-core";

import { InputPassword } from "./input-password";

const PRIMARY_CHANGE_PASSWORD = { key: "changeMasterPassword" };
const SECONDARY_LOG_OUT = { key: "logOut" };

/** React route port of `ChangePasswordComponent`; the shared password form remains hosted. */
export function ChangePasswordPage({
  flow = InputPasswordFlow.ChangePassword,
}: {
  flow?: InputPasswordFlow;
} = {}) {
  const { t } = useI18n();
  const navigate = useNavigate();

  const accountService = useService(AccountService);
  const changePasswordService = useService(ChangePasswordService);
  const dialogService = useService(DialogService);
  const i18nService = useService(I18nService);
  const layout = useService(AnonLayoutWrapperDataService);
  const logService = useService(LogService);
  const logoutService = useService(LogoutService);
  const masterPasswordService = useService(InternalMasterPasswordServiceAbstraction);
  const organizationInviteService = useService(OrganizationInviteService);
  const toastService = useService(ToastService);

  const [initializing, setInitializing] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState<string>();
  const [userId, setUserId] = useState<UserId>();
  const [policy, setPolicy] = useState<MasterPasswordPolicyOptions>();
  const [forceReason, setForceReason] = useState(ForceSetPasswordReason.None);
  const state = useRef<{
    account: Account | null;
    userId?: UserId;
    forceReason: ForceSetPasswordReason;
  }>({ account: null, forceReason: ForceSetPasswordReason.None });

  const init = async () => {
    const account = await firstValueFrom(accountService.activeAccount$);
    if (!account) {
      throw new Error("No active active account found while trying to change passwords.");
    }
    if (!account.id) {
      throw new Error("userId not found");
    }

    state.current.account = account;
    state.current.userId = account.id;
    setEmail(account.email);
    setUserId(account.id);
    setPolicy(await changePasswordService.resolveMasterPasswordPolicyOptions(account.id));

    const reason = await firstValueFrom(masterPasswordService.forceSetPasswordReason$(account.id));
    state.current.forceReason = reason;
    setForceReason(reason);

    if (reason === ForceSetPasswordReason.AdminForcePasswordReset) {
      layout.setAnonLayoutWrapperData({
        pageIcon: LockIcon,
        pageTitle: { key: "updateMasterPassword" },
        pageSubtitle: { key: "accountRecoveryUpdateMasterPasswordSubtitle" },
      });
    } else if (reason === ForceSetPasswordReason.WeakMasterPassword) {
      layout.setAnonLayoutWrapperData({
        pageIcon: LockIcon,
        pageTitle: { key: "updateMasterPassword" },
        pageSubtitle: { key: "updateMasterPasswordSubtitle" },
        maxWidth: "lg",
      });
    }
    setInitializing(false);
  };
  const initRef = useRef(init);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void initRef.current();
  }, []);

  const submit = async (result: PasswordInputResult) => {
    setSubmitting(true);
    try {
      if (result.rotateUserKey) {
        if (!state.current.account) throw new Error("activeAccount not found");
        await changePasswordService.changePasswordAndRotateUserKey(result, state.current.account);
        return;
      }
      if (!state.current.userId) throw new Error("userId not found");

      if (state.current.forceReason === ForceSetPasswordReason.AdminForcePasswordReset) {
        await changePasswordService.changePasswordForAccountRecovery(result, state.current.userId);
      } else {
        await changePasswordService.changePassword(result, state.current.userId);
      }

      toastService.showToast({
        variant: "success",
        message: i18nService.t("masterPasswordChanged"),
      });
      await logoutService.logout(state.current.userId, "passwordChanged");
      if (changePasswordService.shouldNavigateToRoot()) {
        await navigate(["/"]);
      }
      changePasswordService.closeBrowserExtensionPopout?.();
    } catch (error) {
      logService.error(error);
      toastService.showToast({
        variant: "error",
        message: i18nService.t(
          error instanceof InvalidCurrentPasswordError ? "invalidMasterPassword" : "errorOccurred",
        ),
      });
    } finally {
      setSubmitting(false);
    }
  };
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });

  const logOut = async () => {
    const confirmed = await dialogService.openSimpleDialog({
      title: { key: "logOut" },
      content: { key: "logOutConfirmation" },
      acceptButtonText: { key: "logOut" },
      type: "warning",
    });
    if (confirmed && state.current.userId != null) {
      await organizationInviteService.clearOrganizationInvite();
      await changePasswordService.clearDeeplinkState?.();
      await logoutService.logout(state.current.userId, "userInitiated");
    }
  };
  const logoutRef = useRef(logOut);
  useEffect(() => {
    logoutRef.current = logOut;
  });

  const showLogout =
    forceReason === ForceSetPasswordReason.AdminForcePasswordReset ||
    forceReason === ForceSetPasswordReason.WeakMasterPassword;
  const inputs = useMemo(
    () => ({
      flow,
      email,
      userId,
      loading: submitting,
      masterPasswordPolicyOptions: policy,
      inlineButtons: true,
      primaryButtonText: PRIMARY_CHANGE_PASSWORD,
      secondaryButtonText: showLogout ? SECONDARY_LOG_OUT : undefined,
    }),
    [email, flow, policy, showLogout, submitting, userId],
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
      <Icon name="bwi-spinner" className="bwi-spin bwi-2x tw-text-muted" ariaLabel={t("loading")} />
    );
  }

  return (
    <>
      {forceReason !== ForceSetPasswordReason.AdminForcePasswordReset && (
        <Callout type="warning">{t("changePasswordWarning")}</Callout>
      )}
      <InputPassword {...inputs} {...outputs} />
    </>
  );
}
