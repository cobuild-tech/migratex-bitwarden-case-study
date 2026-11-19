import { KeyboardEvent, MouseEvent, ReactNode, useEffect } from "react";

import { cx, SortDirection, tableCellClasses, TableDataSource } from "@bitwarden/react-components";

/** `tw-bg-primary-100` on every cell of the row whose drawer is open (Angular `[ngClass]`). */
export function openRowClass(applicationName: string, openApplication: string | undefined) {
  return applicationName === openApplication ? "tw-bg-primary-100" : undefined;
}

/** `appStopProp`: clicks inside the cell don't reach the row. */
export function stopProp(event: MouseEvent) {
  event.stopPropagation();
}

type ClickableCellProps = {
  /** `bitCell` on the Angular `<td>`; the application-name cell omits it. */
  bitCell?: boolean;
  className?: string;
  ariaLabel: string;
  testId?: string;
  onActivate: () => void;
  children?: ReactNode;
};

/**
 * A `<td role="button" tabindex="0">` with `(click)`, `(keydown.enter)` and `(keydown.space)`
 * bound to the same handler. Like Angular, no `preventDefault` on Space.
 */
export function ClickableCell({
  bitCell = true,
  className,
  ariaLabel,
  testId,
  onActivate,
  children,
}: ClickableCellProps) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      onActivate();
    }
  };
  return (
    <td
      {...(bitCell ? { bitcell: "" } : {})}
      className={cx(bitCell && tableCellClasses, "tw-cursor-pointer", className)}
      onClick={onActivate}
      onKeyDown={onKeyDown}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      data-testid={testId}
    >
      {children}
    </td>
  );
}

/**
 * `<th bitSortable default="desc">`: Angular's `SortableComponent.ngOnInit` activates the default
 * column on init when nothing is sorted yet. React's `SortableHeader` only applies it on click.
 */
export function useDefaultSort<T>(
  dataSource: TableDataSource<T>,
  column: keyof T & string,
  direction: SortDirection,
) {
  useEffect(() => {
    if (dataSource.sort.column !== column) {
      dataSource.setSort({ column, direction });
    }
  }, [dataSource, column, direction]);
}
