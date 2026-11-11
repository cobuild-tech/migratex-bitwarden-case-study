import { Fragment } from "react";

import { useI18n } from "@bitwarden/react-core";

import { Badge, BadgeVariant } from "../badge/badge";
import { HostAttributes } from "../shared/host-elements";

export type BadgeListProps = HostAttributes & {
  variant?: BadgeVariant;
  items?: string[];
  truncate?: boolean;
  /** Maximum number of badges to display before showing a "+N more" badge. Minimum 1. */
  maxItems?: number;
};

/**
 * @deprecated Use the badge group instead (ported in a later unit).
 *
 * Displays a collection of badges in a horizontal, wrapping layout.
 */
export function BadgeList({
  variant = "primary",
  items = [],
  truncate = true,
  maxItems: maxItemsInput,
  ...rest
}: BadgeListProps) {
  const { t } = useI18n();
  const maxItems = maxItemsInput == null ? undefined : Math.max(1, maxItemsInput);
  const filteredItems =
    maxItems == null || items.length <= maxItems ? items : items.slice(0, maxItems - 1);
  const isFiltered = items.length > filteredItems.length;

  return (
    <bit-badge-list {...rest}>
      <div className="tw-inline-flex tw-flex-wrap tw-gap-2">
        {filteredItems.map((item, i) => (
          // Angular tracks by item; duplicate items there are an error. Track by index plus item
          // here so duplicates still render.
          <Fragment key={`${i}-${item}`}>
            <Badge variant={variant} truncate={truncate}>
              {item}
            </Badge>
            {(i < filteredItems.length - 1 || isFiltered) && <span className="tw-sr-only">, </span>}
          </Fragment>
        ))}
        {isFiltered && (
          <Badge variant={variant}>
            {t("plusNMore", (items.length - filteredItems.length).toString())}
          </Badge>
        )}
      </div>
    </bit-badge-list>
  );
}
