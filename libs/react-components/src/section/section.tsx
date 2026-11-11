import { ReactNode } from "react";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

export type SectionProps = HostAttributes & {
  disableMargin?: boolean;
  className?: string;
  children?: ReactNode;
};

export function Section({ disableMargin = false, className, children, ...rest }: SectionProps) {
  return (
    <bit-section {...rest} className={className}>
      <section
        className={cx(
          !disableMargin &&
            "tw-mb-5 bit-compact:tw-mb-4 [&:not(bit-dialog_*):not(popup-page_*)]:md:tw-mb-12",
        )}
      >
        {children}
      </section>
    </bit-section>
  );
}

// Bottom and x padding when a card, segmented card or item is the next sibling, or nested in it.
const sectionHeaderClass =
  "tw-block has-[+_*_bit-card]:tw-pb-1 has-[+_bit-card]:tw-pb-1 has-[+_*_bit-card-segmented]:tw-pb-1 has-[+_bit-card-segmented]:tw-pb-1 has-[+_*_bit-item]:tw-pb-1 has-[+_bit-item]:tw-pb-1 has-[+_*_bit-card]:tw-px-1 has-[+_bit-card]:tw-px-1 has-[+_*_bit-card-segmented]:tw-px-1 has-[+_bit-card-segmented]:tw-px-1 has-[+_*_bit-item]:tw-px-1 has-[+_bit-item]:tw-px-1";

export type SectionHeaderProps = HostAttributes & {
  /** The `[slot=end]` content. */
  end?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export function SectionHeader({ end, className, children, ...rest }: SectionHeaderProps) {
  return (
    <bit-section-header {...rest} className={cx(className, sectionHeaderClass)}>
      <div className="tw-flex tw-justify-between tw-items-end tw-gap-1">
        <div className="[&>*]:tw-mb-0 [&>*]:tw-text-main tw-flex tw-items-center tw-gap-1">
          {children}
        </div>
        <div className="tw-text-muted -tw-mb-0.5">{end}</div>
      </div>
    </bit-section-header>
  );
}
