import { ReactNode, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { useI18n } from "@bitwarden/react-core";

import { Berry } from "../berry/berry";
import { ChipContent, ChipDismissButton } from "../chips/chip";
import { Icon } from "../icon/icon";
import { Menu, MenuTrigger } from "../menu/menu";
import { Search } from "../search/search";
import { baseChipClasses } from "../chips/base-chip";
import { cx } from "../shared/cx";
import type { BitwardenIcon } from "../shared/icon";
import { Tooltip } from "../tooltip/tooltip";
import { useTableV2 } from "../table/v2/table-v2";

import { useFilterDialogTarget } from "./filter-dialog-context";

export type FilterOptionIconTile = {
  icon: BitwardenIcon;
  variant?: string;
  color?: string;
  emphasis?: string;
};
export type FilterOptionNode<T = unknown> = {
  value?: T;
  label: string;
  count?: number;
  options?: readonly FilterOptionNode<T>[];
  dividerBefore?: boolean;
  disabled?: boolean;
  iconTile?: FilterOptionIconTile;
  /** Renders this subtree root as a section header that selects its descendants. */
  section?: boolean;
  collapsible?: boolean;
  expanded?: boolean;
};
export type FilterSelection<T = unknown> = { value: T; label: string };

function flatten<T>(nodes: readonly FilterOptionNode<T>[]): FilterOptionNode<T>[] {
  return nodes.flatMap((node) => [node, ...flatten(node.options ?? [])]);
}

function optionKey<T>(option: FilterOptionNode<T>): unknown {
  return option.value ?? option.label;
}

function filterTree<T>(
  nodes: readonly FilterOptionNode<T>[],
  query: string,
): readonly FilterOptionNode<T>[] {
  if (!query) return nodes;
  return nodes.flatMap((node) => {
    const children = filterTree(node.options ?? [], query);
    if (node.label.toLocaleLowerCase().includes(query) || children.length > 0) {
      return [{ ...node, options: children }];
    }
    return [];
  });
}

export type FilterMenuProps<T> = {
  filterKey: string;
  placeholderText: string;
  unsetLabel?: string;
  multiple?: boolean;
  options: readonly FilterOptionNode<T>[];
  value?: T | readonly T[] | null;
  defaultValue?: T | readonly T[] | null;
  onChange?: (value: T | readonly T[] | null) => void;
  disabled?: boolean;
  disabledTooltip?: string;
  icon?: BitwardenIcon;
  optionCount?: (key: string, value: T) => number | undefined;
  className?: string;
};

export function FilterMenu<T>({
  filterKey,
  placeholderText,
  unsetLabel,
  multiple = false,
  options,
  value,
  defaultValue = multiple ? [] : null,
  onChange,
  disabled = false,
  disabledTooltip = "",
  icon,
  optionCount,
  className,
}: FilterMenuProps<T>) {
  const { t } = useI18n();
  const table = useTableV2();
  const registerFilter = table?.registerFilter;
  const dialogTarget = useFilterDialogTarget();
  const [internal, setInternal] = useState<T | readonly T[] | null>(() => {
    const restored = table?.restoredFilterValues[filterKey];
    return restored === undefined ? defaultValue : (restored as T | readonly T[] | null);
  });
  const [expanded, setExpanded] = useState<ReadonlySet<unknown>>(
    () =>
      new Set(
        flatten(options)
          .filter((node) => node.expanded || (node.section && node.expanded !== false))
          .map((node) => node.value ?? node.label),
      ),
  );
  const [search, setSearch] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeTreeValue, setActiveTreeValue] = useState<unknown>(() => {
    const first = flatten(options)[0];
    return first ? optionKey(first) : undefined;
  });
  const selectedValue = value === undefined ? internal : value;
  const selected = useMemo(() => {
    const values = multiple
      ? Array.isArray(selectedValue)
        ? selectedValue
        : []
      : selectedValue == null
        ? []
        : [selectedValue];
    return flatten(options).filter(
      (option) => !option.section && option.value !== undefined && values.includes(option.value),
    );
  }, [multiple, options, selectedValue]);
  const setValue = (next: T | readonly T[] | null) => {
    if (value === undefined) setInternal(next);
    onChange?.(next);
  };
  const toggle = (option: FilterOptionNode<T>) => {
    if (option.disabled || option.section || option.value === undefined) return;
    if (!multiple) {
      setValue(option.value);
      return;
    }
    const values = Array.isArray(selectedValue) ? [...selectedValue] : [];
    const subtree = flatten([option])
      .filter((item) => !item.disabled && !item.section && item.value !== undefined)
      .map((item) => item.value as T);
    const shouldRemove = subtree.every((item) => values.includes(item));
    subtree.forEach((item) => {
      const index = values.indexOf(item);
      if (shouldRemove && index >= 0) values.splice(index, 1);
      if (!shouldRemove && index < 0) values.push(item);
    });
    setValue(values);
  };
  const label = selected.length
    ? `${placeholderText}: ${selected.map((option) => option.label).join(", ")}`
    : unsetLabel
      ? `${placeholderText}: ${unsetLabel}`
      : placeholderText;
  useEffect(
    () =>
      registerFilter?.({
        key: filterKey,
        label: placeholderText,
        value: selectedValue,
        activeLabels: selected.map((option) => option.label),
        clear: () => setValue(multiple ? [] : null),
        multiple,
        icon,
        deselect: multiple
          ? (index) => {
              const removed = selected[index]?.value;
              const values: readonly T[] = Array.isArray(selectedValue) ? selectedValue : [];
              setValue(values.filter((item) => item !== removed));
            }
          : undefined,
        selectionCount: selected.length,
        hasOptions: true,
      }),
    // Registration intentionally follows the controlled value and its resolved option labels.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filterKey, icon, multiple, placeholderText, registerFilter, selected, selectedValue],
  );
  const allOptions = useMemo(() => flatten(options), [options]);
  const fullOptions = useMemo(
    () => new Map(allOptions.map((option) => [optionKey(option), option])),
    [allOptions],
  );
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const visibleOptions = useMemo(
    () => filterTree(options, normalizedSearch),
    [normalizedSearch, options],
  );
  const visibleFlatOptions = useMemo(() => flatten(visibleOptions), [visibleOptions]);
  // Angular counts matched options only; section headers aren't options.
  const resultCount = visibleFlatOptions.filter((option) => !option.section).length;
  const firstVisibleOption =
    visibleFlatOptions.find((option) => !option.disabled) ?? visibleFlatOptions[0];
  const effectiveActiveTreeValue = visibleFlatOptions.some(
    (option) => optionKey(option) === activeTreeValue,
  )
    ? activeTreeValue
    : firstVisibleOption
      ? optionKey(firstVisibleOption)
      : undefined;
  const renderOptions = (nodes: readonly FilterOptionNode<T>[], level = 1): ReactNode =>
    nodes.map((visible, siblingIndex) => {
      // Search prunes `visible`; counts, selection and expandability use the whole subtree.
      const option = fullOptions.get(optionKey(visible)) ?? visible;
      const subtreeValues = flatten([option])
        .filter((item) => !item.section && item.value !== undefined)
        .map((item) => item.value as T);
      const selectedInSubtree = subtreeValues.filter((value) =>
        selected.some((item) => item.value === value),
      ).length;
      const checked = subtreeValues.length > 0 && selectedInSubtree === subtreeValues.length;
      const mixed = selectedInSubtree > 0 && !checked;
      // As in Angular: an explicit count, else the table's faceted count. A multi-select parent
      // counts its whole subtree, the same item set its click selects.
      const count =
        option.value === undefined
          ? option.count
          : (optionCount?.(filterKey, option.value) ??
            option.count ??
            table?.optionCount?.(filterKey, multiple ? subtreeValues : option.value));
      const hasChildren = !!option.options?.length;
      const expandable = hasChildren && (!option.section || option.collapsible === true);
      const toggleExpanded = () =>
        setExpanded((current) => {
          const next = new Set(current);
          const key = optionKey(option);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        });
      const isExpanded =
        (hasChildren && option.section && !expandable) ||
        normalizedSearch.length > 0 ||
        expanded.has(optionKey(option));
      return (
        <div key={`${String(option.value ?? option.label)}-${level}`} data-filter-tree-node="">
          {option.dividerBefore && (
            <div role="separator" className="tw-my-2 tw-h-px tw-bg-border-base" />
          )}
          <button
            type="button"
            role={multiple ? "treeitem" : "menuitemradio"}
            aria-level={level}
            aria-setsize={nodes.length}
            aria-posinset={siblingIndex + 1}
            aria-expanded={expandable ? isExpanded : undefined}
            aria-checked={option.section ? undefined : mixed ? "mixed" : checked}
            aria-disabled={option.disabled || undefined}
            {...{ bitmenuitem: "" }}
            tabIndex={
              multiple ? (effectiveActiveTreeValue === optionKey(option) ? 0 : -1) : undefined
            }
            data-bit-menu-close={!multiple && !hasChildren && !option.section ? "true" : undefined}
            className={cx(
              "tw-flex tw-w-full tw-items-center tw-gap-2 tw-rounded-lg tw-border-0 tw-bg-background tw-p-2 tw-text-start hover:tw-bg-bg-brand-softer focus-visible:tw-ring-2 focus-visible:tw-ring-border-focus",
              option.disabled && "tw-text-fg-inactive",
              option.section && "tw-font-semibold tw-text-fg-heading",
            )}
            style={{ paddingInlineStart: `${0.5 + (level - 1) * 1.5}rem` }}
            onClick={(event) => {
              // A multi-select row's click selects it, like Angular; its chevron expands it.
              if (expandable && (option.section || !multiple)) toggleExpanded();
              if (!option.section) toggle(option);
              if (multiple || hasChildren) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
            onFocus={() => setActiveTreeValue(optionKey(option))}
            onKeyDown={(event) => {
              if (!multiple || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
              event.preventDefault();
              event.stopPropagation();
              const wrapper = event.currentTarget.parentElement;
              if (event.key === "ArrowRight" && isExpanded) {
                wrapper
                  ?.querySelector<HTMLElement>(
                    ':scope > [data-filter-tree-node] > [role="treeitem"]',
                  )
                  ?.focus();
                return;
              }
              if (event.key === "ArrowLeft" && !isExpanded) {
                wrapper?.parentElement
                  ?.closest<HTMLElement>("[data-filter-tree-node]")
                  ?.querySelector<HTMLElement>(":scope > [role=treeitem]")
                  ?.focus();
                return;
              }
              if (!expandable) return;
              setExpanded((current) => {
                const next = new Set(current);
                const key = optionKey(option);
                if (event.key === "ArrowRight") next.add(key);
                else next.delete(key);
                return next;
              });
            }}
          >
            {multiple && !option.section ? (
              <span
                aria-hidden="true"
                className={cx(
                  "tw-inline-flex tw-size-4 tw-items-center tw-justify-center tw-rounded tw-border",
                  (checked || mixed) && "tw-bg-bg-brand tw-text-fg-contrast",
                )}
              >
                {checked ? "✓" : mixed ? "−" : ""}
              </span>
            ) : !option.section ? (
              <span
                aria-hidden="true"
                className={cx(
                  "tw-size-4 tw-rounded-full tw-border",
                  checked && "tw-border-4 tw-border-border-brand",
                )}
              />
            ) : null}
            {option.iconTile && <Icon name={option.iconTile.icon} />}
            <span className="tw-flex-1 tw-truncate">{option.label}</span>
            {count != null && <span className="tw-text-xs tw-text-fg-body-subtle">{count}</span>}
            {option.section && <Berry value={selectedInSubtree} />}
            {expandable && (
              <span
                aria-hidden="true"
                className={cx("bwi", isExpanded ? "bwi-angle-up" : "bwi-angle-down")}
                onClick={(event) => {
                  if (option.section || !multiple) return;
                  event.preventDefault();
                  event.stopPropagation();
                  toggleExpanded();
                }}
              />
            )}
          </button>
          {hasChildren && isExpanded ? renderOptions(visible.options ?? [], level + 1) : null}
        </div>
      );
    });
  // The popover body, also portaled into the responsive dialog's drill-in page.
  const panel = (
    <div data-filter-panel="">
      {allOptions.length > 10 && (
        // `bit-search`, like Angular's in-menu search; ArrowDown moves into the options.
        <div
          data-filter-search-row=""
          className="tw-p-1"
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            event.currentTarget
              .closest<HTMLElement>("[data-filter-panel]")
              ?.querySelector<HTMLElement>(
                '[role="treeitem"]:not([aria-disabled="true"]), [role="menuitemradio"]',
              )
              ?.focus();
          }}
        >
          <Search value={search} onChange={setSearch} />
        </div>
      )}
      {normalizedSearch && resultCount > 0 && (
        <div aria-live="polite" className="tw-px-4 tw-pb-1 tw-text-xs tw-text-fg-body-subtle">
          {t(resultCount === 1 ? "oneFilterResult" : "filterResults", resultCount)}
        </div>
      )}
      <div
        role={multiple ? "tree" : "group"}
        aria-label={placeholderText}
        aria-multiselectable={multiple || undefined}
        tabIndex={multiple ? -1 : undefined}
        onKeyDown={(event) => {
          if (!multiple || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
          const items = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              '[role="treeitem"]:not([aria-disabled="true"])',
            ),
          );
          if (!items.length) return;
          const current = items.indexOf(document.activeElement as HTMLElement);
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? items.length - 1
                : event.key === "ArrowDown"
                  ? Math.min(current + 1, items.length - 1)
                  : Math.max(current - 1, 0);
          event.preventDefault();
          event.stopPropagation();
          items[next]?.focus();
        }}
      >
        {renderOptions(visibleOptions)}
      </div>
      {normalizedSearch && visibleFlatOptions.length === 0 && (
        <div role="status" className="tw-flex tw-flex-col tw-items-center tw-gap-2 tw-p-4">
          {/* Angular's heading, kept inside a status so the empty result is also announced. */}
          <h3 className="tw-m-0 tw-text-base">{t("noFiltersMatchTerm", search)}</h3>
          <button
            type="button"
            className="tw-rounded tw-border tw-border-border-base tw-px-3 tw-py-2"
            onClick={() => setSearch("")}
          >
            {t("clearSearch")}
          </button>
        </div>
      )}
    </div>
  );
  const menu = (
    <Menu
      ariaLabel={placeholderText}
      footer={
        selected.length ? (
          <button
            type="button"
            className="tw-w-full tw-border-0 tw-bg-transparent tw-p-2 tw-text-start"
            onClick={() => setValue(multiple ? [] : null)}
          >
            {t("clear")}
          </button>
        ) : undefined
      }
    >
      {panel}
    </Menu>
  );
  // Mirrors `bit-filter-menu`: the host draws the chip, and the trigger button inside it owns the
  // padding so the menu anchors to the chip's outer edges.
  const active = selected.length > 0;
  const chipContentClasses =
    "tw-inline-flex tw-min-w-0 tw-w-full tw-max-w-full tw-items-center tw-justify-between tw-gap-1.5";
  const trigger = (
    <button
      type="button"
      {...{ "bit-chip-content": "" }}
      aria-disabled={disabled || undefined}
      className={cx(
        chipContentClasses,
        "tw-w-full tw-truncate tw-border-none tw-bg-transparent tw-text-[length:inherit] tw-text-[color:inherit] tw-outline-none hover:tw-bg-transparent -tw-my-px tw-ps-2 tw-py-1",
        disabled && "tw-cursor-not-allowed",
      )}
      onClick={(event) => disabled && event.preventDefault()}
    >
      {icon && <Icon name={icon} className="tw-text-base/5" />}
      <span className="tw-text-start tw-truncate tw-leading-5 tw-min-w-0 tw-flex-1">
        <span className="tw-block tw-min-w-0 tw-truncate">{label}</span>
      </span>
      {!active && (
        <Icon name={menuOpen ? "bwi-angle-up" : "bwi-angle-down"} className="tw-text-base/5" />
      )}
    </button>
  );
  const content =
    disabled && disabledTooltip ? (
      <Tooltip content={disabledTooltip} addTooltipToDescribedby>
        {trigger}
      </Tooltip>
    ) : (
      trigger
    );
  return (
    <>
      {dialogTarget?.key === filterKey && createPortal(panel, dialogTarget.host)}
      <bit-filter-menu
        data-filter-key={filterKey}
        className={cx(
          className,
          baseChipClasses({ variant: "subtle", selected: active }),
          "!tw-ps-0 !tw-py-0",
        )}
      >
        <bit-chip-content className={chipContentClasses}>
          {disabled ? (
            content
          ) : (
            <MenuTrigger menu={menu} host={false} onOpenChange={setMenuOpen}>
              {content}
            </MenuTrigger>
          )}
          <Berry value={selected.length} className={active ? undefined : "tw-hidden"} />
          {active && (
            <ChipDismissButton
              slot="end"
              type="button"
              aria-label={t("removeItem", label)}
              disabled={disabled}
              onClick={() => setValue(multiple ? [] : null)}
            />
          )}
        </bit-chip-content>
      </bit-filter-menu>
    </>
  );
}

export type FilterToggleProps = {
  filterKey: string;
  label: string;
  value?: boolean;
  defaultValue?: boolean;
  onChange?: (value: boolean) => void;
  disabled?: boolean;
  disabledTooltip?: string;
  icon?: BitwardenIcon;
  iconActive?: BitwardenIcon;
  className?: string;
};

export function FilterToggle({
  filterKey,
  label,
  value,
  defaultValue = false,
  onChange,
  disabled = false,
  disabledTooltip = "",
  icon,
  iconActive,
  className,
}: FilterToggleProps) {
  const table = useTableV2();
  const registerFilter = table?.registerFilter;
  const [internal, setInternal] = useState(() => {
    const restored = table?.restoredFilterValues[filterKey];
    return restored === undefined ? defaultValue : Boolean(restored);
  });
  const active = value ?? internal;
  useEffect(
    () =>
      registerFilter?.({
        key: filterKey,
        label,
        value: active,
        activeLabels: active ? [label] : [],
        clear: () => {
          if (value === undefined) setInternal(false);
          onChange?.(false);
        },
        flip: () => {
          if (disabled) return;
          if (value === undefined) setInternal(!active);
          onChange?.(!active);
        },
      }),
    [active, disabled, filterKey, label, onChange, registerFilter, value],
  );
  // Mirrors `bit-filter-toggle`: the host draws the chip and the button is its chip content.
  const startIcon = active ? (iconActive ?? icon) : icon;
  const button = (
    <button
      type="button"
      {...{ "bit-chip-content": "" }}
      aria-pressed={active}
      aria-disabled={disabled || undefined}
      className={cx(
        "tw-inline-flex tw-min-w-0 tw-w-full tw-max-w-full tw-items-center tw-justify-between tw-gap-1.5",
        "tw-truncate tw-border-none tw-bg-transparent tw-text-[length:inherit] tw-text-[color:inherit] tw-outline-none hover:tw-bg-transparent",
        disabled && "tw-cursor-not-allowed",
      )}
      onClick={() => {
        if (disabled) return;
        if (value === undefined) setInternal(!active);
        onChange?.(!active);
      }}
    >
      {startIcon && <Icon name={startIcon} className="tw-text-base/5" />}
      <span className="tw-text-start tw-truncate tw-leading-5 tw-min-w-0 tw-flex-1">
        <span className="tw-block tw-min-w-0 tw-truncate">{label}</span>
      </span>
    </button>
  );
  return (
    <bit-filter-toggle
      data-filter-key={filterKey}
      className={cx(className, baseChipClasses({ variant: "subtle", selected: active }))}
    >
      <ChipContent>
        {disabled && disabledTooltip ? (
          <Tooltip content={disabledTooltip} addTooltipToDescribedby>
            {button}
          </Tooltip>
        ) : (
          button
        )}
      </ChipContent>
    </bit-filter-toggle>
  );
}

export function FilterDivider() {
  return (
    <bit-filter-divider
      role="separator"
      aria-orientation="vertical"
      className="tw-mx-2 tw-inline-block tw-h-6 tw-w-px tw-bg-border-base"
    />
  );
}

export function selectedFilterValues<T>(selections: readonly FilterSelection<T>[]): readonly T[] {
  return selections.map((selection) => selection.value);
}
