import { mock, MockProxy } from "jest-mock-extended";
import { createElement } from "react";
import { of } from "rxjs";

import {
  OrganizationUserStatusType,
  OrganizationUserType,
} from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { OrganizationBillingMetadataResponse } from "@bitwarden/common/billing/models/response/organization-billing-metadata.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { DialogService, ToastService } from "@bitwarden/react-components";

import { OrganizationUserView } from "../../../app/admin-console/organizations/core/views/organization-user.view";
import { DeleteManagedMemberWarningService } from "../../../app/admin-console/organizations/members/services/delete-managed-member/delete-managed-member-warning.service";
import { renderWithServices } from "../../billing/billing-test-utils";
import { EntityEventsDialog } from "../../reports/entity-events-dialog";

import { AccountRecoveryDialog } from "./account-recovery-dialog";
import {
  BulkDeleteDialog,
  BulkEnablePrivilegedControlsDialog,
  BulkEnableSecretsManagerDialog,
  BulkRemoveDialog,
  BulkRestoreRevokeDialog,
} from "./bulk-action-dialogs";
import { BulkConfirmDialog } from "./bulk-confirm-dialog";
import { EditMemberDialog, MemberDialogResult, MemberDialogTab } from "./edit-member-dialog";
import { InviteMembersDialog } from "./invite-members-dialog";
import { MemberDialogs, useMemberDialogs } from "./use-member-dialogs";

/** Port of `member-dialog-manager.service.spec.ts` (the Angular `MemberDialogManagerService`). */
describe("useMemberDialogs", () => {
  let dialogService: MockProxy<DialogService>;
  let i18nService: MockProxy<I18nService>;
  let toastService: MockProxy<ToastService>;
  let deleteManagedMemberWarningService: MockProxy<DeleteManagedMemberWarningService>;
  let vfo1: boolean;

  let mockOrganization: Organization;
  let mockUser: OrganizationUserView;
  let mockBillingMetadata: OrganizationBillingMetadataResponse;

  const closedWith = (value: unknown) =>
    dialogService.open.mockReturnValue({ closed: of(value) } as never);

  function renderDialogs(): MemberDialogs {
    let dialogs!: MemberDialogs;
    function Probe() {
      dialogs = useMemberDialogs();
      return null;
    }
    renderWithServices(createElement(Probe), [
      [DialogService, dialogService],
      [I18nService, i18nService],
      [ToastService, toastService],
      [DeleteManagedMemberWarningService, deleteManagedMemberWarningService],
      [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
    ]);
    return dialogs;
  }

  beforeEach(() => {
    dialogService = mock<DialogService>();
    i18nService = mock<I18nService>();
    toastService = mock<ToastService>();
    deleteManagedMemberWarningService = mock<DeleteManagedMemberWarningService>();
    vfo1 = false;

    mockOrganization = {
      id: "org-id",
      canManageUsers: true,
      productTierType: ProductTierType.Enterprise,
    } as Organization;

    mockUser = {
      id: "user-id",
      email: "test@example.com",
      name: "Test User",
      type: OrganizationUserType.User,
      usesKeyConnector: false,
      status: OrganizationUserStatusType.Confirmed,
      hasMasterPassword: true,
      accessSecretsManager: false,
      claimedByOrganization: false,
      twoFactorEnabled: false,
    } as OrganizationUserView;

    mockBillingMetadata = {
      organizationOccupiedSeats: 10,
      isOnSecretsManagerStandalone: false,
    } as OrganizationBillingMetadataResponse;
  });

  describe("openInviteDialog", () => {
    it("opens the invite dialog with the expected data", async () => {
      closedWith(MemberDialogResult.Saved);
      const allUsers = [
        { email: "user1@example.com" } as OrganizationUserView,
        { email: "user2@example.com" } as OrganizationUserView,
      ];

      const result = await renderDialogs().openInviteDialog(
        mockOrganization,
        mockBillingMetadata,
        allUsers,
      );

      expect(dialogService.open).toHaveBeenCalledWith(InviteMembersDialog, {
        data: {
          organizationId: mockOrganization.id,
          allOrganizationUsers: allUsers,
          occupiedSeatCount: 10,
          isOnSecretsManagerStandalone: false,
          showCoachMarks: false,
        },
      });
      expect(result).toBe(MemberDialogResult.Saved);
    });

    it("passes showCoachMarks through for the guided tour", async () => {
      closedWith(MemberDialogResult.Saved);

      await renderDialogs().openInviteDialog(mockOrganization, mockBillingMetadata, [], true);

      expect(dialogService.open).toHaveBeenCalledWith(InviteMembersDialog, {
        data: expect.objectContaining({ showCoachMarks: true }),
      });
    });

    it("returns Canceled when the dialog closes without a result", async () => {
      closedWith(null);

      const result = await renderDialogs().openInviteDialog(
        mockOrganization,
        mockBillingMetadata,
        [],
      );

      expect(result).toBe(MemberDialogResult.Canceled);
    });

    it("handles missing billing metadata", async () => {
      closedWith(MemberDialogResult.Saved);

      await renderDialogs().openInviteDialog(
        mockOrganization,
        null as unknown as OrganizationBillingMetadataResponse,
        [],
      );

      expect(dialogService.open).toHaveBeenCalledWith(InviteMembersDialog, {
        data: expect.objectContaining({
          occupiedSeatCount: 0,
          isOnSecretsManagerStandalone: false,
        }),
      });
    });
  });

  describe("openEditDialog", () => {
    it("opens the edit dialog with the expected data", async () => {
      closedWith(MemberDialogResult.Saved);

      const result = await renderDialogs().openEditDialog(
        mockUser,
        mockOrganization,
        mockBillingMetadata,
      );

      expect(dialogService.open).toHaveBeenCalledWith(EditMemberDialog, {
        data: {
          kind: "Edit",
          name: "Test User",
          profileName: "Test User",
          email: "test@example.com",
          organizationId: mockOrganization.id,
          organizationUserId: mockUser.id,
          usesKeyConnector: false,
          isOnSecretsManagerStandalone: false,
          initialTab: MemberDialogTab.Details,
          claimedByOrganization: false,
          hasMasterPassword: true,
        },
      });
      expect(result).toBe(MemberDialogResult.Saved);
    });

    it("uses the given initial tab", async () => {
      closedWith(MemberDialogResult.Saved);

      await renderDialogs().openEditDialog(
        mockUser,
        mockOrganization,
        mockBillingMetadata,
        MemberDialogTab.Collections,
      );

      expect(dialogService.open).toHaveBeenCalledWith(EditMemberDialog, {
        data: expect.objectContaining({ initialTab: MemberDialogTab.Collections }),
      });
    });

    it("falls back to the email for a member without a name", async () => {
      closedWith(MemberDialogResult.Saved);

      await renderDialogs().openEditDialog(
        { ...mockUser, name: "" } as OrganizationUserView,
        mockOrganization,
        mockBillingMetadata,
      );

      expect(dialogService.open).toHaveBeenCalledWith(EditMemberDialog, {
        data: expect.objectContaining({ name: "test@example.com", profileName: "" }),
      });
    });

    it("returns Canceled when the dialog closes without a result", async () => {
      closedWith(null);

      const result = await renderDialogs().openEditDialog(
        mockUser,
        mockOrganization,
        mockBillingMetadata,
      );

      expect(result).toBe(MemberDialogResult.Canceled);
    });
  });

  describe("openAccountRecoveryDialog", () => {
    const expectedData = {
      name: "Test User",
      email: "test@example.com",
      organizationId: "org-id",
      organizationUserId: "user-id",
      organizationUserType: OrganizationUserType.User,
      twoFactorEnabled: false,
    };

    it("opens the account recovery dialog", async () => {
      closedWith("recovered");

      const result = await renderDialogs().openAccountRecoveryDialog(mockUser, mockOrganization);

      expect(dialogService.open).toHaveBeenCalledWith(AccountRecoveryDialog, {
        data: expectedData,
      });
      expect(result).toBe("recovered");
    });

    it("returns Ok when the dialog closes without a result", async () => {
      closedWith(null);

      const result = await renderDialogs().openAccountRecoveryDialog(mockUser, mockOrganization);

      expect(result).toBe("ok");
    });
  });

  it("openBulkConfirmDialog opens the bulk confirm dialog", async () => {
    closedWith(undefined);
    const users = [mockUser];

    await renderDialogs().openBulkConfirmDialog(mockOrganization, users);

    expect(dialogService.open).toHaveBeenCalledWith(BulkConfirmDialog, {
      data: { organization: mockOrganization, users },
    });
  });

  it("openBulkRemoveDialog opens the bulk remove dialog", async () => {
    closedWith(undefined);
    const users = [mockUser];

    await renderDialogs().openBulkRemoveDialog(mockOrganization, users);

    expect(dialogService.open).toHaveBeenCalledWith(BulkRemoveDialog, {
      data: { organizationId: mockOrganization.id, users },
    });
  });

  describe("openBulkDeleteDialog", () => {
    it("opens the dialog when the warning was already acknowledged", async () => {
      deleteManagedMemberWarningService.warningAcknowledged.mockReturnValue(of(true));
      closedWith(undefined);
      const users = [mockUser];

      await renderDialogs().openBulkDeleteDialog(mockOrganization, users);

      expect(dialogService.open).toHaveBeenCalledWith(BulkDeleteDialog, {
        data: { organizationId: mockOrganization.id, users },
      });
      expect(deleteManagedMemberWarningService.showWarning).not.toHaveBeenCalled();
    });

    it("shows the warning first for enterprise organizations", async () => {
      deleteManagedMemberWarningService.warningAcknowledged.mockReturnValue(of(false));
      deleteManagedMemberWarningService.showWarning.mockResolvedValue(true);
      closedWith(undefined);

      await renderDialogs().openBulkDeleteDialog(mockOrganization, [mockUser]);

      expect(deleteManagedMemberWarningService.showWarning).toHaveBeenCalled();
      expect(dialogService.open).toHaveBeenCalled();
    });

    it("does not open the dialog when the warning is declined", async () => {
      deleteManagedMemberWarningService.warningAcknowledged.mockReturnValue(of(false));
      deleteManagedMemberWarningService.showWarning.mockResolvedValue(false);

      await renderDialogs().openBulkDeleteDialog(mockOrganization, [mockUser]);

      expect(deleteManagedMemberWarningService.showWarning).toHaveBeenCalled();
      expect(dialogService.open).not.toHaveBeenCalled();
    });

    it("skips the warning for non-enterprise organizations", async () => {
      const nonEnterpriseOrg = {
        ...mockOrganization,
        productTierType: ProductTierType.Free,
      } as Organization;
      deleteManagedMemberWarningService.warningAcknowledged.mockReturnValue(of(false));
      closedWith(undefined);

      await renderDialogs().openBulkDeleteDialog(nonEnterpriseOrg, [mockUser]);

      expect(deleteManagedMemberWarningService.showWarning).not.toHaveBeenCalled();
      expect(dialogService.open).toHaveBeenCalled();
    });
  });

  it.each([true, false])("openBulkRestoreRevokeDialog passes isRevoking %s", async (isRevoking) => {
    closedWith(undefined);
    const users = [mockUser];

    await renderDialogs().openBulkRestoreRevokeDialog(mockOrganization, users, isRevoking);

    expect(dialogService.open).toHaveBeenCalledWith(BulkRestoreRevokeDialog, {
      data: { organizationId: mockOrganization.id, users, isRevoking },
    });
  });

  describe.each([
    {
      name: "openBulkEnableSecretsManagerDialog" as const,
      component: BulkEnableSecretsManagerDialog,
      flag: "accessSecretsManager" as const,
    },
    {
      name: "openBulkActivatePrivilegedControlsDialog" as const,
      component: BulkEnablePrivilegedControlsDialog,
      flag: "accessPam" as const,
    },
  ])("$name", ({ name, component, flag }) => {
    it("opens the dialog with eligible members only", async () => {
      closedWith(undefined);
      const user1 = { ...mockUser, [flag]: false } as OrganizationUserView;
      const user2 = { ...mockUser, id: "user-2", [flag]: true } as OrganizationUserView;

      await renderDialogs()[name](mockOrganization, [user1, user2]);

      expect(dialogService.open).toHaveBeenCalledWith(component, {
        data: { orgId: mockOrganization.id, users: [user1] },
      });
    });

    it("shows an error toast when no member is eligible", async () => {
      i18nService.t.mockImplementation((key) => key);
      const user1 = { ...mockUser, [flag]: true } as OrganizationUserView;

      await renderDialogs()[name](mockOrganization, [user1]);

      expect(toastService.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "noSelectedUsersApplicable",
      });
      expect(dialogService.open).not.toHaveBeenCalled();
    });
  });

  it("openEventsDialog opens the entity events dialog", () => {
    renderDialogs().openEventsDialog(mockUser, mockOrganization);

    expect(dialogService.open).toHaveBeenCalledWith(EntityEventsDialog, {
      data: {
        name: "Test User",
        organizationId: mockOrganization.id,
        entityId: mockUser.id,
        showUser: false,
        entity: "user",
      },
    });
  });

  describe("openRemoveUserConfirmationDialog", () => {
    it("returns true when the admin confirms", async () => {
      dialogService.openSimpleDialog.mockResolvedValue(true);

      const result = await renderDialogs().openRemoveUserConfirmationDialog(mockUser);

      expect(dialogService.openSimpleDialog).toHaveBeenCalledWith({
        title: { key: "removeUserIdAccess", placeholders: ["Test User"] },
        content: { key: "removeOrgUserConfirmation" },
        type: "warning",
      });
      expect(result).toBe(true);
    });

    it("shows the key connector warning for key connector members", async () => {
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await renderDialogs().openRemoveUserConfirmationDialog({
        ...mockUser,
        usesKeyConnector: true,
      } as OrganizationUserView);

      expect(dialogService.openSimpleDialog).toHaveBeenCalledWith(
        expect.objectContaining({ content: { key: "removeUserConfirmationKeyConnector" } }),
      );
    });

    it("returns false when the admin cancels", async () => {
      dialogService.openSimpleDialog.mockResolvedValue(false);

      await expect(renderDialogs().openRemoveUserConfirmationDialog(mockUser)).resolves.toBe(false);
    });

    it("adds the no-master-password warning for confirmed members without one", async () => {
      dialogService.openSimpleDialog.mockResolvedValueOnce(true).mockResolvedValueOnce(true);

      const result = await renderDialogs().openRemoveUserConfirmationDialog({
        ...mockUser,
        status: OrganizationUserStatusType.Confirmed,
        hasMasterPassword: false,
      } as OrganizationUserView);

      expect(dialogService.openSimpleDialog).toHaveBeenCalledTimes(2);
      expect(dialogService.openSimpleDialog).toHaveBeenLastCalledWith({
        title: { key: "removeOrgUserNoMasterPasswordTitle" },
        content: { key: "removeOrgUserNoMasterPasswordDesc", placeholders: ["Test User"] },
        type: "warning",
      });
      expect(result).toBe(true);
    });

    it("skips the no-master-password warning for staged members", async () => {
      dialogService.openSimpleDialog.mockResolvedValue(true);

      const result = await renderDialogs().openRemoveUserConfirmationDialog({
        ...mockUser,
        status: OrganizationUserStatusType.Staged,
        hasMasterPassword: false,
      } as OrganizationUserView);

      expect(dialogService.openSimpleDialog).toHaveBeenCalledTimes(1);
      expect(result).toBe(true);
    });
  });

  describe("openRevokeUserConfirmationDialog", () => {
    beforeEach(() => i18nService.t.mockReturnValue("Revoke user confirmation"));

    it("returns true when the admin confirms", async () => {
      dialogService.openSimpleDialog.mockResolvedValue(true);

      const result = await renderDialogs().openRevokeUserConfirmationDialog(mockUser);

      expect(dialogService.openSimpleDialog).toHaveBeenCalledWith({
        title: { key: "revokeAccess", placeholders: ["Test User"] },
        content: "Revoke user confirmation",
        acceptButtonText: { key: "revokeAccess" },
        type: "warning",
      });
      expect(result).toBe(true);
    });

    it("returns false when the admin cancels", async () => {
      dialogService.openSimpleDialog.mockResolvedValue(false);

      await expect(renderDialogs().openRevokeUserConfirmationDialog(mockUser)).resolves.toBe(false);
    });

    it("adds the no-master-password warning for confirmed members without one", async () => {
      dialogService.openSimpleDialog.mockResolvedValueOnce(true).mockResolvedValueOnce(true);

      const result = await renderDialogs().openRevokeUserConfirmationDialog({
        ...mockUser,
        status: OrganizationUserStatusType.Confirmed,
        hasMasterPassword: false,
      } as OrganizationUserView);

      expect(dialogService.openSimpleDialog).toHaveBeenCalledTimes(2);
      expect(result).toBe(true);
    });

    it("skips the no-master-password warning for staged members", async () => {
      dialogService.openSimpleDialog.mockResolvedValue(true);

      const result = await renderDialogs().openRevokeUserConfirmationDialog({
        ...mockUser,
        status: OrganizationUserStatusType.Staged,
        hasMasterPassword: false,
      } as OrganizationUserView);

      expect(dialogService.openSimpleDialog).toHaveBeenCalledTimes(1);
      expect(result).toBe(true);
    });
  });

  describe("openDeleteUserConfirmationDialog", () => {
    it("returns true and acknowledges the warning when the admin confirms", async () => {
      deleteManagedMemberWarningService.warningAcknowledged.mockReturnValue(of(true));
      dialogService.openSimpleDialog.mockResolvedValue(true);

      const result = await renderDialogs().openDeleteUserConfirmationDialog(
        mockUser,
        mockOrganization,
      );

      expect(dialogService.openSimpleDialog).toHaveBeenCalledWith({
        title: { key: "deleteOrganizationUser", placeholders: ["Test User"] },
        content: { key: "deleteOrganizationUserWarningDesc", placeholders: ["Test User"] },
        type: "warning",
        acceptButtonText: { key: "delete" },
        cancelButtonText: { key: "cancel" },
      });
      expect(deleteManagedMemberWarningService.acknowledgeWarning).toHaveBeenCalledWith(
        mockOrganization.id,
      );
      expect(result).toBe(true);
    });

    it("shows the managed-member warning first for enterprise organizations", async () => {
      deleteManagedMemberWarningService.warningAcknowledged.mockReturnValue(of(false));
      deleteManagedMemberWarningService.showWarning.mockResolvedValue(true);
      dialogService.openSimpleDialog.mockResolvedValue(true);

      const result = await renderDialogs().openDeleteUserConfirmationDialog(
        mockUser,
        mockOrganization,
      );

      expect(deleteManagedMemberWarningService.showWarning).toHaveBeenCalled();
      expect(dialogService.openSimpleDialog).toHaveBeenCalled();
      expect(result).toBe(true);
    });

    it("returns false when the managed-member warning is declined", async () => {
      deleteManagedMemberWarningService.warningAcknowledged.mockReturnValue(of(false));
      deleteManagedMemberWarningService.showWarning.mockResolvedValue(false);

      const result = await renderDialogs().openDeleteUserConfirmationDialog(
        mockUser,
        mockOrganization,
      );

      expect(dialogService.openSimpleDialog).not.toHaveBeenCalled();
      expect(result).toBe(false);
    });

    it("skips the warning for non-enterprise organizations", async () => {
      deleteManagedMemberWarningService.warningAcknowledged.mockReturnValue(of(false));
      dialogService.openSimpleDialog.mockResolvedValue(true);

      const result = await renderDialogs().openDeleteUserConfirmationDialog(mockUser, {
        ...mockOrganization,
        productTierType: ProductTierType.Free,
      } as Organization);

      expect(deleteManagedMemberWarningService.showWarning).not.toHaveBeenCalled();
      expect(result).toBe(true);
    });

    it("returns false and does not acknowledge when the admin cancels", async () => {
      deleteManagedMemberWarningService.warningAcknowledged.mockReturnValue(of(true));
      dialogService.openSimpleDialog.mockResolvedValue(false);

      const result = await renderDialogs().openDeleteUserConfirmationDialog(
        mockUser,
        mockOrganization,
      );

      expect(result).toBe(false);
      expect(deleteManagedMemberWarningService.acknowledgeWarning).not.toHaveBeenCalled();
    });

    it("uses the shared folder warning when VFO1 is on", async () => {
      vfo1 = true;
      deleteManagedMemberWarningService.warningAcknowledged.mockReturnValue(of(true));
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await renderDialogs().openDeleteUserConfirmationDialog(mockUser, mockOrganization);

      expect(dialogService.openSimpleDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          content: {
            key: "deleteOrganizationUserWarningDescSharedFolders",
            placeholders: ["Test User"],
          },
        }),
      );
    });
  });
});
