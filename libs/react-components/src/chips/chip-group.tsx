import { useEffect, useLayoutEffect, useState } from "react";

import { useI18n } from "@bitwarden/react-core";

import type { BitwardenIcon } from "../shared/icon";

import { useOverflowList } from "../overflow-list/use-overflow-list";
import { PopoverPanel, PopoverTrigger } from "../popover/popover";
import { cx } from "../shared/cx";
import "../shared/host-elements";
import { Tooltip } from "../tooltip/tooltip";

import { ChipSize, ChipVariant } from "./base-chip";
import { Chip, ChipAction } from "./chip";

/** A single chip rendered by {@link ChipGroup}. */
export type ChipGroupItem = {
  /** Stable identifier, carried through `onChipSelect` and `onChipDismiss`. */
  id: string;
  /** Text shown inside the chip. */
  label: string;
  /** In a dismissible group, names the dismiss button and fills the tooltip. Defaults to `label`. */
  accessibleName?: string;
  /** Ignored when dismissible. */
  variant?: ChipVariant;
  startIcon?: BitwardenIcon;
};

export type ChipGroupProps = {
  chips?: ChipGroupItem[];
  /** Applied to every chip, including the "+N" chip. */
  size?: ChipSize;
  /** Accessible name for the group as a whole, e.g. "Shared folders". */
  accessibleName?: string;
  /** Renders every chip with a dismiss button, reporting through `onChipDismiss`. */
  dismissible?: boolean;
  /** A chip was activated, in the row or in the overflow popover. */
  onChipSelect?: (chip: ChipGroupItem) => void;
  /** A chip's dismiss button was activated, in the row or in the popover. */
  onChipDismiss?: (chip: ChipGroupItem) => void;
};

const dismissButtonOf = (el: Element | null | undefined) =>
  el?.querySelector<HTMLElement>("button[bit-chip-dismiss-button]") ?? undefined;

/**
 * `<bit-chip-group>`: chips in one row that doesn't wrap. Chips that don't fit are hidden and a
 * "+N" chip opens a popover listing them. The first chip is pinned, so one is always visible.
 * The group holds no selection; it reports activations and dismissals.
 */
export function ChipGroup({
  chips = [],
  size = "large",
  accessibleName,
  dismissible = false,
  onChipSelect,
  onChipDismiss,
}: ChipGroupProps) {
  const { t } = useI18n();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const list = useOverflowList({
    // `track $index`: items are positions, not chips, so label changes remeasure below.
    itemKeys: chips.map((_, i) => i),
    gap: 8,
    pinIndex: chips.length > 0 ? 0 : null,
  });
  const [popoverEl, setPopoverEl] = useState<HTMLDivElement | null>(null);
  const { attachList } = list;
  const { remeasure, measured } = list;

  const overflowChips = list.overflow.map((i) => chips[i]).filter((chip) => chip != null);

  // Held through the measurement reset after a removal, which briefly empties the overflow.
  const [popoverChips, setPopoverChips] = useState(overflowChips);
  const overflowKey = overflowChips.map((c) => c.id).join("\u0000");
  const chipIds = chips.map((c) => c.id).join("\u0000");
  const [prev, setPrev] = useState({ overflowKey, chipIds, measured });
  if (prev.overflowKey !== overflowKey || prev.chipIds !== chipIds || prev.measured !== measured) {
    setPrev({ overflowKey, chipIds, measured });
    if (measured) {
      setPopoverChips(overflowChips);
    } else {
      const ids = new Set(chips.map((chip) => chip.id));
      setPopoverChips(popoverChips.filter((chip) => ids.has(chip.id)));
    }
  }

  // Labels and variants change in place, so the same positions need measuring again.
  const contentKey = JSON.stringify([chips, size]);
  useEffect(() => {
    remeasure({ reset: true });
  }, [contentKey, remeasure]);

  /** Where focus goes when the control holding it is about to be hidden. */
  const focusFallback = (): HTMLElement | undefined => {
    const hidden = list.hiddenElements();
    const trigger = list.triggerElement();
    if (trigger && !hidden.has(trigger)) {
      return trigger;
    }
    for (let i = list.displayed.length - 1; i >= 0; i--) {
      const el = list.itemElement(list.displayed[i]);
      if (el != null && !hidden.has(el)) {
        return dismissible ? dismissButtonOf(el) : el;
      }
    }
    return undefined;
  };

  // Dismissing can free enough room that nothing overflows: close the popover, refocus the row.
  const nothingOverflows = popoverOpen && measured && list.overflow.length === 0;
  const [refocusRow, setRefocusRow] = useState(0);
  if (nothingOverflows) {
    setPopoverOpen(false);
    setRefocusRow((n) => n + 1);
  }
  useEffect(() => {
    if (refocusRow === 0) {
      return;
    }
    const frame = requestAnimationFrame(() => focusFallback()?.focus());
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refocusRow]);

  // Packing can hide the focused control; hand focus to one that survives the pass.
  useLayoutEffect(() => {
    const hidden = list.hiddenElements();
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || ![...hidden].some((el) => el.contains(active))) {
      return;
    }
    const frame = requestAnimationFrame(() => focusFallback()?.focus());
    return () => cancelAnimationFrame(frame);
  });

  const closePopover = () => setPopoverOpen(false);

  const selectOverflowChip = (chip: ChipGroupItem) => {
    // The popover is modal: leaving it open over a list about to be filtered strands focus.
    closePopover();
    onChipSelect?.(chip);
  };

  const dismissOverflowChip = (chip: ChipGroupItem) => {
    const index = popoverChips.indexOf(chip);
    if (popoverChips.length <= 1) {
      closePopover();
    } else {
      requestAnimationFrame(() => {
        const buttons: ArrayLike<HTMLElement> =
          popoverEl?.querySelectorAll<HTMLElement>("button[bit-chip-dismiss-button]") ?? [];
        buttons[Math.min(index, buttons.length - 1)]?.focus();
      });
    }
    onChipDismiss?.(chip);
  };

  const shrinkClass = (i: number) =>
    list.shouldShrink(i) ? "tw-flex-initial tw-min-w-0 tw-overflow-hidden" : "tw-shrink-0";

  return (
    <bit-chip-group>
      <div
        ref={attachList}
        {...list.listProps}
        style={list.style}
        className={cx("tw-flex", !list.ready && "tw-invisible")}
        role="group"
        aria-label={accessibleName}
      >
        {chips.map((chip, i) =>
          dismissible ? (
            <Tooltip key={i} content={chip.accessibleName ?? chip.label}>
              <Chip
                {...list.itemProps(i)}
                size={size}
                startIcon={chip.startIcon}
                label={chip.label}
                accessibleName={chip.accessibleName}
                className={shrinkClass(i)}
                onDismiss={() => onChipDismiss?.(chip)}
              />
            </Tooltip>
          ) : (
            <Tooltip key={i} content={chip.label}>
              <ChipAction
                {...list.itemProps(i)}
                type="button"
                variant={chip.variant ?? "primary"}
                size={size}
                startIcon={chip.startIcon}
                label={chip.label}
                className={shrinkClass(i)}
                onClick={() => onChipSelect?.(chip)}
              />
            </Tooltip>
          ),
        )}
        <PopoverTrigger
          host={null}
          open={popoverOpen}
          onOpenChange={setPopoverOpen}
          popover={
            <PopoverPanel padding="compact" accessibleName={t("showMore")}>
              <div ref={setPopoverEl} className="tw-flex tw-flex-col tw-items-start tw-gap-2">
                {popoverChips.map((chip) =>
                  dismissible ? (
                    <Tooltip key={chip.id} content={chip.accessibleName ?? chip.label}>
                      <Chip
                        size={size}
                        startIcon={chip.startIcon}
                        label={chip.label}
                        accessibleName={chip.accessibleName}
                        onDismiss={() => dismissOverflowChip(chip)}
                      />
                    </Tooltip>
                  ) : (
                    <Tooltip key={chip.id} content={chip.label}>
                      <ChipAction
                        type="button"
                        variant={chip.variant ?? "primary"}
                        size={size}
                        startIcon={chip.startIcon}
                        label={chip.label}
                        onClick={() => selectOverflowChip(chip)}
                      />
                    </Tooltip>
                  ),
                )}
              </div>
            </PopoverPanel>
          }
        >
          <ChipAction
            {...list.triggerProps}
            type="button"
            variant="subtle"
            size={size}
            label={"+" + list.overflow.length}
            aria-label={t("showMoreCount", list.overflow.length)}
          />
        </PopoverTrigger>
      </div>
      <bit-popover-panel />
    </bit-chip-group>
  );
}
