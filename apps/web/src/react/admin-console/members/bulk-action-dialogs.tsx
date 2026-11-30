import { useMemo, useState } from "react";
import { firstValueFrom, map, switchMap } from "rxjs";

import {
  OrganizationUserApiService,
  OrganizationUserBulkResponse,
  OrganizationUserService,
} from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  OrganizationUserStatusType,
  OrganizationUserType,
} from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { getById } from "@bitwarden/common/platform/misc";
import {
  Avatar,
  Badge,
  Button,
  Callout,
  Dialog,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { OrganizationUserView } from "../../../app/admin-console/organizations/core/views/organization-user.view";
import { DeleteManagedMemberWarningService } from "../../../app/admin-console/organizations/members/services/delete-managed-member/delete-managed-member-warning.service";
import { userTypeLabel, useVfo1Enabled } from "../access-selector/access-selector";

import { BulkMember } from "./bulk-dialogs";
import { memberName, resolveAvatarId } from "./member-helpers";

type BulkActionMember = BulkMember & { hasMasterPassword?: boolean };
type BulkResponse = { data: OrganizationUserBulkResponse[] };

type OrganizationBulkDialogData = {
  organizationId: string;
  users: BulkActionMember[];
};

/**
 * Organization members pass `organizationId`; the provider members page (u27) passes its own
 * `deleteUsers` (`BaseBulkRemoveComponent.deleteUsers`) and shares this view.
 */
export type BulkRemoveDialogData =
  | OrganizationBulkDialogData
  | {
      users: BulkActionMember[];
      deleteUsers: (userIds: string[]) => Promise<{ data: { id: string; error: string }[] }>;
    };

export type BulkDeleteDialogData = OrganizationBulkDialogData;

export type BulkRestoreRevokeDialogData = OrganizationBulkDialogData & {
  isRevoking: boolean;
};

export type BulkEnableAccessDialogData = {
  orgId: string;
  users: OrganizationUserView[];
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function MemberAvatar({ user, className }: { user: BulkMember; className?: string }) {
  return (
    <Avatar
      text={memberName(user) ?? undefined}
      id={resolveAvatarId(user)}
      color={user.avatarColor}
      className={className}
    />
  );
}

function CompactMember({ user }: { user: BulkMember }) {
  return (
    <div className="tw-flex tw-items-center">
      <MemberAvatar user={user} className="tw-mr-6" />
      {user.name ? (
        <div className="tw-truncate" title={`${user.name} ${user.email}`}>
          {user.name}
          <small className="tw-block tw-text-muted tw-truncate">{user.email}</small>
        </div>
      ) : (
        <div className="tw-truncate" title={user.email}>
          {user.email}
        </div>
      )}
    </div>
  );
}

function EmailMember({ user, invited = false }: { user: BulkMember; invited?: boolean }) {
  const { t } = useI18n();
  return (
    <>
      <div>
        {user.email}{" "}
        {invited && (
          <Badge variant="secondary" className="tw-text-xs">
            {t("invited")}
          </Badge>
        )}
      </div>
      {user.name && <small className="tw-text-muted tw-block">{user.name}</small>}
    </>
  );
}

function StatusTable({
  users,
  statuses,
  memberLabel,
  compact = false,
}: {
  users: BulkActionMember[];
  statuses: Map<string, string>;
  memberLabel: string;
  compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Table
      header={
        <tr>
          <TableHeaderCell colSpan={compact ? 1 : 2}>{memberLabel}</TableHeaderCell>
          <TableHeaderCell>{t("status")}</TableHeaderCell>
        </tr>
      }
    >
      {users.map((user) => (
        <TableRow key={user.id}>
          {compact ? (
            <TableCell className="tw-max-w-0">
              <CompactMember user={user} />
            </TableCell>
          ) : (
            <>
              <TableCell {...{ width: 30 }}>
                <MemberAvatar user={user} />
              </TableCell>
              <TableCell>
                <EmailMember user={user} />
              </TableCell>
            </>
          )}
          <TableCell>{statuses.get(user.id) ?? t("bulkFilteredMessage")}</TableCell>
        </TableRow>
      ))}
    </Table>
  );
}

function NoMasterPasswordDetails({ user }: { user: BulkActionMember }) {
  const { t } = useI18n();
  return (
    <span className="tw-text-muted tw-block tw-lowercase">
      {user.hasMasterPassword === true && "-"}
      {user.hasMasterPassword === false && (
        <>
          <i className="bwi bwi-exclamation-triangle" aria-hidden="true"></i>{" "}
          {t("noMasterPassword")}
        </>
      )}
    </span>
  );
}

/** React port of `BulkRemoveDialogComponent`. */
export function BulkRemoveDialog() {
  const { t } = useI18n();
  const data = useDialogData<BulkRemoveDialogData>();
  const { users } = data;
  const ref = useDialogRef();
  const api = useService(OrganizationUserApiService);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();
  const [statuses, setStatuses] = useState(new Map<string, string>());
  const showNoMasterPasswordWarning = users.some(
    (u) =>
      (u.status === OrganizationUserStatusType.Accepted ||
        u.status === OrganizationUserStatusType.Confirmed) &&
      u.hasMasterPassword === false,
  );

  const submit = async () => {
    try {
      const userIds = users.map((user) => user.id);
      const response =
        "deleteUsers" in data
          ? await data.deleteUsers(userIds)
          : await api.removeManyOrganizationUsers(data.organizationId, userIds);
      setStatuses(
        new Map(
          response.data.map((entry) => [
            entry.id,
            entry.error !== "" ? entry.error : t("bulkRemovedMessage"),
          ]),
        ),
      );
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog
      size="large"
      title={t("removeMembers")}
      footer={
        <>
          {!done && users.length > 0 && (
            <Button type="button" buttonType="primary" action={submit}>
              {t("removeMembers")}
            </Button>
          )}
          <Button buttonType="secondary" type="button" onClick={(): void => void ref.close()}>
            {t("close")}
          </Button>
        </>
      }
    >
      {users.length === 0 && <Callout type="danger">{t("noSelectedUsersApplicable")}</Callout>}
      {error && (
        <Callout type="danger" title={t("error")}>
          {error}
        </Callout>
      )}
      {!done ? (
        <>
          {users.length > 0 && !error && (
            <Callout type="warning">
              <p>{t("removeOrgUsersConfirmation")}</p>
              {showNoMasterPasswordWarning && (
                <p>{t("removeMembersWithoutMasterPasswordWarning")}</p>
              )}
            </Callout>
          )}
          <Table
            header={
              <tr>
                <TableHeaderCell colSpan={2}>{t("user")}</TableHeaderCell>
                {showNoMasterPasswordWarning && <TableHeaderCell>{t("details")}</TableHeaderCell>}
              </tr>
            }
          >
            {users.map((user) => (
              <TableRow key={user.id}>
                <TableCell {...{ width: 30 }}>
                  <MemberAvatar user={user} />
                </TableCell>
                <TableCell>
                  <EmailMember user={user} />
                </TableCell>
                {showNoMasterPasswordWarning && (
                  <TableCell>
                    <NoMasterPasswordDetails user={user} />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </Table>
        </>
      ) : (
        <StatusTable users={users} statuses={statuses} memberLabel={t("user")} />
      )}
    </Dialog>
  );
}

/** React port of `BulkDeleteDialogComponent`. The opener owns the pre-dialog warning. */
export function BulkDeleteDialog() {
  const { t } = useI18n();
  const { organizationId, users } = useDialogData<BulkDeleteDialogData>();
  const ref = useDialogRef();
  const api = useService(OrganizationUserApiService);
  const warning = useService(DeleteManagedMemberWarningService);
  const vfo1 = useVfo1Enabled();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();
  const [statuses, setStatuses] = useState(new Map<string, string>());

  const submit = async () => {
    try {
      await warning.acknowledgeWarning(organizationId);
      setError(undefined);
      const response = await api.deleteManyOrganizationUsers(
        organizationId,
        users.map((user) => user.id),
      );
      setStatuses(
        new Map(
          response.data.map((entry) => [
            entry.id,
            entry.error ? entry.error : t("deletedSuccessfully"),
          ]),
        ),
      );
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog
      size="large"
      title={t("deleteMembers")}
      footer={
        <>
          {!done && users.length > 0 && (
            <Button type="button" buttonType="primary" action={submit}>
              {t("deleteMembers")}
            </Button>
          )}
          <Button buttonType="secondary" type="button" onClick={(): void => void ref.close()}>
            {t("close")}
          </Button>
        </>
      }
    >
      {users.length === 0 && <Callout type="danger">{t("noSelectedMembersApplicable")}</Callout>}
      {error && (
        <Callout type="danger" title={t("error")}>
          {error}
        </Callout>
      )}
      {!done ? (
        <>
          {users.length > 0 && !error && (
            <p>
              {t(
                vfo1
                  ? "deleteManyOrganizationUsersWarningDescSharedFolders"
                  : "deleteManyOrganizationUsersWarningDesc",
              )}
            </p>
          )}
          <Table
            header={
              <tr>
                <TableHeaderCell colSpan={2}>{t("member")}</TableHeaderCell>
              </tr>
            }
          >
            {users.map((user) => (
              <TableRow key={user.id}>
                <TableCell {...{ width: 30 }}>
                  <MemberAvatar user={user} />
                </TableCell>
                <TableCell>
                  <EmailMember
                    user={user}
                    invited={user.status === OrganizationUserStatusType.Invited}
                  />
                </TableCell>
              </TableRow>
            ))}
          </Table>
        </>
      ) : (
        <StatusTable users={users} statuses={statuses} memberLabel={t("member")} />
      )}
    </Dialog>
  );
}

/** React port of `BulkRestoreRevokeComponent`. */
export function BulkRestoreRevokeDialog() {
  const { t } = useI18n();
  const { organizationId, users, isRevoking } = useDialogData<BulkRestoreRevokeDialogData>();
  const ref = useDialogRef();
  const api = useService(OrganizationUserApiService);
  const organizationUsers = useService(OrganizationUserService);
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();
  const [nonCompliantMembers, setNonCompliantMembers] = useState(false);
  const [statuses, setStatuses] = useState(new Map<string, string>());
  const showNoMasterPasswordWarning = users.some(
    (u) =>
      u.status != null &&
      u.status > OrganizationUserStatusType.Invited &&
      u.hasMasterPassword === false,
  );
  const title = t(isRevoking ? "revokeMembers" : "restoreMembers");

  const organization$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => organizations.organizations$(userId)),
        getById(organizationId),
        map((organization) => {
          if (organization == null) throw new Error("Organization not found");
          return organization;
        }),
      ),
    [accounts, organizationId, organizations],
  );

  const submit = async () => {
    setNonCompliantMembers(false);
    try {
      const userIds = users.map((user) => user.id);
      const response: BulkResponse = isRevoking
        ? await api.revokeManyOrganizationUsers(organizationId, userIds)
        : await firstValueFrom(
            organization$.pipe(
              switchMap((organization) =>
                organizationUsers.bulkRestoreUsers(organization, userIds),
              ),
            ),
          );
      const result = new Map<string, string>();
      let hasNonCompliantMember = false;
      for (const entry of response.data) {
        result.set(
          entry.id,
          entry.error !== ""
            ? entry.error
            : t(isRevoking ? "bulkRevokedMessage" : "bulkRestoredMessage"),
        );
        hasNonCompliantMember ||= entry.error !== "" && !isRevoking;
      }
      setStatuses(result);
      setNonCompliantMembers(hasNonCompliantMember);
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog
      size="large"
      title={title}
      footer={
        <>
          {!done && users.length > 0 && (
            <Button type="button" buttonType="primary" action={submit}>
              {title}
            </Button>
          )}
          <Button buttonType="secondary" type="button" onClick={(): void => void ref.close()}>
            {t("close")}
          </Button>
        </>
      }
    >
      {users.length === 0 && <Callout type="danger">{t("noSelectedUsersApplicable")}</Callout>}
      {error && <Callout type="danger">{error}</Callout>}
      {nonCompliantMembers && !isRevoking && (
        <Callout type="danger" title={t("nonCompliantMembersTitle")}>
          {t("nonCompliantMembersError")}
        </Callout>
      )}
      {!done ? (
        <>
          {users.length > 0 && !error && isRevoking && <p>{t("revokeUsersWarning")}</p>}
          <Table
            header={
              <tr>
                <TableHeaderCell>{t("member")}</TableHeaderCell>
                {showNoMasterPasswordWarning && (
                  <TableHeaderCell className="tw-w-1/2">{t("details")}</TableHeaderCell>
                )}
              </tr>
            }
          >
            {users.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="tw-max-w-0">
                  <CompactMember user={user} />
                </TableCell>
                {showNoMasterPasswordWarning && (
                  <TableCell className="tw-w-1/2">
                    <NoMasterPasswordDetails user={user} />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </Table>
        </>
      ) : (
        <StatusTable compact users={users} statuses={statuses} memberLabel={t("member")} />
      )}
    </Dialog>
  );
}

function BulkEnableAccessDialog({ pam }: { pam: boolean }) {
  const { t } = useI18n();
  const { orgId, users } = useDialogData<BulkEnableAccessDialogData>();
  const ref = useDialogRef();
  const api = useService(OrganizationUserApiService);
  const toast = useService(ToastService);
  const submit = async () => {
    if (pam) {
      await api.putOrganizationUserBulkEnablePam(
        orgId,
        users.map((user) => user.id),
      );
    } else {
      await api.putOrganizationUserBulkEnableSecretsManager(
        orgId,
        users.map((user) => user.id),
      );
    }
    toast.showToast({
      variant: "success",
      message: t(pam ? "activatedAccessToPrivilegedControls" : "activatedAccessToSecretsManager"),
    });
    await ref.close();
  };
  return (
    <Dialog
      size="large"
      title={t(pam ? "activatePrivilegedControls" : "activateSecretsManager")}
      footer={
        <>
          <Button type="button" buttonType="primary" action={submit}>
            {t("activateAccess")}
          </Button>
          <Button buttonType="secondary" type="button" onClick={(): void => void ref.close()}>
            {t("close")}
          </Button>
        </>
      }
    >
      <p>
        {t(pam ? "bulkEnablePrivilegedControlsDescription" : "bulkEnableSecretsManagerDescription")}
      </p>
      <Table
        header={
          <tr>
            <TableHeaderCell>{t("member")}</TableHeaderCell>
            <TableHeaderCell>{t("role")}</TableHeaderCell>
          </tr>
        }
      >
        {users.map((user) => (
          <TableRow key={user.id}>
            <TableCell>
              <div className="tw-flex tw-items-center">
                <MemberAvatar user={user} className="tw-mr-3" />
                <div className="tw-flex tw-flex-col">
                  <div>{memberName(user)}</div>
                  {user.name && <div className="tw-text-sm tw-text-muted">{user.email}</div>}
                </div>
              </div>
            </TableCell>
            <TableCell>
              {userTypeLabel(t, user.type as OrganizationUserType, t("unknown"))}
            </TableCell>
          </TableRow>
        ))}
      </Table>
    </Dialog>
  );
}

/** React port of `BulkEnableSecretsManagerDialogComponent`. */
export function BulkEnableSecretsManagerDialog() {
  return <BulkEnableAccessDialog pam={false} />;
}

/** React port of `BulkEnablePrivilegedControlsDialogComponent`. */
export function BulkEnablePrivilegedControlsDialog() {
  return <BulkEnableAccessDialog pam />;
}
