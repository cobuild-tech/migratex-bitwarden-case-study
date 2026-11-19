import { signal } from "@angular/core";
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { map, of, switchMap } from "rxjs";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import {
  ChipGroup,
  ChipGroupItem,
  FilterDivider,
  FilterMenu,
  FilterOptionNode,
  FilterToggle,
  getAvatarDefaultColor,
  Icon,
  IconTile,
  IconTileOptions,
  Link,
  Search,
  SelectionConfig,
  SkeletonText,
  TableCellV2,
  TableColumn,
  TableSelectionModel,
  TableToolbar,
  TableV2,
} from "@bitwarden/react-components";
import {
  ServiceToken,
  useI18n,
  useNavigate,
  useObservable,
  useOptionalService,
  useService,
} from "@bitwarden/react-core";

import {
  BULK_BAR_CLEARANCE,
  VAULT_TABLE_MIN_HEIGHT,
  VAULT_TABLE_ROW_HEIGHT,
} from "../components/vault-table-sizing";
import { VaultItem } from "../components/vault-item";
import { personalIconTile } from "../models/vault-icon-tile";
import { ALL_ITEMS_SCOPE, VaultScope, vaultScopeCommands } from "../models/vault-scope";
import { VAULT_BASE_ROUTE } from "../routing/vault-base-route";
import { VaultBatchBarService } from "../services/vault-batch-bar.service";

import {
  DEFAULT_COPY_PRESENTATION,
  VaultItemsTableActionsCell,
  VaultItemsTableActionsHeader,
  VaultItemsTableActionsLoading,
  type VaultItemsTableCopyPresentation,
  type VaultItemsTableRowAction,
} from "./vault-items-table-actions";
import {
  ALL_CIPHER_TYPES,
  actionsColumnWidth,
  availableCipherTypes,
  cipherTypeLabel,
  collectionNameMap,
  compareChips,
  folderChips,
  groupedSharedFolders,
  isCellActivation,
  matchesChipFilters,
  MAX_SELECTION_COUNT,
  MY_VAULT,
  nameMap,
  nestedFolderOptions,
  normalizeFilterValues,
  organizationTileMap,
  SEARCH_FILTER_KEY,
  sharedFolderChips,
  sharedFolderSections,
  buildNestedSharedFolders,
  sortByName,
  VAULT_COLUMNS,
  VAULT_FILTER_KEYS,
  VAULT_FILTER_NAMESPACE,
  vaultChipState,
  vaultIconTile,
  VaultItemsTableColumn,
  VaultItemsTableFilters,
  vaultName,
  visibleColumns,
} from "./vault-items-table-data";
import { useCipherSearchMatches } from "./vault-items-table-search";
import { VaultIcon } from "./vault-icon";

/** What the table hands its empty-state renderer (`vault-empty-vault`'s inputs and outputs). */
export type VaultItemsTableEmptyContext = {
  hasItems: boolean;
  filterValues: VaultItemsTableFilters;
  clearSearch: () => void;
  clearFilters: () => void;
};

export type VaultItemsTableProps<C extends CipherViewLike> = {
  ciphers: readonly C[];
  loading?: boolean;
  rowActions?: readonly VaultItemsTableRowAction<C>[];
  copyPresentation?: VaultItemsTableCopyPresentation;
  folders?: readonly FolderView[];
  collections?: readonly CollectionView[];
  organizations?: readonly Organization[];
  cipherTypes?: readonly CipherType[];
  scopedOrganizationId?: OrganizationId;
  /** Chip selections to open with. Read once, on mount. */
  initialFilterValues?: Partial<VaultItemsTableFilters>;
  /** Runs when a row's name (or any data cell) is activated; omit for plain-text names. */
  itemAction?: (item: C) => void | Promise<void>;
  orgRequiresDataOwnership?: boolean;
  scope?: VaultScope;
  defaultCollectionId?: string;
  myVaultItemCount?: number;
  /** Page-level toolbar controls (`slot="toolbar"`). */
  toolbar?: ReactNode;
  /**
   * The empty state (`vault-empty-vault`, ported in u30 e). Omitted, the table's generic
   * "no matching items" lockup shows.
   */
  renderEmpty?: (context: VaultItemsTableEmptyContext) => ReactNode;
  onSelectedChange?: (selected: readonly C[]) => void;
};

/** The active user's avatar color, for the "My vault" tile. */
function useUserAvatarColor(): string | undefined {
  const accountService = useService(AccountService);
  const avatarService = useService(AvatarService);
  const color$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        switchMap((account) =>
          account
            ? avatarService
                .getUserAvatarColor$(account.id)
                .pipe(
                  map(
                    (color): string | undefined =>
                      color ?? getAvatarDefaultColor(account.id, account.name),
                  ),
                )
            : of(undefined),
        ),
      ),
    [accountService, avatarService],
  );
  return useObservable(color$, undefined);
}

const EMPTY: readonly any[] = Object.freeze([]); // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * React port of libs `vault-items-table`: the shared cipher-only vault list on `TableV2`, with its
 * own search and filter chips, sorting, selection, and row actions. Hosts supply rows and actions;
 * the table builds no domain events.
 *
 * With `VaultBatchBarService` provided, the table registers its selection as the bar's source.
 */
export function VaultItemsTable<C extends CipherViewLike>({
  ciphers,
  loading = false,
  rowActions = EMPTY,
  copyPresentation = DEFAULT_COPY_PRESENTATION,
  folders = EMPTY,
  collections = EMPTY,
  organizations = EMPTY,
  cipherTypes = ALL_CIPHER_TYPES,
  scopedOrganizationId,
  initialFilterValues,
  itemAction,
  orgRequiresDataOwnership = false,
  scope,
  defaultCollectionId,
  myVaultItemCount = 0,
  toolbar,
  renderEmpty,
  onSelectedChange,
}: VaultItemsTableProps<C>) {
  const { t } = useI18n();
  const i18nService = useService(I18nService);
  const navigate = useNavigate();
  const vaultBaseRoute = useService(VAULT_BASE_ROUTE as unknown as ServiceToken<string>);
  const batchBar = useOptionalService(VaultBatchBarService) as VaultBatchBarService<C> | null;
  const avatarColor = useUserAvatarColor();

  const [rawValues, setValues] = useState<VaultItemsTableFilters>(() =>
    normalizeFilterValues(initialFilterValues ?? {}),
  );
  const setChip = useCallback(
    <K extends keyof VaultItemsTableFilters>(key: K, value: VaultItemsTableFilters[K]) =>
      setValues((current) => ({ ...current, [key]: value })),
    [],
  );
  const onRestoredValues = useCallback(
    (restored: Record<string, unknown>) =>
      setValues((current) => ({ ...current, ...normalizeFilterValues(restored) })),
    [],
  );
  const search = rawValues.search ?? "";

  const sorted = useMemo(() => sortByName(ciphers), [ciphers]);
  const searchMatches = useCipherSearchMatches(ciphers, search, scopedOrganizationId);

  const chips = vaultChipState({
    ciphers,
    organizations,
    collections,
    folders,
    scope,
    scopedOrganizationId,
    orgRequiresDataOwnership,
    myVaultItemCount,
    defaultCollectionId,
  });

  // A "My vault" pick this page can't show is dropped from the chip (and so from the URL the
  // table mirrors) and sent to All items instead — see the effect below.
  const myVaultOutsideScope = chips.myVaultOutsideScope;
  const pickedMyVault =
    myVaultOutsideScope && Array.isArray(rawValues.vault) && rawValues.vault.includes(MY_VAULT);
  const values = withoutMyVault(rawValues, pickedMyVault);
  useEffect(() => {
    if (pickedMyVault) {
      void navigate(vaultScopeCommands(ALL_ITEMS_SCOPE, vaultBaseRoute), {
        queryParams: { [`${VAULT_FILTER_NAMESPACE}.${VAULT_FILTER_KEYS.vault}`]: MY_VAULT },
      });
    }
  }, [navigate, pickedMyVault, vaultBaseRoute]);

  const folderNames = useMemo(() => nameMap(folders), [folders]);
  const collectionNames = useMemo(() => collectionNameMap(collections), [collections]);
  const organizationNames = useMemo(() => nameMap(organizations), [organizations]);
  const organizationTiles = useMemo(() => organizationTileMap(organizations), [organizations]);

  const chipsById = useMemo(() => {
    const byId = new Map<string, { shared: ChipGroupItem[]; folders: ChipGroupItem[] }>();
    for (const cipher of ciphers) {
      byId.set(String(cipher.id), {
        shared: sharedFolderChips(cipher, collectionNames),
        folders: folderChips(cipher, folderNames),
      });
    }
    return byId;
  }, [ciphers, collectionNames, folderNames]);
  const sharedOf = useCallback(
    (cipher: C) =>
      chipsById.get(String(cipher.id))?.shared ?? sharedFolderChips(cipher, collectionNames),
    [chipsById, collectionNames],
  );
  const foldersOf = useCallback(
    (cipher: C) => chipsById.get(String(cipher.id))?.folders ?? folderChips(cipher, folderNames),
    [chipsById, folderNames],
  );

  const filter = useCallback(
    (cipher: C, filterValues: VaultItemsTableFilters) =>
      (searchMatches === undefined || searchMatches.has(String(cipher.id))) &&
      matchesChipFilters(cipher, filterValues, defaultCollectionId),
    [defaultCollectionId, searchMatches],
  );

  // Selection: stable config, re-pointed by id when rows are re-emitted.
  const selectionModel = useRef<TableSelectionModel<C> | undefined>(undefined);
  const selection = useMemo<SelectionConfig<C>>(
    () => ({
      multiple: true,
      max: MAX_SELECTION_COUNT,
      canSelect: (row) => !CipherViewLikeUtils.decryptionFailure(row),
    }),
    [],
  );
  useEffect(() => {
    const model = selectionModel.current;
    const selected = model?.selected() ?? [];
    if (!model || selected.length === 0) {
      return;
    }
    const ids = new Set(selected.map((cipher) => String(cipher.id)));
    const current = sorted.filter((row) => ids.has(String(row.id)));
    if (current.length === selected.length && current.every((row) => selected.includes(row))) {
      return;
    }
    model.clear();
    model.select(...current);
  }, [sorted]);

  // Batch bar source: the visible selection, as VaultItems.
  const [batchSource] = useState(() => signal<readonly VaultItem<C>[]>([]));
  useEffect(() => {
    if (!batchBar) {
      return;
    }
    return batchBar.registerSelection({
      selected: batchSource.asReadonly(),
      clear: () => selectionModel.current?.clear(),
    });
  }, [batchBar, batchSource]);
  const [selectedRows, setSelectedRows] = useState<readonly C[]>(EMPTY);
  const handleSelectedChange = useCallback(
    (selected: readonly C[]) => {
      setSelectedRows(selected);
      onSelectedChange?.(selected);
    },
    [onSelectedChange],
  );
  // Visibility comes from this component's own filter state: a chip change re-renders the host,
  // whereas the table's internal row scope updates a render later.
  // Only the selected rows the current filters show.
  const visibleSelected = selectedRows.filter((row) => filter(row, values));
  const visibleSelectedCount = visibleSelected.length;
  const visibleKey = visibleSelected.map((row) => String(row.id)).join(",");
  useEffect(() => {
    const visible = new Set(visibleKey ? visibleKey.split(",") : []);
    const next = selectedRows.filter((cipher) => visible.has(String(cipher.id)));
    const previous = batchSource();
    if (
      next.length !== previous.length ||
      next.some((cipher, index) => previous[index]?.cipher !== cipher)
    ) {
      batchSource.set(next.map((cipher): VaultItem<C> => ({ cipher })));
    }
  }, [batchSource, selectedRows, visibleKey]);

  const activate = (row: C, event: React.MouseEvent<HTMLDivElement>) => {
    if (itemAction && isCellActivation(event.nativeEvent)) {
      void itemAction(row);
    }
  };
  const cellClass = itemAction ? "tw-cursor-pointer" : undefined;

  const columns: TableColumn<C, string>[] = [
    {
      key: "name",
      header: t("name"),
      sortable: true,
      defaultSort: "asc",
      width: "minmax(240px, 480px)",
      sortFn: (a, b) => a.name.localeCompare(b.name),
      cell: (row) => (
        <TableCellV2
          className={cellClass}
          onClick={(event) => activate(row, event)}
          start={<VaultIcon cipher={row} />}
          secondary={CipherViewLikeUtils.subtitle(row, i18nService)}
        >
          <span className="tw-flex tw-min-w-0 tw-items-center tw-gap-1.5">
            {itemAction ? (
              <Link
                as="button"
                type="button"
                className="tw-truncate tw-text-start"
                title={t("editItemWithName", row.name)}
                onClick={() => void itemAction(row)}
              >
                {row.name}
              </Link>
            ) : (
              <span className="tw-truncate">{row.name}</span>
            )}
            {row.organizationId && (
              <Icon
                name="bwi-business"
                className="tw-shrink-0 tw-text-muted"
                ariaLabel={t("organization")}
              />
            )}
            {CipherViewLikeUtils.hasAttachments(row) && (
              <Icon
                name="bwi-paperclip"
                className="tw-shrink-0 tw-text-muted"
                ariaLabel={t("attachments")}
              />
            )}
            {row.favorite && (
              <Icon
                name="bwi-star-f"
                className="tw-shrink-0 tw-text-primary-600"
                ariaLabel={t("favorite")}
              />
            )}
          </span>
        </TableCellV2>
      ),
      loading: (
        <TableCellV2 secondary={<SkeletonText className="tw-w-1/3" />}>
          <SkeletonText className="tw-w-1/2 tw-mb-1" />
        </TableCellV2>
      ),
    },
    {
      key: "vault",
      header: t("vault"),
      label: t("vault"),
      removable: true,
      sortable: true,
      width: "minmax(176px, 280px)",
      sortFn: (a, b) =>
        vaultName(a, organizationNames, t).localeCompare(vaultName(b, organizationNames, t)),
      cell: (row) => {
        const tile = vaultIconTile(row, organizationTiles, avatarColor);
        return (
          <TableCellV2
            className={cellClass}
            onClick={(event) => activate(row, event)}
            start={
              <IconTile
                icon={tile.icon}
                variant={tile.variant ?? "primary"}
                color={tile.color}
                emphasis={tile.emphasis ?? "subtle"}
                size="xs"
              />
            }
          >
            {vaultName(row, organizationNames, t)}
          </TableCellV2>
        );
      },
    },
    {
      key: "sharedFolders",
      header: t("sharedFolders"),
      label: t("sharedFolders"),
      removable: true,
      sortable: true,
      width: "minmax(176px, 280px)",
      sortFn: (a, b) => compareChips(sharedOf(a), sharedOf(b)),
      cell: (row) => (
        <TableCellV2 className={cellClass} onClick={(event) => activate(row, event)}>
          <MembershipChips
            chips={sharedOf(row)}
            accessibleName={t("sharedFolders")}
            none={t("noSharedFolder")}
            onSelect={(chip) => setChip("sharedFolder", [chip.id])}
          />
        </TableCellV2>
      ),
    },
    {
      key: "myFolders",
      header: t("myFolders"),
      label: t("myFolders"),
      removable: true,
      sortable: true,
      width: "minmax(140px, 1fr)",
      sortFn: (a, b) => compareChips(foldersOf(a), foldersOf(b)),
      cell: (row) => (
        <TableCellV2 className={cellClass} onClick={(event) => activate(row, event)}>
          <MembershipChips
            chips={foldersOf(row)}
            accessibleName={t("myFolders")}
            none={t("noneFolder")}
            onSelect={(chip) => setChip("folder", [chip.id])}
          />
        </TableCellV2>
      ),
    },
    {
      key: "actions",
      header: <VaultItemsTableActionsHeader />,
      width: actionsColumnWidth(copyPresentation),
      loading: <VaultItemsTableActionsLoading />,
      cell: (row) => (
        <VaultItemsTableActionsCell
          row={row}
          rowActions={rowActions}
          copyPresentation={copyPresentation}
        />
      ),
    },
  ];

  const displayed = visibleColumns(VAULT_COLUMNS, chips.showVaultColumn, chips.showSharedFolders);

  const typeOptions = availableCipherTypes(ciphers, cipherTypes).map(
    (type): FilterOptionNode<CipherType> => ({ value: type, label: t(cipherTypeLabel(type)) }),
  );
  const myVaultTile = personalIconTile(avatarColor ?? "brand") as IconTileOptions;
  const vaultOptions: FilterOptionNode<string>[] = [
    ...(chips.showMyVaultOption
      ? [
          {
            value: MY_VAULT,
            label: t("myVault"),
            iconTile: myVaultTile,
            count: chips.myVaultOptionCount,
          },
        ]
      : []),
    ...chips.sortedOrganizations.map((organization) => ({
      value: organization.id as string,
      label: organization.name,
      iconTile: organizationTiles.get(organization.id),
    })),
  ];
  const sharedFolderOptions = useMemo(
    () =>
      collections.length > 10
        ? (sharedFolderSections(
            groupedSharedFolders(collections, organizationNames, t),
          ) as FilterOptionNode<string>[])
        : buildNestedSharedFolders(collections),
    [collections, organizationNames, t],
  );
  const folderOptions = useMemo(() => nestedFolderOptions(folders, t), [folders, t]);

  const clearSearch = () => setChip("search", "");
  const clearFilters = () =>
    setValues((current) => ({ [SEARCH_FILTER_KEY]: current.search }) as VaultItemsTableFilters);

  return (
    <div
      className="tw-flex tw-flex-col tw-flex-1 tw-min-h-0"
      style={{
        minHeight: VAULT_TABLE_MIN_HEIGHT,
        marginBottom: visibleSelectedCount > 0 ? BULK_BAR_CLEARANCE : 0,
      }}
    >
      <TableV2<C, string, VaultItemsTableFilters>
        data={sorted}
        columns={columns}
        displayedColumns={displayed}
        stateKey="vaultItems"
        filter={filter}
        filterValues={{ search } as VaultItemsTableFilters}
        onFilterValuesChange={onRestoredValues}
        loading={loading}
        selection={selection}
        selectionRef={selectionModel}
        onSelectedChange={handleSelectedChange}
        getRowKey={(row) => String(row.id)}
        virtualRowHeight={VAULT_TABLE_ROW_HEIGHT}
        queryParam={VAULT_FILTER_NAMESPACE}
        height="fill"
        empty={
          renderEmpty?.({
            hasItems: ciphers.length > 0,
            filterValues: values,
            clearSearch,
            clearFilters,
          }) ?? undefined
        }
        toolbar={
          <TableToolbar
            search={
              <Search
                className="tw-flex-1"
                placeholder={t("search")}
                value={search}
                onChange={(value) => setChip("search", value)}
              />
            }
            end={toolbar}
            filters={
              <>
                <FilterMenu<CipherType>
                  filterKey={VAULT_FILTER_KEYS.type}
                  placeholderText={t("type")}
                  unsetLabel={t("all")}
                  options={typeOptions}
                  value={values.type ?? null}
                  onChange={(value) => setChip("type", (value as CipherType | null) ?? undefined)}
                />
                <FilterDivider />
                <FilterToggle
                  filterKey={VAULT_FILTER_KEYS.favorites}
                  label={t("favorites")}
                  icon="bwi-star"
                  iconActive="bwi-star-f"
                  value={values.favorites ?? false}
                  onChange={(value) => setChip("favorites", value || undefined)}
                  disabled={chips.noFavorites}
                  disabledTooltip={chips.noFavorites ? t("favoritesFilterTooltip") : ""}
                />
                {chips.showVaults && (
                  <FilterMenu<string>
                    filterKey={VAULT_FILTER_KEYS.vault}
                    placeholderText={t("vault")}
                    multiple
                    options={vaultOptions}
                    value={values.vault ?? []}
                    onChange={(value) => setChip("vault", multi(value))}
                  />
                )}
                {chips.showMyItems && (
                  <FilterToggle
                    filterKey={VAULT_FILTER_KEYS.myItems}
                    label={t("myItemsV2")}
                    icon="bwi-user"
                    value={values.myItems ?? false}
                    onChange={(value) => setChip("myItems", value || undefined)}
                    disabled={chips.noMyItems}
                    disabledTooltip={chips.noMyItems ? t("myItemsFilterTooltip") : ""}
                  />
                )}
                {chips.showSharedFolders && (
                  <FilterMenu<string>
                    filterKey={VAULT_FILTER_KEYS.sharedFolder}
                    placeholderText={t("sharedFolders")}
                    multiple
                    options={sharedFolderOptions}
                    value={values.sharedFolder ?? []}
                    onChange={(value) => setChip("sharedFolder", multi(value))}
                    disabled={chips.noSharedFolderOptions}
                    disabledTooltip={
                      chips.noSharedFolderOptions ? t("sharedFolderFilterTooltip") : ""
                    }
                  />
                )}
                <FilterMenu<string>
                  filterKey={VAULT_FILTER_KEYS.folder}
                  placeholderText={t("myFolders")}
                  multiple
                  options={folderOptions}
                  value={values.folder ?? []}
                  onChange={(value) => setChip("folder", multi(value))}
                  disabled={chips.noFolders}
                  disabledTooltip={chips.noFolders ? t("foldersFilterTooltip") : ""}
                />
              </>
            }
          />
        }
      />
    </div>
  );
}

function withoutMyVault(values: VaultItemsTableFilters, picked: boolean): VaultItemsTableFilters {
  if (!picked) {
    return values;
  }
  const rest = (values.vault ?? []).filter((id) => id !== MY_VAULT);
  return { ...values, vault: rest.length > 0 ? rest : undefined };
}

function multi(value: string | readonly string[] | null): string[] | undefined {
  return Array.isArray(value) && value.length > 0 ? [...value] : undefined;
}

function MembershipChips({
  chips,
  accessibleName,
  none,
  onSelect,
}: {
  chips: ChipGroupItem[];
  accessibleName: string;
  none: string;
  onSelect: (chip: ChipGroupItem) => void;
}) {
  if (!chips.length) {
    return (
      <>
        <span className="tw-text-muted" aria-hidden="true">
          &mdash;
        </span>
        <span className="tw-sr-only">{none}</span>
      </>
    );
  }
  return (
    <div className="tw-block tw-w-full tw-min-w-0">
      <ChipGroup chips={chips} accessibleName={accessibleName} onChipSelect={onSelect} />
    </div>
  );
}

export { MAX_SELECTION_COUNT, VAULT_COLUMNS, VAULT_FILTER_KEYS, VAULT_FILTER_NAMESPACE };
export type { VaultItemsTableColumn, VaultItemsTableFilters };
