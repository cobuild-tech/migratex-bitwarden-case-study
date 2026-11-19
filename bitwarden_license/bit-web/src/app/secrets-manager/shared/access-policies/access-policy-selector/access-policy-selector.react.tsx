import { useMemo, useState } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  Button,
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
import { useI18n, useService } from "@bitwarden/react-core";

import { ApItemValueType } from "./models/ap-item-value.type";
import { ApItemViewType } from "./models/ap-item-view.type";
import { ApItemEnum, ApItemEnumUtil } from "./models/enums/ap-item.enum";
import { ApPermissionEnum } from "./models/enums/ap-permission.enum";

export type AccessPolicyPermissionOption = {
  perm: ApPermissionEnum;
  labelId: string;
};

const defaultPermissionList: AccessPolicyPermissionOption[] = [
  { perm: ApPermissionEnum.CanRead, labelId: "canRead" },
  { perm: ApPermissionEnum.CanReadWrite, labelId: "canReadWrite" },
];

export type AccessPolicySelectorProps = {
  items: ApItemViewType[];
  value: ApItemValueType[] | null | undefined;
  onChange?: (value: ApItemValueType[]) => void;
  onBlur?: () => void;
  disabled?: boolean;
  loading?: boolean;
  addButtonMode?: boolean;
  label?: string;
  hint?: string;
  columnTitle?: string;
  emptyMessage?: string;
  permissionList?: AccessPolicyPermissionOption[];
  initialPermission?: ApPermissionEnum;
  staticPermission?: ApPermissionEnum;
};

/** React controlled counterpart of `sm-access-policy-selector`. */
export function AccessPolicySelector({
  items,
  value,
  onChange,
  onBlur,
  disabled = false,
  loading = false,
  addButtonMode = false,
  label,
  hint,
  columnTitle,
  emptyMessage,
  permissionList = defaultPermissionList,
  initialPermission = ApPermissionEnum.CanRead,
  staticPermission,
}: AccessPolicySelectorProps) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const [pendingItems, setPendingItems] = useState<SelectItemView[]>([]);
  const compare = useMemo(
    () => i18n.collator?.compare ?? ((a: string, b: string) => a.localeCompare(b)),
    [i18n],
  );

  const allItems = useMemo(
    () =>
      items
        .map((item) =>
          item.icon == null ? { ...item, icon: ApItemEnumUtil.itemIcon(item.type) } : item,
        )
        .sort(
          (a, b) =>
            a.type - b.type || compare(a.listName, b.listName) || compare(a.labelName, b.labelName),
        ),
    [compare, items],
  );
  const values = useMemo(() => new Map((value ?? []).map((entry) => [entry.id, entry])), [value]);
  const selectedItems = allItems.filter((item) => item.readOnly || values.has(item.id));
  const deselectedItems = allItems.filter((item) => !item.readOnly && !values.has(item.id));

  const valueForItem = (
    item: ApItemViewType,
    existing?: Partial<ApItemValueType>,
  ): ApItemValueType => {
    const result: ApItemValueType = {
      id: item.id,
      type: item.type,
      permission: existing?.permission ?? staticPermission ?? initialPermission,
    };
    if (item.type === ApItemEnum.User) {
      result.currentUser = existing?.currentUser ?? item.currentUser ?? false;
    } else if (item.type === ApItemEnum.Group) {
      result.currentUserInGroup = existing?.currentUserInGroup ?? item.currentUserInGroup ?? false;
    }
    return result;
  };

  const emit = (entries: Map<string, ApItemValueType>) => {
    const next = allItems
      .filter((item) => !item.readOnly && entries.has(item.id))
      .map((item) => valueForItem(item, entries.get(item.id)));
    onChange?.(disabled ? [] : next);
  };
  const selectItems = (confirmed: SelectItemView[]) => {
    const next = new Map(values);
    confirmed.forEach((confirmedItem) => {
      const item = allItems.find((candidate) => candidate.id === confirmedItem.id);
      if (item != null && !next.has(item.id)) {
        next.set(item.id, valueForItem(item));
      }
    });
    emit(next);
  };
  const removeItem = (id: string) => {
    const next = new Map(values);
    next.delete(id);
    emit(next);
    onBlur?.();
  };
  const setPermission = (id: string, permission: ApPermissionEnum) => {
    const next = new Map(values);
    const entry = next.get(id);
    if (entry != null) {
      next.set(id, { ...entry, permission });
      emit(next);
    }
  };
  const addPendingItems = () => {
    selectItems(pendingItems);
    setPendingItems([]);
  };

  return (
    <>
      <div className="tw-flex tw-gap-3">
        <FormField
          className="tw-grow"
          label={label}
          hint={hint}
          inlineEnd={
            addButtonMode ? (
              <div className="tw-shrink-0">
                <Button
                  type="button"
                  buttonType="secondary"
                  loading={loading}
                  disabled={disabled}
                  onClick={addPendingItems}
                >
                  {t("add")}
                </Button>
              </div>
            ) : undefined
          }
        >
          <MultiSelect
            className="tw-w-full"
            loading={!addButtonMode && loading}
            baseItems={deselectedItems}
            value={addButtonMode ? pendingItems : undefined}
            disabled={disabled}
            removeSelectedItems={!addButtonMode}
            onChange={addButtonMode ? setPendingItems : undefined}
            onBlur={onBlur}
            onItemsConfirmed={addButtonMode ? undefined : selectItems}
          />
        </FormField>
      </div>

      {loading ? (
        <div className="tw-items-center tw-justify-center tw-pt-10 tw-text-center">
          <i className="bwi bwi-spinner bwi-spin bwi-3x"></i>
        </div>
      ) : (
        <Table
          header={
            <tr>
              <TableHeaderCell colSpan={2}>{columnTitle}</TableHeaderCell>
              <TableHeaderCell>{t("permissions")}</TableHeaderCell>
              <TableHeaderCell />
            </tr>
          }
        >
          {selectedItems.map((item, index) => {
            const permission =
              values.get(item.id)?.permission ?? item.permission ?? initialPermission;
            return (
              <TableRow
                key={item.id}
                data-testid="access-policy-row"
                className={cx(item.readOnly && "tw-text-muted")}
              >
                <TableCell className="tw-w-0 tw-pr-0">
                  <i className={cx("bwi", item.icon)} aria-hidden="true" />
                </TableCell>
                <TableCell className="tw-max-w-sm tw-truncate">{item.labelName}</TableCell>
                <TableCell className="tw-mb-auto tw-inline-block tw-w-auto">
                  {item.readOnly ? (
                    <div className="tw-overflow-hidden tw-overflow-ellipsis tw-whitespace-nowrap">
                      {t(item.permission ?? "")}
                    </div>
                  ) : staticPermission != null ? (
                    <span>{t(staticPermission)}</span>
                  ) : (
                    <Select<ApPermissionEnum>
                      id={`permission-${index}`}
                      value={permission}
                      disabled={disabled}
                      onChange={(nextPermission) => {
                        if (nextPermission != null) setPermission(item.id, nextPermission);
                      }}
                      onClosed={onBlur}
                    >
                      {permissionList.map((option) => (
                        <SelectOption
                          key={option.perm}
                          value={option.perm}
                          label={t(option.labelId)}
                        />
                      ))}
                    </Select>
                  )}
                </TableCell>
                <TableCell className="tw-w-0">
                  {!item.readOnly && (
                    <IconButton
                      type="button"
                      icon="bwi-close"
                      buttonType="primaryGhost"
                      disabled={disabled}
                      label={`${t("remove")} ${item.labelName}`}
                      onClick={() => removeItem(item.id)}
                    />
                  )}
                </TableCell>
              </TableRow>
            );
          })}
          {selectedItems.length === 0 && (
            <tr>
              <TableCell colSpan={3} className="tw-text-center">
                {emptyMessage}
              </TableCell>
            </tr>
          )}
        </Table>
      )}
    </>
  );
}
