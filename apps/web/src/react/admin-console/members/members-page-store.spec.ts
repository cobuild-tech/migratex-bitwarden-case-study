import { mock, MockProxy } from "jest-mock-extended";
import { of } from "rxjs";

import {
  OrganizationUserStatusType,
  OrganizationUserType,
} from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { OrganizationBillingMetadataResponse } from "@bitwarden/common/billing/models/response/organization-billing-metadata.response";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import { BillingConstraintService } from "@bitwarden/web-vault/app/billing/members/billing-constraint/billing-constraint.service";
import { OrganizationWarningsService } from "@bitwarden/web-vault/app/billing/organizations/warnings/services";

import { OrganizationUserView } from "../../../app/admin-console/organizations/core/views/organization-user.view";
import { MemberActionsService } from "../../../app/admin-console/organizations/members/services/member-actions/member-actions.service";
import { MemberExportService } from "../../../app/admin-console/organizations/members/services/member-export/member-export.service";
import { OrganizationMembersService } from "../../../app/admin-console/organizations/members/services/organization-members-service/organization-members.service";

import { AccountRecoveryDialogResultType } from "./account-recovery-dialog";
import { MemberDialogResult, MemberDialogTab } from "./edit-member-dialog";
import {
  bulkMenuOptions,
  checkAllVisible,
  MaxCheckedCount,
  memberCounts,
  showConfirmBanner,
  userTypeLabel,
} from "./members-page-logic";
import { MembersPageStore, SEARCH_DEBOUNCE_MS } from "./members-page-store";
import { MemberDialogs } from "./use-member-dialogs";

const org = {
  id: "org-id",
  canManageUsers: true,
  useSecretsManager: true,
  useResetPassword: true,
  isProviderUser: false,
} as Organization;

const billingMetadata = {
  isSubscriptionUnpaid: false,
} as unknown as OrganizationBillingMetadataResponse;

function member(
  overrides: Omit<Partial<OrganizationUserView>, "id"> & { id?: string } = {},
): OrganizationUserView {
  return {
    id: "user-id",
    userId: "platform-id",
    type: OrganizationUserType.User,
    status: OrganizationUserStatusType.Confirmed,
    email: "test@example.com",
    name: "Test User",
    hasMasterPassword: true,
    ...overrides,
  } as OrganizationUserView;
}

const staged = (id: string) =>
  member({
    id,
    status: OrganizationUserStatusType.Staged,
    canSendInvite: true,
    canReinvite: false,
  });
const invited = (id: string) =>
  member({
    id,
    status: OrganizationUserStatusType.Invited,
    canSendInvite: false,
    canReinvite: true,
  });

describe("MembersPageStore", () => {
  let i18n: MockProxy<I18nService>;
  let validation: MockProxy<ValidationService>;
  let log: MockProxy<LogService>;
  let toast: MockProxy<ToastService>;
  let warnings: MockProxy<OrganizationWarningsService>;
  let actions: MockProxy<MemberActionsService>;
  let billingConstraint: MockProxy<BillingConstraintService>;
  let membersService: MockProxy<OrganizationMembersService>;
  let organizationMetadata: MockProxy<OrganizationMetadataServiceAbstraction>;
  let environment: MockProxy<EnvironmentService>;
  let memberExport: MockProxy<MemberExportService>;
  let dialogs: MockProxy<MemberDialogs>;
  let store: MembersPageStore;
  let disconnect: () => void;

  async function setup(
    users: OrganizationUserView[],
    { cloud = false, viewEvents = null as string | null } = {},
  ) {
    environment.environment$ = of({ isCloud: () => cloud } as never);
    membersService.loadUsers.mockResolvedValue(users);
    store = new MembersPageStore({
      i18n,
      validation,
      log,
      toast,
      warnings,
      actions,
      billingConstraint,
      membersService,
      organizationMetadata,
      environment,
      memberExport,
    });
    store.setDialogs(dialogs);
    disconnect = store.connect(of(org), viewEvents);
    await new Promise((resolve) => setTimeout(resolve, 0));
    membersService.loadUsers.mockClear();
  }

  function select(...users: OrganizationUserView[]) {
    users.forEach((u) => store.toggleMember(u));
  }

  beforeEach(() => {
    i18n = mock<I18nService>();
    i18n.t.mockImplementation((key: string) => key);
    validation = mock<ValidationService>();
    log = mock<LogService>();
    toast = mock<ToastService>();
    warnings = mock<OrganizationWarningsService>();
    warnings.showInactiveSubscriptionDialog$.mockReturnValue(of(undefined) as never);
    warnings.showSubscribeBeforeFreeTrialEndsDialog$.mockReturnValue(of(undefined) as never);
    actions = mock<MemberActionsService>();
    (actions as unknown as { isProcessing: () => boolean }).isProcessing = () => false;
    billingConstraint = mock<BillingConstraintService>();
    billingConstraint.seatLimitReached.mockResolvedValue(false);
    membersService = mock<OrganizationMembersService>();
    organizationMetadata = mock<OrganizationMetadataServiceAbstraction>();
    organizationMetadata.getOrganizationMetadata$.mockReturnValue(of(billingMetadata));
    environment = mock<EnvironmentService>();
    memberExport = mock<MemberExportService>();
    dialogs = mock<MemberDialogs>();
  });

  afterEach(() => disconnect?.());

  describe("load", () => {
    it("loads members on connect, filters out revoked members and marks first load", async () => {
      const revoked = member({ id: "r", status: OrganizationUserStatusType.Revoked });
      await setup([member(), revoked]);

      expect(store.snapshot.firstLoaded).toBe(true);
      expect(store.dataSource.data).toEqual([member(), revoked]);
      expect(store.dataSource.filteredData.map((u) => u.id)).toEqual(["user-id"]);
    });

    it("handles an empty response", async () => {
      await setup([]);
      expect(store.dataSource.data).toEqual([]);
    });

    it("opens the events dialog for a confirmed member named by viewEvents", async () => {
      await setup([member()], { viewEvents: "user-id" });
      expect(dialogs.openEventsDialog).toHaveBeenCalledWith(member(), org);
    });

    it("does not open events for a member who is not confirmed", async () => {
      await setup([member({ status: OrganizationUserStatusType.Invited })], {
        viewEvents: "user-id",
      });
      expect(dialogs.openEventsDialog).not.toHaveBeenCalled();
    });

    it("subscribes to the billing warning dialogs", async () => {
      await setup([]);
      expect(warnings.showInactiveSubscriptionDialog$).toHaveBeenCalledWith(org);
      expect(warnings.showSubscribeBeforeFreeTrialEndsDialog$).toHaveBeenCalledWith(org);
    });
  });

  describe("search and status filter", () => {
    it("filters by the typed search after 200 ms", async () => {
      await setup([member(), member({ id: "b", email: "b@x.com", name: "Bob" })]);
      store.setSearchText("bob");
      expect(store.dataSource.filteredData).toHaveLength(2);
      await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 20));
      expect(store.dataSource.filteredData.map((u) => u.id)).toEqual(["b"]);
    });

    it("filters by status immediately", async () => {
      await setup([member(), invited("i")]);
      store.setStatus(OrganizationUserStatusType.Invited);
      expect(store.dataSource.filteredData.map((u) => u.id)).toEqual(["i"]);
    });
  });

  describe("remove", () => {
    it("removes the member when confirmed", async () => {
      const user = member();
      await setup([user]);
      dialogs.openRemoveUserConfirmationDialog.mockResolvedValue(true);
      actions.removeUser.mockResolvedValue({ success: true });

      await store.remove(user, org);

      expect(actions.removeUser).toHaveBeenCalledWith(org, "user-id");
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "removedUserId",
      });
      expect(store.snapshot.members).toEqual([]);
    });

    it("does nothing when not confirmed", async () => {
      await setup([member()]);
      dialogs.openRemoveUserConfirmationDialog.mockResolvedValue(false);
      await store.remove(member(), org);
      expect(actions.removeUser).not.toHaveBeenCalled();
    });

    it("shows and logs the error result", async () => {
      await setup([member()]);
      dialogs.openRemoveUserConfirmationDialog.mockResolvedValue(true);
      actions.removeUser.mockResolvedValue({ success: false, error: "boom" });

      await store.remove(member(), org);

      expect(toast.showToast).toHaveBeenCalledWith({ variant: "error", message: "boom" });
      expect(log.error).toHaveBeenCalledWith("boom");
      expect(store.snapshot.members).toHaveLength(1);
    });
  });

  it("reinvites without reloading", async () => {
    await setup([member()]);
    actions.reinviteUser.mockReturnValue(of({ success: true }));
    await store.reinvite(member(), org);
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "hasBeenReinvited",
    });
    expect(membersService.loadUsers).not.toHaveBeenCalled();
  });

  describe("confirm", () => {
    it("confirms with the public key and reloads", async () => {
      await setup([member()]);
      const key = new Uint8Array([1]);
      actions.getPublicKeyForConfirm.mockResolvedValue(key);
      actions.confirmUser.mockResolvedValue({ success: true });

      await store.confirm(member(), org);

      expect(actions.confirmUser).toHaveBeenCalledWith(member(), key, org);
      expect(membersService.loadUsers).toHaveBeenCalledWith(org);
    });

    it("warns and stops without a public key", async () => {
      await setup([member()]);
      actions.getPublicKeyForConfirm.mockResolvedValue(null as never);
      await store.confirm(member(), org);
      expect(log.warning).toHaveBeenCalledWith("Public key not found");
      expect(actions.confirmUser).not.toHaveBeenCalled();
    });
  });

  describe("revoke / restore", () => {
    it("revokes when confirmed and reloads", async () => {
      await setup([member()]);
      dialogs.openRevokeUserConfirmationDialog.mockResolvedValue(true);
      actions.revokeUser.mockResolvedValue({ success: true });
      await store.revoke(member(), org);
      expect(membersService.loadUsers).toHaveBeenCalledWith(org);
    });

    it("does not revoke when not confirmed", async () => {
      await setup([member()]);
      dialogs.openRevokeUserConfirmationDialog.mockResolvedValue(false);
      await store.revoke(member(), org);
      expect(actions.revokeUser).not.toHaveBeenCalled();
    });

    it("checks the seat limit for restore", async () => {
      await setup([member()]);
      actions.restoreUser.mockResolvedValue({ success: true });
      await store.restore(member(), org);
      expect(billingConstraint.checkSeatLimit).toHaveBeenCalledWith(org, billingMetadata);
      expect(billingConstraint.seatLimitReached).toHaveBeenCalledWith(undefined, org, "restore");
      expect(actions.restoreUser).toHaveBeenCalledWith(org, "user-id");
    });

    it("does not restore when the seat limit is reached", async () => {
      await setup([member()]);
      billingConstraint.seatLimitReached.mockResolvedValue(true);
      await store.restore(member(), org);
      expect(actions.restoreUser).not.toHaveBeenCalled();
    });
  });

  describe("invite", () => {
    it("opens the invite dialog, reloads and refreshes metadata when saved", async () => {
      const users = [member()];
      await setup(users);
      dialogs.openInviteDialog.mockResolvedValue(MemberDialogResult.Saved);

      await store.invite(org);

      expect(dialogs.openInviteDialog).toHaveBeenCalledWith(org, billingMetadata, users);
      expect(membersService.loadUsers).toHaveBeenCalledWith(org);
      expect(organizationMetadata.refreshMetadataCache).toHaveBeenCalled();
    });

    it("does not open the dialog when the seat limit is reached", async () => {
      await setup([]);
      billingConstraint.seatLimitReached.mockResolvedValue(true);
      await store.invite(org);
      expect(dialogs.openInviteDialog).not.toHaveBeenCalled();
    });
  });

  describe("edit", () => {
    it.each([
      [MemberDialogResult.Saved, true],
      [MemberDialogResult.Revoked, true],
      [MemberDialogResult.Restored, true],
      [MemberDialogResult.Canceled, false],
    ])("reloads after %s: %s", async (result, reloads) => {
      await setup([member()]);
      dialogs.openEditDialog.mockResolvedValue(result);
      await store.edit(member(), org, MemberDialogTab.Groups);
      expect(dialogs.openEditDialog).toHaveBeenCalledWith(
        member(),
        org,
        billingMetadata,
        MemberDialogTab.Groups,
      );
      expect(membersService.loadUsers).toHaveBeenCalledTimes(reloads ? 1 : 0);
    });

    it("removes the row when the member was deleted", async () => {
      const user = member();
      await setup([user]);
      dialogs.openEditDialog.mockResolvedValue(MemberDialogResult.Deleted);
      await store.edit(user, org);
      expect(store.snapshot.members).toEqual([]);
    });
  });

  describe("resetPassword", () => {
    it("opens account recovery and reloads on Ok", async () => {
      await setup([member()]);
      dialogs.openAccountRecoveryDialog.mockResolvedValue(AccountRecoveryDialogResultType.Ok);
      await store.resetPassword(member(), org);
      expect(dialogs.openAccountRecoveryDialog).toHaveBeenCalledWith(member(), org);
      expect(membersService.loadUsers).toHaveBeenCalled();
    });

    it("shows an error for incomplete member details", async () => {
      await setup([]);
      await store.resetPassword(member({ email: "" }), org);
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "orgUserDetailsNotFound",
      });
      expect(dialogs.openAccountRecoveryDialog).not.toHaveBeenCalled();
    });
  });

  describe("deleteUser", () => {
    it("deletes when confirmed and removes the row", async () => {
      const user = member();
      await setup([user]);
      dialogs.openDeleteUserConfirmationDialog.mockResolvedValue(true);
      actions.deleteUser.mockResolvedValue({ success: true });
      await store.deleteUser(user, org);
      expect(dialogs.openDeleteUserConfirmationDialog).toHaveBeenCalledWith(user, org);
      expect(store.snapshot.members).toEqual([]);
    });

    it("does not delete when not confirmed", async () => {
      await setup([member()]);
      dialogs.openDeleteUserConfirmationDialog.mockResolvedValue(false);
      await store.deleteUser(member(), org);
      expect(actions.deleteUser).not.toHaveBeenCalled();
    });
  });

  describe("bulk dialogs", () => {
    it("bulk remove passes the checked members, refreshes metadata and reloads", async () => {
      const a = member({ id: "a" });
      const b = member({ id: "b" });
      await setup([a, b]);
      select(b);
      await store.bulkRemove(org);
      expect(dialogs.openBulkRemoveDialog).toHaveBeenCalledWith(org, [b]);
      expect(organizationMetadata.refreshMetadataCache).toHaveBeenCalled();
      expect(membersService.loadUsers).toHaveBeenCalled();
      expect(store.snapshot.selection.size).toBe(0);
    });

    it("bulk delete, confirm and enable SM open their dialogs and reload", async () => {
      const a = member({ id: "a" });
      await setup([a]);
      select(a);
      await store.bulkDelete(org);
      expect(dialogs.openBulkDeleteDialog).toHaveBeenCalledWith(org, [a]);
      select(a);
      await store.bulkConfirm(org);
      expect(dialogs.openBulkConfirmDialog).toHaveBeenCalledWith(org, [a]);
      select(a);
      await store.bulkEnableSM(org);
      expect(dialogs.openBulkEnableSecretsManagerDialog).toHaveBeenCalledWith(org, [a]);
      expect(membersService.loadUsers).toHaveBeenCalledTimes(3);
    });

    it.each([true, false])("bulk restore/revoke (isRevoking=%s)", async (isRevoking) => {
      const a = member({ id: "a" });
      await setup([a]);
      select(a);
      await store.bulkRevokeOrRestore(isRevoking, org);
      expect(dialogs.openBulkRestoreRevokeDialog).toHaveBeenCalledWith(org, [a], isRevoking);
      expect(billingConstraint.seatLimitReached).toHaveBeenCalledTimes(isRevoking ? 0 : 1);
    });

    it("does not open bulk restore when the seat limit is reached", async () => {
      await setup([member()]);
      billingConstraint.seatLimitReached.mockResolvedValue(true);
      await store.bulkRevokeOrRestore(false, org);
      expect(dialogs.openBulkRestoreRevokeDialog).not.toHaveBeenCalled();
    });

    it("caps the selection in visible order in the cloud", async () => {
      const users = Array.from({ length: MaxCheckedCount + 2 }, (_, i) =>
        member({ id: `u${i}`, email: `u${String(i).padStart(4, "0")}@x.com` }),
      );
      await setup(users, { cloud: true });
      store.checkAllFiltered(true);
      expect(store.snapshot.selection.size).toBe(MaxCheckedCount + 2);

      await store.bulkRemove(org);

      expect(dialogs.openBulkRemoveDialog.mock.calls[0][1]).toHaveLength(MaxCheckedCount);
    });
  });

  describe("bulkSendInvite", () => {
    const sent = (id: string) => ({ id });

    it("routes staged and invited members to their endpoints", async () => {
      const s = staged("s");
      const i = invited("i");
      await setup([s, i], { cloud: true });
      select(s, i);
      actions.bulkSendInvite.mockReturnValue(of({ successful: [sent("s")], failed: [] }));
      actions.bulkReinvite.mockReturnValue(of({ successful: [sent("i")], failed: [] }));

      await store.bulkSendInvite(org);

      expect(actions.bulkSendInvite).toHaveBeenCalledWith(org, ["s"]);
      expect(actions.bulkReinvite).toHaveBeenCalledWith(org, [i]);
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "bulkReinviteSentToast",
      });
      expect(membersService.loadUsers).toHaveBeenCalled();
    });

    it("collapses duplicate staged failure reasons and still resends", async () => {
      const s1 = staged("s1");
      const s2 = staged("s2");
      const i = invited("i");
      await setup([s1, s2, i], { cloud: true });
      select(s1, s2, i);
      actions.bulkSendInvite.mockReturnValue(
        of({
          successful: [],
          failed: [
            { id: "s1", error: "Member not found." },
            { id: "s2", error: "Member not found." },
          ],
        }),
      );
      actions.bulkReinvite.mockReturnValue(of({ successful: [sent("i")], failed: [] }));

      await store.bulkSendInvite(org);

      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: ["Member not found."],
      });
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "reinviteSuccessToast",
      });
    });

    it("shows an error when no selected member can be invited", async () => {
      const c = member({ id: "c", canSendInvite: false, canReinvite: false });
      await setup([c]);
      select(c);
      await store.bulkSendInvite(org);
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "noSelectedUsersApplicable",
      });
      expect(actions.bulkSendInvite).not.toHaveBeenCalled();
      expect(actions.bulkReinvite).not.toHaveBeenCalled();
    });

    it("shows the validation error and no success toast when every resend fails", async () => {
      const i = invited("i");
      await setup([i]);
      select(i);
      const failed = [{ id: "i", error: "Bulk reinvite failed" }];
      actions.bulkReinvite.mockReturnValue(of({ successful: [], failed }));

      await store.bulkSendInvite(org);

      expect(validation.showError).toHaveBeenCalledWith(failed);
      expect(toast.showToast).not.toHaveBeenCalledWith(
        expect.objectContaining({ variant: "success" }),
      );
    });

    it("checks seats only when staged members are selected", async () => {
      const i = invited("i");
      await setup([i]);
      select(i);
      actions.bulkReinvite.mockReturnValue(of({ successful: [sent("i")], failed: [] }));
      await store.bulkSendInvite(org);
      expect(billingConstraint.checkSeatLimit).not.toHaveBeenCalled();
    });

    it("sends nothing when staged members hit the seat limit", async () => {
      const s = staged("s");
      const i = invited("i");
      await setup([s, i]);
      select(s, i);
      billingConstraint.seatLimitReached.mockResolvedValue(true);
      await store.bulkSendInvite(org);
      expect(actions.bulkSendInvite).not.toHaveBeenCalled();
      expect(actions.bulkReinvite).not.toHaveBeenCalled();
    });

    it("caps the staged portion at MaxCheckedCount", async () => {
      const users = Array.from({ length: MaxCheckedCount + 1 }, (_, n) =>
        staged(`s${String(n).padStart(4, "0")}`),
      );
      await setup(users, { cloud: true });
      store.checkAllFiltered(true);
      actions.bulkSendInvite.mockReturnValue(of({ successful: [], failed: [] }));

      await store.bulkSendInvite(org);

      expect(actions.bulkSendInvite.mock.calls[0][1]).toHaveLength(MaxCheckedCount);
    });
  });

  describe("sendInvite", () => {
    it("sends an invite and reloads", async () => {
      const s = staged("s");
      await setup([s]);
      actions.sendInvite.mockReturnValue(of({ success: true }));
      await store.sendInvite(s, org);
      expect(actions.sendInvite).toHaveBeenCalledWith(org, "s");
      expect(membersService.loadUsers).toHaveBeenCalled();
    });

    it("does not send when the seat limit is reached", async () => {
      await setup([]);
      billingConstraint.seatLimitReached.mockResolvedValue(true);
      await store.sendInvite(staged("s"), org);
      expect(actions.sendInvite).not.toHaveBeenCalled();
    });
  });

  describe("export", () => {
    it("toasts on success", async () => {
      await setup([member()]);
      memberExport.getMemberExport.mockReturnValue({ success: true });
      store.exportMembers();
      expect(memberExport.getMemberExport).toHaveBeenCalledWith([member()]);
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "dataExportSuccess",
      });
    });

    it("shows the error", async () => {
      await setup([]);
      memberExport.getMemberExport.mockReturnValue({
        success: false,
        error: { message: "noMembersToExport" },
      });
      store.exportMembers();
      expect(validation.showError).toHaveBeenCalledWith("noMembersToExport");
    });
  });

  describe("staged filter fallback (PM-40482)", () => {
    it("resets to All when the last staged member is removed while Staged is selected", async () => {
      const s = staged("s");
      await setup([s]);
      store.setStatus(OrganizationUserStatusType.Staged);
      dialogs.openRemoveUserConfirmationDialog.mockResolvedValue(true);
      actions.removeUser.mockResolvedValue({ success: true });

      await store.remove(s, org);

      expect(store.snapshot.status).toBeUndefined();
    });

    it("keeps Staged while staged members remain, and other filters at zero", async () => {
      const s1 = staged("s1");
      const s2 = staged("s2");
      await setup([s1, s2]);
      store.setStatus(OrganizationUserStatusType.Staged);
      dialogs.openRemoveUserConfirmationDialog.mockResolvedValue(true);
      actions.removeUser.mockResolvedValue({ success: true });
      await store.remove(s1, org);
      expect(store.snapshot.status).toBe(OrganizationUserStatusType.Staged);

      const i = invited("i");
      await setup([i]);
      store.setStatus(OrganizationUserStatusType.Invited);
      await store.remove(i, org);
      expect(store.snapshot.status).toBe(OrganizationUserStatusType.Invited);
    });
  });
});

describe("members page logic", () => {
  it("bulkMenuOptions mirrors the Angular rules", () => {
    const s = staged("s");
    const i = invited("i");
    const c = member({ canSendInvite: false, canReinvite: false });
    expect(bulkMenuOptions([s, i]).showBulkSendInvite).toBe(true);
    expect(bulkMenuOptions([s, c]).showBulkSendInvite).toBe(false);
    expect(bulkMenuOptions([]).showBulkSendInvite).toBe(false);
    expect(bulkMenuOptions([s, i]).bulkSendInviteLabel).toBe("sendInvites");
    expect(bulkMenuOptions([i]).bulkSendInviteLabel).toBe("resendInvitation");
    expect(bulkMenuOptions([i, invited("j")]).bulkSendInviteLabel).toBe("reinviteSelected");
    expect(
      bulkMenuOptions([
        member({ claimedByOrganization: true, status: OrganizationUserStatusType.Accepted }),
      ]).showBulkDeleteUsers,
    ).toBe(true);
    expect(
      bulkMenuOptions([
        member({ claimedByOrganization: true, status: OrganizationUserStatusType.Invited }),
      ]).showBulkDeleteUsers,
    ).toBe(false);
  });

  it("memberCounts and showConfirmBanner", () => {
    const counts = memberCounts([
      member({ id: "1" }),
      member({ id: "2", status: OrganizationUserStatusType.Accepted }),
      member({ id: "3", status: OrganizationUserStatusType.Revoked }),
    ]);
    expect(counts).toEqual({
      active: 2,
      invited: 0,
      accepted: 1,
      confirmed: 1,
      revoked: 1,
      staged: 0,
    });
    expect(showConfirmBanner(counts)).toBe(true);
    expect(showConfirmBanner({ ...counts, confirmed: 3 })).toBe(false);
  });

  it("checkAllVisible caps at MaxCheckedCount without the increased limit", () => {
    const users = Array.from({ length: MaxCheckedCount + 1 }, (_, n) => member({ id: `${n}` }));
    expect(checkAllVisible(users, new Set(["hidden"]), true, false).size).toBe(MaxCheckedCount);
    expect(checkAllVisible(users, new Set(["hidden"]), true, true).has("hidden")).toBe(false);
    expect(checkAllVisible(users.slice(0, 1), new Set(["0", "x"]), false, false)).toEqual(
      new Set(["x"]),
    );
  });

  it("userTypeLabel", () => {
    const t = (key: string) => key;
    expect(userTypeLabel(t, OrganizationUserType.Owner)).toBe("owner");
    expect(userTypeLabel(t, undefined)).toBe("unknown");
  });
});
