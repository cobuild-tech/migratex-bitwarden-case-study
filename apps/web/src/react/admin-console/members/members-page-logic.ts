import {
  OrganizationUserStatusType,
  OrganizationUserType,
  RevocationReasonMessageMap,
  RevocationReasonType,
} from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";

import {
  MaxCheckedCount,
  peopleFilter,
} from "../../../app/admin-console/common/people-table-data-source";
import { OrganizationUserView } from "../../../app/admin-console/organizations/core/views/organization-user.view";

export { MaxCheckedCount, peopleFilter };

type Translate = (key: string, ...args: unknown[]) => string;

/** Status tallies kept by `PeopleTableDataSource` whenever its data is set. */
export type MemberCounts = {
  active: number;
  invited: number;
  accepted: number;
  confirmed: number;
  revoked: number;
  staged: number;
};

/** `PeopleTableDataSource.data` setter: the counts behind the status toggles and banner. */
export function memberCounts(members: readonly OrganizationUserView[]): MemberCounts {
  const count = (status: OrganizationUserStatusType) =>
    members.filter((m) => m.status === status).length;
  return {
    active: members.filter((m) => m.status !== OrganizationUserStatusType.Revoked).length,
    invited: count(OrganizationUserStatusType.Invited),
    accepted: count(OrganizationUserStatusType.Accepted),
    confirmed: count(OrganizationUserStatusType.Confirmed),
    revoked: count(OrganizationUserStatusType.Revoked),
    staged: count(OrganizationUserStatusType.Staged),
  };
}

/** `showConfirmBanner(dataSource)`. */
export function showConfirmBanner(counts: MemberCounts): boolean {
  return counts.active > 1 && counts.confirmed > 0 && counts.confirmed < 3 && counts.accepted > 0;
}

export type BulkMemberFlags = {
  showBulkRestoreUsers: boolean;
  showBulkRevokeUsers: boolean;
  showBulkRemoveUsers: boolean;
  showBulkDeleteUsers: boolean;
  showBulkConfirmUsers: boolean;
  showBulkSendInvite: boolean;
  bulkSendInviteLabel: string;
};

/**
 * `MembersComponent.bulkMenuOptions`. Like Angular, the `every` checks are true for an empty
 * selection, so most bulk actions show with nothing checked; the dialogs handle that case.
 */
export function bulkMenuOptions(members: readonly OrganizationUserView[]): BulkMemberFlags {
  const validStatuses: OrganizationUserStatusType[] = [
    OrganizationUserStatusType.Accepted,
    OrganizationUserStatusType.Confirmed,
    OrganizationUserStatusType.Revoked,
  ];
  const invitedCount = members.filter((m) => m.canReinvite).length;
  const hasStagedMembers = members.some((m) => m.canSendInvite);

  let bulkSendInviteLabel = "sendInvites";
  if (!hasStagedMembers) {
    bulkSendInviteLabel = invitedCount === 1 ? "resendInvitation" : "reinviteSelected";
  }

  return {
    showBulkConfirmUsers: members.every((m) => m.canConfirm),
    showBulkSendInvite:
      members.length > 0 && members.every((m) => m.canSendInvite || m.canReinvite),
    bulkSendInviteLabel,
    showBulkRestoreUsers: members.every((m) => m.canRestore),
    showBulkRevokeUsers: members.every((m) => m.canRevoke),
    showBulkRemoveUsers: members.every((m) => m.canRemove),
    showBulkDeleteUsers: members.every(
      (m) => m.claimedByOrganization && validStatuses.includes(m.status),
    ),
  };
}

/** `showEnrolledStatus`. */
export function showEnrolledStatus(
  member: OrganizationUserView,
  organization: Organization,
  resetPasswordPolicyEnabled: boolean,
): boolean {
  return (
    organization.useResetPassword && member.resetPasswordEnrolled && resetPasswordPolicyEnabled
  );
}

/** `getRevocationReasonTranslationKey`. */
export function revocationReasonKey(reason?: RevocationReasonType): string {
  return RevocationReasonMessageMap[reason || RevocationReasonType.Unknown];
}

/** `UserTypePipe.transform`. */
export function userTypeLabel(t: Translate, value?: OrganizationUserType | null): string {
  switch (value) {
    case OrganizationUserType.Owner:
      return t("owner");
    case OrganizationUserType.Admin:
      return t("admin");
    case OrganizationUserType.User:
      return t("user");
    case OrganizationUserType.Custom:
      return t("custom");
    default:
      return t("unknown");
  }
}

/**
 * Selection state, replacing the `checked` flag `PeopleTableDataSource` mutates on each view.
 * A reload replaces every view in Angular, which drops `checked`, so the page clears it too.
 */
export type MemberSelection = ReadonlySet<string>;

/** Anything the selection helpers can track; provider users (u27) share them. */
type Identified = { id: string };

/** Checked members in data order (`getCheckedUsers`). */
export function checkedMembers<T extends Identified = OrganizationUserView>(
  data: readonly T[],
  selection: MemberSelection,
): T[] {
  return data.filter((m) => selection.has(m.id));
}

/** Checked members in the filtered/sorted order (`getCheckedUsersInVisibleOrder`). */
export function checkedMembersInVisibleOrder<T extends Identified = OrganizationUserView>(
  visible: readonly T[],
  selection: MemberSelection,
): T[] {
  return visible.filter((m) => selection.has(m.id));
}

/**
 * `limitAndUncheckExcess`: keeps the first `limit` members and returns the selection with the
 * rest unchecked.
 */
export function limitAndUncheckExcess<T extends Identified = OrganizationUserView>(
  members: T[],
  limit: number,
  selection: MemberSelection,
): { members: T[]; selection: MemberSelection } {
  if (members.length <= limit) {
    return { members, selection };
  }
  const next = new Set(selection);
  members.slice(limit).forEach((m) => next.delete(m.id));
  return { members: members.slice(0, limit), selection: next };
}

/** `getCheckedUsersWithLimit`. */
export function checkedMembersWithLimit<T extends Identified = OrganizationUserView>(
  data: readonly T[],
  visible: readonly T[],
  selection: MemberSelection,
  limit: number,
  increasedBulkLimit: boolean,
): { members: T[]; selection: MemberSelection } {
  if (increasedBulkLimit) {
    return limitAndUncheckExcess(
      checkedMembersInVisibleOrder(visible, selection),
      limit,
      selection,
    );
  }
  return { members: checkedMembers(data, selection), selection };
}

/**
 * `checkAllFilteredUsers`: checking first clears every selection (including hidden rows), then
 * checks the visible rows, capped at `MaxCheckedCount` unless the increased bulk limit is on.
 * Unchecking only clears the visible rows.
 */
export function checkAllVisible(
  visible: readonly Identified[],
  selection: MemberSelection,
  select: boolean,
  increasedBulkLimit: boolean,
): MemberSelection {
  const next = new Set(select ? [] : selection);
  const count = increasedBulkLimit ? visible.length : Math.min(visible.length, MaxCheckedCount);
  for (let i = 0; i < count; i++) {
    if (select) {
      next.add(visible[i].id);
    } else {
      next.delete(visible[i].id);
    }
  }
  return next;
}
