import { useMemo, useState } from "react";

import { OrganizationUserType } from "@bitwarden/common/admin-console/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  Badge,
  cx,
  FormField,
  IconButton,
  MultiSelect,
  Select,
  SelectItemView,
  SelectOption,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import {
  AccessItemType,
  AccessItemValue,
  AccessItemView,
  CollectionPermission,
  getPermissionList,
  permissionLabelId,
} from "../../../app/admin-console/organizations/shared/components/access-selector/access-selector.models";

/** `PermissionMode` of the Angular `bit-access-selector`; same string values. */
export const PermissionMode = Object.freeze({
  /** No permission controls or column. No permission values are emitted. */
  Hidden: "hidden",
  /** No permission controls; the column shows each item's `readonlyPermission`. Not emitted. */
  Readonly: "readonly",
  /** Permission controls and column. Permission values are emitted. */
  Edit: "edit",
} as const);
export type PermissionMode = (typeof PermissionMode)[keyof typeof PermissionMode];

/** The VFO1 terminology flag (`Vfo1TerminologyService.enabled`). */
export function useVfo1Enabled(): boolean {
  const config = useService(ConfigService);
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  return useObservable(vfo1$, false);
}

/** `AccessSelectorComponent.itemIcon`, with `Vfo1TerminologyService.iconClass`. */
export function accessItemIcon(item: Pick<AccessItemView, "type">, vfo1: boolean): string {
  switch (item.type) {
    case AccessItemType.Collection:
      return vfo1 ? "bwi-shared-folder" : "bwi-collection-shared";
    case AccessItemType.Group:
      return "bwi-users";
    case AccessItemType.Member:
      return "bwi-user";
  }
}

/** `AccessSelectorComponent._itemComparator`. */
export function accessItemComparator(collator: Intl.Collator | undefined) {
  const compare = collator?.compare ?? ((a: string, b: string) => a.localeCompare(b));
  return (a: AccessItemView, b: AccessItemView) =>
    a.type - b.type ||
    compare(a.listName, b.listName) ||
    compare(a.labelName, b.labelName) ||
    Number(b.readonly) - Number(a.readonly);
}

/** `UserTypePipe` (`userType: "-"`). */
export function userTypeLabel(
  t: (key: string) => string,
  role: OrganizationUserType | undefined,
  unknownText = "-",
): string {
  switch (role) {
    case undefined:
    case null:
      return unknownText;
    case OrganizationUserType.Owner:
      return t("owner");
    case OrganizationUserType.Admin:
      return t("admin");
    case OrganizationUserType.User:
      return t("user");
    case OrganizationUserType.Custom:
      return t("custom");
    default:
      return "";
  }
}

type MemberFields = { email?: string; role?: OrganizationUserType; status?: number };
type CollectionFields = { viaGroupName?: string };

// `OrganizationUserStatusType.Invited`; the template compares with the literal too.
const INVITED = 0;

export type AccessSelectorProps = {
  /** All selectable items. Sorted internally. Readonly items are always selected. */
  items: AccessItemView[];
  /** The editable selection (the Angular form control value). Readonly items are never in it. */
  value: AccessItemValue[] | null | undefined;
  onChange?: (value: AccessItemValue[]) => void;
  /** `registerOnTouched`. */
  onBlur?: () => void;
  /**
   * `setDisabledState`: readonly presentation. The multi-select and remove buttons are hidden and
   * every row shows its `readonlyPermission`.
   */
  disabled?: boolean;
  permissionMode?: PermissionMode;
  columnHeader?: string;
  selectorLabelText?: string;
  selectorHelpText?: string;
  emptySelectionText?: string;
  showMemberRoles?: boolean;
  showGroupColumn?: boolean;
  hideMultiSelect?: boolean;
  hideTable?: boolean;
  multiSelectTestId?: string;
  /** Permission preselected for newly added items. Defaults to View. */
  initialPermission?: CollectionPermission;
};

/**
 * React port of `bit-access-selector` (`AccessSelectorComponent`), the controlled counterpart of
 * its `ControlValueAccessor`. The selection is derived from `value` and `items` instead of a
 * `FormSelectionList`; emitted values keep its sort order and shape: `{ id, type }`, plus
 * `permission` only in `Edit` mode (the permission control is disabled otherwise).
 */
export function AccessSelector({
  items,
  value,
  onChange,
  onBlur,
  disabled = false,
  permissionMode = PermissionMode.Hidden,
  columnHeader,
  selectorLabelText,
  selectorHelpText,
  emptySelectionText,
  showMemberRoles = false,
  showGroupColumn = false,
  hideMultiSelect = false,
  hideTable = false,
  multiSelectTestId,
  initialPermission = CollectionPermission.View,
}: AccessSelectorProps) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const vfo1 = useVfo1Enabled();
  const permissionList = useMemo(() => getPermissionList(), []);
  const permissionLabel = (perm: CollectionPermission | undefined) => {
    const labelId = permissionLabelId(
      permissionList.find((p) => p.perm == perm),
      vfo1,
    );
    return labelId == null ? "" : t(labelId);
  };

  const [initialPermissionValue, setInitialPermissionValue] = useState(initialPermission);
  const [lastInitialPermission, setLastInitialPermission] = useState(initialPermission);
  if (initialPermission !== lastInitialPermission) {
    setLastInitialPermission(initialPermission);
    setInitialPermissionValue(initialPermission);
  }

  const compare = useMemo(() => accessItemComparator(i18n.collator), [i18n]);
  // The Angular component assigns a default icon to each item it receives.
  const allItems = useMemo(
    () =>
      items
        .map((item) => (item.icon ? item : { ...item, icon: accessItemIcon(item, vfo1) }))
        .sort(compare),
    [items, vfo1, compare],
  );

  const values = useMemo(() => new Map((value ?? []).map((v) => [v.id, v])), [value]);
  const selectedItems = useMemo(
    () => allItems.filter((item) => item.readonly || values.has(item.id)),
    [allItems, values],
  );
  const deselectedItems = useMemo(
    () => allItems.filter((item) => !item.readonly && !values.has(item.id)),
    [allItems, values],
  );

  /** The form array's value: editable rows in sort order. */
  const emit = (entries: Map<string, AccessItemValue>) => {
    const next = allItems
      .filter((item) => !item.readonly && entries.has(item.id))
      .map((item) => {
        const entry = entries.get(item.id)!;
        return permissionMode === PermissionMode.Edit
          ? { id: item.id, type: item.type, permission: entry.permission ?? initialPermissionValue }
          : { id: item.id, type: item.type };
      });
    onChange?.(disabled ? [] : next);
  };

  const selectIds = (ids: string[]) => {
    const next = new Map(values);
    for (const id of ids) {
      if (!next.has(id)) {
        next.set(id, { id, type: AccessItemType.Collection, permission: initialPermissionValue });
      }
    }
    emit(next);
  };

  const deselectId = (id: string) => {
    const next = new Map(values);
    next.delete(id);
    emit(next);
    onBlur?.();
  };

  const setPermission = (id: string, permission: CollectionPermission) => {
    const next = new Map(values);
    const entry = next.get(id);
    if (entry == null) return;
    next.set(id, { ...entry, permission });
    emit(next);
  };

  const canEditItemPermission = (item: AccessItemView) =>
    permissionMode === PermissionMode.Edit && !item.readonly && !disabled;

  const permissionOptions = permissionList.map((p) => (
    <SelectOption
      key={p.perm}
      value={p.perm}
      label={t(vfo1 ? (p.vfo1LabelId ?? p.labelId) : p.labelId)}
    />
  ));

  return (
    <>
      {!hideMultiSelect && (
        <div className="tw-flex tw-gap-3">
          {permissionMode === PermissionMode.Edit && (
            <FormField className="tw-shrink-0 tw-basis-2/5" label={t("permission")}>
              <Select<CollectionPermission>
                data-testid="permission"
                disabled={disabled}
                value={initialPermissionValue}
                onChange={(perm) => {
                  if (perm != null) setInitialPermissionValue(perm);
                }}
                onClosed={() => onBlur?.()}
              >
                {permissionOptions}
              </Select>
            </FormField>
          )}
          {!disabled && (
            <FormField className="tw-grow" label={selectorLabelText} hint={selectorHelpText}>
              {!hideTable ? (
                <MultiSelect
                  className="tw-w-full"
                  data-testid={multiSelectTestId}
                  baseItems={deselectedItems as SelectItemView[]}
                  removeSelectedItems
                  disabled={disabled}
                  onItemsConfirmed={(confirmed) => selectIds(confirmed.map((i) => i.id))}
                  onBlur={() => onBlur?.()}
                />
              ) : (
                <MultiSelect
                  className="tw-w-full"
                  data-testid={multiSelectTestId}
                  baseItems={allItems as SelectItemView[]}
                  disabled={disabled}
                  value={selectedItems as SelectItemView[]}
                  onChange={(current) => {
                    // `onInlineSelectionChange`: only removals apply before the dropdown closes.
                    const keep = new Set(current.map((i) => i.id));
                    const removed = [...values.keys()].filter((id) => !keep.has(id));
                    if (removed.length > 0) {
                      const next = new Map(values);
                      removed.forEach((id) => next.delete(id));
                      emit(next);
                    }
                  }}
                  onItemsConfirmed={(confirmed) => selectIds(confirmed.map((i) => i.id))}
                  onBlur={() => onBlur?.()}
                />
              )}
            </FormField>
          )}
        </div>
      )}

      {!hideTable && (
        <Table
          header={
            <tr>
              <TableHeaderCell>{columnHeader}</TableHeaderCell>
              {permissionMode !== PermissionMode.Hidden && (
                <TableHeaderCell id="permissionColHeading">
                  <div className="tw-border tw-border-solid tw-border-transparent">
                    {t("permission")}
                  </div>
                </TableHeaderCell>
              )}
              {showMemberRoles && (
                <TableHeaderCell id="roleColHeading">{t("role")}</TableHeaderCell>
              )}
              {showGroupColumn && (
                <TableHeaderCell id="groupColHeading">{t("group")}</TableHeaderCell>
              )}
              <TableHeaderCell className="tw-w-20" />
            </tr>
          }
        >
          {selectedItems.map((item, i) => {
            const member = item as AccessItemView & MemberFields;
            return (
              <TableRow
                key={item.id}
                data-testid="access-selector-row"
                className={cx(item.readonly && "tw-text-muted")}
              >
                <TableCell className="tw-w-5/12">
                  {item.type === AccessItemType.Member ? (
                    <div className="tw-flex tw-items-center">
                      <i className={cx("bwi tw-mr-3", item.icon)} aria-hidden="true" />
                      <div className="tw-flex tw-flex-col">
                        <div>
                          {item.labelName}
                          {member.status == INVITED && (
                            <>
                              {" "}
                              <Badge variant="secondary">{t("invited")}</Badge>
                            </>
                          )}
                        </div>
                        {member.status != INVITED && item.labelName != member.email && (
                          <div className="tw-text-xs tw-text-muted">{member.email}</div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="tw-flex tw-items-center">
                      <i
                        className={cx(
                          "bwi tw-mr-3 tw-px-0.5 tw-text-2xl",
                          item.icon || accessItemIcon(item, vfo1),
                        )}
                        aria-hidden="true"
                      />
                      <span>{item.labelName}</span>
                    </div>
                  )}
                </TableCell>
                {permissionMode !== PermissionMode.Hidden && (
                  <TableCell>
                    {canEditItemPermission(item) ? (
                      <FormField>
                        <Select<CollectionPermission>
                          id={`permission${i}`}
                          // `appA11yTitle`. Its aria-label is replaced by the shown value, as
                          // `bit-select` does in Angular, so only the title is set.
                          {...{ title: `${item.labelName} ${t("permission")}` }}
                          value={values.get(item.id)?.permission ?? initialPermissionValue}
                          onChange={(perm) => {
                            if (perm != null) setPermission(item.id, perm);
                          }}
                          onClosed={() => onBlur?.()}
                        >
                          {permissionOptions}
                        </Select>
                      </FormField>
                    ) : (
                      (item.readonly || disabled) && (
                        <div
                          className="tw-max-w-40 tw-overflow-hidden tw-overflow-ellipsis tw-whitespace-nowrap tw-font-medium tw-text-muted"
                          title={permissionLabel(item.readonlyPermission)}
                        >
                          {permissionLabel(item.readonlyPermission)}
                        </div>
                      )
                    )}
                  </TableCell>
                )}
                {showMemberRoles && <TableCell>{userTypeLabel(t, member.role)}</TableCell>}
                {showGroupColumn && (
                  <TableCell>
                    {(item as AccessItemView & CollectionFields).viaGroupName ?? "-"}
                  </TableCell>
                )}
                <TableCell className="tw-text-right">
                  {!disabled && !item.readonly && (
                    <IconButton
                      type="button"
                      icon="bwi-close"
                      buttonType="primaryGhost"
                      label={`${t("remove")} ${item.labelName}`}
                      onClick={() => deselectId(item.id)}
                    />
                  )}
                </TableCell>
              </TableRow>
            );
          })}
          {selectedItems.length === 0 && (
            <tr>
              <TableCell>{emptySelectionText}</TableCell>
            </tr>
          )}
        </Table>
      )}
    </>
  );
}

export type { AccessItemValue, AccessItemView };
export { AccessItemType, CollectionPermission };
