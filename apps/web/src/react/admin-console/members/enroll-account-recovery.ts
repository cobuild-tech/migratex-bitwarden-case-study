import { firstValueFrom, lastValueFrom } from "rxjs";

import {
  OrganizationUserApiService,
  OrganizationUserResetPasswordEnrollmentRequest,
} from "@bitwarden/admin-console/common";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { VerificationWithSecret } from "@bitwarden/common/auth/types/verification";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { SyncService } from "@bitwarden/common/platform/sync";
import { KeyService } from "@bitwarden/key-management";
import { DialogService, ToastService } from "@bitwarden/react-components";

import { OrganizationUserResetPasswordService } from "../../../app/admin-console/organizations/members/services/organization-user-reset-password/organization-user-reset-password.service";
import { openUserVerificationDialog } from "../../auth/user-verification-dialog";

import {
  AccountRecoveryTrustDialog,
  AccountRecoveryTrustDialogData,
} from "./account-recovery-trust-dialog";

export type EnrollAccountRecoveryDeps = {
  dialogs: Pick<DialogService, "open">;
  toast: Pick<ToastService, "showToast">;
  i18n: Pick<I18nService, "t">;
  sync: Pick<SyncService, "fullSync">;
  log: Pick<LogService, "error">;
  userVerification: Pick<UserVerificationService, "buildRequest">;
  resetPassword: Pick<OrganizationUserResetPasswordService, "buildRecoveryKey">;
  organizationUserApi: Pick<
    OrganizationUserApiService,
    "putOrganizationUserResetPasswordEnrollment"
  >;
  organizationApi: Pick<OrganizationApiServiceAbstraction, "getKeys">;
  key: Pick<KeyService, "userKey$">;
  account: Pick<AccountService, "activeAccount$">;
};

/**
 * React port of `EnrollMasterPasswordReset.open`: verifies the user, asks them to trust the
 * organization's public key, then enrolls them in account recovery with a recovery key wrapped
 * by that key.
 */
export async function enrollAccountRecovery(
  deps: EnrollAccountRecoveryDeps,
  organization: Organization,
): Promise<void> {
  const result = await openUserVerificationDialog(deps.dialogs, {
    title: "enrollAccountRecovery",
    calloutOptions: {
      text: "resetPasswordEnrollmentWarning",
      type: "warning",
    },
    verificationType: {
      type: "custom",
      verificationFn: async (secret: VerificationWithSecret) => {
        const activeAccount = await firstValueFrom(deps.account.activeAccount$);
        if (activeAccount == null) {
          throw new Error("No active account found");
        }
        const activeUserId = activeAccount.id;

        const publicKey = Utils.fromB64ToArray(
          (await deps.organizationApi.getKeys(organization.id)).publicKey,
        );

        const request =
          await deps.userVerification.buildRequest<OrganizationUserResetPasswordEnrollmentRequest>(
            secret,
          );
        const trustRef = deps.dialogs.open<boolean, AccountRecoveryTrustDialogData>(
          AccountRecoveryTrustDialog,
          { data: { name: organization.name, orgId: organization.id, publicKey } },
        );
        const trusted = await lastValueFrom(trustRef.closed, { defaultValue: undefined });
        if (trusted !== true) {
          throw new Error("Organization not trusted, aborting user key rotation");
        }

        const trustedOrgPublicKeys = [publicKey];
        const userKey = await firstValueFrom(deps.key.userKey$(activeUserId));
        if (userKey == null) {
          throw new Error("No user key found");
        }

        request.resetPasswordKey = await deps.resetPassword.buildRecoveryKey(
          organization.id,
          userKey,
          trustedOrgPublicKeys,
        );

        // The enrollment endpoint is gated by a server-side check of the master password hash.
        await deps.organizationUserApi.putOrganizationUserResetPasswordEnrollment(
          organization.id,
          organization.userId,
          request,
        );
        return true;
      },
    },
  });

  if (result.userAction === "cancel" || !result.verificationSuccess) {
    return;
  }

  try {
    deps.toast.showToast({
      variant: "success",
      message: deps.i18n.t("enrollPasswordResetSuccess"),
    });
    await deps.sync.fullSync(true);
  } catch (e) {
    deps.log.error(e);
  }
}
