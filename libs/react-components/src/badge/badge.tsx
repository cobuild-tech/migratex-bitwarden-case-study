import {
  createElement,
  FocusEvent,
  HTMLAttributes,
  MouseEvent,
  ReactNode,
  Ref,
  useState,
} from "react";

import type { BitwardenIcon } from "../shared/icon";

import { Icon } from "../icon/icon";
import "../shared/host-elements";
import { cx } from "../shared/cx";
import { useMergeRefs } from "../shared/merge-refs";
import { TooltipPositionIdentifier, useTooltip } from "../tooltip/tooltip";

/** @deprecated Use 'primary' instead. */
export type LegacyInfoVariant = "info";
/** @deprecated Use 'subtle' instead. */
export type LegacySecondaryVariant = "secondary";

export type BadgeVariant =
  | "primary"
  | "subtle"
  | "success"
  | "danger"
  | "warning"
  | "accent-primary"
  | LegacyInfoVariant
  | LegacySecondaryVariant;

export type BadgeSize = "small" | "large";

const variantStyles: Record<BadgeVariant, string[]> = {
  primary: ["tw-bg-bg-brand-softer", "tw-border-border-brand-soft", "tw-text-fg-brand-strong"],
  info: ["tw-bg-bg-brand-softer", "tw-border-border-brand-soft", "tw-text-fg-brand-strong"],
  subtle: ["tw-bg-bg-secondary", "tw-border-border-base", "tw-text-fg-body"],
  secondary: ["tw-bg-bg-secondary", "tw-border-border-base", "tw-text-fg-body"],
  success: ["tw-bg-bg-success-soft", "tw-border-border-success-soft", "tw-text-fg-success-strong"],
  warning: ["tw-bg-bg-warning-soft", "tw-border-border-warning-soft", "tw-text-fg-warning-strong"],
  danger: ["tw-bg-bg-danger-soft", "tw-border-border-danger-soft", "tw-text-fg-danger-strong"],
  "accent-primary": [
    "tw-bg-bg-accent-primary-soft",
    "tw-border-border-accent-primary-soft",
    "tw-text-fg-accent-primary-strong",
  ],
};

const sizeStyles: Record<BadgeSize, { label: string[]; icon: string[] }> = {
  small: {
    label: ["tw-text-xs/4", "tw-px-1", "tw-py-0.5"],
    icon: ["tw-text-sm/3"],
  },
  large: {
    label: ["tw-text-sm/5", "tw-px-1.5", "tw-py-1"],
    icon: ["tw-text-base/5"],
  },
};

const commonStyles = [
  "tw-inline-flex",
  "tw-items-center",
  "tw-rounded-full",
  "tw-border",
  "tw-font-medium",
  "tw-cursor-default",
];

const defaultIconMap: Record<BadgeVariant, BitwardenIcon | null> = {
  info: null,
  subtle: null,
  secondary: null,
  primary: null,
  success: "bwi-check-circle",
  warning: "bwi-exclamation-triangle",
  danger: "bwi-error",
  "accent-primary": null,
};

export type BadgeProps = Omit<HTMLAttributes<HTMLElement>, "children"> & {
  /** `"span"` renders `<span bitBadge>`, `"bit-badge"` renders `<bit-badge>`. */
  as?: "span" | "bit-badge";
  variant?: BadgeVariant;
  size?: BadgeSize;
  /** Whether to truncate long text with ellipsis when it exceeds maxWidthClass. */
  truncate?: boolean;
  maxWidthClass?: `tw-max-w-${string}`;
  /** `null` hides the icon, `undefined` uses the variant's default icon. */
  startIcon?: BitwardenIcon | null;
  /** `bitTooltip`: overrides the tooltip a truncating badge shows with its own text. */
  tooltip?: string;
  tooltipPosition?: TooltipPositionIdentifier;
  addTooltipToDescribedby?: boolean;
  ref?: Ref<HTMLElement>;
  children?: ReactNode;
};

/**
 * Badges are used as labels. A truncating badge shows its full text in a tooltip, unless
 * `tooltip` supplies other content.
 */
export function Badge({
  as = "span",
  variant = "primary",
  size = "large",
  truncate = true,
  maxWidthClass = "tw-max-w-[calc(25ch_-_theme(spacing.2))]",
  startIcon,
  tooltip,
  tooltipPosition,
  addTooltipToDescribedby,
  ref,
  className,
  children,
  onMouseEnter,
  onFocus,
  ...rest
}: BadgeProps) {
  const icon = startIcon === null ? null : startIcon || defaultIconMap[variant];

  // The badge's own text is read on the events that show the tooltip, not cached, since the
  // text can change. Consumer content always wins.
  const [autoContent, setAutoContent] = useState("");
  const {
    tooltip: tooltipElement,
    triggerRef,
    triggerProps,
  } = useTooltip({
    content: tooltip || autoContent,
    position: tooltipPosition,
    addTooltipToDescribedby,
    describedBy: rest["aria-describedby"],
  });
  const badgeRef = useMergeRefs(ref, triggerRef);
  const syncDefaultTooltipContent = (el: HTMLElement) => {
    if (!tooltip) {
      setAutoContent(truncate ? el.textContent?.trim() || "" : "");
    }
  };

  const props: HTMLAttributes<HTMLElement> & { ref: Ref<HTMLElement>; bitbadge?: string } = {
    ...rest,
    ...(as === "span" ? { bitbadge: "" } : {}),
    className: cx(className, commonStyles, sizeStyles[size].label, variantStyles[variant]),
    ref: badgeRef,
    "aria-describedby": triggerProps["aria-describedby"],
    onMouseEnter: (event: MouseEvent<HTMLElement>) => {
      syncDefaultTooltipContent(event.currentTarget);
      onMouseEnter?.(event);
      triggerProps.onMouseEnter();
    },
    onMouseLeave: (event: MouseEvent<HTMLElement>) => {
      rest.onMouseLeave?.(event);
      triggerProps.onMouseLeave();
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      syncDefaultTooltipContent(event.currentTarget);
      onFocus?.(event);
      triggerProps.onFocus(event);
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      rest.onBlur?.(event);
      triggerProps.onBlur();
    },
  };
  const badge = createElement(
    as,
    props,
    <div className="tw-inline-flex tw-min-w-0 tw-w-full tw-max-w-full tw-items-center tw-gap-0.5">
      {icon && <Icon name={icon} className={cx(sizeStyles[size].icon)} />}
      <span
        className={cx(
          "tw-px-1 tw-text-start tw-min-w-0 tw-flex-1",
          truncate && ["tw-truncate", maxWidthClass],
        )}
      >
        {children}
      </span>
    </div>,
  );

  // A sibling, not a child: React would otherwise count the pane as inside the badge for
  // mouseenter/mouseleave and focus.
  return (
    <>
      {badge}
      {tooltipElement}
    </>
  );
}
