import { createElement, HTMLAttributes, ReactNode } from "react";

import "../shared/host-elements";
import { cx } from "../shared/cx";

export type TypographyType = "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "body1" | "body2" | "helper";

const styles: Record<TypographyType, string[]> = {
  h1: ["!tw-text-3xl", "tw-text-main", "tw-font-medium"],
  h2: ["!tw-text-2xl", "tw-text-main", "tw-font-medium"],
  h3: ["!tw-text-xl", "tw-text-main", "tw-font-medium"],
  h4: ["!tw-text-lg", "tw-text-main", "tw-font-medium"],
  h5: ["!tw-text-base", "tw-text-main", "tw-font-medium"],
  h6: ["!tw-text-sm", "tw-text-main", "tw-font-medium"],
  body1: ["!tw-text-base"],
  body2: ["!tw-text-sm"],
  helper: ["!tw-text-xs"],
};

const margins: Record<TypographyType, string[]> = {
  h1: ["tw-mb-2"],
  h2: ["tw-mb-2"],
  h3: ["tw-mb-2"],
  h4: ["tw-mb-2"],
  h5: ["tw-mb-1.5"],
  h6: ["tw-mb-1.5"],
  body1: [],
  body2: [],
  helper: [],
};

/** The classes `[bitTypography]` puts on its host. */
export function typographyClasses(type: TypographyType, noMargin = false): string[] {
  return styles[type].concat(!noMargin ? margins[type] : []);
}

export type TypographyProps = HTMLAttributes<HTMLElement> & {
  /** The element to render, e.g. `"h2"` or `"p"`. Defaults to `"div"`. */
  as?: string;
  variant: TypographyType;
  noMargin?: boolean;
  children?: ReactNode;
};

/**
 * The React counterpart of the `[bitTypography]` directive. It keeps the `bittypography`
 * attribute, which CL styles select on (e.g. `[&[disabled]_[bittypography]]`).
 */
export function Typography({
  as = "div",
  variant,
  noMargin = false,
  className,
  ...rest
}: TypographyProps) {
  return createElement(as, {
    ...rest,
    bittypography: variant,
    className: cx(className, typographyClasses(variant, noMargin)),
  });
}
