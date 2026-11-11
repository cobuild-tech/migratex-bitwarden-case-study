import type { BitwardenIcon } from "../shared/icon";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

export type IconProps = HostAttributes & {
  /** The Bitwarden icon name (e.g., "bwi-lock", "bwi-user") */
  name: BitwardenIcon;
  /** Accessible label for the icon */
  ariaLabel?: string;
  /** Whether the icon should use a fixed width */
  fixedWidth?: boolean;
  className?: string;
};

export function Icon({ name, ariaLabel, fixedWidth = false, className, ...rest }: IconProps) {
  return (
    <bit-icon
      {...rest}
      className={cx(className, "bwi", name, fixedWidth && "bwi-fw")}
      aria-hidden={ariaLabel ? undefined : "true"}
      aria-label={ariaLabel}
      role={ariaLabel ? "img" : "presentation"}
    />
  );
}
