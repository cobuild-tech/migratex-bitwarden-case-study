import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, lastValueFrom, map, switchMap } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { ProviderUserStatusType, ProviderUserType } from "@bitwarden/common/admin-console/enums";
import { ProviderUserBulkConfirmRequest } from "@bitwarden/common/admin-console/models/request/provider/provider-user-bulk-confirm.request";
import { ProviderUserBulkRequest } from "@bitwarden/common/admin-console/models/request/provider/provider-user-bulk.request";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ProviderId } from "@bitwarden/common/types/guid";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { KeyService } from "@bitwarden/key-management";
import { LogService } from "@bitwarden/logging";
import {
  Avatar,
  Badge,
  Berry,
  Button,
  Callout,
  Checkbox,
  DialogService,
  Icon,
  IconButton,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  Search,
  SortableHeader,
  TableCell,
  TableDataSource,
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
import {
  CloudBulkReinviteLimit,
  MaxCheckedCount,
  peopleFilter,
  ProviderUser,
} from "@bitwarden/web-vault/app/admin-console/common/people-table-data-source";
import { MemberActionsService } from "@bitwarden/web-vault/app/admin-console/organizations/members/services/member-actions/member-actions.service";
import { MemberActionResult } from "@bitwarden/web-vault/app/admin-console/organizations/members/services/member-actions/member-actions.types";
import { openEntityEventsDialog } from "@bitwarden/web-vault/app/dirt/event-logs/components/entity-events/entity-events.component";
import {
  BulkRemoveDialog,
  BulkRemoveDialogData,
} from "@bitwarden/web-vault/react/admin-console/members/bulk-action-dialogs";
import {
  BulkConfirmDialog,
  BulkConfirmDialogData,
  BulkConfirmSource,
} from "@bitwarden/web-vault/react/admin-console/members/bulk-confirm-dialog";
import {
  BulkStatusDialog,
  BulkStatusDialogData,
} from "@bitwarden/web-vault/react/admin-console/members/bulk-dialogs";
import { memberName } from "@bitwarden/web-vault/react/admin-console/members/member-helpers";
import {
  checkAllVisible,
  checkedMembers,
  checkedMembersInVisibleOrder,
  checkedMembersWithLimit,
  limitAndUncheckExcess,
  MemberSelection,
} from "@bitwarden/web-vault/react/admin-console/members/members-page-logic";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import {
  AddEditMemberDialogResultType,
  openAddEditMemberDialog,
} from "./dialogs/add-edit-member-dialog.react";
import { ProviderActionsService } from "./services/provider-actions/provider-actions.service";

const ROW_HEIGHT = 70;
const SEARCH_DEBOUNCE_MS = 200;
const ALL = "all";
type StatusToggle = ProviderUserStatusType | typeof ALL;

/**
 * Parity quirk: Angular's `accessEvents` is never set to true, so the per-row "Event logs" item is
 * never shown. The `?viewEvents=` deep link still opens the dialog.
 */
const ACCESS_EVENTS = false;

/** `PeopleTableDataSource` tallies, with the provider status enum. */
export function providerMemberCounts(users: readonly ProviderUser[]) {
  const count = (status: ProviderUserStatusType) => users.filter((u) => u.status === status).length;
  return {
    active: users.filter((u) => u.status !== ProviderUserStatusType.Revoked).length,
    invited: count(ProviderUserStatusType.Invited),
    accepted: count(ProviderUserStatusType.Accepted),
    confirmed: count(ProviderUserStatusType.Confirmed),
  };
}

/** `MembersComponent.bulkMenuOptions`; like Angular, `every` is true for an empty selection. */
export function providerBulkMenuOptions(checked: readonly ProviderUser[]) {
  return {
    showBulkConfirmUsers: checked.every((m) => m.status == ProviderUserStatusType.Accepted),
    showBulkReinviteUsers: checked.every((m) => m.status == ProviderUserStatusType.Invited),
  };
}

/** React port of the provider `MembersComponent` (`providers/:providerId/manage/members`). */
export function ProviderMembersPage() {
  const { t } = useI18n();
  const { providerId = "" } = useParams();
  const queryParams = useQueryParams();
  const api = useService(ApiService);
  const accounts = useService(AccountService);
  const keyService = useService(KeyService);
  const environment = useService(EnvironmentService);
  const providerActions = useService(ProviderActionsService);
  const memberActions = useService(MemberActionsService);
  const dialogs = useService(DialogService);
  const angularDialogs = useService(AngularDialogService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const validation = useService(ValidationService);
  const log = useService(LogService);

  const dataSource = useMemo(() => {
    const source = new TableDataSource<ProviderUser>();
    source.sort = { column: "email", direction: "asc" };
    source.filter = peopleFilter(queryParams.search, undefined);
    return source;
    // The initial query params are read once, like Angular's `first()`.
  }, []);
  const [users, setUsers] = useState<ProviderUser[]>([]);
  const [selection, setSelection] = useState<MemberSelection>(new Set());
  const [searchText, setSearchText] = useState<string>(queryParams.search ?? "");
  const [status, setStatus] = useState<ProviderUserStatusType>();
  const [firstLoaded, setFirstLoaded] = useState(false);
  const [appliedFilter, setAppliedFilter] = useState<{
    search: string;
    status?: ProviderUserStatusType;
  }>({ search: queryParams.search ?? "" });
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  const isCloud$ = useMemo(
    () => environment.environment$.pipe(map((env) => env.isCloud())),
    [environment],
  );
  // `toSignal` starts undefined, i.e. the legacy (non-cloud) limits.
  const increasedBulkLimit = useObservable(isCloud$, false) ?? false;

  const setData = useCallback(
    (next: ProviderUser[], nextSelection?: MemberSelection) => {
      dataSource.setData(next);
      setUsers(next);
      if (nextSelection) {
        setSelection(nextSelection);
      }
    },
    [dataSource],
  );

  /** `load()`: fresh responses come back unchecked. */
  const load = useCallback(async () => {
    const response = await api.getProviderUsers(providerId);
    setData(response.data, new Set());
    setFirstLoaded(true);
    return response.data;
  }, [api, providerId, setData]);

  const name = (user: ProviderUser) => memberName(user) ?? "";

  const openEventsDialog = useCallback(
    (user: ProviderUser) =>
      openEntityEventsDialog(angularDialogs, {
        data: {
          name: memberName(user) ?? "",
          providerId,
          entityId: user.id,
          showUser: false,
          entity: "user",
        },
      }),
    [angularDialogs, providerId],
  );

  useEffect(() => {
    let active = true;
    void load().then((data) => {
      if (!active || queryParams.viewEvents == null) {
        return;
      }
      const user = data.find((u) => u.id === queryParams.viewEvents);
      if (user && user.status === ProviderUserStatusType.Confirmed) {
        openEventsDialog(user);
      }
    });
    return () => {
      active = false;
    };
    // Runs once per provider, like Angular's `first()` on query params.
  }, [providerId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      dataSource.filter = peopleFilter(searchText, status);
      setAppliedFilter({ search: searchText, status });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [dataSource, searchText, status]);

  const counts = useMemo(() => providerMemberCounts(users), [users]);
  const checked = useMemo(() => checkedMembers(users, selection), [users, selection]);
  const bulkOptions = useMemo(() => providerBulkMenuOptions(checked), [checked]);
  const isSingleInvite =
    checked.filter((m) => m.status === ProviderUserStatusType.Invited).length === 1;
  // Like Angular's `dataSource.filteredData`, this follows the debounced filter.
  const filteredCount = useMemo(
    () => users.filter(peopleFilter(appliedFilter.search, appliedFilter.status)).length,
    [users, appliedFilter],
  );

  /** `getCheckedUsersWithLimit(MaxCheckedCount)`, unchecking any excess. */
  const checkedWithLimit = () => {
    const result = checkedMembersWithLimit(
      users,
      dataSource.filteredData,
      selectionRef.current,
      MaxCheckedCount,
      increasedBulkLimit,
    );
    setSelection(result.selection);
    return result.members;
  };

  /** `(click)="isProcessing ? null : action()"`. */
  const run = (action: () => Promise<unknown>) => (): void => {
    if (providerActions.isProcessing()) {
      return;
    }
    void action();
  };

  const handleMemberActionResult = async (
    result: MemberActionResult,
    successKey: string,
    user: ProviderUser,
    sideEffect?: () => void,
  ) => {
    if (result.success === false) {
      validation.showError(result.error);
      log.error(result.error);
      return;
    }
    if (result.success) {
      toast.showToast({ variant: "success", message: i18n.t(successKey, name(user)) });
      sideEffect?.();
    }
  };

  const bulkConfirm = async () => {
    const selected = checkedWithLimit();
    const source: BulkConfirmSource = {
      isAccepted: (user) => user.status === ProviderUserStatusType.Accepted,
      getPublicKeys: (userIds) =>
        api.postProviderUsersPublicKey(providerId, new ProviderUserBulkRequest(userIds)),
      getCryptoKey: () =>
        firstValueFrom(
          accounts.activeAccount$.pipe(
            getUserId,
            switchMap((userId) => keyService.providerKeys$(userId)),
            map((providerKeysById) => {
              const providerKey = providerKeysById?.[providerId as ProviderId];
              if (providerKey == null) {
                throw new Error(`Provider key not found for provider ${providerId}`);
              }
              return providerKey;
            }),
          ),
        ),
      postConfirmRequest: (userIdsWithKeys) =>
        api.postProviderUserBulkConfirm(
          providerId,
          new ProviderUserBulkConfirmRequest(userIdsWithKeys),
        ),
    };
    const ref = dialogs.open<unknown, BulkConfirmDialogData>(BulkConfirmDialog, {
      data: { source, users: selected },
    });
    await lastValueFrom(ref.closed, { defaultValue: undefined });
    await load();
  };

  const bulkRemove = async () => {
    const selected = checkedWithLimit();
    const ref = dialogs.open<unknown, BulkRemoveDialogData>(BulkRemoveDialog, {
      data: {
        users: selected,
        deleteUsers: (userIds) =>
          api.deleteManyProviderUsers(providerId, new ProviderUserBulkRequest(userIds)),
      },
    });
    await lastValueFrom(ref.closed, { defaultValue: undefined });
    await load();
  };

  const bulkReinvite = async () => {
    let currentSelection = selectionRef.current;
    const selectedUsers = increasedBulkLimit
      ? checkedMembersInVisibleOrder(dataSource.filteredData, currentSelection)
      : checkedMembers(users, currentSelection);
    const allInvitedUsers = selectedUsers.filter(
      (user) => user.status === ProviderUserStatusType.Invited,
    );
    const originalInvitedCount = allInvitedUsers.length;

    let invitedUsers = allInvitedUsers;
    if (increasedBulkLimit) {
      const limited = limitAndUncheckExcess(
        allInvitedUsers,
        CloudBulkReinviteLimit,
        currentSelection,
      );
      invitedUsers = limited.members;
      currentSelection = limited.selection;
      setSelection(currentSelection);
    }

    if (invitedUsers.length <= 0) {
      toast.showToast({
        variant: "error",
        title: i18n.t("errorOccurred"),
        message: i18n.t("noSelectedUsersApplicable"),
      });
      return;
    }

    try {
      if (increasedBulkLimit) {
        await api.postManyProviderUserReinvite(
          providerId,
          new ProviderUserBulkRequest(invitedUsers.map((user) => user.id)),
        );
        if (originalInvitedCount > CloudBulkReinviteLimit) {
          toast.showToast({
            variant: "success",
            message: i18n.t(
              "bulkReinviteLimitedSuccessToast",
              CloudBulkReinviteLimit.toLocaleString(),
              originalInvitedCount.toLocaleString(),
              (originalInvitedCount - CloudBulkReinviteLimit).toLocaleString(),
            ),
          });
        } else {
          toast.showToast({
            variant: "success",
            message:
              invitedUsers.length === 1
                ? i18n.t("reinviteSuccessToast")
                : i18n.t("bulkReinviteSentToast", invitedUsers.length.toString()),
          });
        }
      } else {
        const request = api
          .postManyProviderUserReinvite(
            providerId,
            new ProviderUserBulkRequest(invitedUsers.map((user) => user.id)),
          )
          .then((response) => response.data);
        const ref = dialogs.open<unknown, BulkStatusDialogData>(BulkStatusDialog, {
          data: {
            users: selectedUsers,
            filteredUsers: invitedUsers,
            request,
            successfulMessage: i18n.t("bulkReinviteMessage"),
          },
        });
        await lastValueFrom(ref.closed, { defaultValue: undefined });
      }
    } catch (error) {
      validation.showError(error);
    }
  };

  const remove = async (user: ProviderUser) => {
    const confirmed = await dialogs.openSimpleDialog({
      title: name(user),
      content: { key: "removeUserConfirmation" },
      type: "warning",
    });
    if (!confirmed) {
      return;
    }
    const result = await providerActions.deleteProviderUser(providerId as ProviderId, user);
    await handleMemberActionResult(result, "success", user, () => {
      dataSource.setData(dataSource.data.filter((u) => u !== user));
      setUsers((current) => current.filter((u) => u !== user));
    });
  };

  const reinvite = async (user: ProviderUser) => {
    const result = await providerActions.reinviteProvider(providerId as ProviderId, user);
    await handleMemberActionResult(result, "success", user);
  };

  const confirm = async (user: ProviderUser) => {
    const publicKey = await memberActions.getPublicKeyForConfirm(user);
    if (publicKey == null) {
      log.warning("Public key not found");
      return;
    }
    const result = await providerActions.confirmProvider(user, providerId as ProviderId, publicKey);
    await handleMemberActionResult(result, "success", user, () => {
      // Angular mutates the same object, then replaces it by id.
      user.status = ProviderUserStatusType.Confirmed;
      const next = dataSource.data.slice();
      const index = next.findIndex((u) => u.id === user.id);
      if (index > -1) {
        next[index] = user;
        setData(next);
      }
    });
  };

  const edit = async (user?: ProviderUser) => {
    const ref = openAddEditMemberDialog(dialogs, { providerId, user });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (
      result === AddEditMemberDialogResultType.Saved ||
      result === AddEditMemberDialogResultType.Deleted
    ) {
      await load();
    }
  };

  const toggleUser = (user: ProviderUser) => {
    const next = new Set(selection);
    if (next.has(user.id)) {
      next.delete(user.id);
    } else {
      next.add(user.id);
    }
    setSelection(next);
  };

  const showConfirmBanner =
    counts.active > 1 && counts.confirmed > 0 && counts.confirmed < 3 && counts.accepted > 0;

  const headerMenu = (
    <Menu>
      {bulkOptions.showBulkReinviteUsers && (
        <MenuItem type="button" onClick={run(bulkReinvite)}>
          <i className="bwi bwi-fw bwi-envelope" aria-hidden="true"></i>{" "}
          {t(isSingleInvite ? "resendInvitation" : "reinviteSelected")}
        </MenuItem>
      )}
      {bulkOptions.showBulkConfirmUsers && (
        <MenuItem type="button" onClick={run(bulkConfirm)}>
          <span className="tw-text-success">
            <i className="bwi bwi-fw bwi-check" aria-hidden="true"></i> {t("confirmSelected")}
          </span>
        </MenuItem>
      )}
      <MenuItem
        type="button"
        variant="danger"
        start={<Icon name="bwi-close" />}
        onClick={run(bulkRemove)}
      >
        {t("remove")}
      </MenuItem>
    </Menu>
  );

  const rowMenu = (user: ProviderUser) => (
    <Menu>
      {user.status === ProviderUserStatusType.Invited && (
        <MenuItem type="button" onClick={run(() => reinvite(user))}>
          <i aria-hidden="true" className="bwi bwi-envelope"></i> {t("resendInvitation")}
        </MenuItem>
      )}
      {user.status === ProviderUserStatusType.Accepted && (
        <MenuItem type="button" onClick={run(() => confirm(user))}>
          <span className="tw-text-success">
            <i className="bwi bwi-fw bwi-check" aria-hidden="true"></i> {t("confirm")}
          </span>
        </MenuItem>
      )}
      {ACCESS_EVENTS && user.status === ProviderUserStatusType.Confirmed && (
        <MenuItem type="button" onClick={run(async () => openEventsDialog(user))}>
          <i className="bwi bwi-fw bwi-file-text" aria-hidden="true"></i> {t("eventLogs")}
        </MenuItem>
      )}
      <MenuItem
        type="button"
        variant="danger"
        start={<Icon fixedWidth name="bwi-close" />}
        onClick={run(() => remove(user))}
      >
        {t("remove")}
      </MenuItem>
    </Menu>
  );

  return (
    <>
      <WebHeader title={t("members")}>
        <Search
          className="tw-grow"
          placeholder={t("searchMembers")}
          value={searchText}
          onChange={setSearchText}
        />
        <Button
          type="button"
          buttonType="primary"
          startIcon="bwi-plus"
          onClick={(): void => void edit()}
        >
          {t("inviteMember")}
        </Button>
      </WebHeader>

      <div className="tw-mb-4 tw-flex tw-flex-col tw-space-y-4">
        <ToggleGroup<StatusToggle>
          selected={status ?? ALL}
          onSelectedChange={(value) => setStatus(value === ALL ? undefined : value)}
          label={t("memberStatusFilter")}
        >
          <Toggle value={ALL} berry={<Berry value={counts.active} />}>
            {t("all")}
          </Toggle>
          <Toggle value={ProviderUserStatusType.Invited} berry={<Berry value={counts.invited} />}>
            {t("invited")}
          </Toggle>
          <Toggle value={ProviderUserStatusType.Accepted} berry={<Berry value={counts.accepted} />}>
            {t("needsConfirmation")}
          </Toggle>
        </ToggleGroup>
      </div>

      {!firstLoaded ? (
        <>
          <i
            className="bwi bwi-spinner bwi-spin tw-text-muted"
            title={t("loading")}
            aria-hidden="true"
          ></i>
          <span className="tw-sr-only">{t("loading")}</span>
        </>
      ) : (
        <>
          {!filteredCount && <p>{t("noMembersInList")}</p>}
          {!!filteredCount && (
            <>
              {showConfirmBanner && (
                <Callout type="info" title={t("confirmUsers")} icon="bwi-check-circle">
                  {t("providerUsersNeedConfirmed")}
                </Callout>
              )}
              <div className="tw-pb-8">
                <VirtualTable
                  dataSource={dataSource}
                  rowSize={ROW_HEIGHT}
                  rowClassName="tw-h-[70px]"
                  scrollLayout
                  getKey={(row) => row.id}
                  header={
                    <tr>
                      <TableHeaderCell className="tw-w-20">
                        <Checkbox
                          aria-label={t("selectAll")}
                          onChange={(event) =>
                            setSelection(
                              checkAllVisible(
                                dataSource.filteredData,
                                selection,
                                event.currentTarget.checked,
                                increasedBulkLimit,
                              ),
                            )
                          }
                        />
                      </TableHeaderCell>
                      <SortableHeader
                        dataSource={dataSource}
                        column="email"
                        className={tableCellClasses}
                      >
                        {t("name")}
                      </SortableHeader>
                      <SortableHeader
                        dataSource={dataSource}
                        column="type"
                        className={tableCellClasses}
                      >
                        {t("role")}
                      </SortableHeader>
                      <TableHeaderCell className="tw-w-10">
                        <MenuTrigger menu={headerMenu}>
                          <IconButton
                            type="button"
                            icon="bwi-ellipsis-v"
                            size="small"
                            label={t("options")}
                          />
                        </MenuTrigger>
                      </TableHeaderCell>
                    </tr>
                  }
                >
                  {(user) => (
                    <>
                      <TableCell onClick={() => toggleUser(user)}>
                        <Checkbox checked={selection.has(user.id)} onChange={() => undefined} />
                      </TableCell>
                      <TableCell
                        className="tw-cursor-pointer"
                        onClick={(): void => void edit(user)}
                      >
                        <div className="tw-flex tw-items-center">
                          <Avatar
                            text={name(user)}
                            id={user.userId}
                            // `avatarColor` is not on the response type; Angular reads it untyped in the template.
                            color={(user as { avatarColor?: string }).avatarColor}
                            className="tw-mr-3"
                          />
                          <div className="tw-flex tw-flex-col">
                            <div className="tw-flex tw-flex-row tw-gap-2">
                              <Link as="button" type="button">
                                {user.name ?? user.email}
                              </Link>
                              {user.status === ProviderUserStatusType.Invited && (
                                <Badge className="tw-text-xs" variant="secondary">
                                  {t("invited")}
                                </Badge>
                              )}
                              {user.status === ProviderUserStatusType.Accepted && (
                                <Badge className="tw-text-xs" variant="warning">
                                  {t("needsConfirmation")}
                                </Badge>
                              )}
                              {user.status === ProviderUserStatusType.Revoked && (
                                <Badge className="tw-text-xs" variant="secondary">
                                  {t("revoked")}
                                </Badge>
                              )}
                            </div>
                            {user.name && (
                              <div className="tw-text-sm tw-text-muted">{user.email}</div>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="tw-text-muted">
                        {user.type === ProviderUserType.ProviderAdmin && (
                          <span>{t("providerAdmin")}</span>
                        )}
                        {user.type === ProviderUserType.ServiceUser && (
                          <span>{t("serviceUser")}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <MenuTrigger menu={rowMenu(user)}>
                          <IconButton
                            type="button"
                            icon="bwi-ellipsis-v"
                            size="small"
                            label={t("options")}
                          />
                        </MenuTrigger>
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
