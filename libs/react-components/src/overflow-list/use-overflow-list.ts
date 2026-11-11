import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { pack, PackedItems, packMiddle } from "./pack";

function measureWidth(el: HTMLElement): number {
  return Math.ceil(el.getBoundingClientRect().width);
}

/** Temporarily unhide an element so its natural width can be read. */
function revealForMeasurement(el: HTMLElement): () => void {
  const prevHidden = el.hidden;
  const prevDisplay = el.style.display;
  el.hidden = false;
  el.style.display = "";
  return () => {
    el.hidden = prevHidden;
    el.style.display = prevDisplay;
  };
}

/**
 * Hide by both the `hidden` attribute and an inline `display: none`: consumers commonly apply
 * `display: flex` through classes, which win over the user-agent `[hidden]` rule.
 */
function applyHide(el: HTMLElement, hide: boolean): void {
  el.hidden = hide;
  el.style.display = hide ? "none" : "";
}

function indices(count: number): readonly number[] {
  return Array.from({ length: count }, (_, i) => i);
}

// The attributes Angular templates leave on the elements (`bitOverflowItem`, ...).
const ITEM_ATTR = "bitoverflowitem";
const TRIGGER_ATTR = "bitoverflowtrigger";

/** The list's items under its host, in DOM order, which is index order. */
function itemElements(host: HTMLElement | null, count: number): (HTMLElement | null)[] {
  const found = Array.from(host?.querySelectorAll<HTMLElement>(`[${ITEM_ATTR}]`) ?? []);
  return Array.from({ length: count }, (_, i) => found[i] ?? null);
}

function triggerElement(host: HTMLElement | null): HTMLElement | null {
  return host?.querySelector<HTMLElement>(`[${TRIGGER_ATTR}]`) ?? null;
}

export type OverflowListOptions = {
  /** One key per item, in DOM order. A different list remeasures every item. */
  itemKeys: readonly unknown[];
  /** Horizontal gap between items, in px. Should match the host's CSS gap; it's also set inline. */
  gap?: number;
  /** `"end"` keeps leading items (respecting `pinIndex`); `"middle"` keeps both ends. */
  strategy?: "end" | "middle";
  /** Pack against this width instead of the host's own (for content-sized hosts). */
  containerWidth?: number | null;
  /** The item to keep visible regardless of space (`[pinned]`). */
  pinIndex?: number | null;
  /** The trigger stays visible even when nothing overflows (`alwaysShow`). */
  alwaysShowTrigger?: boolean;
};

/**
 * The React counterpart of `[bitOverflowList]` with `[bitOverflowItem]` and `[bitOverflowTrigger]`:
 * keeps a row from wrapping by hiding, in place, the items that don't fit. Put `listRef` on the
 * row, spread `itemProps(i)` on each item and `triggerProps` on the "More" affordance, and render
 * the `overflow` items elsewhere (typically a menu or popover). Items and the trigger may sit
 * anywhere under the row.
 */
export function useOverflowList({
  itemKeys,
  gap = 0,
  strategy = "end",
  containerWidth: containerWidthOverride = null,
  pinIndex = null,
  alwaysShowTrigger = false,
}: OverflowListOptions) {
  const count = itemKeys.length;
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [measurement, setMeasurement] = useState<{
    keys: readonly unknown[];
    widths: readonly number[];
  } | null>(null);
  const [triggerWidth, setTriggerWidth] = useState(0);
  const [observedWidth, setObservedWidth] = useState(0);
  const [ready, setReady] = useState(false);
  const [measureRequest, setMeasureRequest] = useState(0);
  // Read by `remeasure`, which may run in a consumer's mount effect before the first pass lands.
  const readyRef = useRef(false);
  // The keys and request of the last measurement that landed. React may re-run the measuring
  // effect with unchanged dependencies (an effect replay); Angular measures only when the item set
  // changes or `remeasure()` asks, so a replay must not measure again.
  const lastMeasured = useRef<{ keys: readonly unknown[]; request: number } | null>(null);

  // `observedWidth(host)`: primed from `clientWidth` as the host attaches, then followed.
  const listRef = useCallback((el: HTMLElement | null) => {
    setHost(el);
    if (el) {
      setObservedWidth(el.clientWidth);
    }
  }, []);
  useEffect(() => {
    if (!host || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      setObservedWidth(entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [host]);

  const sameKeys =
    measurement != null &&
    measurement.keys.length === itemKeys.length &&
    measurement.keys.every((key, i) => key === itemKeys[i]);
  // A stale cache after the item set changed falls back to all-displayed.
  const widths = useMemo(() => (sameKeys ? measurement.widths : []), [sameKeys, measurement]);

  // Measure after render (fonts loaded), when the item set changes or `remeasure()` is called.
  const keysToMeasure = sameKeys ? measurement.keys : itemKeys;
  useEffect(() => {
    if (!host) {
      return;
    }
    if (
      lastMeasured.current?.keys === keysToMeasure &&
      lastMeasured.current.request === measureRequest
    ) {
      return;
    }
    let current = true;
    const fontsReady = document.fonts?.ready ?? Promise.resolve();
    void fontsReady.then(() => {
      if (!current) {
        return;
      }
      const els = itemElements(host, keysToMeasure.length).filter(
        (el): el is HTMLElement => el != null,
      );
      const trigger = triggerElement(host);
      const restoreItems = els.map(revealForMeasurement);
      const restoreTrigger = trigger ? revealForMeasurement(trigger) : null;
      lastMeasured.current = { keys: keysToMeasure, request: measureRequest };
      setMeasurement({ keys: keysToMeasure, widths: els.map(measureWidth) });
      if (trigger) {
        setTriggerWidth(measureWidth(trigger));
      }
      restoreItems.forEach((restore) => restore());
      restoreTrigger?.();
      readyRef.current = true;
      setReady(true);
    });
    return () => {
      current = false;
    };
  }, [host, keysToMeasure, measureRequest]);

  const containerWidth = containerWidthOverride ?? observedWidth;

  const packed = useMemo<PackedItems>(() => {
    if (count === 0 || widths.length !== count || containerWidth <= 0) {
      return { displayed: indices(count), overflow: [] };
    }
    const totalWidth = widths.reduce((sum, w, i) => sum + w + (i > 0 ? gap : 0), 0);
    if (!alwaysShowTrigger && totalWidth <= containerWidth) {
      return pack(widths, containerWidth, gap, pinIndex);
    }
    const triggerReserve = triggerWidth > 0 ? triggerWidth + gap : 0;
    const available = containerWidth - triggerReserve;
    if (strategy === "middle") {
      if (available <= 0) {
        return { displayed: [count - 1], overflow: indices(count - 1) };
      }
      return packMiddle(widths, available, gap);
    }
    if (available <= 0) {
      return pinIndex === null
        ? { displayed: [], overflow: indices(count) }
        : { displayed: [pinIndex], overflow: indices(count).filter((i) => i !== pinIndex) };
    }
    return pack(widths, available, gap, pinIndex);
  }, [count, widths, containerWidth, gap, alwaysShowTrigger, triggerWidth, strategy, pinIndex]);

  const measured = widths.length === count;
  const triggerHidden = ready && packed.overflow.length === 0 && !alwaysShowTrigger;
  const soleDisplayedIndex = packed.displayed.length === 1 ? packed.displayed[0] : -1;

  // Apply the pack decision to the DOM. The trigger is left alone until the first measurement.
  useLayoutEffect(() => {
    const overflowSet = new Set(packed.overflow);
    itemElements(host, count).forEach((el, i) => {
      if (el) {
        applyHide(el, overflowSet.has(i));
      }
    });
    const trigger = triggerElement(host);
    if (ready && trigger) {
      applyHide(trigger, triggerHidden);
    }
  });

  /** Elements the list currently hides: overflowed items, plus the trigger when hidden. */
  const hiddenElements = useCallback((): Set<HTMLElement> => {
    const hidden = new Set<HTMLElement>();
    const els = itemElements(host, count);
    for (const i of packed.overflow) {
      const el = els[i];
      if (el) {
        hidden.add(el);
      }
    }
    const trigger = triggerElement(host);
    if (trigger && triggerHidden) {
      hidden.add(trigger);
    }
    return hidden;
  }, [host, count, packed, triggerHidden]);

  /**
   * Re-cache item widths when something outside changes how the same items render. With
   * `reset`, packing falls back to all-displayed until the new measurement lands.
   *
   * Does nothing before the first measurement, which is already queued, as in Angular. Otherwise a
   * consumer's mount-time call would remeasure after the first pack, while the pinned item is
   * shrunk to fit, and cache its shrunk width.
   */
  const remeasure = useCallback((options?: { reset?: boolean }) => {
    if (!readyRef.current) {
      return;
    }
    if (options?.reset) {
      setMeasurement(null);
    }
    setMeasureRequest((n) => n + 1);
  }, []);

  return {
    attachList: listRef,
    /** The list's host element. */
    host,
    /** Marks an item, as `bitOverflowItem`. Items are indexed in DOM order. */
    itemProps: (_index: number) => ({ [ITEM_ATTR]: "" }),
    /** Marks the trigger, as `bitOverflowTrigger`. */
    triggerProps: { [TRIGGER_ATTR]: "" },
    /** The host's `bitOverflowList` attribute. */
    listProps: { bitoverflowlist: "" },
    /** The host's inline `gap`, as `[style.gap.px]`. */
    style: { gap: `${gap}px` },
    displayed: packed.displayed,
    overflow: packed.overflow,
    measured,
    ready,
    triggerHidden,
    hiddenElements,
    /** The element of item `index`, if rendered. */
    itemElement: (index: number) => itemElements(host, count)[index] ?? null,
    triggerElement: () => triggerElement(host),
    /** True when `index` is the only displayed item, so it may shrink and truncate. */
    shouldShrink: (index: number) => index === soleDisplayedIndex,
    remeasure,
  };
}
