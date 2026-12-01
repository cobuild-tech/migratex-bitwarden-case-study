import { useEffect, useMemo, useState } from "react";
import {
  BehaviorSubject,
  combineLatest,
  concatMap,
  from,
  lastValueFrom,
  map,
  Observable,
  switchMap,
} from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import {
  Collection,
  CollectionData,
  CollectionDetailsResponse,
  CollectionResponse,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { ListResponse } from "@bitwarden/common/models/response/list.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { KeyService } from "@bitwarden/key-management";
import {
  BadgeList,
  Button,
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
  ToastService,
  VirtualTable,
} from "@bitwarden/react-components";
import { useI18n, useParams, useQueryParams, useService } from "@bitwarden/react-core";

import { GroupDetailsView } from "../../../app/admin-console/organizations/core/views/group-details.view";
import { InternalGroupApiService } from "../../../app/admin-console/organizations/core/services/group/group-api.service";
import { useVfo1Enabled } from "../access-selector";
import { WebHeader } from "../../web-header";

import {
  GroupAddEditDialog,
  GroupAddEditDialogData,
  GroupAddEditDialogResultType,
  GroupAddEditTabType,
} from "./group-add-edit-dialog";

export type GroupDetailsRow = {
  id: string;
  name: string;
  /** Details used for displaying group information. */
  details: GroupDetailsView;
  /** Names of the collections the group has access to. */
  collectionNames?: string[];
};

/**
 * `groupsFilter`: matches the group id and name only, so members' and collections' names
 * don't match.
 */
export const groupsFilter = (filter: string | null | undefined) => {
  const transformedFilter = (filter ?? "").trim().toLowerCase();
  return (data: GroupDetailsRow) => {
    const group = data.details;
    return (
      group.id.toLowerCase().indexOf(transformedFilter) != -1 ||
      group.name.toLowerCase().indexOf(transformedFilter) != -1
    );
  };
};

const SEARCH_DEBOUNCE_MS = 200;
// Fixed size used for the virtual scroll.
const ROW_HEIGHT = 50;

/** React port of `GroupsComponent` (`organizations/:organizationId/groups`). */
export function GroupsPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const queryParams = useQueryParams();
  const api = useService(ApiService);
  const groupService = useService(InternalGroupApiService);
  const i18n = useService(I18nService);
  const dialogs = useService(DialogService);
  const log = useService(LogService);
  const collectionService = useService(CollectionService);
  const toast = useService(ToastService);
  const keyService = useService(KeyService);
  const accounts = useService(AccountService);
  const vfo1 = useVfo1Enabled();
  const tv = (legacyKey: string, vfo1Key: string) => t(vfo1 ? vfo1Key : legacyKey);

  const [dataSource] = useState(() => {
    const source = new TableDataSource<GroupDetailsRow>();
    // `bitSortable="name" default`
    source.sort = { column: "name", direction: "asc" };
    return source;
  });
  const [rows, setRows] = useState<GroupDetailsRow[] | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());
  const [refreshGroups$] = useState(() => new BehaviorSubject<void>(undefined));

  // `route.queryParams.pipe(first())` sets the search, which applies after the debounce.
  const [searchText, setSearchText] = useState<string>(() => queryParams.search ?? "");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchText);
      dataSource.filter = groupsFilter(searchText);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchText, dataSource]);

  const filteredCount = useMemo(
    () => (rows ?? []).filter(groupsFilter(search)).length,
    [rows, search],
  );

  useEffect(() => {
    if (organizationId == null) return;
    const toCollectionMap = (
      response: ListResponse<CollectionResponse>,
    ): Observable<Record<string, CollectionView>> => {
      const collections = response.data.map((r) =>
        Collection.fromCollectionData(new CollectionData(r as CollectionDetailsResponse)),
      );
      return accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => keyService.orgKeys$(userId)),
        switchMap((orgKeys) => collectionService.decryptMany$(collections, orgKeys ?? {})),
        map((views) => {
          const collectionMap: Record<string, CollectionView> = {};
          views.forEach((c) => (collectionMap[c.id] = c));
          return collectionMap;
        }),
      );
    };
    // eslint-disable-next-line no-restricted-syntax -- the page's one data subscription.
    const subscription = combineLatest([
      from(api.getCollections(organizationId)).pipe(concatMap(toCollectionMap)),
      refreshGroups$.pipe(switchMap(() => groupService.getAllDetails(organizationId))),
    ])
      .pipe(
        map(([collectionMap, groups]) =>
          groups.map<GroupDetailsRow>((g) => ({
            id: g.id,
            name: g.name,
            details: g,
            collectionNames: g.collections
              .map((c) => collectionMap[c.id]?.name)
              .sort(i18n.collator?.compare),
          })),
        ),
      )
      .subscribe((groups) => {
        dataSource.setData(groups);
        setRows(groups);
        // New rows start unchecked.
        setChecked(new Set());
      });
    return () => subscription.unsubscribe();
  }, [
    organizationId,
    api,
    groupService,
    refreshGroups$,
    accounts,
    keyService,
    collectionService,
    i18n,
    dataSource,
  ]);

  const removeGroups = (ids: string[]) => {
    const remove = new Set(ids);
    const next = dataSource.data.filter((g) => !remove.has(g.id));
    dataSource.setData(next);
    setRows(next);
  };

  const edit = async (
    group: GroupDetailsRow,
    startingTabIndex: GroupAddEditTabType = GroupAddEditTabType.Info,
  ) => {
    if (organizationId == null) return;
    const ref = dialogs.open<GroupAddEditDialogResultType, GroupAddEditDialogData>(
      GroupAddEditDialog,
      {
        data: {
          initialTab: startingTabIndex,
          organizationId,
          groupId: group.details.id,
          groupService,
        },
      },
    );
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result == GroupAddEditDialogResultType.Saved) {
      refreshGroups$.next();
    } else if (result == GroupAddEditDialogResultType.Deleted) {
      removeGroups([group.id]);
    }
  };

  const add = async (startingTabIndex: GroupAddEditTabType = GroupAddEditTabType.Info) => {
    if (organizationId == null) return;
    const ref = dialogs.open<GroupAddEditDialogResultType, GroupAddEditDialogData>(
      GroupAddEditDialog,
      { data: { initialTab: startingTabIndex, organizationId, groupService } },
    );
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result == GroupAddEditDialogResultType.Saved) {
      refreshGroups$.next();
    }
  };

  const remove = async (row: GroupDetailsRow) => {
    const confirmed = await dialogs.openSimpleDialog({
      title: row.details.name,
      content: { key: "deleteGroupConfirmation" },
      type: "warning",
    });
    if (!confirmed || organizationId == null) return;
    try {
      await groupService.delete(organizationId, row.details.id);
      toast.showToast({ variant: "success", message: t("deletedGroupId", row.details.name) });
      removeGroups([row.id]);
    } catch (e) {
      log.error(e);
    }
  };

  const deleteAllSelected = async () => {
    // Every checked row, including ones the search hides.
    const groupsToDelete = dataSource.data.filter((g) => checked.has(g.id));
    if (groupsToDelete.length == 0) return;
    const confirmed = await dialogs.openSimpleDialog({
      title: {
        key: "deleteMultipleGroupsConfirmation",
        placeholders: [groupsToDelete.length.toString()],
      },
      content: groupsToDelete.map((g) => g.details.name).join(", "),
      type: "warning",
    });
    if (!confirmed || organizationId == null) return;
    try {
      await groupService.deleteMany(
        organizationId,
        groupsToDelete.map((g) => g.details.id),
      );
      toast.showToast({
        variant: "success",
        message: t("deletedManyGroups", groupsToDelete.length.toString()),
      });
      removeGroups(groupsToDelete.map((g) => g.id));
    } catch (e) {
      log.error(e);
    }
  };

  const check = (row: GroupDetailsRow) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(row.id)) next.delete(row.id);
      else next.add(row.id);
      return next;
    });

  const toggleAllVisible = (value: boolean) =>
    setChecked((current) => {
      const next = new Set(current);
      dataSource.filteredData.forEach((g) => (value ? next.add(g.id) : next.delete(g.id)));
      return next;
    });

  return (
    <>
      <WebHeader title={t("groups")}>
        <Search
          placeholder={t("searchGroups")}
          value={searchText}
          onChange={setSearchText}
          className="tw-w-80"
        />
        <Button
          type="button"
          buttonType="primary"
          startIcon="bwi-plus"
          onClick={(): void => void add()}
        >
          {t("addGroup")}
        </Button>
      </WebHeader>

      {rows == null ? (
        <Icon name="bwi-spinner" className="bwi-spin tw-text-muted" ariaLabel={t("loading")} />
      ) : (
        <>
          {!filteredCount && <p>{t("noGroupsInList")}</p>}
          {/* The bottom padding keeps row content from overflowing `<main>`, as in Angular. */}
          <div className="tw-pb-8">
            {!!filteredCount && (
              <VirtualTable
                dataSource={dataSource}
                rowSize={ROW_HEIGHT}
                rowClassName="tw-h-[50px]"
                scrollLayout
                getKey={(row) => row.id}
                header={
                  <tr>
                    <TableHeaderCell className="tw-w-20">
                      <Checkbox
                        aria-label={t("selectAll")}
                        onChange={(event) => toggleAllVisible(event.currentTarget.checked)}
                      />
                    </TableHeaderCell>
                    <SortableHeader
                      dataSource={dataSource}
                      column="name"
                      className={tableCellClasses}
                    >
                      {t("name")}
                    </SortableHeader>
                    <TableHeaderCell>{tv("collections", "sharedFolders")}</TableHeaderCell>
                    <TableHeaderCell className="tw-w-10">
                      <MenuTrigger
                        menu={
                          <Menu>
                            <MenuItem
                              variant="danger"
                              start={<Icon name="bwi-trash" />}
                              onClick={(): void => void deleteAllSelected()}
                            >
                              {t("delete")}
                            </MenuItem>
                          </Menu>
                        }
                      >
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
                {(g) => (
                  <>
                    <TableCell className="tw-cursor-pointer" onClick={() => check(g)}>
                      <Checkbox checked={checked.has(g.id)} onChange={() => undefined} />
                    </TableCell>
                    <TableCell
                      className="tw-cursor-pointer tw-font-medium"
                      onClick={(): void => void edit(g)}
                    >
                      <Link as="button" type="button">
                        {g.details.name}
                      </Link>
                    </TableCell>
                    <TableCell
                      className="tw-cursor-pointer"
                      onClick={(): void => void edit(g, GroupAddEditTabType.Collections)}
                    >
                      <BadgeList items={g.collectionNames} maxItems={3} variant="secondary" />
                    </TableCell>
                    <TableCell>
                      <MenuTrigger
                        menu={
                          <Menu>
                            <MenuItem
                              start={<Icon name="bwi-pencil-square" />}
                              onClick={(): void => void edit(g)}
                            >
                              {t("editInfo")}
                            </MenuItem>
                            <MenuItem
                              start={<Icon name="bwi-user" />}
                              onClick={(): void => void edit(g, GroupAddEditTabType.Members)}
                            >
                              {t("members")}
                            </MenuItem>
                            <MenuItem
                              start={
                                <Icon name={vfo1 ? "bwi-shared-folder" : "bwi-collection-shared"} />
                              }
                              onClick={(): void => void edit(g, GroupAddEditTabType.Collections)}
                            >
                              {tv("collections", "sharedFolders")}
                            </MenuItem>
                            <MenuItem
                              variant="danger"
                              start={<Icon name="bwi-trash" />}
                              onClick={(): void => void remove(g)}
                            >
                              {t("delete")}
                            </MenuItem>
                          </Menu>
                        }
                      >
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
            )}
          </div>
        </>
      )}
    </>
  );
}
