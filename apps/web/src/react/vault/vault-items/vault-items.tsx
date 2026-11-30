import { Ref, useEffect, useImperativeHandle, useMemo, useState } from "react";
import { map } from "rxjs";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { CipherAuthorizationService } from "@bitwarden/common/vault/services/cipher-authorization.service";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import {
  Checkbox,
  SortableHeader,
  TableDataSource,
  TableHeaderCell,
  tableCellClasses,
  VirtualTable,
} from "@bitwarden/react-components";
import {
  ServiceToken,
  useI18n,
  useObservable,
  useOptionalService,
  useService,
} from "@bitwarden/react-core";
import { VaultItem } from "@bitwarden/vault/components/vault-item";
import { VaultCopyButtonsService } from "@bitwarden/vault/services/vault-copy-buttons.service";

import type { GroupView } from "../../../app/admin-console/organizations/core";
import type { VaultItemEvent } from "../../../app/vault/components/vault-items/vault-item-event";
import {
  VAULT_ROW_LEASE_BADGE,
  VaultRowLeaseBadge,
} from "../../../app/vault/components/vault-items/vault-row-lease-badge.token";
import { useVfo1Enabled } from "../../admin-console/access-selector/access-selector";

import { VaultCipherRow } from "./vault-cipher-row";
import { VaultCollectionRow } from "./vault-collection-row";
import {
  buildItems,
  canAssignCollections,
  canDeleteCollection,
  canEditCipher,
  canEditCollection,
  canManageCollection,
  canViewCollectionInfo,
  CipherPermissionContext,
  editableItems as selectableItems,
  ItemSort,
  MaxSelectionCount,
  optionsColumnWidthClass,
  RowHeight,
  sortByGroups,
  sortByName,
  sortByPermissions,
  sortedEditableItems,
} from "./vault-items-data";

export type VaultItemsHandle = { clearSelection: () => void };

type SelectionModel<T> = {
  readonly changed: import("rxjs").Observable<unknown>;
  clear(): void;
  hasValue(): boolean;
  isSelected(value: T): boolean;
  select(...values: T[]): void;
  toggle(value: T): void;
};

export type VaultItemsProps<C extends CipherViewLike> = {
  ciphers?: C[];
  collections?: CollectionView[];
  /** The batch bar's selection (`VaultBatchBarService.selection`). */
  selection: SelectionModel<VaultItem<C>>;
  disabled?: boolean;
  showOwner?: boolean;
  showCollections?: boolean;
  showGroups?: boolean;
  useEvents?: boolean;
  showAdminActions?: boolean;
  allOrganizations?: Organization[];
  allCollections?: CollectionView[];
  allGroups?: GroupView[];
  showPermissionsColumn?: boolean;
  viewingOrgVault?: boolean;
  addAccessStatus?: number;
  addAccessToggle?: boolean;
  activeCollection?: CollectionView;
  userCanArchive?: boolean;
  enforceOrgDataOwnershipPolicy?: boolean;
  onEvent: (event: VaultItemEvent<C>) => void;
  ref?: Ref<VaultItemsHandle>;
};

const keyOf = (item: VaultItem<CipherViewLike>) =>
  item.cipher ? `c-${item.cipher.id}` : `k-${item.collection?.id}`;

type CipherRowHostProps<C extends CipherViewLike> = {
  item: VaultItem<C>;
  props: VaultItemsProps<C>;
  ctx: CipherPermissionContext;
  checked: boolean;
  showControlledAccess: boolean;
  showQuickCopyActions: boolean;
  leaseBadge: VaultRowLeaseBadge | null;
  vfo1: boolean;
};

/** Resolves the row's async permissions (`canClone$`, `canDeleteCipher$`, `canRestoreCipher$`). */
function CipherRowHost<C extends CipherViewLike>({
  item,
  props,
  ctx,
  checked,
  showControlledAccess,
  showQuickCopyActions,
  leaseBadge,
  vfo1,
}: CipherRowHostProps<C>) {
  const cipher = item.cipher!;
  const auth = useService(CipherAuthorizationService);
  const restricted = useService(RestrictedItemTypesService);
  const admin = !!props.showAdminActions;
  const clone$ = useMemo(
    () =>
      restricted.restricted$.pipe(
        map((types) => types.some((rt) => rt.cipherType === CipherViewLikeUtils.getType(cipher))),
      ),
    [restricted, cipher],
  );
  const restrictedType = useObservable(clone$, false);
  const canClone$ = useMemo(() => auth.canCloneCipher$(cipher, admin), [auth, cipher, admin]);
  const canDelete$ = useMemo(() => auth.canDeleteCipher$(cipher, admin), [auth, cipher, admin]);
  const canRestore$ = useMemo(() => auth.canRestoreCipher$(cipher, admin), [auth, cipher, admin]);
  const canClone = useObservable(canClone$, false);
  const canDelete = useObservable(canDelete$, false);
  const canRestore = useObservable(canRestore$, false);

  return (
    <VaultCipherRow
      cipher={cipher}
      disabled={props.disabled}
      showOwner={props.showOwner}
      showCollections={props.showCollections}
      showGroups={props.showGroups}
      showControlledAccess={showControlledAccess}
      useEvents={props.useEvents}
      viewingOrgVault={props.viewingOrgVault}
      cloneable={!restrictedType && canClone}
      organizations={ctx.allOrganizations}
      collections={ctx.allCollections}
      checked={checked}
      canEditCipher={canEditCipher(cipher, ctx)}
      canAssignCollections={canAssignCollections(cipher, ctx)}
      canManageCollection={canManageCollection(cipher, ctx)}
      canDeleteCipher={canDelete}
      canRestoreCipher={canRestore}
      userCanArchive={props.userCanArchive}
      enforceOrgDataOwnershipPolicy={props.enforceOrgDataOwnershipPolicy}
      showQuickCopyActions={showQuickCopyActions}
      leaseBadge={leaseBadge}
      onCheckedToggled={() => props.selection.toggle(item)}
      onEvent={props.onEvent}
      vfo1={vfo1}
    />
  );
}

/** React port of the web `app-vault-items` table (org vault and personal vault). */
export function VaultItems<C extends CipherViewLike>(props: VaultItemsProps<C>) {
  const {
    ciphers,
    collections,
    selection,
    disabled = false,
    showOwner = false,
    showCollections = false,
    showGroups = false,
    showAdminActions = false,
    allOrganizations = [],
    allCollections = [],
    allGroups = [],
    showPermissionsColumn = false,
    viewingOrgVault = false,
    addAccessStatus,
    addAccessToggle,
    activeCollection,
    onEvent,
    ref,
  } = props;
  const { t } = useI18n();
  const vfo1 = useVfo1Enabled();
  const restrictedService = useService(RestrictedItemTypesService);
  const configService = useService(ConfigService);
  const copyButtons = useService(VaultCopyButtonsService);
  const leaseBadge = useOptionalService(
    VAULT_ROW_LEASE_BADGE as unknown as ServiceToken<VaultRowLeaseBadge>,
  );
  const restrictedTypes = useObservable(restrictedService.restricted$, []);
  const pam$ = useMemo(() => configService.getFeatureFlag$(FeatureFlag.Pam), [configService]);
  const pamEnabled = useObservable(pam$, false);
  const showQuickCopyActions = useObservable(copyButtons.showQuickCopyActions$, false) ?? false;

  // Re-render on selection changes (the model is mutable and shared with the batch bar).
  useObservable(selection.changed, null);
  useImperativeHandle(ref, () => ({ clearSelection: () => selection.clear() }), [selection]);

  const ctx: CipherPermissionContext = {
    allOrganizations,
    allCollections,
    viewingOrgVault,
    showAdminActions,
    activeCollection,
  };

  const items = useMemo(
    () =>
      buildItems(collections ?? [], ciphers ?? [], (cipher) =>
        restrictedService.isCipherRestricted(cipher, restrictedTypes ?? []),
      ),
    [ciphers, collections, restrictedService, restrictedTypes],
  );
  const editable = selectableItems(items, ctx);

  const [dataSource] = useState(() => new TableDataSource<VaultItem<C>>());
  const hideCiphers = !!addAccessToggle && addAccessStatus === 1;
  useEffect(() => {
    // Ciphers are hidden while filtering for collections with "add access" (`addAccessStatus`).
    dataSource.setData(hideCiphers ? items.filter((item) => !item.cipher) : items);
  }, [dataSource, items, hideCiphers]);

  const showControlledAccess =
    !!pamEnabled && leaseBadge != null && allOrganizations.some((o) => o.usePam);
  const showExtraColumn = showCollections || showGroups || showOwner || showControlledAccess;

  const sortedEditable = () =>
    sortedEditableItems(editable, dataSource.sort as unknown as ItemSort<C>).slice(
      0,
      MaxSelectionCount,
    );
  const isAllSelected = sortedEditable().every((item) => selection.isSelected(item));
  const toggleAll = () => {
    if (isAllSelected) {
      selection.clear();
    } else {
      selection.select(...sortedEditable());
    }
  };

  const nameWidth = showExtraColumn ? "tw-w-3/5" : "tw-w-full";
  const sortName = sortByName as (a: VaultItem<C>, b: VaultItem<C>) => number;
  const sortGroups = useMemo(() => sortByGroups<C>(allGroups), [allGroups]);
  const sortPermissions = useMemo(
    () => sortByPermissions<C>(allOrganizations, allCollections),
    [allOrganizations, allCollections],
  );
  const column = (name: string) => name as keyof VaultItem<C> & string;

  // `bitSortable="permissions" default="desc"`: the permissions column sorts on first render.
  useEffect(() => {
    if (showPermissionsColumn && dataSource.sort.column == null) {
      dataSource.setSort({ column: column("permissions"), direction: "desc", fn: sortPermissions });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataSource, showPermissionsColumn]);

  return (
    <div
      className={`tw-transition-[padding-bottom] tw-duration-300 tw-ease-in-out ${
        selection.hasValue() ? "tw-pb-[7.5rem]" : "tw-pb-8"
      }`}
    >
      <VirtualTable
        dataSource={dataSource}
        rowSize={RowHeight}
        scrollLayout
        layout="fixed"
        rowClassName="tw-group/cipher-row"
        getKey={(item) => keyOf(item)}
        header={
          <tr>
            <TableHeaderCell className="tw-w-24 tw-whitespace-nowrap" colSpan={2}>
              <Checkbox
                disabled={disabled || items.length === 0}
                checked={selection.hasValue() && isAllSelected}
                onChange={() => toggleAll()}
                aria-label={t("selectAll")}
              />
            </TableHeaderCell>
            {showAdminActions ? (
              <SortableHeader
                dataSource={dataSource}
                column={column("name")}
                sortFn={sortName}
                className={`${nameWidth} ${tableCellClasses}`}
              >
                {t("name")}
              </SortableHeader>
            ) : (
              <TableHeaderCell className={nameWidth}>{t("name")}</TableHeaderCell>
            )}
            {showOwner && (
              <TableHeaderCell className="tw-hidden tw-w-2/5 lg:tw-table-cell">
                {t("owner")}
              </TableHeaderCell>
            )}
            {showCollections && (
              <TableHeaderCell className="tw-w-2/5 tw-hidden xl:tw-table-cell">
                {t(vfo1 ? "sharedFolders" : "collections")}
              </TableHeaderCell>
            )}
            {showGroups && (
              <SortableHeader
                dataSource={dataSource}
                column={column("groups")}
                sortFn={sortGroups}
                className={`tw-hidden tw-w-2/5 tw-pr-7 xl:tw-table-cell ${tableCellClasses}`}
              >
                {t("groups")}
              </SortableHeader>
            )}
            {showPermissionsColumn && (
              <SortableHeader
                dataSource={dataSource}
                column={column("permissions")}
                defaultDirection="desc"
                sortFn={sortPermissions}
                className={`tw-hidden tw-w-2/5 tw-pr-7 lg:tw-table-cell ${tableCellClasses}`}
              >
                {t("permission")}
              </SortableHeader>
            )}
            {showControlledAccess && (
              <TableHeaderCell className="tw-hidden tw-w-40 lg:tw-table-cell">
                {t("controlledAccess")}
              </TableHeaderCell>
            )}
            <TableHeaderCell
              className={`tw-text-right ${optionsColumnWidthClass(showQuickCopyActions)}`}
            >
              {t("options")}
            </TableHeaderCell>
          </tr>
        }
      >
        {(item) =>
          item.collection ? (
            <VaultCollectionRow
              collection={item.collection}
              disabled={disabled}
              showOwner={showOwner}
              showCollections={showCollections}
              showGroups={showGroups}
              showPermissionsColumn={showPermissionsColumn}
              showControlledAccess={showControlledAccess}
              organizations={allOrganizations}
              groups={allGroups}
              canEditCollection={canEditCollection(item.collection, allOrganizations)}
              canDeleteCollection={canDeleteCollection(item.collection, allOrganizations)}
              canViewCollectionInfo={canViewCollectionInfo(item.collection, allOrganizations)}
              checked={selection.isSelected(item)}
              onCheckedToggled={() => selection.toggle(item)}
              onEvent={onEvent}
              vfo1={vfo1}
            />
          ) : (
            <CipherRowHost
              item={item}
              props={props}
              ctx={ctx}
              checked={selection.isSelected(item)}
              showControlledAccess={showControlledAccess}
              showQuickCopyActions={showQuickCopyActions}
              leaseBadge={leaseBadge}
              vfo1={vfo1}
            />
          )
        }
      </VirtualTable>
    </div>
  );
}
