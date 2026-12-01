import { firstValueFrom, lastValueFrom } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { OrganizationBillingMetadataResponse } from "@bitwarden/common/billing/models/response/organization-billing-metadata.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";
import { OrganizationUserStatusType } from "@bitwarden/sdk-internal";

import { OrganizationUserView } from "../../../app/admin-console/organizations/core/views/organization-user.view";
import { DeleteManagedMemberWarningService } from "../../../app/admin-console/organizations/members/services/delete-managed-member/delete-managed-member-warning.service";
// The **/reports/* rule targets the Angular app/reports barrel; this is the React reports folder.
// eslint-disable-next-line no-restricted-imports
import { openEntityEventsDialog } from "../../reports/entity-events-dialog";
import { useVfo1Enabled } from "../access-selector/access-selector";

import {
  AccountRecoveryDialog,
  AccountRecoveryDialogData,
  AccountRecoveryDialogResultType,
} from "./account-recovery-dialog";
import {
  BulkDeleteDialog,
  BulkDeleteDialogData,
  BulkEnableAccessDialogData,
  BulkEnablePrivilegedControlsDialog,
  BulkEnableSecretsManagerDialog,
  BulkRemoveDialog,
  BulkRemoveDialogData,
  BulkRestoreRevokeDialog,
  BulkRestoreRevokeDialogData,
} from "./bulk-action-dialogs";
import { BulkConfirmDialog, BulkConfirmDialogData } from "./bulk-confirm-dialog";
import {
  EditMemberDialog,
  EditMemberDialogParams,
  MemberDialogResult,
  MemberDialogTab,
} from "./edit-member-dialog";
import { InviteMembersDialog, InviteMembersDialogParams } from "./invite-members-dialog";
import { memberName } from "./member-helpers";

export type MemberDialogs = ReturnType<typeof useMemberDialogs>;

const seatedStatuses: OrganizationUserStatusType[] = [
  OrganizationUserStatusType.Accepted,
  OrganizationUserStatusType.Confirmed,
];

/**
 * React port of the Angular `MemberDialogManagerService`: the members page's dialog openers, with
 * the same pre-open checks and results. The bulk progress, reinvite-failure and user-confirm
 * dialogs are opened by `MemberActionsService` itself, since bit-web's provider members page
 * shares it.
 */
export function useMemberDialogs() {
  const dialogs = useService(DialogService);
  const i18n = useService(I18nService);
  const toast = useService(ToastService);
  const deleteWarning = useService(DeleteManagedMemberWarningService);
  const vfo1 = useVfo1Enabled();
  const name = (user: OrganizationUserView) => memberName(user) ?? "";

  /** Enterprise managed-member warning shown once per organization before any delete. */
  const managedMemberWarningAccepted = async (organization: Organization) => {
    const acknowledged = await firstValueFrom(deleteWarning.warningAcknowledged(organization.id));
    if (
      !acknowledged &&
      organization.canManageUsers &&
      organization.productTierType === ProductTierType.Enterprise
    ) {
      return await deleteWarning.showWarning();
    }
    return true;
  };

  const noMasterPasswordConfirmation = (user: OrganizationUserView) =>
    dialogs.openSimpleDialog({
      title: { key: "removeOrgUserNoMasterPasswordTitle" },
      content: { key: "removeOrgUserNoMasterPasswordDesc", placeholders: [name(user)] },
      type: "warning",
    });

  const needsNoMasterPasswordConfirmation = (user: OrganizationUserView) =>
    seatedStatuses.includes(user.status) && user.hasMasterPassword === false;

  const noApplicableUsers = () =>
    toast.showToast({
      variant: "error",
      title: i18n.t("errorOccurred"),
      message: i18n.t("noSelectedUsersApplicable"),
    });

  // TODO(guided-tour removal): drop `showCoachMarks` with the rest of the guided tour.
  const openInviteDialog = async (
    organization: Organization,
    billingMetadata: OrganizationBillingMetadataResponse,
    allUsers: OrganizationUserView[],
    showCoachMarks = false,
  ): Promise<MemberDialogResult> => {
    const ref = dialogs.open<MemberDialogResult, InviteMembersDialogParams>(InviteMembersDialog, {
      data: {
        organizationId: organization.id,
        allOrganizationUsers: allUsers,
        occupiedSeatCount: billingMetadata?.organizationOccupiedSeats ?? 0,
        isOnSecretsManagerStandalone: billingMetadata?.isOnSecretsManagerStandalone ?? false,
        showCoachMarks,
      },
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    return result ?? MemberDialogResult.Canceled;
  };

  const openEditDialog = async (
    user: OrganizationUserView,
    organization: Organization,
    billingMetadata: OrganizationBillingMetadataResponse,
    initialTab: MemberDialogTab = MemberDialogTab.Details,
  ): Promise<MemberDialogResult> => {
    const ref = dialogs.open<MemberDialogResult, EditMemberDialogParams>(EditMemberDialog, {
      data: {
        kind: "Edit",
        name: name(user),
        profileName: user.name,
        email: user.email,
        organizationId: organization.id as OrganizationId,
        organizationUserId: user.id,
        usesKeyConnector: user.usesKeyConnector,
        isOnSecretsManagerStandalone: billingMetadata?.isOnSecretsManagerStandalone ?? false,
        initialTab,
        claimedByOrganization: user.claimedByOrganization,
        hasMasterPassword: user.hasMasterPassword,
      },
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    return result ?? MemberDialogResult.Canceled;
  };

  const openAccountRecoveryDialog = async (
    user: OrganizationUserView,
    organization: Organization,
  ): Promise<AccountRecoveryDialogResultType> => {
    const ref = dialogs.open<AccountRecoveryDialogResultType, AccountRecoveryDialogData>(
      AccountRecoveryDialog,
      {
        data: {
          name: name(user),
          email: user.email,
          organizationId: organization.id as OrganizationId,
          organizationUserId: user.id,
          organizationUserType: user.type,
          twoFactorEnabled: user.twoFactorEnabled,
        },
      },
    );
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    // Angular quirk kept: a dismissed dialog also reports Ok, so the page reloads.
    return result ?? AccountRecoveryDialogResultType.Ok;
  };

  const openBulkConfirmDialog = async (
    organization: Organization,
    users: OrganizationUserView[],
  ): Promise<void> => {
    const ref = dialogs.open<unknown, BulkConfirmDialogData>(BulkConfirmDialog, {
      data: { organization, users },
    });
    await lastValueFrom(ref.closed, { defaultValue: undefined });
  };

  const openBulkRemoveDialog = async (
    organization: Organization,
    users: OrganizationUserView[],
  ): Promise<void> => {
    const ref = dialogs.open<unknown, BulkRemoveDialogData>(BulkRemoveDialog, {
      data: { organizationId: organization.id, users },
    });
    await lastValueFrom(ref.closed, { defaultValue: undefined });
  };

  const openBulkDeleteDialog = async (
    organization: Organization,
    users: OrganizationUserView[],
  ): Promise<void> => {
    if (!(await managedMemberWarningAccepted(organization))) {
      return;
    }
    const ref = dialogs.open<unknown, BulkDeleteDialogData>(BulkDeleteDialog, {
      data: { organizationId: organization.id, users },
    });
    await lastValueFrom(ref.closed, { defaultValue: undefined });
  };

  const openBulkRestoreRevokeDialog = async (
    organization: Organization,
    users: OrganizationUserView[],
    isRevoking: boolean,
  ): Promise<void> => {
    const ref = dialogs.open<unknown, BulkRestoreRevokeDialogData>(BulkRestoreRevokeDialog, {
      data: { organizationId: organization.id, users, isRevoking },
    });
    await lastValueFrom(ref.closed, { defaultValue: undefined });
  };

  const openBulkEnableSecretsManagerDialog = async (
    organization: Organization,
    users: OrganizationUserView[],
  ): Promise<void> => {
    const eligibleUsers = users.filter((ou) => !ou.accessSecretsManager);
    if (eligibleUsers.length === 0) {
      noApplicableUsers();
      return;
    }
    const ref = dialogs.open<unknown, BulkEnableAccessDialogData>(BulkEnableSecretsManagerDialog, {
      data: { orgId: organization.id, users: eligibleUsers },
    });
    await lastValueFrom(ref.closed, { defaultValue: undefined });
  };

  const openBulkActivatePrivilegedControlsDialog = async (
    organization: Organization,
    users: OrganizationUserView[],
  ): Promise<void> => {
    const eligibleUsers = users.filter((ou) => !ou.accessPam);
    if (eligibleUsers.length === 0) {
      noApplicableUsers();
      return;
    }
    const ref = dialogs.open<unknown, BulkEnableAccessDialogData>(
      BulkEnablePrivilegedControlsDialog,
      { data: { orgId: organization.id, users: eligibleUsers } },
    );
    await lastValueFrom(ref.closed, { defaultValue: undefined });
  };

  /** The entity events dialog is shared with reporting. */
  const openEventsDialog = (user: OrganizationUserView, organization: Organization): void => {
    openEntityEventsDialog(dialogs, {
      data: {
        name: name(user),
        organizationId: organization.id,
        entityId: user.id,
        showUser: false,
        entity: "user",
      },
    });
  };

  const openRemoveUserConfirmationDialog = async (user: OrganizationUserView) => {
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "removeUserIdAccess", placeholders: [name(user)] },
      content: {
        key: user.usesKeyConnector
          ? "removeUserConfirmationKeyConnector"
          : "removeOrgUserConfirmation",
      },
      type: "warning",
    });
    if (!confirmed) {
      return false;
    }
    return needsNoMasterPasswordConfirmation(user)
      ? await noMasterPasswordConfirmation(user)
      : true;
  };

  const openRevokeUserConfirmationDialog = async (user: OrganizationUserView) => {
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "revokeAccess", placeholders: [name(user)] },
      content: i18n.t("revokeUserConfirmation"),
      acceptButtonText: { key: "revokeAccess" },
      type: "warning",
    });
    if (!confirmed) {
      return false;
    }
    return needsNoMasterPasswordConfirmation(user)
      ? await noMasterPasswordConfirmation(user)
      : true;
  };

  const openDeleteUserConfirmationDialog = async (
    user: OrganizationUserView,
    organization: Organization,
  ) => {
    if (!(await managedMemberWarningAccepted(organization))) {
      return false;
    }
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "deleteOrganizationUser", placeholders: [name(user)] },
      content: {
        key: vfo1
          ? "deleteOrganizationUserWarningDescSharedFolders"
          : "deleteOrganizationUserWarningDesc",
        placeholders: [name(user)],
      },
      type: "warning",
      acceptButtonText: { key: "delete" },
      cancelButtonText: { key: "cancel" },
    });
    if (confirmed) {
      await deleteWarning.acknowledgeWarning(organization.id);
    }
    return confirmed;
  };

  return {
    openInviteDialog,
    openEditDialog,
    openAccountRecoveryDialog,
    openBulkConfirmDialog,
    openBulkRemoveDialog,
    openBulkDeleteDialog,
    openBulkRestoreRevokeDialog,
    openBulkEnableSecretsManagerDialog,
    openBulkActivatePrivilegedControlsDialog,
    openEventsDialog,
    openRemoveUserConfirmationDialog,
    openRevokeUserConfirmationDialog,
    openDeleteUserConfirmationDialog,
  };
}
