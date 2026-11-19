import { MouseEvent, ReactNode } from "react";

import { cx } from "../../shared/cx";

export type TableCellV2Props = {
  start?: ReactNode;
  children?: ReactNode;
  secondary?: ReactNode;
  end?: ReactNode;
  truncate?: boolean;
  presentation?: "table" | "list";
  /** Extra classes for the cell element, as on `<bit-cell [class]>`. */
  className?: string;
  /** `(click)` bound on the `<bit-cell>` host. */
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
};

/** V2 body cell with the Angular component's four content slots. */
export function TableCellV2({
  start,
  children,
  secondary,
  end,
  truncate = true,
  presentation = "table",
  className,
  onClick,
}: TableCellV2Props) {
  const contentClasses = truncate
    ? "tw-overflow-clip [overflow-clip-margin:4px] tw-text-ellipsis tw-whitespace-nowrap"
    : "tw-text-wrap tw-break-words";
  return (
    <div
      role="cell"
      className={cx("tw-flex tw-gap-2 tw-items-center tw-min-w-0 tw-px-4 tw-py-2", className)}
      onClick={onClick}
    >
      {start}
      <div className="tw-flex tw-flex-col tw-min-w-0 tw-flex-grow">
        <div className={contentClasses}>{children}</div>
        <div className={cx("tw-text-xs tw-text-fg-body-subtle empty:tw-hidden", contentClasses)}>
          {secondary}
        </div>
      </div>
      <div
        className={cx(
          "tw-flex tw-items-center empty:tw-hidden",
          presentation !== "list" && "tw-gap-2",
        )}
        data-bit-item-end-slot={presentation === "list" ? "" : undefined}
      >
        {end}
      </div>
    </div>
  );
}
