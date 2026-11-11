import { HTMLAttributes } from "react";

import "../shared/host-elements";
import { cx } from "../shared/cx";

type CardProps = HTMLAttributes<HTMLElement>;

/** The classes of the CL's `BaseCardDirective`: the standard card border and background. */
export const baseCardClass =
  "tw-box-border tw-block tw-bg-bg-primary tw-text-fg-heading tw-border tw-border-solid tw-border-border-base tw-rounded-xl";

/** A container with the standard card border. Usually `Card` is the better choice. */
export function BaseCard({ className, ...rest }: CardProps) {
  return <bit-base-card {...rest} className={cx(className, baseCardClass)} />;
}

/** A bordered container with standard padding. */
export function Card({ className, ...rest }: CardProps) {
  return (
    <bit-card
      {...rest}
      className={cx(className, "tw-p-4 [@media(min-width:769px)]:tw-p-6", baseCardClass)}
    />
  );
}

/** Standard card padding for one segment of a `SegmentedCard`. */
export function CardContent({ className, children, ...rest }: CardProps) {
  return (
    <bit-card-content {...rest} className={className}>
      <div className="tw-p-4 [@media(min-width:769px)]:tw-p-6">{children}</div>
    </bit-card-content>
  );
}

/**
 * A card that draws a full-width divider between its direct children (`divide-y`), so each
 * segment must be a direct child.
 */
export function SegmentedCard({ className, ...rest }: CardProps) {
  return (
    <bit-card-segmented
      {...rest}
      className={cx(
        className,
        "tw-flex tw-flex-col tw-divide-y tw-divide-x-0 tw-divide-solid tw-divide-border-base",
        baseCardClass,
      )}
    />
  );
}
