import { ReactNode, useEffect, useRef, useState } from "react";

import { useI18n } from "@bitwarden/react-core";

import { FocusTrap } from "../../a11y/focus-trap";
import { Berry } from "../../berry/berry";
import { Button } from "../../button/button";
import { ChipGroup } from "../../chips/chip-group";
import { FilterDialogContext } from "../../filter-menu/filter-dialog-context";
import { Icon } from "../../icon/icon";
import { IconButton } from "../../icon-button/icon-button";
import { cx } from "../../shared/cx";
import type { BitwardenIcon } from "../../shared/icon";
import { RegisteredTableFilter, useTableV2 } from "./table-v2";

export type ActiveFilter = {
  id: string;
  label: string;
  onClear: () => void;
  /** Names the chip's dismiss button. Defaults to `label`. */
  accessibleName?: string;
  startIcon?: BitwardenIcon;
};
export type TableToolbarProps = {
  search?: ReactNode;
  filters?: ReactNode;
  activeFilters?: readonly ActiveFilter[];
  end?: ReactNode;
  collapsed?: boolean;
  onClearAll?: () => void;
  className?: string;
};

/** `BREAKPOINTS.sm` from the CL's responsive utils, which can't be imported without Angular. */
const SM_BREAKPOINT = 640;
/** The filter row's `tw-gap-2`, between the chip group and the item count. */
const FILTER_ROW_GAP = 8;

/**
 * Responsive two-row toolbar used by `TableV2`: the search and `end` controls share the top row,
 * the filter chips and item count get their own row beneath. That row collapses into a single
 * trigger + dialog on a narrow toolbar, or once the chips stop fitting on one line.
 */
export function TableToolbar({
  search,
  filters,
  activeFilters: activeFiltersProp,
  end,
  collapsed: collapsedProp,
  onClearAll,
  className,
}: TableToolbarProps) {
  const { t } = useI18n();
  const table = useTableV2();
  const activeFilters =
    activeFiltersProp ??
    table?.filters.flatMap((filter): ActiveFilter[] =>
      filter.multiple && filter.deselect
        ? filter.activeLabels.map((label, index) => ({
            id: `${filter.key}:${index}`,
            label,
            accessibleName: `${filter.label}: ${label}`,
            startIcon: filter.icon,
            onClear: () => filter.deselect?.(index),
          }))
        : filter.activeLabels.length
          ? [
              {
                id: filter.key,
                label:
                  filter.activeLabels[0] === filter.label
                    ? filter.label
                    : `${filter.label}: ${filter.activeLabels.join(", ")}`,
                onClear: filter.clear,
              },
            ]
          : [],
    ) ??
    [];
  const clearAll = onClearAll ?? (() => table?.filters.forEach((filter) => filter.clear()));
  const [filtersOpen, setFiltersOpen] = useState(false);
  /** The filter drilled into in the responsive dialog, or `undefined` on its list page. */
  const [activeKey, setActiveKey] = useState<string>();
  const [drillHost, setDrillHost] = useState<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const returnToRow = useRef<string | undefined>(undefined);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [toolbarWidth, setToolbarWidth] = useState(0);
  const [overflowing, setOverflowing] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const filtersRef = useRef<HTMLDivElement | null>(null);
  const chipsRef = useRef<HTMLDivElement | null>(null);
  const countRef = useRef<HTMLSpanElement | null>(null);
  // Unmeasured (0) counts as wide.
  const wide = toolbarWidth === 0 || toolbarWidth > SM_BREAKPOINT;
  const collapsed = collapsedProp ?? (!wide || overflowing);
  const hasFilters = filters != null;
  const isList = table?.presentation === "list";
  const insetX = isList ? "tw-px-3" : "tw-px-5";
  const hasFilterRow = collapsed ? activeFilters.length > 0 : hasFilters;
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const host = hostRef.current;
    if (!host) return;
    // The chip group measures its natural width even while the collapsed row is invisible, so
    // the row reopens as soon as the chips and the item count fit side by side again.
    const measure = () => {
      setToolbarWidth(host.getBoundingClientRect().width);
      const row = filtersRef.current;
      const chips = chipsRef.current;
      if (!row || !chips) {
        setOverflowing(false);
        return;
      }
      const style = getComputedStyle(row);
      const available =
        row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const count = countRef.current?.offsetWidth ?? 0;
      setOverflowing(chips.scrollWidth + (count ? FILTER_ROW_GAP + count : 0) > available);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    if (chipsRef.current) observer.observe(chipsRef.current);
    measure();
    return () => observer.disconnect();
  }, [filters, activeFilters.length]);
  const dialogOpen = collapsed && filtersOpen;
  /** The dialog footer; Done is its last button. */
  const doneRef = useRef<HTMLElement | null>(null);
  return (
    <bit-table-toolbar
      className={cx(
        "tw-block tw-border-0 tw-border-b tw-border-solid tw-transition-colors tw-duration-200",
        isList && !table?.isScrolled ? "tw-border-transparent" : "tw-border-border-base",
        className,
      )}
    >
      <div ref={hostRef} className="tw-relative tw-flex tw-flex-col tw-min-w-0">
        <div
          inert={dialogOpen ? true : undefined}
          className={cx(
            "tw-flex tw-flex-wrap tw-items-center tw-gap-x-3 tw-gap-y-4",
            isList ? "tw-py-3" : "tw-py-5",
            insetX,
            hasFilterRow &&
              !isList &&
              "tw-border-0 tw-border-b tw-border-solid tw-border-border-base",
          )}
        >
          <div className={cx("tw-flex tw-min-w-0 tw-flex-1", wide && "tw-max-w-[25rem]")}>
            {search}
          </div>
          {collapsed && hasFilters && (
            <div className="tw-relative tw-flex-none">
              <IconButton
                icon="bwi-sliders"
                label={t("filters")}
                onClick={() => setFiltersOpen(true)}
              />
              {activeFilters.length > 0 && (
                <Berry
                  className="tw-pointer-events-none tw-absolute tw-end-0 tw-top-0"
                  value={activeFilters.length}
                />
              )}
            </div>
          )}
          <div
            className={cx(
              "tw-flex tw-items-center tw-gap-3 empty:tw-hidden",
              wide ? "tw-ms-auto" : "tw-w-full [&>*]:tw-flex-1",
            )}
          >
            {table?.canCustomizeColumns && (
              <Button
                type="button"
                buttonType="secondary"
                startIcon="bwi-grid"
                onClick={() => setColumnsOpen(true)}
              >
                {t("customize")}
              </Button>
            )}
            {end}
          </div>
        </div>
        {/* Collapsed, the chips stay mounted but hidden: they still register with the table,
            measure for reopening, and render their options into the dialog's drill-in page. */}
        <div
          ref={filtersRef}
          aria-hidden={collapsed || undefined}
          inert={collapsed || undefined}
          className={cx(
            "tw-flex tw-items-center tw-gap-2 tw-flex-wrap empty:tw-hidden",
            insetX,
            isList ? "tw-pt-0 tw-pb-2" : "tw-py-3.5 tw-min-h-[60px]",
            collapsed && "tw-invisible tw-pointer-events-none tw-absolute tw-inset-x-0 tw-top-0",
          )}
        >
          <FilterDialogContext.Provider
            value={
              dialogOpen && activeKey && drillHost ? { key: activeKey, host: drillHost } : null
            }
          >
            {hasFilters && (
              <div ref={chipsRef} className="tw-flex tw-gap-2 tw-items-center">
                {filters}
                {/* Hidden by class, not removed, so the measured chip width stays stable. */}
                <Button
                  type="button"
                  buttonType="subtleGhost"
                  size="small"
                  startIcon="bwi-clear"
                  className={cx(activeFilters.length === 0 && "tw-hidden")}
                  onClick={clearAll}
                >
                  {t("clearAll")}
                </Button>
              </div>
            )}
            {table && hasFilters && (
              <span
                ref={countRef}
                className={cx(
                  "tw-whitespace-nowrap tw-text-sm tw-tabular-nums tw-text-fg-body-subtle",
                  "tw-ms-auto",
                )}
              >
                {t("itemCount", table.itemCount)}
              </span>
            )}
          </FilterDialogContext.Provider>
        </div>
        {dialogOpen && (
          <FilterDialog
            filters={table?.filters ?? []}
            active={table?.filters.find((filter) => filter.key === activeKey)}
            titleRef={titleRef}
            rowRefs={rowRefs}
            drillHostRef={setDrillHost}
            onSelect={(filter) => {
              if (filter.hasOptions) {
                setActiveKey(filter.key);
                requestAnimationFrame(() => titleRef.current?.focus());
              } else {
                filter.flip?.();
              }
            }}
            onBack={() => {
              returnToRow.current = activeKey;
              setActiveKey(undefined);
              requestAnimationFrame(() => {
                const key = returnToRow.current;
                (key ? rowRefs.current.get(key) : undefined)?.focus();
              });
            }}
            onClearAll={() => {
              clearAll();
              requestAnimationFrame(() => focusDone(doneRef.current));
            }}
            doneRef={doneRef}
            onClose={() => {
              setFiltersOpen(false);
              setActiveKey(undefined);
            }}
          />
        )}
        {collapsed && activeFilters.length > 0 && (
          <div
            inert={filtersOpen ? true : undefined}
            className={cx(insetX, isList ? "tw-pt-0 tw-pb-2" : "tw-py-3")}
          >
            <ChipGroup
              dismissible
              chips={activeFilters.map(({ id, label, accessibleName, startIcon }) => ({
                id,
                label,
                accessibleName,
                startIcon,
              }))}
              onChipDismiss={(chip) =>
                activeFilters.find((filter) => filter.id === chip.id)?.onClear()
              }
            />
          </div>
        )}
      </div>
      {columnsOpen && table && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("customizeYourView")}
          className="tw-fixed tw-inset-0 tw-z-50 tw-flex tw-items-center tw-justify-center tw-bg-black/40"
        >
          <div className="tw-w-full tw-max-w-xl tw-rounded-xl tw-bg-bg-primary tw-p-6">
            <div className="tw-flex tw-justify-between">
              <h2>{t("customizeYourView")}</h2>
              <IconButton
                icon="bwi-close"
                label={t("close")}
                onClick={() => setColumnsOpen(false)}
              />
            </div>
            <fieldset>
              <legend>{t("showColumns")}</legend>
              {table.columns.map((column) => (
                <label
                  key={column.key}
                  className="tw-flex tw-items-center tw-justify-between tw-py-2"
                >
                  <span>{column.label}</span>
                  <input
                    type="checkbox"
                    checked={!column.hidden}
                    onChange={(event) =>
                      table.setColumnHidden(column.key, !event.currentTarget.checked)
                    }
                  />
                </label>
              ))}
            </fieldset>
            <div className="tw-flex tw-gap-2">
              <Button type="button" buttonType="primary" onClick={() => setColumnsOpen(false)}>
                {t("done")}
              </Button>
              {table.columns.some((column) => column.hidden) && (
                <Button
                  type="button"
                  buttonType="secondary"
                  startIcon="bwi-refresh"
                  onClick={() => table.resetColumns()}
                >
                  {t("resetToDefault")}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </bit-table-toolbar>
  );
}

type FilterDialogProps = {
  filters: readonly RegisteredTableFilter[];
  active: RegisteredTableFilter | undefined;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
  rowRefs: React.RefObject<Map<string, HTMLButtonElement>>;
  drillHostRef: (element: HTMLDivElement | null) => void;
  doneRef: React.RefObject<HTMLElement | null>;
  onSelect: (filter: RegisteredTableFilter) => void;
  onBack: () => void;
  onClearAll: () => void;
  onClose: () => void;
};

/**
 * Port of `bit-filter-dialog`, the small-screen filter view: a list page with a row per filter,
 * drilling into a page with that filter's options. Focus starts on the title, like `bit-dialog`.
 */
function FilterDialog({
  filters,
  active,
  titleRef,
  rowRefs,
  drillHostRef,
  doneRef,
  onSelect,
  onBack,
  onClearAll,
  onClose,
}: FilterDialogProps) {
  const { t } = useI18n();
  const selectedCount = active
    ? (active.selectionCount ?? active.activeLabels.length)
    : filters.reduce(
        (total, filter) => total + (filter.selectionCount ?? filter.activeLabels.length),
        0,
      );
  return (
    <FocusTrap autoCapture>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bit-filter-dialog-title"
        className="tw-fixed tw-inset-0 tw-z-50 tw-flex tw-flex-col tw-bg-background tw-text-main"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
      >
        <header className="tw-flex tw-items-center tw-gap-2 tw-p-4 tw-pe-2">
          {active && (
            <IconButton
              icon="bwi-angle-left"
              buttonType="primaryGhost"
              size="small"
              label={t("back")}
              onClick={onBack}
            />
          )}
          <h2
            id="bit-filter-dialog-title"
            ref={titleRef}
            tabIndex={-1}
            {...{ cdkFocusInitial: "" }}
            className="tw-mb-0 tw-flex-1 tw-truncate tw-text-lg tw-font-semibold tw-outline-none"
          >
            {active?.label ?? t("filter")}
          </h2>
          <IconButton icon="bwi-close" label={t("close")} onClick={onClose} />
        </header>
        <div className="tw-flex-1 tw-overflow-y-auto tw-px-4 tw-pb-4">
          {active ? (
            <div ref={drillHostRef} />
          ) : (
            <div className="tw-flex tw-flex-col tw-gap-2">
              {filters.map((filter) => {
                const summary = filter.activeLabels.filter((label) => label !== filter.label);
                return (
                  <button
                    key={filter.key}
                    ref={(element) => {
                      if (element) rowRefs.current.set(filter.key, element);
                      else rowRefs.current.delete(filter.key);
                    }}
                    type="button"
                    title={summary.length ? `${filter.label}: ${summary.join(", ")}` : filter.label}
                    className="tw-flex tw-w-full tw-items-center tw-gap-3 tw-rounded-lg tw-border tw-border-solid tw-border-secondary-300 tw-bg-transparent tw-p-3 tw-text-start tw-text-main hover:tw-bg-secondary-100 focus-visible:tw-outline-none focus-visible:tw-ring-2 focus-visible:tw-ring-inset focus-visible:tw-ring-border-focus"
                    onClick={() => onSelect(filter)}
                  >
                    {filter.activeLabels.length > 0 && (
                      <span className="tw-size-2 tw-flex-none tw-rounded-full tw-bg-bg-brand" />
                    )}
                    {filter.icon && (
                      <Icon name={filter.icon} className="tw-flex-none" aria-hidden="true" />
                    )}
                    <span className="tw-flex tw-min-w-0 tw-flex-1 tw-items-center tw-gap-1">
                      <span className="tw-truncate">
                        {summary.length ? `${filter.label}:` : filter.label}
                      </span>
                      {summary.length > 0 && (
                        <span className="tw-truncate tw-text-fg-body">{summary.join(", ")}</span>
                      )}
                    </span>
                    {filter.hasOptions && (
                      <Icon
                        name="bwi-angle-right"
                        className="tw-flex-none tw-text-fg-body-subtle"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <footer
          ref={doneRef}
          className="tw-flex tw-items-center tw-gap-2 tw-border-0 tw-border-t tw-border-solid tw-border-secondary-100 tw-p-4"
        >
          {selectedCount > 0 && (
            <>
              <span className="tw-text-sm tw-text-fg-body-subtle">
                {t("filtersSelected", selectedCount)}
              </span>
              <Button
                type="button"
                buttonType="secondary"
                startIcon="bwi-clear"
                className="tw-ms-auto"
                onClick={() => {
                  if (active) {
                    active.clear();
                    requestAnimationFrame(() => focusDone(doneRef.current));
                  } else {
                    onClearAll();
                  }
                }}
              >
                {t(active ? "clear" : "clearAll")}
              </Button>
            </>
          )}
          <Button
            type="button"
            buttonType="primary"
            className={cx(!selectedCount && "tw-ms-auto")}
            onClick={onClose}
          >
            {t("done")}
          </Button>
        </footer>
      </div>
    </FocusTrap>
  );
}

/** Clearing removes the button that was clicked, so move focus to Done rather than drop it. */
function focusDone(footer: HTMLElement | null) {
  footer?.querySelector<HTMLElement>("button:last-of-type")?.focus();
}
