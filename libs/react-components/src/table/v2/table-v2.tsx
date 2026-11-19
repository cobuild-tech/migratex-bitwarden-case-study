import {
  cloneElement,
  createContext,
  isValidElement,
  ReactNode,
  Ref,
  UIEvent,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { firstValueFrom } from "rxjs";

import { NoResults } from "@bitwarden/assets/svg";

import { useI18n, useOptionalService } from "@bitwarden/react-core";
import { StateProvider } from "@bitwarden/state";

import { Checkbox } from "../../checkbox/checkbox";
import { Icon } from "../../icon/icon";
import { Item } from "../../item/item";
import { SkeletonText } from "../../skeleton/skeleton";
import { cx } from "../../shared/cx";
import { HostAttributes } from "../../shared/host-elements";
import type { BitwardenIcon } from "../../shared/icon";
import { StatusLockup } from "../../status-lockup/status-lockup";
import { Svg } from "../../svg/svg";
import type { SortDirection, SortFn } from "../table-data-source";
import { TableSelectionModel, type TableSelectionConfig } from "./table-selection-model";
import { TableCellV2 } from "./table-cell";
import type { TableCellV2Props } from "./table-cell";
import {
  cycleSort,
  TABLE_COLUMN_PREFERENCES,
  TABLE_STATE_KEYS,
  type ColumnName,
  type SortState,
  type TableColumn,
  type TableColumnPreferences,
  type TablePresentation,
  type TableRowGroup,
  type TableStateKey,
} from "./table-models";

const SELECTION_COLUMN_WIDTH = "56px";
const BUFFER_PX = 200;
const GROUP_HEADER_HEIGHT = 28;
const SUBGROUP_HEADER_HEIGHT = 22;
const GROUP_DESCRIPTION_HEIGHT = 48;
const MINMAX_MIN = /^minmax\(\s*([^,]+?)\s*,/;
const EMPTY_SELECTION = Object.freeze([]) as readonly never[];
/** `BitHeaderCellComponent.sortButtonClasses`. */
const SORT_BUTTON_CLASSES = cx(
  "tw-min-w-max tw-p-1",
  // Pulled back out of the cell's padding so the label lines up with the body cells.
  "-tw-mx-1",
  "tw-border-0 tw-rounded tw-font-medium tw-transition hover:tw-no-underline tw-bg-transparent",
  "tw-text-fg-body hover:tw-bg-hover-default disabled:tw-text-fg-inactive",
  "disabled:hover:tw-bg-transparent tw-relative focus-visible:tw-outline-none",
  "focus-visible:tw-ring-2 focus-visible:tw-ring-border-focus focus-visible:tw-z-10",
);

function growsToFill(width: string): boolean {
  return /fr\)?$/.test(width.trim());
}
function grown(width: string): string {
  return `minmax(${MINMAX_MIN.exec(width)?.[1] ?? width.trim()}, 1fr)`;
}
function isNumberValue(value: unknown): boolean {
  return value != null && value !== "" && !Number.isNaN(Number(value));
}
function sortAccessor<T>(row: T, column: string): string | number | null | undefined {
  const value = (row as Record<string, unknown>)[column];
  if (isNumberValue(value)) {
    const number = Number(value);
    return number < Number.MAX_SAFE_INTEGER ? number : String(value);
  }
  return value as string | number | null | undefined;
}
function sortRows<T>(
  data: readonly T[],
  column: string,
  direction: SortDirection,
  fn?: SortFn<T>,
): T[] {
  const modifier = direction === "asc" ? 1 : -1;
  return [...data].sort((a, b) => {
    if (fn) return fn(a, b, direction) * modifier;
    let aValue = sortAccessor(a, column);
    let bValue = sortAccessor(b, column);
    if (typeof aValue !== typeof bValue) {
      if (typeof aValue === "number") aValue = String(aValue);
      if (typeof bValue === "number") bValue = String(bValue);
    }
    if (typeof aValue === "string" && typeof bValue === "string")
      return aValue.localeCompare(bValue) * modifier;
    if (aValue == null) return bValue == null ? 0 : -modifier;
    if (bValue == null) return modifier;
    return (aValue > bValue ? 1 : aValue < bValue ? -1 : 0) * modifier;
  });
}

function readUrlFilters(queryParam?: string): Record<string, unknown> {
  if (!queryParam || typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
  const restored: Record<string, unknown> = {};
  const prefix = `${queryParam}.`;
  new Set(params.keys()).forEach((key) => {
    if (!key.startsWith(prefix)) return;
    const stateKey = key.slice(prefix.length);
    if (["sort", "direction", "page", "pageSize"].includes(stateKey)) return;
    const values = params.getAll(key).map((rawValue) => {
      if (rawValue === "true") return true;
      if (rawValue === "false") return false;
      if (/^-?\d+$/.test(rawValue) && Number.isSafeInteger(Number(rawValue)))
        return Number(rawValue);
      return rawValue;
    });
    restored[stateKey] = values.length > 1 ? values : values[0];
  });
  return restored;
}

function activeParam(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return value !== false && value != null && value !== "";
}

function encodeParam(value: unknown): string | string[] {
  return Array.isArray(value) ? value.map(String) : String(value);
}

function useControllable<T>(
  value: T | undefined,
  initial: T,
  onChange?: (value: T) => void,
): [T, (value: T) => void] {
  const [internal, setInternal] = useState(initial);
  const current = value === undefined ? internal : value;
  return [
    current,
    (next) => {
      if (value === undefined) setInternal(next);
      onChange?.(next);
    },
  ];
}

type RenderItem<T> =
  | { kind: "row"; row: T }
  | { kind: "group"; group: TableRowGroup<T>; count: number; level: number }
  | { kind: "description"; group: TableRowGroup<T>; level: number };

function buildRenderItems<T>(
  rows: readonly T[],
  groups: readonly TableRowGroup<T>[],
  presentation: TablePresentation,
  isCollapsed: (group: TableRowGroup<T>) => boolean,
): RenderItem<T>[] {
  if (presentation !== "list" || groups.length === 0)
    return rows.map((row) => ({ kind: "row", row }));
  const partition = (choices: readonly TableRowGroup<T>[], source: readonly T[]) => {
    const buckets = new Map<TableRowGroup<T>, T[]>();
    const unmatched: T[] = [];
    source.forEach((row) => {
      const group = choices.find((candidate) => candidate.match(row));
      if (!group) unmatched.push(row);
      else buckets.set(group, [...(buckets.get(group) ?? []), row]);
    });
    return { buckets, unmatched };
  };
  const items: RenderItem<T>[] = [];
  const top = partition(groups, rows);
  for (const group of groups) {
    const groupRows = top.buckets.get(group) ?? [];
    if (!groupRows.length && group.hideOnEmpty !== false) continue;
    items.push({ kind: "group", group, count: groupRows.length, level: 0 });
    if (group.collapsible && isCollapsed(group)) continue;
    if (group.description) items.push({ kind: "description", group, level: 0 });
    if (!group.children?.length) {
      items.push(...groupRows.map((row): RenderItem<T> => ({ kind: "row", row })));
      continue;
    }
    const nested = partition(group.children, groupRows);
    items.push(...nested.unmatched.map((row): RenderItem<T> => ({ kind: "row", row })));
    group.children.forEach((child) => {
      const childRows = nested.buckets.get(child) ?? [];
      if (!childRows.length) return;
      items.push({ kind: "group", group: child, count: childRows.length, level: 1 });
      if (!(child.collapsible && isCollapsed(child)))
        items.push(...childRows.map((row): RenderItem<T> => ({ kind: "row", row })));
    });
  }
  items.push(...top.unmatched.map((row): RenderItem<T> => ({ kind: "row", row })));
  return items;
}

type TableContextValue = {
  presentation: TablePresentation;
  /** Whether the body has scrolled away from the top. */
  isScrolled: boolean;
  itemCount: number;
  selectedCount: number;
  clearSelection: () => void;
  canCustomizeColumns: boolean;
  columns: readonly { key: string; label: string; hidden: boolean }[];
  setColumnHidden: (key: string, hidden: boolean) => void;
  resetColumns: () => void;
  filters: readonly RegisteredTableFilter[];
  registerFilter: (filter: RegisteredTableFilter) => () => void;
  restoredFilterValues: Readonly<Record<string, unknown>>;
  /**
   * Count for a chip option: rows matching `filter` with `key` pinned to `value` and every other
   * active filter applied. `undefined` without a `filter` (server-side), like Angular's.
   */
  optionCount?: (key: string, value: unknown) => number | undefined;
};
export type RegisteredTableFilter = {
  key: string;
  label: string;
  value: unknown;
  activeLabels: readonly string[];
  clear: () => void;
  /** A multi-select: each active label is its own collapsed chip, removed by `deselect(index)`. */
  multiple?: boolean;
  icon?: BitwardenIcon;
  deselect?: (index: number) => void;
  /** How many options are selected, for the responsive dialog's footer. */
  selectionCount?: number;
  /** A toggle: the responsive dialog flips it in place instead of drilling in. */
  flip?: () => void;
  /** Whether this filter has an options page to drill into in the responsive dialog. */
  hasOptions?: boolean;
};
const TableV2Context = createContext<TableContextValue | null>(null);
export function useTableV2(): TableContextValue | null {
  return useContext(TableV2Context);
}

export type SelectionConfig<T> = Omit<TableSelectionConfig<T>, "rows">;
export type TableV2Props<
  T,
  S extends string = never,
  F = Record<string, unknown>,
> = HostAttributes & {
  data: readonly T[];
  columns?: readonly TableColumn<T, ColumnName<T, S>>[];
  displayedColumns?: readonly ColumnName<T, S>[];
  children?: ReactNode;
  presentation?: TablePresentation;
  sort?: SortState<ColumnName<T, S>, T>;
  defaultSort?: SortState<ColumnName<T, S>, T>;
  onSortChange?: (sort: SortState<ColumnName<T, S>, T>) => void;
  loading?: boolean;
  loadingRows?: number;
  filter?: (row: T, values: F) => boolean;
  filterValues?: F;
  onFilterValuesChange?: (values: F) => void;
  selection?: SelectionConfig<T>;
  onSelectedChange?: (selected: readonly T[]) => void;
  /**
   * The table's selection model, for hosts that act on it directly (`selectionModel()` on the
   * Angular table): clearing from outside, or re-pointing a selection at re-emitted rows.
   */
  selectionRef?: Ref<TableSelectionModel<T> | undefined>;
  virtualRowHeight?: number;
  height?: "fill" | number;
  scrollLayoutHost?: boolean;
  getRowKey?: (row: T, index: number) => string | number;
  queryParam?: string;
  stateKey?: TableStateKey;
  columnPreferences?: TableColumnPreferences;
  groups?: readonly TableRowGroup<T>[];
  pageIndex?: number;
  pageSize?: number;
  onPageIndexChange?: (pageIndex: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  manualPagination?: boolean;
  empty?: ReactNode;
  toolbar?: ReactNode;
  paginator?: ReactNode;
};

export function TableV2<T, S extends string = never, F = Record<string, unknown>>({
  data,
  columns = [],
  displayedColumns,
  children,
  presentation = "table",
  sort: sortProp,
  defaultSort,
  onSortChange,
  loading = false,
  loadingRows = 3,
  filter,
  filterValues = {} as F,
  onFilterValuesChange,
  selection,
  onSelectedChange,
  selectionRef,
  virtualRowHeight,
  height,
  scrollLayoutHost = false,
  getRowKey,
  queryParam,
  stateKey,
  columnPreferences: columnPreferencesProp,
  groups = [],
  pageIndex = 0,
  pageSize,
  onPageIndexChange,
  onPageSizeChange,
  manualPagination = false,
  empty,
  toolbar,
  paginator,
  className,
  ...host
}: TableV2Props<T, S, F>) {
  const { t } = useI18n();
  const stateProvider = useOptionalService(StateProvider);
  const columnPreferences = useMemo<TableColumnPreferences>(() => {
    if (columnPreferencesProp) return columnPreferencesProp;
    if (!stateProvider) return { load: () => [], save: () => undefined };
    const state = stateProvider.getActive(TABLE_COLUMN_PREFERENCES);
    return {
      load: async (key) => (await firstValueFrom(state.state$))?.[key] ?? [],
      // `state$` follows the active account, so a switch re-emits the new user's names.
      watch: (key, next) => {
        const subscription = state.state$.subscribe((preferences) =>
          next(preferences?.[key] ?? []),
        );
        return () => subscription.unsubscribe();
      },
      save: async (key, names) => {
        await state.update((preferences) => ({ ...(preferences ?? {}), [key]: names }));
      },
      reset: async (key) => {
        await state.update((preferences) => {
          const remaining: Record<string, readonly string[]> = { ...(preferences ?? {}) };
          delete remaining[key];
          return remaining;
        });
      },
    };
  }, [columnPreferencesProp, stateProvider]);
  const firstDefault = columns.find((column) => column.defaultSort);
  const initialSort =
    defaultSort ??
    (firstDefault
      ? { column: firstDefault.key, direction: firstDefault.defaultSort ?? "asc" }
      : { direction: "asc" as const });
  const [sort, setSort] = useControllable(sortProp, initialSort, onSortChange);
  const [hidden, setHidden] = useState<ReadonlySet<string> | undefined>(
    stateKey ? undefined : new Set(),
  );
  const [scrollTop, setScrollTop] = useState(0);
  const [urlStateRestored, setUrlStateRestored] = useState(!queryParam);
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set());
  const [registeredFilters, setRegisteredFilters] = useState<
    ReadonlyMap<string, RegisteredTableFilter>
  >(new Map());
  const restoredFilterValues = useMemo(() => readUrlFilters(queryParam), [queryParam]);
  const [measuredViewportHeight, setMeasuredViewportHeight] = useState(0);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const attachBody = useCallback((element: HTMLDivElement | null) => {
    bodyRef.current = element;
    if (element) {
      setMeasuredViewportHeight(element.clientHeight);
    }
  }, []);

  const available = useMemo(() => {
    if (!displayedColumns) return [...columns];
    const registry = new Map(columns.map((column) => [column.key, column]));
    return displayedColumns
      .map((key) => registry.get(key))
      .filter((column): column is TableColumn<T, ColumnName<T, S>> => !!column);
  }, [columns, displayedColumns]);
  const registerFilter = useCallback((registration: RegisteredTableFilter) => {
    setRegisteredFilters((current) => {
      const next = new Map(current);
      next.set(registration.key, registration);
      return next;
    });
    return () => {
      setRegisteredFilters((current) => {
        if (current.get(registration.key) !== registration) return current;
        const next = new Map(current);
        next.delete(registration.key);
        return next;
      });
    };
  }, []);
  const effectiveFilterValues = useMemo(
    () =>
      Object.fromEntries([
        ...Object.entries(filterValues as Record<string, unknown>),
        ...Array.from(registeredFilters.values(), (entry) => [entry.key, entry.value] as const),
      ]) as F,
    [filterValues, registeredFilters],
  );
  const removable = useMemo(
    () => available.filter((column) => column.removable && column.label),
    [available],
  );
  const canCustomizeColumns = !!stateKey && presentation === "table" && removable.length > 0;

  useEffect(() => {
    let current = true;
    if (!stateKey) {
      return;
    }
    // Disk may hold a malformed value from an older or foreign write.
    const apply = (stored: unknown) => {
      if (current) setHidden(new Set(Array.isArray(stored) ? stored : []));
    };
    const unwatch = columnPreferences.watch?.(TABLE_STATE_KEYS[stateKey], apply);
    if (!unwatch) {
      void Promise.resolve(columnPreferences.load(TABLE_STATE_KEYS[stateKey])).then(apply);
    }
    return () => {
      current = false;
      unwatch?.();
    };
  }, [columnPreferences, stateKey]);

  const effectiveColumns = useMemo(() => {
    if (hidden === undefined) return available.filter((column) => !column.removable);
    return available.filter((column) => !hidden.has(column.key));
  }, [available, hidden]);
  const filtered = useMemo(
    () => (filter ? data.filter((row) => filter(row, effectiveFilterValues)) : [...data]),
    [data, effectiveFilterValues, filter],
  );
  const sorted = useMemo(() => {
    if (!sort.column) return filtered;
    const column = available.find((candidate) => candidate.key === sort.column);
    return sortRows(filtered, sort.column, sort.direction, sort.fn ?? column?.sortFn);
  }, [filtered, sort, available]);
  const rows = useMemo(
    () =>
      pageSize && !manualPagination
        ? sorted.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize)
        : sorted,
    [sorted, pageIndex, pageSize, manualPagination],
  );
  const selectionMultiple = selection?.multiple;
  const selectionInitial = selection?.initial;
  const selectionCanSelect = selection?.canSelect;
  const selectionMax = selection?.max;
  const hasSelection = selection != null;
  const selectionModel = useMemo(
    () =>
      hasSelection
        ? new TableSelectionModel<T>({
            multiple: selectionMultiple,
            initial: selectionInitial,
            canSelect: selectionCanSelect,
            max: selectionMax,
            rows: () => [],
          })
        : undefined,
    [hasSelection, selectionCanSelect, selectionInitial, selectionMax, selectionMultiple],
  );
  useImperativeHandle(selectionRef, () => selectionModel, [selectionModel]);
  useEffect(() => selectionModel?.setRows(sorted), [selectionModel, sorted]);
  const selected = useSyncExternalStore(
    selectionModel?.subscribe ?? (() => () => undefined),
    selectionModel?.getSnapshot ?? (() => EMPTY_SELECTION),
    selectionModel?.getSnapshot ?? (() => EMPTY_SELECTION),
  );
  useEffect(() => {
    if (selectionModel) onSelectedChange?.(selected);
  }, [onSelectedChange, selected, selectionModel]);

  useEffect(() => {
    if (!queryParam || typeof window === "undefined") return;
    const query = window.location.hash.split("?")[1] ?? "";
    const params = new URLSearchParams(query);
    const column = params.get(`${queryParam}.sort`) as ColumnName<T, S> | null;
    if (column)
      setSort({
        column,
        direction: params.get(`${queryParam}.direction`) === "desc" ? "desc" : "asc",
      });
    if (Object.keys(restoredFilterValues).length) onFilterValuesChange?.(restoredFilterValues as F);
    const restoredPage = Number(params.get(`${queryParam}.page`));
    if (Number.isFinite(restoredPage) && restoredPage > 0) onPageIndexChange?.(restoredPage - 1);
    const restoredPageSize = Number(params.get(`${queryParam}.pageSize`));
    if (Number.isFinite(restoredPageSize) && restoredPageSize > 0)
      onPageSizeChange?.(restoredPageSize);
    queueMicrotask(() => setUrlStateRestored(true));
    // Initial restore only. Changes are mirrored by the next effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryParam]);
  useEffect(() => {
    if (!queryParam || !urlStateRestored || typeof window === "undefined") return;
    const [path, query = ""] = window.location.hash.split("?");
    const params = new URLSearchParams(query);
    const write = (key: string, value: string | readonly string[] | undefined) => {
      const fullKey = `${queryParam}.${key}`;
      params.delete(fullKey);
      if (typeof value === "string") params.set(fullKey, value);
      else value?.forEach((item) => params.append(fullKey, item));
    };
    write("sort", sort.column);
    write("direction", sort.column ? sort.direction : undefined);
    write("page", pageIndex > 0 ? String(pageIndex + 1) : undefined);
    write("pageSize", pageSize ? String(pageSize) : undefined);
    Object.entries(filterValues as Record<string, unknown>).forEach(([key, value]) => {
      write(key, activeParam(value) ? encodeParam(value) : undefined);
    });
    registeredFilters.forEach((filterRegistration, key) => {
      write(
        key,
        filterRegistration.activeLabels.length ? encodeParam(filterRegistration.value) : undefined,
      );
    });
    const next = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${window.location.search}${path}${next ? `?${next}` : ""}`,
    );
  }, [filterValues, pageIndex, pageSize, queryParam, registeredFilters, sort, urlStateRestored]);

  const gridTemplateColumns = useMemo(() => {
    if (!effectiveColumns.length) return undefined;
    const widths = effectiveColumns.map((column) => column.width ?? "1fr");
    if (!widths.some(growsToFill)) widths[0] = grown(widths[0]);
    return [...(selectionModel ? [SELECTION_COLUMN_WIDTH] : []), ...widths].join(" ");
  }, [effectiveColumns, selectionModel]);
  const renderItems = useMemo(
    () =>
      buildRenderItems(
        rows,
        groups,
        presentation,
        (group) => group.collapsed ?? collapsedGroups.has(group.id),
      ),
    [rows, groups, presentation, collapsedGroups],
  );
  const itemHeights = useMemo(
    () =>
      renderItems.map((item) =>
        item.kind === "row"
          ? (virtualRowHeight ?? 0)
          : item.kind === "description"
            ? GROUP_DESCRIPTION_HEIGHT
            : item.level === 0
              ? GROUP_HEADER_HEIGHT
              : SUBGROUP_HEADER_HEIGHT,
      ),
    [renderItems, virtualRowHeight],
  );
  const offsets = useMemo(
    () =>
      itemHeights.reduce<number[]>(
        (values, itemHeight) => [...values, values[values.length - 1] + itemHeight],
        [0],
      ),
    [itemHeights],
  );
  const totalHeight = offsets[offsets.length - 1] ?? 0;
  const rowCap = typeof height === "number" ? Math.max(4, Math.floor(height)) : undefined;
  const viewportHeight = virtualRowHeight
    ? height === "fill"
      ? undefined
      : Math.min(totalHeight, (rowCap ?? renderItems.length) * virtualRowHeight)
    : undefined;
  const visibleRange = useMemo(() => {
    if (!virtualRowHeight) return { start: 0, end: renderItems.length };
    const viewport = measuredViewportHeight || viewportHeight || totalHeight;
    let start = 0;
    while (start < offsets.length - 1 && offsets[start + 1] < scrollTop - BUFFER_PX) start++;
    let end = start;
    while (end < renderItems.length && offsets[end] < scrollTop + viewport + BUFFER_PX) end++;
    return { start, end };
  }, [
    measuredViewportHeight,
    offsets,
    renderItems.length,
    scrollTop,
    totalHeight,
    viewportHeight,
    virtualRowHeight,
  ]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => setMeasuredViewportHeight(body.clientHeight));
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (scrollLayoutHost && bodyRef.current)
      bodyRef.current.setAttribute("data-bit-scroll-layout-host", "");
  }, [scrollLayoutHost]);

  const setColumnHidden = useCallback(
    (key: string, hide: boolean) => {
      if (!stateKey) return;
      setHidden((current) => {
        const next = new Set(current ?? []);
        if (hide) {
          next.add(key);
        } else {
          next.delete(key);
        }
        void columnPreferences.save(TABLE_STATE_KEYS[stateKey], [...next]);
        return next;
      });
    },
    [columnPreferences, stateKey],
  );
  const resetColumns = useCallback(() => {
    if (!stateKey) return;
    setHidden(new Set());
    void (
      columnPreferences.reset?.(TABLE_STATE_KEYS[stateKey]) ??
      columnPreferences.save(TABLE_STATE_KEYS[stateKey], [])
    );
  }, [columnPreferences, stateKey]);
  // A boolean, so scrolling within the body doesn't re-render every context consumer.
  const isScrolled = scrollTop > 0;
  const context = useMemo<TableContextValue>(
    () => ({
      presentation,
      isScrolled,
      itemCount: filtered.length,
      selectedCount: selected.length,
      clearSelection: () => selectionModel?.clear(),
      canCustomizeColumns,
      columns: removable.map((column) => ({
        key: column.key,
        label: column.label!,
        hidden: hidden?.has(column.key) ?? true,
      })),
      setColumnHidden,
      resetColumns,
      filters: [...registeredFilters.values()],
      registerFilter,
      restoredFilterValues,
      optionCount: filter
        ? (key, value) =>
            data.filter((row) => filter(row, { ...effectiveFilterValues, [key]: value } as F))
              .length
        : undefined,
    }),
    [
      data,
      effectiveFilterValues,
      filter,
      canCustomizeColumns,
      filtered.length,
      hidden,
      presentation,
      removable,
      resetColumns,
      registeredFilters,
      registerFilter,
      restoredFilterValues,
      isScrolled,
      selected.length,
      selectionModel,
      setColumnHidden,
    ],
  );

  const renderCell = (column: TableColumn<T, ColumnName<T, S>>, row: T) => {
    const rendered = column.cell(row);
    if (isValidElement<TableCellV2Props>(rendered) && rendered.type === TableCellV2) {
      return cloneElement(rendered, {
        key: column.key,
        presentation: rendered.props.presentation ?? presentation,
      });
    }
    return (
      <TableCellV2 key={column.key} truncate={column.truncate} presentation={presentation}>
        {rendered}
      </TableCellV2>
    );
  };
  const rowClasses = cx(
    "tw-group/row tw-grid tw-grid-flow-col tw-auto-cols-fr",
    // Omitted when virtualized: a min-height would clamp a `virtualRowHeight` below it, breaking
    // the offsets rows are positioned at.
    presentation !== "list" && !virtualRowHeight && "tw-min-h-14",
    presentation !== "list" && virtualRowHeight && "tw-grid-rows-1 tw-overflow-clip",
    presentation === "list"
      ? "tw-w-full tw-min-w-0"
      : "tw-border-0 tw-border-b tw-border-solid tw-border-border-base hover:tw-bg-bg-brand-softer has-[:focus-visible]:tw-bg-bg-brand-softer has-[:focus-visible]:tw-ring-2 has-[:focus-visible]:tw-ring-inset has-[:focus-visible]:tw-ring-border-focus has-[[data-selection-input]:checked]:tw-bg-bg-brand-soft",
  );
  const renderRow = (row: T, index: number) => (
    <div
      role="row"
      key={getRowKey?.(row, index) ?? index}
      className={rowClasses}
      style={{
        gridTemplateColumns,
        height: presentation === "list" ? undefined : virtualRowHeight,
      }}
    >
      {selectionModel && (
        <label role="cell" className="tw-flex tw-cursor-pointer tw-items-center tw-px-4 tw-py-2">
          {selectionModel.isSelectable(row) && (
            <Checkbox
              aria-label={t("selectRow")}
              data-selection-input=""
              checked={selectionModel.isSelected(row)}
              disabled={selectionModel.full() && !selectionModel.isSelected(row)}
              onChange={() => selectionModel.toggle(row)}
            />
          )}
        </label>
      )}
      {effectiveColumns.map((column) => renderCell(column, row))}
    </div>
  );
  const renderItem = (item: RenderItem<T>, index: number, forceHeight: boolean) => {
    if (item.kind === "row")
      return presentation === "list" ? (
        <Item
          key={getRowKey?.(item.row, index) ?? index}
          className="tw-mx-3 [--bit-card-gap:0.375rem] bit-compact:[--bit-card-gap:0px]"
          style={
            virtualRowHeight
              ? { height: `calc(${virtualRowHeight}px - var(--bit-card-gap))` }
              : undefined
          }
        >
          {renderRow(item.row, index)}
        </Item>
      ) : (
        renderRow(item.row, index)
      );
    if (item.kind === "description")
      return (
        <div key={`${item.group.id}-description`} role="row" className="tw-mx-3">
          <div
            role="cell"
            aria-colspan={effectiveColumns.length + (selectionModel ? 1 : 0)}
            title={item.group.description}
            className={cx(
              "tw-px-1 tw-pb-2 tw-text-sm tw-text-fg-body-subtle",
              forceHeight && "tw-line-clamp-2",
            )}
            style={{ height: forceHeight ? GROUP_DESCRIPTION_HEIGHT : undefined }}
          >
            {item.group.description}
          </div>
        </div>
      );
    const headerClass =
      item.level === 0
        ? "tw-text-sm tw-text-fg-heading tw-font-medium"
        : "tw-text-xs tw-text-fg-body-subtle tw-font-medium";
    const content = (
      <>
        {item.group.label}
        {item.level === 0 && item.count > 0 && (
          <span className="tw-ms-auto tw-font-normal tw-text-fg-body-subtle">{item.count}</span>
        )}
      </>
    );
    const collapsed = item.group.collapsed ?? collapsedGroups.has(item.group.id);
    return (
      <div
        role="row"
        key={item.group.id}
        className={presentation === "list" ? "tw-mx-3" : undefined}
      >
        {item.group.collapsible ? (
          <button
            type="button"
            role="columnheader"
            aria-colspan={effectiveColumns.length + (selectionModel ? 1 : 0)}
            aria-expanded={!collapsed}
            className={cx(
              "tw-flex tw-w-full tw-items-center tw-cursor-pointer tw-rounded tw-border-0 tw-bg-transparent tw-text-start tw-px-1 hover:tw-bg-hover-default focus-visible:tw-outline-none focus-visible:tw-ring-2 focus-visible:tw-ring-inset focus-visible:tw-ring-border-focus",
              headerClass,
            )}
            style={{
              height: forceHeight
                ? item.level === 0
                  ? GROUP_HEADER_HEIGHT
                  : SUBGROUP_HEADER_HEIGHT
                : undefined,
            }}
            onClick={() => {
              if (item.group.collapsed === undefined) {
                setCollapsedGroups((current) => {
                  const next = new Set(current);
                  if (collapsed) next.delete(item.group.id);
                  else next.add(item.group.id);
                  return next;
                });
              }
              item.group.onCollapsedChange?.(!collapsed);
            }}
          >
            {content}
            <Icon
              className="tw-ms-2 tw-text-fg-body-subtle"
              name={collapsed ? "bwi-angle-down" : "bwi-angle-up"}
            />
          </button>
        ) : (
          <div
            role="columnheader"
            aria-colspan={effectiveColumns.length + (selectionModel ? 1 : 0)}
            className={cx("tw-flex tw-items-center tw-px-1", headerClass)}
          >
            {content}
          </div>
        )}
      </div>
    );
  };

  const isEmpty = columns.length > 0 && !loading && rows.length === 0;
  const fill = height === "fill";
  return (
    <TableV2Context.Provider value={context}>
      <bit-table-v2
        {...host}
        className={cx(className, fill && "tw-flex tw-flex-col tw-flex-1 tw-min-h-64")}
      >
        {columns.length > 0 ? children : null}
        <div
          className={cx(
            presentation === "table" &&
              "tw-bg-bg-primary tw-border tw-border-solid tw-border-border-base tw-rounded-xl tw-overflow-clip tw-shadow-[0px_1px_0.5px_0.05px_rgba(29,41,61,0.02)]",
            fill && "tw-flex tw-min-h-0 tw-flex-1 tw-flex-col",
          )}
        >
          {toolbar}
          <div
            role="table"
            className={cx("-tw-mb-px", fill && "tw-flex tw-min-h-0 tw-flex-1 tw-flex-col")}
          >
            {columns.length === 0 ? (
              children
            ) : (
              <>
                {/* Like `bit-header-row`, the row is its own scroller so its fill spans the view. */}
                <div
                  ref={headerRef}
                  role="row"
                  className={cx(
                    "tw-grid tw-shrink-0 tw-grid-flow-col tw-auto-cols-fr tw-bg-bg-secondary tw-border-0 tw-border-b tw-border-solid tw-border-border-base tw-text-fg-body",
                    "tw-overflow-x-auto tw-overscroll-x-none",
                    presentation === "list" && "tw-sr-only",
                  )}
                  // The body owns the single visible horizontal scrollbar.
                  style={{ gridTemplateColumns, scrollbarWidth: "none" }}
                  onScroll={(event) => {
                    if (
                      bodyRef.current &&
                      bodyRef.current.scrollLeft !== event.currentTarget.scrollLeft
                    ) {
                      bodyRef.current.scrollLeft = event.currentTarget.scrollLeft;
                    }
                  }}
                >
                  {selectionModel && (
                    <label
                      role="columnheader"
                      className="tw-mb-0 tw-flex tw-h-12 tw-cursor-pointer tw-items-center tw-px-4"
                    >
                      {selectionModel.multiSelect && (
                        <Checkbox
                          aria-label={t("selectAllRows")}
                          checked={selectionModel.allSelected()}
                          indeterminate={selectionModel.indeterminate()}
                          onChange={() => selectionModel.toggleAll()}
                        />
                      )}
                    </label>
                  )}
                  {effectiveColumns.map((column) => (
                    <div
                      key={column.key}
                      role="columnheader"
                      aria-sort={
                        sort.column === column.key
                          ? sort.direction === "asc"
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                      className="tw-flex tw-items-center tw-h-12 tw-px-4 tw-text-sm tw-font-medium tw-text-start"
                    >
                      {column.sortable && presentation !== "list" ? (
                        <button
                          type="button"
                          className={SORT_BUTTON_CLASSES}
                          aria-pressed={sort.column === column.key}
                          onClick={() =>
                            setSort(cycleSort(sort, column.key, column.defaultSort ?? "asc"))
                          }
                        >
                          {column.header}
                          <Icon
                            className="tw-ms-2"
                            name={
                              sort.column !== column.key
                                ? "bwi-up-down-btn"
                                : sort.direction === "asc"
                                  ? "bwi-arrow-up"
                                  : "bwi-arrow-down"
                            }
                          />
                        </button>
                      ) : (
                        column.header
                      )}
                    </div>
                  ))}
                </div>
                {loading ? (
                  <div className={cx("tw-overflow-auto", fill && "tw-flex-1 tw-min-h-0")}>
                    {Array.from({ length: loadingRows }, (_, row) => (
                      <div
                        role="row"
                        key={row}
                        className={rowClasses}
                        style={{ gridTemplateColumns }}
                      >
                        {selectionModel && (
                          <div role="cell" className="tw-flex tw-items-center tw-px-4" />
                        )}
                        {effectiveColumns.map((column) =>
                          // Like `bitCellLoading`, a custom skeleton renders inside a body cell.
                          isValidElement(column.loading) && column.loading.type === TableCellV2 ? (
                            cloneElement(column.loading, { key: column.key })
                          ) : (
                            <TableCellV2 key={column.key} presentation={presentation}>
                              {column.loading ?? <SkeletonText className="tw-w-1/2" />}
                            </TableCellV2>
                          ),
                        )}
                      </div>
                    ))}
                  </div>
                ) : isEmpty ? (
                  <div
                    className={cx(
                      "tw-overflow-auto",
                      presentation === "list" && "tw-mx-3",
                      fill && "tw-flex-1 tw-min-h-0",
                    )}
                  >
                    {empty ?? (
                      <StatusLockup
                        graphic={<Svg content={NoResults} />}
                        title={t(data.length ? "noMatchingItems" : "nothingToShow")}
                      />
                    )}
                  </div>
                ) : (
                  <div
                    ref={attachBody}
                    className={cx(
                      "tw-overflow-auto tw-overscroll-x-none",
                      fill && "tw-flex-1 tw-min-h-0",
                    )}
                    style={{ height: fill ? undefined : viewportHeight }}
                    onScroll={(event: UIEvent<HTMLDivElement>) => {
                      setScrollTop(event.currentTarget.scrollTop);
                      if (
                        headerRef.current &&
                        headerRef.current.scrollLeft !== event.currentTarget.scrollLeft
                      ) {
                        headerRef.current.scrollLeft = event.currentTarget.scrollLeft;
                      }
                    }}
                  >
                    {virtualRowHeight ? (
                      <div className="tw-relative tw-min-w-full" style={{ height: totalHeight }}>
                        {/*
                          Like CDK's content wrapper: one in-flow block, shrink-wrapped to the
                          widest row and offset to the first rendered item, so row borders and
                          fills span the full scrolled width.
                        */}
                        <div
                          className="tw-absolute tw-start-0 tw-top-0 tw-min-w-full"
                          style={{ transform: `translateY(${offsets[visibleRange.start]}px)` }}
                        >
                          {renderItems
                            .slice(visibleRange.start, visibleRange.end)
                            .map((item, offset) =>
                              renderItem(item, visibleRange.start + offset, true),
                            )}
                        </div>
                      </div>
                    ) : (
                      <div className="tw-w-fit tw-min-w-full">
                        {renderItems.map((item, index) => renderItem(item, index, false))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
          {paginator}
        </div>
      </bit-table-v2>
    </TableV2Context.Provider>
  );
}
