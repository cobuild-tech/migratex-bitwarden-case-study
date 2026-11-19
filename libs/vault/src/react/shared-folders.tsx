import {
  ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { combineLatest, firstValueFrom, map, switchMap } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherListView } from "@bitwarden/sdk-internal";
import { filterOutNullish } from "@bitwarden/common/vault/utils/observable-utilities";
import {
  Accordion,
  Breadcrumb,
  Breadcrumbs,
  BulkAction,
  BulkActionsBar,
  Button,
  FilterMenu,
  FilterOptionNode,
  FilterToggle,
  Icon,
  IconButton,
  IconTile,
  Item,
  ItemContent,
  LayoutFooterPortal,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  Search,
  SelectionConfig,
  SkeletonText,
  StatusLockup,
  Svg,
  TableCellV2,
  TableColumn,
  TableSelectionModel,
  TableToolbar,
  TableV2,
  ToastService,
  Tooltip,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";

import {
  SharedFolderPermission,
  sharedFolderPermissionMessageKey,
} from "../components/shared-folders/shared-folder-permission";
import { SharedFolderRow, sharedFolderRows } from "../components/shared-folders/shared-folder-rows";
import {
  BULK_BAR_CLEARANCE,
  VAULT_TABLE_MIN_HEIGHT,
  VAULT_TABLE_ROW_HEIGHT,
} from "../components/vault-table-sizing";
import { orgIconTile } from "../models/vault-icon-tile";
import { VaultScope, vaultScopeCommands, VaultScopeType } from "../models/vault-scope";
import { PinnedSharedFoldersService } from "../services/pinned-shared-folders.service";
import { BulkDeleteDialogRef } from "../tokens/bulk-delete-dialog.token";
import { BulkEditCollectionAccessDialogRef } from "../tokens/bulk-edit-collection-access-dialog.token";
import { CollectionDialogRef, CollectionDialogTab } from "../tokens/collection-dialog.token";

import { useRouteHref } from "./use-route-href";
import {
  CARD_GRID_TEMPLATE_COLUMNS,
  CARD_GRID_VISIBLE_ROWS,
  cardGridColumns,
  cardGridCountSegments,
  compareSharedFolderPermissions,
  hasActiveSharedFolderChips,
  matchesSharedFolderFilters,
  nestedSharedFolderLabel,
  normalizeSharedFoldersFilterValues,
  reconciledSelection,
  sharedFolderCardGrid,
  sharedFolderPermissionOptions,
  sharedFolderRowCommands,
  sharedFoldersBulkState,
  sharedFoldersEmptyState,
  SharedFoldersFilterValues,
  vaultOrganizationId,
} from "./shared-folders-data";

const NO_PINNED: ReadonlySet<string> = new Set();
const NO_ROWS: readonly SharedFolderRow[] = [];

type LoadedSharedFolders = {
  collections: CollectionView[];
  ciphers: CipherListView[];
  organizations: Organization[];
};

/** `injectVaultOrganizationId()` over the React route params. */
export function useVaultOrganizationId(): OrganizationId | undefined {
  const params = useParams();
  return vaultOrganizationId(params.vaultId as string | undefined);
}

/** `injectVaultOrganization()`: `undefined` until loaded, and for a vault naming no org. */
export function useVaultOrganization(): Organization | undefined {
  const accountService = useService(AccountService);
  const organizationService = useService(OrganizationService);
  const organizationId = useVaultOrganizationId();
  const organizations$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => organizationService.organizations$(userId)),
      ),
    [accountService, organizationService],
  );
  const organizations = useObservable<Organization[] | undefined>(organizations$, undefined);
  return organizations?.find((organization) => organization.id === organizationId);
}

/** The pinned shared folder ids of the active user, as a set. */
function usePinnedIds(): ReadonlySet<string> {
  const accountService = useService(AccountService);
  const pinned = useService(PinnedSharedFoldersService);
  const pinned$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => pinned.pinnedIds$(userId)),
        map((ids) => new Set<string>(ids) as ReadonlySet<string>),
      ),
    [accountService, pinned],
  );
  return useObservable(pinned$, NO_PINNED);
}

// ---------------------------------------------------------------------------------------------
// Breadcrumbs (`vault-shared-folders-breadcrumbs`)
// ---------------------------------------------------------------------------------------------

/**
 * React port of `SharedFoldersBreadcrumbsComponent`: the organization crumb (its tier tile, linked
 * to the vault's All items) and the active Shared folders crumb.
 */
export function SharedFoldersBreadcrumbs() {
  const { t } = useI18n();
  const organization = useVaultOrganization();
  const href = useRouteHref();
  const tile = organization ? orgIconTile(organization.productTierType) : undefined;
  return (
    <div className="tw-flex tw-w-full tw-min-w-0">
      <Breadcrumbs>
        {organization && tile && (
          <Breadcrumb
            href={href(
              vaultScopeCommands({
                type: VaultScopeType.Organization,
                organizationId: organization.id as OrganizationId,
              }),
            )}
            start={
              <IconTile
                icon={tile.icon}
                variant={tile.variant ?? "primary"}
                emphasis={tile.emphasis ?? "subtle"}
                aria-hidden="true"
              />
            }
          >
            {organization.name}
          </Breadcrumb>
        )}
        {/* `[route]="[]"` + merge: the current URL, so it stays active with the table's filters. */}
        <Breadcrumb icon="bwi-shared-folder" href={href([], "merge")} active>
          {t("sharedFolders")}
        </Breadcrumb>
      </Breadcrumbs>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Shared folders page (`vault-shared-folders`)
// ---------------------------------------------------------------------------------------------

export type SharedFoldersProps = {
  /** The client's page header (the `<ng-content>` slot). */
  header?: ReactNode;
  /** `COLLECTION_DIALOG`: gates Add and the row Edit / Access / Delete as a set. */
  collectionDialog?: CollectionDialogRef | null;
  /** `BULK_DELETE_DIALOG`: the row Delete and the bulk Delete. */
  bulkDeleteDialog?: BulkDeleteDialogRef | null;
  /** `BULK_EDIT_COLLECTION_ACCESS_DIALOG`: the bulk Edit access. */
  bulkEditAccessDialog?: BulkEditCollectionAccessDialogRef | null;
  /**
   * Render the bulk bar into the React `Layout` footer (`LayoutFooterService` portal in Angular).
   * Off while the page sits in the Angular layout (until u31); the bar then renders in place.
   */
  inLayoutFooter?: boolean;
};

/**
 * React port of libs `SharedFoldersComponent` (`vault-shared-folders`): the top-level shared
 * folders of one organization vault, with search, Pinned toggle, Permissions chip, Add, per-row
 * Options menu, and the bulk actions bar. Dialogs are props, standing in for the optional tokens.
 */
export function SharedFolders({
  header,
  collectionDialog,
  bulkDeleteDialog,
  bulkEditAccessDialog,
  inLayoutFooter = false,
}: SharedFoldersProps) {
  const { t } = useI18n();
  const accountService = useService(AccountService);
  const cipherService = useService(CipherService);
  const collectionService = useService(CollectionService);
  const organizationService = useService(OrganizationService);
  const pinnedService = useService(PinnedSharedFoldersService);
  const toast = useService(ToastService);
  const href = useRouteHref();

  const organizationId = useVaultOrganizationId();
  const pinnedIds = usePinnedIds();

  const loaded$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) =>
          combineLatest([
            collectionService.decryptedCollections$(userId),
            cipherService.cipherListViews$(userId).pipe(filterOutNullish()),
            organizationService.organizations$(userId),
          ]),
        ),
        map(([collections, ciphers, organizations]): LoadedSharedFolders => ({
          collections,
          ciphers: ciphers as CipherListView[],
          organizations,
        })),
      ),
    [accountService, cipherService, collectionService, organizationService],
  );
  const loaded = useObservable<LoadedSharedFolders | undefined>(loaded$, undefined);
  const loading = loaded === undefined;

  const organization = loaded?.organizations.find((org) => org.id === organizationId);
  const rows = useMemo<readonly SharedFolderRow[]>(
    () =>
      organizationId == null || loaded == null
        ? NO_ROWS
        : sharedFolderRows({
            organizationId,
            organization: loaded.organizations.find((org) => org.id === organizationId),
            collections: loaded.collections,
            ciphers: loaded.ciphers,
          }),
    [loaded, organizationId],
  );

  // Chip state, controlled here so the empty state's Clear all and the Pinned guard can read it.
  const [values, setValues] = useState<SharedFoldersFilterValues>({});
  const setValue = useCallback(
    <K extends keyof SharedFoldersFilterValues>(key: K, value: SharedFoldersFilterValues[K]) =>
      setValues((current) => ({ ...current, [key]: value })),
    [],
  );
  const onRestoredValues = useCallback(
    (restored: Record<string, unknown>) =>
      setValues((current) => ({ ...current, ...normalizeSharedFoldersFilterValues(restored) })),
    [],
  );
  const filter = useCallback(
    (row: SharedFolderRow, tableValues: SharedFoldersFilterValues) =>
      matchesSharedFolderFilters(row, normalizeSharedFoldersFilterValues(tableValues), pinnedIds),
    [pinnedIds],
  );

  // Selection: stable config, re-pointed by id when the rows re-emit (`reconcileSelection`).
  const selectionModel = useRef<TableSelectionModel<SharedFolderRow> | undefined>(undefined);
  const [selected, setSelected] = useState<readonly SharedFolderRow[]>(NO_ROWS);
  const multiSelect = useMemo<SelectionConfig<SharedFolderRow>>(() => ({ multiple: true }), []);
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

  const bulk = sharedFoldersBulkState({
    rows,
    selected,
    hasBulkEditAccessDialog: bulkEditAccessDialog != null,
    hasBulkDeleteDialog: bulkDeleteDialog != null,
  });
  const hasCollectionDialog = collectionDialog != null;
  const canAdd = hasCollectionDialog && (organization?.canCreateNewCollections ?? false);
  const permissionOptions = sharedFolderPermissionOptions(rows);
  const noPinned = !rows.some((row) => pinnedIds.has(row.id));
  const empty = sharedFoldersEmptyState(rows.length > 0);

  const addSharedFolder = async () => {
    if (organizationId == null) {
      return;
    }
    await collectionDialog?.open({ organizationId });
  };

  const togglePin = async (row: SharedFolderRow) => {
    const userId = await firstUserId(accountService);
    if (pinnedIds.has(row.id)) {
      await pinnedService.unpin(userId, row.id);
      toast.showToast({ variant: "success", message: t("folderUnpinnedFromSidebar", row.name) });
    } else {
      await pinnedService.pin(userId, row.id);
      toast.showToast({ variant: "success", message: t("folderPinnedToSidebar", row.name) });
    }
  };

  const openSharedFolder = (row: SharedFolderRow, initialTab: CollectionDialogTab) =>
    collectionDialog?.open({
      organizationId: row.organizationId,
      collectionId: row.id,
      initialTab,
    });

  const deleteSharedFolders = async (collections: CollectionView[]) => {
    if (organization == null || collections.length === 0) {
      return;
    }
    await bulkDeleteDialog?.open({ organization, collections });
  };

  const editSelectedAccess = async () => {
    const collections = selected.map((row) => row.collection);
    if (organizationId == null || collections.length === 0) {
      return;
    }
    await bulkEditAccessDialog?.open({ organizationId, collections });
  };

  const columns: TableColumn<SharedFolderRow, string>[] = [
    {
      key: "name",
      header: t("name"),
      sortable: true,
      defaultSort: "asc",
      width: "minmax(240px, 480px)",
      sortFn: (a, b) => a.name.localeCompare(b.name),
      cell: (row) => (
        <TableCellV2
          start={<IconTile icon="bwi-shared-folder" size="sm" aria-hidden="true" />}
          secondary={nestedSharedFolderLabel(row.nestedSharedFolders, t)}
        >
          <span className="tw-flex tw-min-w-0 tw-items-center tw-gap-1.5">
            <Tooltip content={row.name}>
              <Link
                truncate
                id={`shared-folders_link_name-${row.id}`}
                href={href(sharedFolderRowCommands(row))}
              >
                {row.name}
              </Link>
            </Tooltip>
            {pinnedIds.has(row.id) && (
              <Icon
                name="bwi-pin"
                className="tw-shrink-0 tw-text-muted"
                id={`shared-folders_icon_pinned-${row.id}`}
                ariaLabel={t("pinned")}
              />
            )}
          </span>
        </TableCellV2>
      ),
    },
    {
      key: "permissions",
      header: t("permissions"),
      sortable: true,
      width: "minmax(200px, 320px)",
      sortFn: compareSharedFolderPermissions,
      cell: (row) => (
        <TableCellV2>{t(sharedFolderPermissionMessageKey(row.permissions))}</TableCellV2>
      ),
    },
    {
      key: "items",
      header: t("items"),
      sortable: true,
      width: "minmax(100px, 160px)",
      sortFn: (a, b) => a.items - b.items,
      cell: (row) => <TableCellV2>{row.items}</TableCellV2>,
    },
    {
      key: "options",
      header: <span className="tw-w-full tw-text-end">{t("options")}</span>,
      width: "minmax(80px, 1fr)",
      loading: (
        <TableCellV2>
          <div className="tw-flex tw-justify-end">
            <SkeletonText className="tw-w-6" />
          </div>
        </TableCellV2>
      ),
      cell: (row) => {
        const pinned = pinnedIds.has(row.id);
        const menu = (
          <Menu>
            <MenuItem
              id={`shared-folders_menu-item_pin-${row.id}`}
              start={<Icon name={pinned ? "bwi-unpin" : "bwi-pin"} fixedWidth />}
              onClick={(): void => void togglePin(row)}
            >
              {t(pinned ? "unpinFromSidebar" : "pinToSidebar")}
            </MenuItem>
            {hasCollectionDialog && row.canEdit && (
              <MenuItem
                id={`shared-folders_menu-item_edit-${row.id}`}
                start={<Icon name="bwi-pencil-square" fixedWidth />}
                onClick={(): void => void openSharedFolder(row, CollectionDialogTab.Info)}
              >
                {t("edit")}
              </MenuItem>
            )}
            {hasCollectionDialog && row.canEdit && (
              <MenuItem
                id={`shared-folders_menu-item_access-${row.id}`}
                start={<Icon name="bwi-users" fixedWidth />}
                onClick={(): void => void openSharedFolder(row, CollectionDialogTab.Access)}
              >
                {t("access")}
              </MenuItem>
            )}
            {hasCollectionDialog && row.canDelete && (
              <MenuItem
                id={`shared-folders_menu-item_delete-${row.id}`}
                variant="danger"
                start={<Icon name="bwi-trash" fixedWidth />}
                onClick={(): void => void deleteSharedFolders([row.collection])}
              >
                {t("delete")}
              </MenuItem>
            )}
          </Menu>
        );
        return (
          <TableCellV2
            end={
              <MenuTrigger menu={menu}>
                <IconButton
                  type="button"
                  icon="bwi-ellipsis-v"
                  size="small"
                  label={t("optionsForItem", row.name)}
                />
              </MenuTrigger>
            }
          />
        );
      },
    },
  ];

  const bulkActions: BulkAction[] = [
    ...(bulk.showEditAccess
      ? [
          {
            id: "editAccess",
            icon: "bwi-users" as const,
            label: t("editAccess"),
            action: (): void => void editSelectedAccess(),
            disabled: bulk.editAccessDisabled,
          },
        ]
      : []),
    ...(bulk.showDelete
      ? [
          {
            id: "delete",
            icon: "bwi-trash" as const,
            label: t("delete"),
            action: (): void => void deleteSharedFolders(selected.map((row) => row.collection)),
            disabled: bulk.deleteDisabled,
          },
        ]
      : []),
  ];
  const bar = bulk.selectionOn ? (
    <BulkActionsBar
      selectedCount={selected.length}
      onClear={() => selectionModel.current?.clear()}
      actions={bulkActions}
    />
  ) : null;

  const permissionMenuOptions = permissionOptions.map(
    (permission): FilterOptionNode<SharedFolderPermission> => ({
      value: permission,
      label: t(sharedFolderPermissionMessageKey(permission)),
    }),
  );

  return (
    <>
      {header}
      <div
        className="tw-flex tw-flex-col tw-flex-1 tw-min-h-0"
        style={{
          minHeight: VAULT_TABLE_MIN_HEIGHT,
          marginBottom: selected.length > 0 ? BULK_BAR_CLEARANCE : 0,
        }}
      >
        <TableV2<SharedFolderRow, string, SharedFoldersFilterValues>
          data={rows}
          columns={columns}
          filter={filter}
          filterValues={{ search: values.search } as SharedFoldersFilterValues}
          onFilterValuesChange={onRestoredValues}
          loading={loading}
          queryParam="sharedFolders"
          getRowKey={(row) => row.id}
          selection={bulk.selectionOn ? multiSelect : undefined}
          selectionRef={selectionModel}
          onSelectedChange={setSelected}
          virtualRowHeight={VAULT_TABLE_ROW_HEIGHT}
          height="fill"
          empty={
            <StatusLockup
              graphic={<Svg content={empty.icon} />}
              title={t(empty.titleKey)}
              description={t(empty.descriptionKey)}
              button={
                hasActiveSharedFolderChips(values) ? (
                  <Button
                    id="shared-folders_button_clear-filters"
                    type="button"
                    buttonType="secondary"
                    startIcon="bwi-clear"
                    className="tw-mb-6"
                    onClick={() =>
                      setValues((current) => ({
                        search: current.search,
                        permissions: undefined,
                        pinned: undefined,
                      }))
                    }
                  >
                    {t("clearAll")}
                  </Button>
                ) : undefined
              }
            />
          }
          toolbar={
            <TableToolbar
              search={
                <Search
                  className="tw-flex-1"
                  placeholder={t("search")}
                  value={values.search ?? ""}
                  onChange={(value) => setValue("search", value)}
                />
              }
              end={
                canAdd ? (
                  <Button
                    id="shared-folders_button_add"
                    type="button"
                    buttonType="primary"
                    startIcon="bwi-plus"
                    onClick={(): void => void addSharedFolder()}
                  >
                    {t("add")}
                  </Button>
                ) : undefined
              }
              filters={
                <>
                  <FilterToggle
                    filterKey="pinned"
                    label={t("pinned")}
                    icon="bwi-pin"
                    value={values.pinned ?? false}
                    onChange={(value) => setValue("pinned", value || undefined)}
                    disabled={noPinned && !values.pinned}
                    disabledTooltip={noPinned ? t("noPinnedFoldersTooltip") : ""}
                  />
                  {permissionOptions.length > 1 && (
                    <FilterMenu<SharedFolderPermission>
                      filterKey="permissions"
                      placeholderText={t("permissions")}
                      multiple
                      options={permissionMenuOptions}
                      value={values.permissions ?? []}
                      onChange={(value) =>
                        setValue(
                          "permissions",
                          value == null
                            ? undefined
                            : Array.isArray(value)
                              ? [...value]
                              : [value as SharedFolderPermission],
                        )
                      }
                    />
                  )}
                </>
              }
            />
          }
        />
      </div>
      {bar && (inLayoutFooter ? <LayoutFooterPortal>{bar}</LayoutFooterPortal> : bar)}
    </>
  );
}

function firstUserId(accountService: AccountService) {
  return firstValueFrom(accountService.activeAccount$.pipe(getUserId));
}

// ---------------------------------------------------------------------------------------------
// Card grid (`vault-shared-folder-card-grid`)
// ---------------------------------------------------------------------------------------------

let nextGridId = 0;

export type SharedFolderCardGridProps = {
  /** The collections of the vault in view (flat). */
  collections: CollectionView[];
  /** The page scope; the drilled-in folder is what the grid renders the children of. */
  scope: VaultScope;
  /** Whether the section starts open. */
  open?: boolean;
  /** Whether the overflow cards start revealed (reset when the children change). */
  initiallyExpanded?: boolean;
};

/**
 * React port of `SharedFolderCardGridComponent`: the direct children of the drilled-in shared
 * folder as link cards, three rows on show (by measured column count) with a Show all / Show less
 * trigger that moves focus to the first revealed card.
 */
export function SharedFolderCardGrid({
  collections,
  scope,
  open = true,
  initiallyExpanded = false,
}: SharedFolderCardGridProps) {
  const { t } = useI18n();
  const href = useRouteHref();
  const [listId] = useState(() => `shared-folder-card-grid-list-${nextGridId++}`);
  const model = useMemo(() => sharedFolderCardGrid(collections, scope), [collections, scope]);
  const cards = model.cards;
  const folderIds = cards.map((card) => card.id).join(",");

  // `linkedSignal`: reset to `initiallyExpanded` whenever the set of children changes.
  const [expandedState, setExpandedState] = useState({
    key: folderIds,
    initiallyExpanded,
    expanded: initiallyExpanded,
  });
  const expanded =
    expandedState.key === folderIds && expandedState.initiallyExpanded === initiallyExpanded
      ? expandedState.expanded
      : initiallyExpanded;

  const listRef = useRef<HTMLUListElement | null>(null);
  const [width, setWidth] = useState(0);
  const hasList = cards.length > 0;
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }
    // Primed so the first paint already has a width.
    setWidth(list.clientWidth);
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width),
    );
    observer.observe(list);
    return () => observer.disconnect();
  }, [hasList]);

  const collapsedCount = cardGridColumns(width) * CARD_GRID_VISIBLE_ROWS;
  const overflow = cards.slice(collapsedCount);
  const displayed = expanded ? cards : cards.slice(0, collapsedCount);

  const pendingFocus = useRef<number | null>(null);
  const cardRefs = useRef<Array<HTMLLIElement | null>>([]);
  useEffect(() => {
    if (pendingFocus.current != null && expanded) {
      cardRefs.current[pendingFocus.current]?.querySelector<HTMLElement>("a")?.focus();
      pendingFocus.current = null;
    }
  });

  if (cards.length === 0) {
    return null;
  }

  const toggle = () => {
    const next = !expanded;
    setExpandedState({ key: folderIds, initiallyExpanded, expanded: next });
    // Only the toggle moves focus: to the first card the expand reveals.
    pendingFocus.current = next ? collapsedCount : null;
  };

  const count = cardGridCountSegments(cards.length, t);

  return (
    <Accordion
      className="tw-mb-8"
      title={t("sharedFoldersInParent", model.parentName)}
      variant="subtle"
      defaultOpen={open}
      height="auto"
      end={
        <span className="tw-shrink-0 tw-text-muted tw-text-sm">
          {count.before}
          <strong className="tw-text-main tw-font-bold">{count.count}</strong>
          {count.after}
        </span>
      }
    >
      <div>
        <ul
          ref={listRef}
          id={listId}
          className="tw-m-0 tw-grid tw-list-none tw-gap-3 tw-p-0"
          style={{ gridTemplateColumns: CARD_GRID_TEMPLATE_COLUMNS }}
        >
          {displayed.map((card, index) => (
            <li
              key={card.id}
              ref={(element) => {
                cardRefs.current[index] = element;
              }}
            >
              <Item size="lg" className="!tw-mb-0 tw-h-full">
                <ItemContent
                  as="a"
                  id={`shared-folder-card-grid_link_folder-${card.id}`}
                  href={href(card.commands)}
                  start={<IconTile icon="bwi-shared-folder" />}
                  secondary={nestedSharedFolderLabel(card.nestedSharedFolders, t)}
                  end={<Icon name="bwi-angle-right" className="tw-text-2xl" />}
                >
                  {card.name}
                </ItemContent>
              </Item>
            </li>
          ))}
        </ul>
        {overflow.length > 0 && (
          <Link
            as="button"
            type="button"
            id="shared-folder-card-grid_button_toggle-overflow"
            linkType="default"
            className="tw-text-sm tw-mt-3"
            endIcon={expanded ? "bwi-angle-up" : "bwi-angle-down"}
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={toggle}
          >
            {t(expanded ? "showLess" : "showAll")}
          </Link>
        )}
      </div>
    </Accordion>
  );
}
