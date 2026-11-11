import { Utils } from "@bitwarden/common/platform/misc/utils";
import type { BitwardenIcon } from "../shared/icon";

import { Icon } from "../icon/icon";
import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

export type DecorativeVariant = "brand" | "teal" | "green" | "orange" | "red" | "purple" | "gray";
export type DecorativeEmphasis = "subtle" | "bold";
export type DecorativeColors = { background: string; border: string; text: string };

export const decorativeColors = (
  family: DecorativeVariant,
  emphasis: DecorativeEmphasis,
): DecorativeColors => {
  const suffix = emphasis === "bold" ? "-bold" : "";
  return {
    background: `var(--color-bg-decorative-${family}${suffix})`,
    border: `var(--color-border-decorative-${family}${suffix})`,
    text: `var(--color-fg-decorative-${family}${suffix})`,
  };
};

type SemanticVariant = "primary" | "success" | "danger" | "warning" | "dark";

export type IconTileVariant = SemanticVariant | DecorativeVariant;
export type IconTileEmphasis = DecorativeEmphasis;
export type IconTileSize = "xs" | "sm" | "base" | "lg" | "xl";

// Semantic variants that render identically to a decorative family, always at subtle emphasis.
const decorativeAliases: Partial<Record<IconTileVariant, DecorativeVariant>> = {
  primary: "brand",
  success: "green",
  danger: "red",
  warning: "orange",
};

// Semantic variants with no decorative equivalent; unaffected by emphasis.
const uniqueVariantColors: Partial<Record<IconTileVariant, DecorativeColors>> = {
  dark: {
    background: "var(--color-bg-contrast)",
    border: "var(--color-border-strong)",
    text: "var(--color-fg-contrast)",
  },
};

const sizeStyles: Record<IconTileSize, { container: string[]; icon: string[] }> = {
  xs: { container: ["tw-size-4"], icon: ["tw-text-[.625rem]", "tw-leading-[0]"] },
  sm: { container: ["tw-size-6"], icon: ["tw-text-base", "tw-leading-[0]"] },
  base: { container: ["tw-size-8"], icon: ["tw-text-xl"] },
  lg: { container: ["tw-size-12"], icon: ["tw-text-[1.75rem]"] },
  xl: { container: ["tw-size-16"], icon: ["tw-text-4xl"] },
};

const borderRadius: Record<IconTileSize, string[]> = {
  xs: ["tw-rounded"],
  sm: ["tw-rounded"],
  base: ["tw-rounded-lg"],
  lg: ["tw-rounded-lg"],
  xl: ["tw-rounded-xl"],
};

/** The background, border, and foreground colors a tile renders with. */
export function iconTileColors(
  variant: IconTileVariant,
  emphasis: IconTileEmphasis,
  color?: string,
): DecorativeColors {
  const custom = color?.trim();
  if (custom) {
    const text = Utils.pickTextColorBasedOnBgColor(custom, 135, true);
    // Dark foreground -> darken the border 15%; white foreground -> lighten the border 15%.
    const borderLightness = text === "black" ? "calc(l - 15)" : "calc(l + 15)";
    return { background: custom, border: `hsl(from ${custom} h s ${borderLightness})`, text };
  }
  const unique = uniqueVariantColors[variant];
  if (unique) {
    return unique;
  }
  const alias = decorativeAliases[variant];
  if (alias) {
    return decorativeColors(alias, "subtle");
  }
  return decorativeColors(variant as DecorativeVariant, emphasis);
}

export type IconTileProps = HostAttributes & {
  icon: BitwardenIcon;
  variant?: IconTileVariant;
  /** Custom hex color; takes precedence over `variant` and `emphasis`. */
  color?: string;
  /** Applies to the decorative families only. */
  emphasis?: IconTileEmphasis;
  size?: IconTileSize;
  /** Set when the icon has semantic meaning. */
  ariaLabel?: string;
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
};

/** A static, non-interactive icon on a colored background. */
export function IconTile({
  icon,
  variant = "primary",
  color,
  emphasis = "subtle",
  size = "base",
  ariaLabel,
  className,
  "aria-hidden": ariaHidden,
  ...rest
}: IconTileProps) {
  const colors = iconTileColors(variant, emphasis, color);
  return (
    <bit-icon-tile
      {...rest}
      className={cx(className, "tw-inline-flex")}
      aria-hidden={
        ariaHidden == null
          ? undefined
          : ariaHidden === true || ariaHidden === "true"
            ? "true"
            : "false"
      }
    >
      <div
        className={cx(
          "tw-inline-flex tw-items-center tw-justify-center tw-flex-shrink-0 tw-border",
          sizeStyles[size].container,
          borderRadius[size],
        )}
        style={{
          backgroundColor: colors.background,
          borderColor: colors.border,
          color: colors.text,
        }}
        aria-label={ariaLabel}
        role={ariaLabel ? "img" : undefined}
      >
        <Icon name={icon} className={cx(sizeStyles[size].icon)} />
      </div>
    </bit-icon-tile>
  );
}
