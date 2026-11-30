import { ReactNode, useEffect, useMemo, useState } from "react";
import { combineLatest, filter, from, map, shareReplay, switchMap } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { OrganizationUserStatusType, PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { Policy } from "@bitwarden/common/admin-console/models/domain/policy";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { getById } from "@bitwarden/common/platform/misc";
import {
  Avatar,
  Badge,
  BadgeList,
  Berry,
  Button,
  Callout,
  Checkbox,
  Icon,
  IconButton,
  Link,
  Menu,
  MenuDivider,
  MenuItem,
  MenuTrigger,
  Search,
  SortableHeader,
  TableCell,
  TableHeaderCell,
  tableCellClasses,
  Toggle,
  ToggleGroup,
  ToastService,
  VirtualTable,
} from "@bitwarden/react-components";
import {
  useI18n,
  useObservable,
  useParams,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { BillingConstraintService } from "@bitwarden/web-vault/app/billing/members/billing-constraint/billing-constraint.service";
import { OrganizationWarningsService } from "@bitwarden/web-vault/app/billing/organizations/warnings/services/organization-warnings.service";

import { OrganizationUserView } from "../../../app/admin-console/organizations/core/views/organization-user.view";
import { MemberActionsService } from "../../../app/admin-console/organizations/members/services/member-actions/member-actions.service";
import { MemberExportService } from "../../../app/admin-console/organizations/members/services/member-export/member-export.service";
import { OrganizationMembersService } from "../../../app/admin-console/organizations/members/services/organization-members-service/organization-members.service";
import { OrganizationFreeTrialWarning } from "../../billing/billing-warnings";
import { WebHeader } from "../../web-header";
import { useVfo1Enabled } from "../access-selector/access-selector";

import { MemberDialogTab } from "./edit-member-dialog";
import { memberName, resolveAvatarId } from "./member-helpers";
import {
  bulkMenuOptions,
  checkedMembers,
  memberCounts,
  peopleFilter,
  revocationReasonKey,
  showConfirmBanner,
  showEnrolledStatus,
  userTypeLabel,
} from "./members-page-logic";
import { MembersPageDeps, MembersPageStore } from "./members-page-store";
import { useMemberDialogs } from "./use-member-dialogs";

// Fixed size used for the virtual scroll.
const ROW_HEIGHT = 66;
/** `<bit-toggle [value]="undefined">`: the toggle group needs a comparable value for "All". */
const ALL = "all";
type StatusToggle = OrganizationUserStatusType | typeof ALL;

/** React port of `MembersComponent` (`organizations/:organizationId/members`). */
export function MembersPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const queryParams = useQueryParams();
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const policies = useService(PolicyService);
  const policyApi = useService(PolicyApiServiceAbstraction);
  const config = useService(ConfigService);
  const actions = useService(MemberActionsService);
  const billingConstraint = useService(BillingConstraintService);
  const deps: MembersPageDeps = {
    i18n: useService(I18nService),
    validation: useService(ValidationService),
    log: useService(LogService),
    toast: useService(ToastService),
    warnings: useService(OrganizationWarningsService),
    actions,
    billingConstraint,
    membersService: useService(OrganizationMembersService),
    organizationMetadata: useService(OrganizationMetadataServiceAbstraction),
    environment: useService(EnvironmentService),
    memberExport: useService(MemberExportService),
  };
  const [store] = useState(() => new MembersPageStore(deps, queryParams.search ?? ""));
  const dialogs = useMemberDialogs();
  useEffect(() => store.setDialogs(dialogs), [store, dialogs]);
  const vfo1 = useVfo1Enabled();
  const tv = (legacyKey: string, vfo1Key: string) => t(vfo1 ? vfo1Key : legacyKey);

  const organization$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => organizations.organizations$(userId).pipe(getById(organizationId))),
        filter((org): org is Organization => org != null),
        shareReplay({ refCount: true, bufferSize: 1 }),
      ),
    [accounts, organizations, organizationId],
  );
  const organization = useObservable<Organization | undefined>(organization$, undefined);

  const viewEvents = queryParams.viewEvents;
  useEffect(() => store.connect(organization$, viewEvents), [store, organization$, viewEvents]);

  const resetPasswordPolicyEnabled$ = useMemo(
    () =>
      combineLatest([accounts.activeAccount$.pipe(getUserId), organization$]).pipe(
        switchMap(([userId, org]) =>
          (org.isProviderUser
            ? from(policyApi.getPolicies(org.id)).pipe(
                map((response) => Policy.fromListResponse(response)),
              )
            : policies.policies$(userId)
          ).pipe(
            map(
              (all) =>
                all
                  .filter((policy) => policy.type === PolicyType.ResetPassword)
                  .find((p) => p.organizationId === org.id)?.enabled ?? false,
            ),
          ),
        ),
      ),
    [accounts, organization$, policies, policyApi],
  );
  const resetPasswordPolicyEnabled = useObservable(resetPasswordPolicyEnabled$, false);

  const pam$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.Pam), [config]);
  const pamFlag = useObservable(pam$, false);

  const { members, selection, status, searchText, search, firstLoaded } = useObservable(
    store.state$,
    store.snapshot,
  );
  const dataSource = store.dataSource;
  const counts = useMemo(() => memberCounts(members), [members]);
  const filteredCount = useMemo(
    () => members.filter(peopleFilter(search, status)).length,
    [members, search, status],
  );
  const bulkActions = useMemo(
    () => bulkMenuOptions(checkedMembers(members, selection)),
    [members, selection],
  );
  const userName = (user: OrganizationUserView) => memberName(user) ?? "";

  /** `(click)="isProcessing ? null : action()"`: ignored while a member action is running. */
  const run = (action: () => Promise<unknown>) => (): void => {
    if (store.isProcessing) {
      return;
    }
    void action();
  };

  if (organization == null) {
    return null;
  }

  const org = organization;
  const manage = org.canManageUsers;
  const canUseSecretsManager = org.useSecretsManager ?? false;
  const canUsePrivilegedControls = (org.usePam ?? false) && pamFlag;

  const statusBadge = (u: OrganizationUserView): ReactNode => {
    const describedBy = !manage;
    switch (u.status) {
      case OrganizationUserStatusType.Staged:
        return (
          <Badge
            className="tw-text-xs"
            variant="secondary"
            startIcon="bwi-info"
            tooltip={t("stagedMemberTooltip")}
            tooltipPosition="below-center"
            addTooltipToDescribedby={describedBy}
          >
            {t("staged")}
          </Badge>
        );
      case OrganizationUserStatusType.Invited:
        return (
          <Badge className="tw-text-xs" variant="secondary">
            {t("invited")}
          </Badge>
        );
      case OrganizationUserStatusType.Accepted:
        return (
          <Badge className="tw-text-xs" variant="warning">
            {t("needsConfirmation")}
          </Badge>
        );
      case OrganizationUserStatusType.Revoked:
        return (
          <Badge
            className="tw-text-xs"
            variant="secondary"
            startIcon="bwi-info"
            tooltip={t(revocationReasonKey(u.revocationReason))}
            tooltipPosition="below-center"
            addTooltipToDescribedby={describedBy}
          >
            {t("revoked")}
          </Badge>
        );
      default:
        return null;
    }
  };

  const nameCell = (u: OrganizationUserView) => (
    <div className="tw-flex tw-items-center">
      <Avatar
        text={userName(u)}
        id={resolveAvatarId(u)}
        color={u.avatarColor}
        className="tw-mr-3"
      />
      <div className="tw-flex tw-flex-col">
        <div className="tw-flex tw-flex-row tw-gap-2">
          {manage ? (
            <Link as="button" type="button">
              {u.name ?? u.email}
            </Link>
          ) : (
            <span>{u.name ?? u.email}</span>
          )}
          {statusBadge(u)}
        </div>
        {u.name && <div className="tw-text-sm tw-text-muted">{u.email}</div>}
      </div>
    </div>
  );

  const accessTab = org.useGroups ? MemberDialogTab.Groups : MemberDialogTab.Collections;
  const accessItems = (u: OrganizationUserView) => (
    <BadgeList
      items={org.useGroups ? u.groupNames : u.collectionNames}
      maxItems={3}
      variant="secondary"
    />
  );

  const rowMenu = (u: OrganizationUserView) => (
    <Menu>
      {manage && (
        <>
          {u.canSendInvite && (
            <MenuItem
              start={<Icon name="bwi-envelope" />}
              onClick={run(() => store.sendInvite(u, org))}
            >
              {t("sendInvite")}
            </MenuItem>
          )}
          {u.canReinvite && (
            <MenuItem
              start={<Icon name="bwi-envelope" />}
              onClick={run(() => store.reinvite(u, org))}
            >
              {t("resendInvitation")}
            </MenuItem>
          )}
          {u.canConfirm && (
            <MenuItem onClick={run(() => store.confirm(u, org))}>
              <span className="tw-text-success">
                <i aria-hidden="true" className="bwi bwi-check"></i> {t("confirm")}
              </span>
            </MenuItem>
          )}
          {(u.canConfirm || u.canReinvite || u.canSendInvite) && <MenuDivider />}
          <MenuItem
            start={<Icon name="bwi-user" />}
            onClick={run(() => store.edit(u, org, MemberDialogTab.Details))}
          >
            {t("memberRole")}
          </MenuItem>
          {org.useGroups && (
            <MenuItem
              start={<Icon name="bwi-users" />}
              onClick={run(() => store.edit(u, org, MemberDialogTab.Groups))}
            >
              {t("groups")}
            </MenuItem>
          )}
          <MenuItem
            start={<Icon name={vfo1 ? "bwi-shared-folder" : "bwi-collection-shared"} />}
            onClick={run(() => store.edit(u, org, MemberDialogTab.Collections))}
          >
            {tv("collections", "sharedFolders")}
          </MenuItem>
          <MenuDivider />
          {org.useEvents && u.status === OrganizationUserStatusType.Confirmed && (
            <MenuItem
              start={<Icon name="bwi-file-text" />}
              onClick={run(async () => store.openEventsDialog(u, org))}
            >
              {t("eventLogs")}
            </MenuItem>
          )}
        </>
      )}
      {/* Account recovery is available to all users with appropriate permissions. */}
      {actions.allowResetPassword(u, org, resetPasswordPolicyEnabled) && (
        <MenuItem start={<Icon name="bwi-key" />} onClick={run(() => store.resetPassword(u, org))}>
          {t("recoverAccount")}
        </MenuItem>
      )}
      {manage && (
        <>
          {u.canRestore && (
            <MenuItem
              start={<Icon name="bwi-plus-circle" />}
              onClick={run(() => store.restore(u, org))}
            >
              {t("restoreAccess")}
            </MenuItem>
          )}
          {u.canRevoke && (
            <MenuItem
              start={<Icon name="bwi-minus-circle" />}
              onClick={run(() => store.revoke(u, org))}
            >
              {t("revokeAccess")}
            </MenuItem>
          )}
          {u.canRemove ? (
            <MenuItem
              variant="danger"
              start={<Icon name="bwi-close" />}
              onClick={run(() => store.remove(u, org))}
            >
              {t("remove")}
            </MenuItem>
          ) : (
            <MenuItem
              variant="danger"
              start={<Icon name="bwi-trash" />}
              onClick={run(() => store.deleteUser(u, org))}
            >
              {t("delete")}
            </MenuItem>
          )}
        </>
      )}
    </Menu>
  );

  const headerMenu = (
    <Menu>
      {canUseSecretsManager && (
        <>
          <MenuItem onClick={run(() => store.bulkEnableSM(org))}>
            {t("activateSecretsManager")}
          </MenuItem>
          <MenuDivider />
        </>
      )}
      {canUsePrivilegedControls && (
        <>
          <MenuItem onClick={run(() => store.bulkActivatePrivilegedControls(org))}>
            {t("activatePrivilegedControls")}
          </MenuItem>
          <MenuDivider />
        </>
      )}
      {bulkActions.showBulkSendInvite && (
        <MenuItem
          start={<Icon name="bwi-envelope" />}
          onClick={run(() => store.bulkSendInvite(org))}
        >
          {t(bulkActions.bulkSendInviteLabel)}
        </MenuItem>
      )}
      {bulkActions.showBulkConfirmUsers && (
        <MenuItem onClick={run(() => store.bulkConfirm(org))}>
          <span className="tw-text-success">
            <i className="bwi bwi-fw bwi-check" aria-hidden="true"></i> {t("confirmSelected")}
          </span>
        </MenuItem>
      )}
      {bulkActions.showBulkRestoreUsers && (
        <MenuItem
          start={<Icon name="bwi-plus-circle" />}
          onClick={run(() => store.bulkRevokeOrRestore(false, org))}
        >
          {t("restoreAccess")}
        </MenuItem>
      )}
      {bulkActions.showBulkRevokeUsers && (
        <MenuItem
          start={<Icon name="bwi-minus-circle" />}
          onClick={run(() => store.bulkRevokeOrRestore(true, org))}
        >
          {t("revokeAccess")}
        </MenuItem>
      )}
      {bulkActions.showBulkRemoveUsers && (
        <MenuItem
          variant="danger"
          start={<Icon name="bwi-close" />}
          onClick={run(() => store.bulkRemove(org))}
        >
          {t("remove")}
        </MenuItem>
      )}
      {bulkActions.showBulkDeleteUsers && (
        <MenuItem
          variant="danger"
          start={<Icon name="bwi-trash" />}
          onClick={run(() => store.bulkDelete(org))}
        >
          {t("delete")}
        </MenuItem>
      )}
    </Menu>
  );

  return (
    <>
      <OrganizationFreeTrialWarning
        organization={org}
        onClick={(): void => void billingConstraint.navigateToPaymentMethod(org)}
      />
      <WebHeader title={t("members")}>
        <Search
          placeholder={t("searchMembers")}
          value={searchText}
          onChange={(text) => store.setSearchText(text)}
          className="tw-grow"
        />
        {manage && (
          <Button
            type="button"
            buttonType="primary"
            startIcon="bwi-plus"
            disabled={!firstLoaded}
            onClick={(): void => void store.invite(org)}
          >
            {t("inviteMember")}
          </Button>
        )}
      </WebHeader>

      <div className="tw-mb-4">
        {manage && (
          <ToggleGroup<StatusToggle>
            selected={status ?? ALL}
            onSelectedChange={(value) => store.setStatus(value === ALL ? undefined : value)}
            label={t("memberStatusFilter")}
          >
            <Toggle value={ALL} berry={<Berry value={counts.active} />}>
              {t("all")}
            </Toggle>
            {counts.staged > 0 && (
              <Toggle
                value={OrganizationUserStatusType.Staged}
                berry={<Berry value={counts.staged} />}
              >
                {t("staged")}
              </Toggle>
            )}
            <Toggle
              value={OrganizationUserStatusType.Invited}
              berry={<Berry value={counts.invited} />}
            >
              {t("invited")}
            </Toggle>
            <Toggle
              value={OrganizationUserStatusType.Accepted}
              berry={<Berry value={counts.accepted} />}
            >
              {t("needsConfirmation")}
            </Toggle>
            <Toggle
              value={OrganizationUserStatusType.Revoked}
              berry={<Berry value={counts.revoked} />}
            >
              {t("revoked")}
            </Toggle>
          </ToggleGroup>
        )}
      </div>

      {!firstLoaded ? (
        <Icon name="bwi-spinner" className="bwi-spin tw-text-muted" ariaLabel={t("loading")} />
      ) : (
        <>
          {!filteredCount && <p>{t("noMembersInList")}</p>}
          {!!filteredCount && (
            <>
              {showConfirmBanner(counts) && (
                <Callout type="info" title={t("confirmUsers")} icon="bwi-check-circle">
                  {t("usersNeedConfirmed")}
                </Callout>
              )}
              {/* The bottom padding keeps row content from overflowing `<main>`, as in Angular. */}
              <div className="tw-pb-8">
                <VirtualTable
                  dataSource={dataSource}
                  rowSize={ROW_HEIGHT}
                  rowClassName="tw-h-[66px]"
                  scrollLayout
                  getKey={(row) => row.id}
                  header={
                    <tr>
                      {manage && (
                        <TableHeaderCell className="tw-w-20">
                          <Checkbox
                            aria-label={t("selectAll")}
                            onChange={(event) =>
                              store.checkAllFiltered(event.currentTarget.checked)
                            }
                          />
                        </TableHeaderCell>
                      )}
                      <SortableHeader
                        dataSource={dataSource}
                        column="email"
                        className={tableCellClasses}
                      >
                        {t("name")}
                      </SortableHeader>
                      <TableHeaderCell>
                        {org.useGroups ? t("groups") : tv("collections", "sharedFolders")}
                      </TableHeaderCell>
                      <SortableHeader
                        dataSource={dataSource}
                        column="type"
                        className={tableCellClasses}
                      >
                        {t("role")}
                      </SortableHeader>
                      <TableHeaderCell>{t("policies")}</TableHeaderCell>
                      <TableHeaderCell className="tw-w-10">
                        {manage && (
                          <div className="tw-flex tw-flex-row tw-items-center tw-justify-end tw-gap-2">
                            <IconButton
                              type="button"
                              icon="bwi-download"
                              size="small"
                              label={t("exportVerb")}
                              onClick={() => store.exportMembers()}
                            />
                            <MenuTrigger menu={headerMenu}>
                              <IconButton
                                type="button"
                                icon="bwi-ellipsis-v"
                                size="small"
                                label={t("options")}
                              />
                            </MenuTrigger>
                          </div>
                        )}
                      </TableHeaderCell>
                    </tr>
                  }
                >
                  {(u) => (
                    <>
                      {manage && (
                        <TableCell onClick={() => store.toggleMember(u)}>
                          <Checkbox checked={selection.has(u.id)} onChange={() => undefined} />
                        </TableCell>
                      )}
                      {manage ? (
                        <TableCell
                          className="tw-cursor-pointer"
                          onClick={(): void => void store.edit(u, org)}
                        >
                          {nameCell(u)}
                        </TableCell>
                      ) : (
                        <TableCell>{nameCell(u)}</TableCell>
                      )}
                      {manage ? (
                        <TableCell
                          className="tw-cursor-pointer"
                          onClick={(): void => void store.edit(u, org, accessTab)}
                        >
                          {accessItems(u)}
                        </TableCell>
                      ) : (
                        <TableCell>{accessItems(u)}</TableCell>
                      )}
                      <TableCell
                        className={
                          manage
                            ? "tw-cursor-pointer tw-text-sm tw-text-muted"
                            : "tw-text-sm tw-text-muted"
                        }
                        onClick={
                          manage
                            ? (): void => void store.edit(u, org, MemberDialogTab.Details)
                            : undefined
                        }
                      >
                        {userTypeLabel(t, u.type)}
                      </TableCell>
                      <TableCell className="tw-text-muted">
                        {u.twoFactorEnabled && (
                          <>
                            <i
                              className="bwi bwi-lock"
                              title={t("userUsingTwoStep")}
                              aria-hidden="true"
                            ></i>
                            <span className="tw-sr-only">{t("userUsingTwoStep")}</span>
                          </>
                        )}
                        {showEnrolledStatus(u, org, resetPasswordPolicyEnabled) && (
                          <>
                            <i
                              className="bwi bwi-key"
                              title={t("enrolledAccountRecovery")}
                              aria-hidden="true"
                            ></i>
                            <span className="tw-sr-only">{t("enrolledAccountRecovery")}</span>
                          </>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="tw-flex tw-flex-row tw-items-center tw-justify-end tw-gap-2">
                          {/* Spacer matching the export button in the header (`tw-w-[32px]`). */}
                          <div className="tw-w-8"></div>
                          <MenuTrigger menu={rowMenu(u)}>
                            <IconButton
                              type="button"
                              icon="bwi-ellipsis-v"
                              size="small"
                              label={t("options")}
                            />
                          </MenuTrigger>
                        </div>
                      </TableCell>
                    </>
                  )}
                </VirtualTable>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
