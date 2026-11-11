import { useMemo, useRef, useState } from "react";
import { map, of, switchMap } from "rxjs";

import { InputPasswordComponent, InputPasswordFlow } from "@bitwarden/auth/angular";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { OrganizationUserType, PolicyType } from "@bitwarden/common/admin-console/enums";
import { MasterPasswordPolicyOptions } from "@bitwarden/common/admin-console/models/domain/master-password-policy-options";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Button,
  Checkbox,
  Dialog,
  FormControl,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { OrganizationUserResetPasswordService } from "../../../app/admin-console/organizations/members/services/organization-user-reset-password/organization-user-reset-password.service";
import { AngularComponentHost } from "../../angular-component-host";

export type AccountRecoveryDialogData = {
  name: string;
  email: string;
  organizationUserId: string;
  organizationId: OrganizationId;
  organizationUserType: OrganizationUserType;
  twoFactorEnabled: boolean;
};

export const AccountRecoveryDialogResultType = {
  Ok: "ok",
} as const;

export type AccountRecoveryDialogResultType =
  (typeof AccountRecoveryDialogResultType)[keyof typeof AccountRecoveryDialogResultType];

/** React port of the organization member account-recovery dialog. */
export function AccountRecoveryDialog() {
  const { t } = useI18n();
  const data = useDialogData<AccountRecoveryDialogData>();
  const ref = useDialogRef<AccountRecoveryDialogResultType>();
  const accountService = useService(AccountService);
  const policyService = useService(PolicyService);
  const resetPasswordService = useService(OrganizationUserResetPasswordService);
  const toastService = useService(ToastService);

  const targetUserExemptFromPolicies =
    data.organizationUserType === OrganizationUserType.Owner ||
    data.organizationUserType === OrganizationUserType.Admin;
  const [resetMasterPassword, setResetMasterPassword] = useState(true);
  const [resetTwoFactor, setResetTwoFactor] = useState(false);
  const inputPassword = useRef<InputPasswordComponent | null>(null);

  const masterPasswordPolicyOptions$ = useMemo(
    () =>
      targetUserExemptFromPolicies
        ? of(undefined)
        : accountService.activeAccount$.pipe(
            getUserId,
            switchMap((userId) =>
              policyService.policies$(userId).pipe(
                map((policies) =>
                  policies.filter(
                    (policy) =>
                      policy.type === PolicyType.MasterPassword &&
                      policy.enabled &&
                      policy.organizationId === data.organizationId,
                  ),
                ),
                switchMap((policies) =>
                  policyService.masterPasswordPolicyOptions$(userId, policies),
                ),
              ),
            ),
          ),
    [accountService, data.organizationId, policyService, targetUserExemptFromPolicies],
  );
  const twoFactorPolicyEnabled$ = useMemo(
    () =>
      targetUserExemptFromPolicies
        ? of(false)
        : accountService.activeAccount$.pipe(
            getUserId,
            switchMap((userId) => policyService.policies$(userId)),
            map((policies) =>
              policies.some(
                (policy) =>
                  policy.type === PolicyType.TwoFactorAuthentication &&
                  policy.enabled &&
                  policy.organizationId === data.organizationId,
              ),
            ),
          ),
    [accountService, data.organizationId, policyService, targetUserExemptFromPolicies],
  );
  const masterPasswordPolicyOptions = useObservable<MasterPasswordPolicyOptions | undefined>(
    masterPasswordPolicyOptions$,
    undefined,
  );
  const twoFactorPolicyEnabled = useObservable(twoFactorPolicyEnabled$, false);

  const passwordInputs = useMemo(
    () => ({
      flow: InputPasswordFlow.ChangePasswordDelegation,
      masterPasswordPolicyOptions,
    }),
    [masterPasswordPolicyOptions],
  );

  const submit = async () => {
    let newPassword: string | undefined;
    if (resetMasterPassword) {
      if (inputPassword.current == null) {
        throw new Error("InputPasswordComponent is not initialized");
      }
      const result = await inputPassword.current.submit();
      if (result == null) {
        return;
      }
      newPassword = result.newPassword;
    }

    await resetPasswordService.recoverAccount({
      organizationUserId: data.organizationUserId,
      organizationId: data.organizationId,
      resetMasterPassword,
      resetTwoFactor,
      newMasterPassword: newPassword,
      email: data.email,
    });
    toastService.showToast({
      variant: "success",
      title: "",
      message: t("recoverAccountSuccess"),
    });
    await ref.close(AccountRecoveryDialogResultType.Ok);
  };

  return (
    <Dialog
      title={t("recoverAccount")}
      subtitle={data.email}
      footer={
        <>
          <Button
            type="button"
            buttonType="primary"
            action={submit}
            disabled={!resetMasterPassword && !resetTwoFactor}
          >
            {t("save")}
          </Button>
          <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
            {t("cancel")}
          </Button>
        </>
      }
    >
      <p>{t("recoverAccountWarning")}</p>
      <form className="tw-flex tw-flex-col tw-gap-2">
        <FormControl label={t("resetMasterPassword")}>
          <Checkbox
            checked={resetMasterPassword}
            onChange={(event) => setResetMasterPassword(event.target.checked)}
          />
        </FormControl>

        {resetMasterPassword && (
          <AngularComponentHost
            component={InputPasswordComponent}
            inputs={passwordInputs}
            onComponentRef={(instance) => {
              inputPassword.current = instance;
            }}
          />
        )}

        <FormControl
          label={t("resetTwoStepLogin")}
          hint={twoFactorPolicyEnabled ? t("resetTwoStepLoginDesc") : undefined}
        >
          <Checkbox
            checked={resetTwoFactor}
            disabled={!data.twoFactorEnabled}
            onChange={(event) => setResetTwoFactor(event.target.checked)}
          />
        </FormControl>
      </form>
    </Dialog>
  );
}
