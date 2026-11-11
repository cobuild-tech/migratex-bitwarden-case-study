import { ReactNode } from "react";

import { cx } from "../../shared/cx";

export type TableCellV2Props = {
  start?: ReactNode;
  children?: ReactNode;
  secondary?: ReactNode;
  end?: ReactNode;
  truncate?: boolean;
  presentation?: "table" | "list";
};

/** V2 body cell with the Angular component's four content slots. */
export function TableCellV2({
  start,
  children,
  secondary,
  end,
  truncate = true,
  presentation = "table",
}: TableCellV2Props) {
  const contentClasses = truncate
    ? "tw-overflow-clip [overflow-clip-margin:4px] tw-text-ellipsis tw-whitespace-nowrap"
    : "tw-text-wrap tw-break-words";
  return (
    <div role="cell" className="tw-flex tw-gap-2 tw-items-center tw-min-w-0 tw-px-4 tw-py-2">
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
