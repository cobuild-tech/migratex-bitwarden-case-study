import { BitSvg, isBitSvg } from "@bitwarden/assets/svg";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

export type SvgProps = HostAttributes & {
  content?: BitSvg;
  ariaLabel?: string;
  className?: string;
};

export function Svg({ content, ariaLabel, className, ...rest }: SvgProps) {
  // `BitSvg` can only be built from a static template literal (see `svg```), which is what makes
  // setting it as HTML safe. Anything else renders empty, as in the Angular component.
  const html = isBitSvg(content) ? content.svg : null;
  return (
    <bit-svg
      {...rest}
      className={cx(className, "tw-max-h-full tw-flex tw-justify-center")}
      aria-hidden={ariaLabel ? "false" : "true"}
      aria-label={ariaLabel}
      role={ariaLabel ? "img" : "presentation"}
      dangerouslySetInnerHTML={html != null ? { __html: html } : undefined}
    />
  );
}
