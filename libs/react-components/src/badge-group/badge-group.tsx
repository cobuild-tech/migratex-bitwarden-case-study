import { Fragment, useEffect, useState } from "react";

import { useI18n } from "@bitwarden/react-core";

import type { BitwardenIcon } from "../shared/icon";

import { Badge, BadgeVariant } from "../badge/badge";
import { ChipAction } from "../chips/chip";
import { useOverflowList } from "../overflow-list/use-overflow-list";
import { PopoverPanel, PopoverTrigger } from "../popover/popover";
import { cx } from "../shared/cx";
import "../shared/host-elements";

/** A single badge rendered by {@link BadgeGroup}. */
export type BadgeGroupItem = {
  label: string;
  variant?: BadgeVariant;
  startIcon?: BitwardenIcon | null;
};

/**
 * `<bit-badge-group>`: badges in one row that doesn't wrap. Badges that don't fit are hidden and a
 * "+N" chip opens a popover listing them. The first badge is pinned, so one is always visible.
 */
export function BadgeGroup({ badges = [] }: { badges?: BadgeGroupItem[] }) {
  const { t } = useI18n();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const list = useOverflowList({
    itemKeys: badges.map((_, i) => i),
    gap: 8,
    pinIndex: badges.length > 0 ? 0 : null,
  });
  const { attachList } = list;
  const { remeasure } = list;

  const overflowBadges = list.overflow.map((i) => badges[i]).filter((badge) => badge != null);

  // Labels and variants change in place, so the same positions need measuring again.
  const contentKey = JSON.stringify(badges);
  useEffect(() => {
    remeasure({ reset: true });
  }, [contentKey, remeasure]);

  return (
    <bit-badge-group>
      <div
        ref={attachList}
        {...list.listProps}
        style={list.style}
        className={cx("tw-flex", !list.ready && "tw-invisible")}
      >
        {badges.map((badge, i) => (
          <Fragment key={i}>
            <Badge
              {...list.itemProps(i)}
              variant={badge.variant ?? "primary"}
              startIcon={badge.startIcon}
              className={
                list.shouldShrink(i)
                  ? "tw-flex-initial tw-min-w-0 tw-overflow-hidden"
                  : "tw-shrink-0"
              }
            >
              {badge.label}
            </Badge>
            {/* Separates the labels for screen readers, outside the badge so the tooltip skips it. */}
            <span className="tw-sr-only" hidden={list.overflow.includes(i)}>
              ,
            </span>
          </Fragment>
        ))}
        <PopoverTrigger
          host={null}
          open={popoverOpen}
          onOpenChange={setPopoverOpen}
          popover={
            <PopoverPanel padding="compact" accessibleName={t("showMore")}>
              <div className="tw-flex tw-flex-col tw-items-start tw-gap-2">
                {overflowBadges.map((badge, i) => (
                  <Fragment key={i}>
                    <Badge variant={badge.variant ?? "primary"} startIcon={badge.startIcon}>
                      {badge.label}
                    </Badge>
                    <span className="tw-sr-only">,</span>
                  </Fragment>
                ))}
              </div>
            </PopoverPanel>
          }
        >
          <ChipAction
            {...list.triggerProps}
            type="button"
            variant="subtle"
            label={"+" + list.overflow.length}
            aria-label={t("showMoreCount", list.overflow.length)}
          />
        </PopoverTrigger>
      </div>
      <bit-popover-panel />
    </bit-badge-group>
  );
}
