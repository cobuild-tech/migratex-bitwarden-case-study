import {
  HTMLAttributes,
  ReactNode,
  TdHTMLAttributes,
  ThHTMLAttributes,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { cx } from "../shared/cx";
import { HostAttributes } from "../shared/host-elements";
import { TableDataSource, SortDirection, SortFn } from "./table-data-source";

const rowClasses = [
  "tw-border-0 tw-border-b tw-border-border-base tw-border-solid",
  "has-[input[type=checkbox]:hover]:tw-bg-bg-brand-softer",
  "has-[input[type=checkbox]:focus-visible]:tw-bg-bg-brand-softer",
  "has-[input[type=checkbox]:checked]:tw-bg-bg-brand-soft",
  "last:tw-border-0 tw-transition-colors",
];

export type TableProps<T> = HostAttributes & {
  dataSource?: TableDataSource<T>;
  data?: readonly T[];
  header?: ReactNode;
  children: ReactNode | ((rows: readonly T[]) => ReactNode);
  layout?: "auto" | "fixed";
};

/** `<bit-table>` v1 with the same table semantics and class contract. */
export function Table<T>({
  dataSource,
  data = [],
  header,
  children,
  layout = "auto",
  className,
  ...rest
}: TableProps<T>) {
  const rows = useSyncExternalStore(
    dataSource?.subscribe ?? (() => () => undefined),
    dataSource?.getSnapshot ?? (() => data),
    dataSource?.getSnapshot ?? (() => data),
  );
  useEffect(() => () => dataSource?.disconnect(), [dataSource]);
  return (
    <bit-table {...rest} className={className}>
      <table
        className={cx(
          "tw-w-full tw-leading-normal tw-text-main tw-border-collapse tw-text-start",
          layout === "auto" ? "tw-table-auto" : "tw-table-fixed",
        )}
      >
        <thead className="tw-border-0 tw-border-b-2 tw-border-solid tw-border-border-base tw-font-medium tw-text-muted">
          {header}
        </thead>
        <tbody>{typeof children === "function" ? children(rows) : children}</tbody>
      </table>
    </bit-table>
  );
}

export function TableRow({
  alignContent = "middle",
  className,
  ...props
}: HTMLAttributes<HTMLTableRowElement> & {
  alignContent?: "top" | "middle" | "bottom" | "baseline";
}) {
  return (
    <tr
      {...props}
      {...{ bitrow: "" }}
      className={cx(className, rowClasses, `tw-align-${alignContent}`)}
    />
  );
}

/** The classes `[bitCell]` puts on its host. */
export const tableCellClasses = "tw-p-3 has-[[biticonbutton]]:tw-py-1";

export function TableCell({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td {...props} {...{ bitcell: "" }} className={cx(className, tableCellClasses)} />;
}

/** A header cell with `[bitCell]` styling: the React counterpart of `<th bitCell>`. */
export function TableHeaderCell({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th {...props} {...{ bitcell: "" }} className={cx(className, tableCellClasses)} />;
}

const sortableClasses = [
  "tw-min-w-max tw-font-medium tw-border tw-border-solid tw-rounded tw-transition",
  "hover:tw-no-underline focus:tw-outline-none tw-bg-transparent !tw-text-muted",
  "tw-border-transparent hover:tw-bg-transparent-hover hover:tw-border-primary-700",
  "focus-visible:before:tw-ring-primary-700 disabled:tw-opacity-60",
  "tw-relative before:tw-content-[''] before:tw-block before:tw-absolute before:-tw-inset-[3px]",
  "before:tw-rounded-md before:tw-transition before:tw-ring before:tw-ring-transparent focus-visible:tw-z-10",
];

export function SortableHeader<T>({
  dataSource,
  column,
  defaultDirection = "asc",
  sortFn,
  children,
  className,
  ...rest
}: ThHTMLAttributes<HTMLTableCellElement> & {
  dataSource: TableDataSource<T>;
  column: keyof T & string;
  defaultDirection?: SortDirection;
  sortFn?: SortFn<T>;
}) {
  useSyncExternalStore(dataSource.subscribe, dataSource.getSnapshot, dataSource.getSnapshot);
  const sort = dataSource.sort;
  const active = sort.column === column;
  const direction = active ? sort.direction : undefined;
  return (
    <th
      {...rest}
      className={className}
      aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : undefined}
    >
      <button
        type="button"
        className={cx(sortableClasses)}
        aria-pressed={active}
        onClick={() => {
          dataSource.setSort({
            column,
            direction: active ? (direction === "asc" ? "desc" : "asc") : defaultDirection,
            fn: sortFn,
          });
        }}
      >
        {children}
        <i
          className={cx(
            "bwi tw-ms-2",
            !active ? "bwi-up-down-btn" : direction === "asc" ? "bwi-up-solid" : "bwi-down-solid",
          )}
        />
      </button>
    </th>
  );
}

export type VirtualTableProps<T> = Omit<TableProps<T>, "children"> & {
  rowSize: number;
  /** Height of the table's own scroll box. Ignored with `scrollLayout`. */
  height?: number | string;
  /**
   * Window rows against the page's scroll container instead of an own scroll box, like
   * `bit-table-scroll` inside `bitScrollLayout`: the table takes its full height, the header
   * scrolls with the page, and rows outside the scroller's viewport are not rendered.
   */
  scrollLayout?: boolean;
  overscan?: number;
  getKey?: (row: T, index: number) => string | number;
  /** Classes for each body row, like `[class]` on a `tr *cdkVirtualFor`. */
  rowClassName?: string;
  children: (row: T, index: number) => ReactNode;
};

/** Fixed-row virtual table v1; it keeps the header in normal flow and windows body rows. */
export function VirtualTable<T>({
  rowSize,
  height,
  scrollLayout = false,
  overscan = 4,
  getKey,
  rowClassName,
  children,
  dataSource,
  data = [],
  header,
  layout = "auto",
  className,
  style,
  ...rest
}: VirtualTableProps<T>) {
  const rows = useSyncExternalStore(
    dataSource?.subscribe ?? (() => () => undefined),
    dataSource?.getSnapshot ?? (() => data),
    dataSource?.getSnapshot ?? (() => data),
  );
  const [scrollTop, setScrollTop] = useState(0);
  const [layoutViewport, setLayoutViewport] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useEffect(() => {
    const body = bodyRef.current;
    if (!scrollLayout || body == null) return;
    // The layout's scroll host (`bitScrollLayoutHost` marks it `cdk-virtual-scrollable`).
    const scroller =
      body.closest<HTMLElement>(".cdk-virtual-scrollable") ??
      (document.scrollingElement as HTMLElement | null) ??
      document.documentElement;
    const isDocument = scroller === document.scrollingElement;
    const measure = () => {
      const top = isDocument ? 0 : scroller.getBoundingClientRect().top;
      setScrollTop(Math.max(0, top - body.getBoundingClientRect().top));
      setLayoutViewport(isDocument ? window.innerHeight : scroller.clientHeight);
      setHeaderHeight(body.parentElement?.querySelector("thead")?.offsetHeight ?? 0);
    };
    measure();
    const target: HTMLElement | Window = isDocument ? window : scroller;
    target.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      target.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [scrollLayout, rows.length]);
  const viewportHeight = scrollLayout
    ? layoutViewport
    : typeof height === "number"
      ? height
      : rows.length * rowSize;
  const range = useMemo(() => {
    const visible = Math.ceil(viewportHeight / rowSize);
    const start = Math.max(0, Math.floor(scrollTop / rowSize) - overscan);
    return { start, end: Math.min(rows.length, start + visible + overscan * 2) };
  }, [overscan, rowSize, rows.length, scrollTop, viewportHeight]);
  return (
    <bit-table-scroll
      {...rest}
      className={cx("tw-block", className)}
      style={scrollLayout ? style : { ...style, height }}
    >
      <div
        className={scrollLayout ? undefined : "tw-h-full tw-overflow-auto"}
        // Like the CDK viewport, reserve `rowSize` per row plus the header, whatever the rows'
        // rendered heights.
        style={scrollLayout ? { minHeight: rows.length * rowSize + headerHeight } : undefined}
        onScroll={scrollLayout ? undefined : (event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <table
          className={cx(
            "tw-w-full tw-leading-normal tw-text-main tw-border-collapse tw-text-start",
            layout === "auto" ? "tw-table-auto" : "tw-table-fixed",
          )}
        >
          <thead
            className={cx(
              !scrollLayout && "tw-sticky tw-top-0 tw-z-10",
              "tw-border-0 tw-border-b-2 tw-border-solid tw-border-border-base tw-font-medium tw-text-muted",
            )}
          >
            {header}
          </thead>
          <tbody ref={bodyRef}>
            {range.start > 0 && (
              <tr aria-hidden="true">
                <td style={{ height: range.start * rowSize, padding: 0, border: 0 }} />
              </tr>
            )}
            {rows.slice(range.start, range.end).map((row, offset) => {
              const index = range.start + offset;
              return (
                // Like `cdkVirtualFor`, rows take their content height; `rowSize` only drives the
                // window and spacer math.
                <TableRow key={getKey?.(row, index) ?? index} className={rowClassName}>
                  {children(row, index)}
                </TableRow>
              );
            })}
            {range.end < rows.length && (
              <tr aria-hidden="true">
                <td
                  style={{
                    height: (rows.length - range.end) * rowSize,
                    padding: 0,
                    border: 0,
                  }}
                />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </bit-table-scroll>
  );
}
