import { useI18n } from "@bitwarden/react-core";

import { IconButton } from "../../icon-button/icon-button";
import { cx } from "../../shared/cx";

const DEFAULT_PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

export type TablePaginatorProps = {
  pageIndex: number;
  onPageIndexChange: (page: number) => void;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  length: number;
  pageSizeOptions?: readonly number[];
  className?: string;
};

export function TablePaginator({
  pageIndex,
  onPageIndexChange,
  pageSize,
  onPageSizeChange,
  length,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  className,
}: TablePaginatorProps) {
  const { t } = useI18n();
  const pageCount = Math.max(1, Math.ceil(length / pageSize));
  const currentPage = Math.min(pageIndex, pageCount - 1);
  const goTo = (page: number) => onPageIndexChange(Math.max(0, Math.min(page, pageCount - 1)));
  return (
    <bit-table-paginator className={cx("tw-block", className)}>
      <div className="tw-flex tw-items-center tw-justify-between tw-gap-4 tw-ps-5 tw-pe-3 tw-py-4">
        <label className="tw-w-44 tw-shrink-0">
          <span className="tw-sr-only">{t("rowsPerPage")}</span>
          <select
            aria-label={t("rowsPerPage")}
            className="tw-w-full tw-rounded-lg tw-border tw-border-solid tw-border-border-base tw-bg-bg-primary tw-p-2"
            value={pageSize}
            onChange={(event) => {
              const first = currentPage * pageSize;
              const next = Number(event.target.value);
              onPageSizeChange(next);
              onPageIndexChange(Math.floor(first / next));
            }}
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {t("rowsPerPageOption", size)}
              </option>
            ))}
          </select>
        </label>
        <div className="tw-flex tw-items-center tw-gap-2">
          <IconButton
            icon="bwi-angle-left"
            size="small"
            disabled={currentPage <= 0}
            label={t("previousPage")}
            onClick={() => goTo(currentPage - 1)}
          />
          <input
            type="number"
            min={1}
            max={pageCount}
            value={currentPage + 1}
            aria-label={t("goToPage")}
            className="tw-text-center [field-sizing:content] [appearance:textfield]"
            onChange={(event) =>
              Number.isFinite(event.currentTarget.valueAsNumber) &&
              goTo(event.currentTarget.valueAsNumber - 1)
            }
          />
          <span className="tw-text-sm tw-text-fg-heading tw-whitespace-nowrap">
            {t("ofPageCount", pageCount)}
          </span>
          <IconButton
            icon="bwi-angle-right"
            size="small"
            disabled={currentPage >= pageCount - 1}
            label={t("nextPage")}
            onClick={() => goTo(currentPage + 1)}
          />
        </div>
      </div>
    </bit-table-paginator>
  );
}
