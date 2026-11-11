import { AnchorHTMLAttributes, ButtonHTMLAttributes, createElement, ReactNode } from "react";

import type { BitwardenIcon } from "../shared/icon";

import { useAriaDisabledClickCapture } from "../a11y/aria-disabled-click-capture";
import { cx } from "../shared/cx";

export const LinkTypes = [
  "primary",
  "secondary",
  "contrast",
  "light",
  "default",
  "subtle",
  "success",
  "warning",
  "danger",
] as const;

export type LinkType = (typeof LinkTypes)[number];

const linkStyles: Record<LinkType, string[]> = {
  primary: [
    "tw-text-fg-brand",
    "hover:tw-text-fg-brand-strong",
    "focus-visible:tw-text-fg-brand-strong",
  ],
  default: [
    "tw-text-fg-brand",
    "hover:tw-text-fg-brand-strong",
    "focus-visible:tw-text-fg-brand-strong",
  ],
  secondary: ["tw-text-fg-heading", "hover:tw-text-fg-heading", "focus-visible:tw-text-fg-heading"],
  light: [
    "tw-text-fg-white",
    "hover:tw-text-fg-white",
    "focus-visible:tw-text-fg-white",
    "focus-visible:before:tw-ring-fg-contrast",
  ],
  subtle: ["!tw-text-fg-heading", "hover:tw-text-fg-heading", "focus-visible:tw-text-fg-heading"],
  success: [
    "tw-text-fg-success",
    "hover:tw-text-fg-success-strong",
    "focus-visible:tw-text-fg-success-strong",
  ],
  warning: [
    "tw-text-fg-warning",
    "hover:tw-text-fg-warning-strong",
    "focus-visible:tw-text-fg-warning-strong",
  ],
  danger: [
    "tw-text-fg-danger",
    "hover:tw-text-fg-danger-strong",
    "focus-visible:tw-text-fg-danger-strong",
  ],
  contrast: [
    "tw-text-fg-contrast",
    "hover:tw-text-fg-contrast-strong",
    "focus-visible:tw-text-fg-contrast-strong",
    "focus-visible:before:tw-ring-fg-contrast",
  ],
};

const commonStyles = [
  "tw-text-unset",
  "tw-leading-none",
  "tw-px-0",
  "tw-py-0.5",
  "tw-font-semibold",
  "tw-bg-transparent",
  "tw-border-0",
  "tw-border-none",
  "tw-rounded",
  "tw-transition",
  "tw-no-underline",
  "tw-cursor-pointer",
  "[&:hover_span]:tw-underline",
  "[&.tw-test-hover_span]:tw-underline",
  "[&:hover_span]:tw-decoration-[.125em]",
  "[&.tw-test-hover_span]:tw-decoration-[.125em]",
  "focus-visible:tw-outline-none",
  "focus-visible:before:tw-ring-border-focus",
  "[&:focus-visible_span]:tw-underline",
  "[&:focus-visible_span]:tw-decoration-[.125em]",
  "[&.tw-test-focus-visible_span]:tw-underline",
  "[&.tw-test-focus-visible_span]:tw-decoration-[.125em]",

  // Workaround for html button tag not being able to be set to `display: inline`
  // and at the same time not being able to use `tw-ring-offset` because of box-shadow issue.
  // https://github.com/w3c/csswg-drafts/issues/3226
  // Add `tw-inline`, add `tw-py-0.5` and use regular `tw-ring` if issue is fixed.
  //
  // https://github.com/tailwindlabs/tailwindcss/issues/3595
  // Remove `before:` and use regular `tw-ring` when browser no longer has bug, or better:
  // switch to `outline` with `outline-offset` when Safari supports border radius on outline.
  // Using `box-shadow` to create outlines is a hack and as such `outline` should be preferred.
  "tw-relative",
  "before:tw-content-['']",
  "before:tw-block",
  "before:tw-absolute",
  "before:-tw-inset-x-[0.1em]",
  "before:-tw-inset-y-[0]",
  "before:tw-rounded-md",
  "before:tw-transition",
  "before:tw-h-full",
  "before:tw-w-[calc(100%_+_.25rem)]",
  "before:tw-pointer-events-none",
  "focus-visible:before:tw-ring-2",
  "focus-visible:tw-z-10",
  "aria-disabled:tw-no-underline",
  "aria-disabled:tw-pointer-events-none",
  "aria-disabled:!tw-text-fg-inactive",
  "aria-disabled:hover:!tw-text-fg-inactive",
  "aria-disabled:hover:tw-no-underline",
  "[&[aria-disabled]:focus-visible_span]:!tw-no-underline",
];

type LinkOwnProps = {
  /** @default "primary" */
  linkType?: LinkType;
  startIcon?: BitwardenIcon;
  endIcon?: BitwardenIcon;
  /**
   * Truncate the text with an ellipsis when it overflows. The link must be constrained by its
   * container for the text to overflow.
   */
  truncate?: boolean;
  children?: ReactNode;
};

export type LinkProps =
  | ({ as?: "a" } & LinkOwnProps & AnchorHTMLAttributes<HTMLAnchorElement>)
  | ({
      as: "button";
      /** Buttons only: sets `aria-disabled`. */ disabled?: boolean;
    } & LinkOwnProps &
      Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled">);

/** `a[bitLink]` / `button[bitLink]`. */
export function Link(props: LinkProps) {
  const {
    as = "a",
    linkType = "primary",
    startIcon,
    endIcon,
    truncate = false,
    className,
    children,
    ...rest
  } = props;
  const isButton = as === "button";
  const { disabled = false, ...attrs } = rest as typeof rest & { disabled?: boolean };
  useAriaDisabledClickCapture();

  const iconClasses = truncate ? "tw-shrink-0" : "";

  return createElement(
    as,
    {
      ...(isButton ? attrs : rest),
      bitlink: "",
      ...(isButton
        ? { "bit-aria-disable": "true", "aria-disabled": disabled ? "true" : undefined }
        : {}),
      className: cx(
        className,
        !isButton && "tw-inline-flex",
        truncate && ["tw-min-w-0", "tw-max-w-full"],
        commonStyles,
        linkStyles[linkType] ?? [],
      ),
    },
    // A span (Angular uses a div) so a link is valid inside a <p>; `tw-flex` keeps the layout.
    <span
      className={cx("tw-flex tw-gap-2 tw-items-center", truncate && "tw-min-w-0 tw-max-w-full")}
    >
      {startIcon && <i className={cx("bwi", startIcon, iconClasses)} aria-hidden="true"></i>}
      <span
        className={cx(
          "empty:tw-hidden",
          // `tw-truncate` applies `overflow-hidden`, which would clip descenders at the link's
          // `tw-leading-none`, so the vertical padding gives them room without shifting the layout.
          truncate && "tw-min-w-0 tw-truncate tw-py-0.5 -tw-my-0.5",
        )}
      >
        {children}
      </span>
      {endIcon && <i className={cx("bwi", endIcon, iconClasses)} aria-hidden="true"></i>}
    </span>,
  );
}
