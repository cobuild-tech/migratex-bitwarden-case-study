import {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  createContext,
  createElement,
  ReactNode,
  RefObject,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";
import { Typography } from "../typography/typography";

export type ItemSize = "base" | "lg";

/** Padding per `size`, keyed by edge. Shared by `Item` and `ItemContent`. */
export const ITEM_PADDING: Record<ItemSize, Record<"leading" | "trailing" | "vertical", string>> = {
  base: { leading: "tw-ps-3", trailing: "tw-pe-3", vertical: "tw-py-2" },
  lg: { leading: "tw-ps-4", trailing: "tw-pe-4", vertical: "tw-py-3" },
};

/** Icon buttons and compact mode tighten the trailing edge regardless of `size`. */
export const ITEM_END_SLOT_TRAILING_OVERRIDES =
  "[&:has(>button[bitIconButton]:last-child,>*:last-child_button[bitIconButton])]:tw-pe-2 bit-compact:!tw-pe-2";

const ItemContext = createContext<{ size: ItemSize; endSlotHasChildren: boolean } | null>(null);

/**
 * Whether the referenced end slot has element children, re-checked after every render. Angular
 * checks in `ngAfterContentChecked`, so slot content that renders nothing counts as empty.
 */
function useHasElementChildren(ref: RefObject<HTMLElement | null>) {
  const [hasChildren, setHasChildren] = useState(false);
  // No dependency list on purpose: slot content can change on any render. The equality check stops
  // the update loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const next = (ref.current?.childElementCount ?? 0) > 0;
    if (next !== hasChildren) {
      setHasChildren(next);
    }
  });
  return hasChildren;
}

export type ItemProps = HostAttributes & {
  size?: ItemSize;
  /** The `[slot=end]` content: actions on the trailing edge. */
  end?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export function Item({ size = "base", end, className, children, ...rest }: ItemProps) {
  const endSlot = useRef<HTMLDivElement>(null);
  const endSlotHasChildren = useHasElementChildren(endSlot);
  // There is `:focus-within` and `:focus-visible`, but no `:focus-visible-within`.
  const [focusVisibleWithin, setFocusVisibleWithin] = useState(false);

  return (
    <bit-item
      {...rest}
      className={cx(
        className,
        "tw-flex tw-rounded-lg tw-gap-3 tw-justify-between tw-overflow-hidden tw-bg-bg-primary [&:has([data-item-main-content]_button:hover,[data-item-main-content]_a:hover)]:tw-cursor-pointer [&:has([data-item-main-content]_button:enabled:hover,[data-item-main-content]_a:hover,[data-item-main-content]_button:enabled:focus-visible,[data-item-main-content]_a:focus-visible)]:tw-bg-bg-brand-softer tw-text-fg-heading tw-border-solid tw-border-border-base tw-min-h-9",
        "tw-border bit-compact:tw-rounded-none bit-compact:last-of-type:tw-rounded-b-lg bit-compact:first-of-type:tw-rounded-t-lg tw-mb-1.5 bit-compact:tw-mb-0 bit-compact:[&+&]:tw-border-t-0",
        focusVisibleWithin &&
          "tw-z-10 tw-outline-none tw-ring-1 tw-border-border-focus tw-ring-border-focus bit-compact:tw-ring-inset bit-compact:tw-ring-2",
      )}
      onFocus={(e) =>
        setFocusVisibleWithin((e.target as HTMLElement).matches("[data-fvw-target]:focus-visible"))
      }
      onBlur={() => setFocusVisibleWithin(false)}
    >
      <ItemContext.Provider value={{ size, endSlotHasChildren }}>
        <ItemAction className="tw-flex tw-flex-1 tw-overflow-hidden" data-item-main-content="">
          {children}
        </ItemAction>
        <div
          ref={endSlot}
          data-bit-item-end-slot=""
          className={cx(
            "tw-flex tw-items-center",
            `${ITEM_PADDING[size].trailing} ${ITEM_END_SLOT_TRAILING_OVERRIDES}`,
          )}
          hidden={!endSlotHasChildren}
        >
          {end}
        </div>
      </ItemContext.Provider>
    </bit-item>
  );
}

export function ItemAction({
  className,
  children,
  ...rest
}: HostAttributes & {
  children?: ReactNode;
  "data-item-main-content"?: string;
}) {
  return (
    <bit-item-action {...rest} className={cx(className, "[&>button]:tw-relative")}>
      {children}
    </bit-item-action>
  );
}

export function ItemGroup({
  className,
  children,
  ...rest
}: HostAttributes & { children?: ReactNode }) {
  return (
    <bit-item-group {...rest} className={cx(className, "tw-block")}>
      {children}
    </bit-item-group>
  );
}

type ItemContentOwnProps = {
  /** `"button"` and `"a"` render `<button bit-item-content>` / `<a bit-item-content>`. */
  as?: "bit-item-content" | "button" | "a";
  /** Truncate text (default) or wrap it. */
  truncate?: boolean;
  /** The `[slot=start]` content, e.g. an icon tile or avatar. */
  start?: ReactNode;
  /** The `[slot=secondary]` content: the helper line under the main text. */
  secondary?: ReactNode;
  /** The `[slot=default-trailing]` content, right after the main text. */
  defaultTrailing?: ReactNode;
  /** The `[slot=end]` content. */
  end?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export type ItemContentProps = ItemContentOwnProps &
  Omit<ButtonHTMLAttributes<HTMLElement> & AnchorHTMLAttributes<HTMLElement>, "children">;

/** The main content of an item. Usually rendered as a button or link. */
export function ItemContent({
  as = "bit-item-content",
  truncate = true,
  start,
  secondary,
  defaultTrailing,
  end,
  className,
  children,
  ...rest
}: ItemContentProps) {
  const item = useContext(ItemContext);
  const endSlot = useRef<HTMLDivElement>(null);
  const endSlotHasChildren = useHasElementChildren(endSlot);
  const padding = ITEM_PADDING[item?.size ?? "base"];
  const wrapClass = truncate ? "tw-truncate" : "tw-text-wrap tw-overflow-auto tw-break-words";

  return createElement(
    as,
    {
      ...rest,
      ...(as !== "bit-item-content" ? { "bit-item-content": "" } : {}),
      "data-fvw-target": "",
      className: cx(
        className,
        // Leading and vertical padding follow the parent item's `size`. Compact mode wins with
        // `!important`. When disabled, only `i` is dimmed, so icon tiles keep their colors.
        "tw-outline-none tw-text-main hover:tw-text-main tw-no-underline hover:tw-no-underline tw-text-base bit-compact:!tw-ps-2 bit-compact:!tw-py-1.5 tw-bg-transparent tw-w-full tw-border-none tw-flex tw-gap-4 tw-items-center tw-justify-between disabled:tw-cursor-not-allowed [&[disabled]_[bittypography]]:!tw-text-fg-inactive [&[disabled]_i]:!tw-text-fg-inactive",
        `${padding.leading} ${padding.vertical}`,
      ),
    },
    <div className="tw-flex tw-gap-3 tw-items-center tw-w-full tw-min-w-0">
      {start}
      <div
        className={cx(
          "tw-flex tw-flex-col tw-items-start tw-text-start tw-w-full tw-truncate [&_p]:tw-mb-0",
          // Main content owns the trailing padding only when both end slots are empty.
          !(endSlotHasChildren || item?.endSlotHasChildren) &&
            `${padding.trailing} bit-compact:!tw-pe-2`,
        )}
      >
        <Typography
          variant="body2"
          className="tw-text-main tw-truncate tw-inline-flex tw-items-center tw-gap-1.5 tw-w-full"
        >
          <div className={wrapClass}>{children}</div>
          <div className="tw-flex-grow">{defaultTrailing}</div>
        </Typography>
        <Typography variant="helper" className={cx("tw-text-muted tw-w-full", wrapClass)}>
          {secondary}
        </Typography>
      </div>
    </div>,
    <div
      ref={endSlot}
      className={cx(
        "tw-flex tw-items-center",
        // The item's end slot, when populated, is right-most and owns the trailing padding.
        !item?.endSlotHasChildren && `${padding.trailing} ${ITEM_END_SLOT_TRAILING_OVERRIDES}`,
      )}
      data-bit-item-end-slot=""
      hidden={!endSlotHasChildren}
    >
      {end}
    </div>,
  );
}
