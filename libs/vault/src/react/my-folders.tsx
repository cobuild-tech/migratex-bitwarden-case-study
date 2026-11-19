import { Injector, runInInjectionContext } from "@angular/core";
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { combineLatest, firstValueFrom, lastValueFrom, map, switchMap } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderApiServiceAbstraction } from "@bitwarden/common/vault/abstractions/folder/folder-api.service.abstraction";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { filterOutNullish } from "@bitwarden/common/vault/utils/observable-utilities";
import {
  Banner,
  BulkActionsBar,
  Button,
  DialogService,
  IconButton,
  Search,
  SelectionConfig,
  StatusLockup,
  Svg,
  TableCellV2,
  TableColumn,
  TableSelectionModel,
  TableToolbar,
  TableV2,
  ToastService,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { buildFolderRows, FolderTableRow } from "../models/folder-table-row";
import {
  OrganizationUserNotificationBannerData,
  VaultOrganizationUserNotificationsService,
} from "../services/vault-organization-user-notifications.service";

import { openAddEditFolderDialog, openDeleteFolderDialog } from "./collection-folder-dialogs";
import {
  EMPTY_FOLDERS_STATE,
  emptyFoldersProperties,
  emptyFoldersState,
  matchesFolderSearch,
  reconciledSelection,
} from "./shared-folders-data";

const NO_FOLDER_ROWS: readonly FolderTableRow[] = [];

// ---------------------------------------------------------------------------------------------
// Empty folders (`vault-empty-folders`)
// ---------------------------------------------------------------------------------------------

export type EmptyFoldersProps = {
  hasItems: boolean;
  search?: string;
  onClearSearch?: () => void;
  /** `[slot=empty-add-folder]`: shown only for the "no folders yet" state. */
  addFolder?: ReactNode;
};

/** React port of `EmptyFoldersComponent`. Renders nothing while rows are on show. */
export function EmptyFolders({ hasItems, search, onClearSearch, addFolder }: EmptyFoldersProps) {
  const { t } = useI18n();
  const properties = emptyFoldersProperties(emptyFoldersState(hasItems, search), search, t);
  if (!properties) {
    return null;
  }
  return (
    <StatusLockup
      graphic={<Svg content={properties.icon} />}
      title={properties.title}
      description={properties.description}
      button={
        properties.key === EMPTY_FOLDERS_STATE.emptyFolders ? (
          addFolder
        ) : (
          <Button
            type="button"
            buttonType="secondary"
            startIcon="bwi-clear"
            onClick={(): void => onClearSearch?.()}
          >
            {t("clearSearch")}
          </Button>
        )
      }
    />
  );
}

// ---------------------------------------------------------------------------------------------
// My folders (`vault-my-folders`)
// ---------------------------------------------------------------------------------------------

export type MyFoldersProps = {
  /** The client's page header (the `<ng-content>` slot). */
  header?: ReactNode;
};

/**
 * React port of libs `MyFoldersComponent` (`vault-my-folders`): the folders table (name, item
 * count, edit/delete), search, Add folder, and bulk delete. Dialogs are the u29 g React ports.
 */
export function MyFolders({ header }: MyFoldersProps) {
  const { t } = useI18n();
  const accountService = useService(AccountService);
  const cipherService = useService(CipherService);
  const dialogService = useService(DialogService);
  const folderApiService = useService(FolderApiServiceAbstraction);
  const folderService = useService(FolderService);
  const logService = useService(LogService);
  const toast = useService(ToastService);

  const rows$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) =>
          combineLatest([
            folderService.folderViews$(userId),
            cipherService.cipherListViews$(userId).pipe(filterOutNullish()),
          ]),
        ),
        map(([folders, ciphers]) => buildFolderRows(folders, ciphers)),
      ),
    [accountService, cipherService, folderService],
  );
  const loaded = useObservable<FolderTableRow[] | undefined>(rows$, undefined);
  const rows = loaded ?? NO_FOLDER_ROWS;

  const [search, setSearch] = useState("");
  const filter = useCallback(
    (row: FolderTableRow, values: { search?: string }) => matchesFolderSearch(row, values.search),
    [],
  );

  const selectionModel = useRef<TableSelectionModel<FolderTableRow> | undefined>(undefined);
  const [selected, setSelected] = useState<readonly FolderTableRow[]>(NO_FOLDER_ROWS);
  const selection = useMemo<SelectionConfig<FolderTableRow>>(() => ({ multiple: true }), []);
  useEffect(() => {
    const model = selectionModel.current;
    if (!model) {
      return;
    }
    const next = reconciledSelection(model.selected(), rows);
    if (next) {
      model.clear();
      model.select(...next);
    }
  }, [rows]);

  const userId = () => firstValueFrom(accountService.activeAccount$.pipe(getUserId));

  const addFolder = async () => {
    await lastValueFrom(openAddEditFolderDialog(dialogService).closed, {
      defaultValue: undefined,
    });
  };

  const editFolder = async (row: FolderTableRow) => {
    const folder = await firstValueFrom(folderService.getDecrypted$(row.id, await userId()));
    if (folder == null) {
      return;
    }
    await lastValueFrom(
      openAddEditFolderDialog(dialogService, {
        editFolderConfig: { folder: { ...folder } as FolderView },
        hideDelete: true,
      }).closed,
      { defaultValue: undefined },
    );
  };

  const deleteFolders = async (ids: string[], successKey: string) => {
    const user = await userId();
    try {
      if (ids.length === 1) {
        await folderApiService.delete(ids[0], user);
      } else {
        await folderApiService.deleteMany(ids, user);
      }
    } catch (e) {
      logService.error("Error deleting folders", e);
      toast.showToast({ variant: "error", message: t("errorOccurred") });
      return;
    }
    toast.showToast({ variant: "success", message: t(successKey) });
  };

  const deleteFolder = async (row: FolderTableRow) => {
    const confirmed = await lastValueFrom(
      openDeleteFolderDialog(dialogService, { folderName: row.displayName }).closed,
      { defaultValue: undefined },
    );
    if (!confirmed) {
      return;
    }
    await deleteFolders([row.id], "deletedFolder");
  };

  const deleteSelected = async () => {
    if (selected.length === 0) {
      return;
    }
    if (selected.length === 1) {
      await deleteFolder(selected[0]);
      return;
    }
    const confirmed = await lastValueFrom(
      openDeleteFolderDialog(dialogService, { count: selected.length }).closed,
      { defaultValue: undefined },
    );
    if (!confirmed) {
      return;
    }
    await deleteFolders(
      selected.map((row) => row.id),
      "foldersDeleted",
    );
  };

  const columns: TableColumn<FolderTableRow, string>[] = [
    {
      key: "name",
      header: t("name"),
      sortable: true,
      defaultSort: "asc",
      width: "minmax(12rem, 20rem)",
      sortFn: (a, b) => a.name.localeCompare(b.name),
      cell: (row) => <TableCellV2>{row.displayName}</TableCellV2>,
    },
    {
      key: "itemCount",
      header: t("items"),
      sortable: true,
      width: "120px",
      sortFn: (a, b) => a.itemCount - b.itemCount,
      cell: (row) => <TableCellV2>{row.itemCount}</TableCellV2>,
    },
    {
      key: "options",
      header: <span className="tw-w-full tw-text-end">{t("options")}</span>,
      cell: (row) => (
        <TableCellV2
          end={
            <>
              <IconButton
                type="button"
                icon="bwi-pencil-square"
                size="small"
                id={`my-folders_button_edit-${row.id}`}
                label={t("editFolderNamed", row.displayName)}
                onClick={(): void => void editFolder(row)}
              />
              <IconButton
                type="button"
                icon="bwi-trash"
                buttonType="dangerGhost"
                size="small"
                id={`my-folders_button_delete-${row.id}`}
                label={t("deleteFolderNamed", row.displayName)}
                onClick={(): void => void deleteFolder(row)}
              />
            </>
          }
        />
      ),
    },
  ];

  const addButton = (id: string) => (
    <Button
      type="button"
      buttonType="primary"
      startIcon="bwi-plus"
      id={id}
      onClick={(): void => void addFolder()}
    >
      {t("addFolder")}
    </Button>
  );

  return (
    <>
      {header}
      <TableV2<FolderTableRow, string, { search?: string }>
        data={rows}
        columns={columns}
        filter={filter}
        filterValues={{ search }}
        loading={loaded === undefined}
        selection={selection}
        selectionRef={selectionModel}
        onSelectedChange={setSelected}
        getRowKey={(row) => row.id}
        empty={
          <EmptyFolders
            hasItems={rows.length > 0}
            search={search}
            onClearSearch={() => setSearch("")}
            addFolder={addButton("my-folders_empty_button_add-folder")}
          />
        }
        toolbar={
          <TableToolbar
            search={
              <Search
                id="my-folders_input_search"
                className="tw-flex-1"
                aria-label={t("search")}
                placeholder={t("search")}
                value={search}
                onChange={setSearch}
              />
            }
            end={addButton("my-folders_button_add-folder")}
          />
        }
      />
      <BulkActionsBar
        selectedCount={selected.length}
        onClear={() => selectionModel.current?.clear()}
        actions={[
          {
            id: "delete",
            icon: "bwi-trash",
            label: t("delete"),
            action: (): void => void deleteSelected(),
          },
        ]}
      />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Organization user notifications (`vault-organization-user-notifications`)
// ---------------------------------------------------------------------------------------------

export type VaultOrganizationUserNotificationsProps = {
  /** Overrides the service (tests). */
  service?: Pick<
    VaultOrganizationUserNotificationsService,
    | "notificationData$"
    | "showNotificationBanner$"
    | "saveDismissalToState"
    | "recordActionButtonClick"
  >;
  className?: string;
};

/**
 * React port of `VaultOrganizationUserNotificationsComponent`. The service is component-provided
 * in Angular and uses `inject()` fields, so the port builds one in the root injection context.
 */
export function VaultOrganizationUserNotifications({
  service: serviceOverride,
  className,
}: VaultOrganizationUserNotificationsProps) {
  const injector = useService(Injector);
  const [service] = useState(
    () =>
      serviceOverride ??
      runInInjectionContext(injector, () => new VaultOrganizationUserNotificationsService()),
  );
  const data = useObservable<OrganizationUserNotificationBannerData | null | undefined>(
    service.notificationData$,
    undefined,
  );
  const show = useObservable(service.showNotificationBanner$, false);

  if (!show || !data) {
    return null;
  }
  const close = (): void => void service.saveDismissalToState();
  const header = data.header ?? undefined;
  return (
    <div className={className}>
      {header && data.buttonText ? (
        <Banner
          title={header}
          actions={
            <Button
              type="button"
              buttonType="primary"
              onClick={(): void =>
                void service.recordActionButtonClick(data.organizationId as OrganizationId)
              }
            >
              {data.buttonText}
            </Button>
          }
        >
          {data.description}
        </Banner>
      ) : (
        <Banner title={header} onDismiss={close}>
          {data.description}
        </Banner>
      )}
    </div>
  );
}
