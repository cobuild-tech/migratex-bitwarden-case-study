import { Utils } from "@bitwarden/common/platform/misc/utils";

/** The five default avatar colors, in palette order. */
export const AvatarDefaultColors = ["teal", "coral", "brand", "green", "purple"] as const;
export type AvatarColor = (typeof AvatarDefaultColors)[number];

/**
 * Deterministically maps an id or display-name key to one of the default avatar colors.
 * The id takes precedence over text when both are provided.
 */
export function getAvatarDefaultColor(id?: string, text?: string): AvatarColor {
  const seed = !Utils.isNullOrWhitespace(id) ? id! : (text?.toUpperCase() ?? "");
  let hash = 0;
  for (const char of seed) {
    hash = char.charCodeAt(0) + ((hash << 5) - hash);
  }
  return AvatarDefaultColors[Math.abs(hash) % AvatarDefaultColors.length];
}

/**
 * Palette avatar color options. Prefer using these over custom colors. These are chosen for
 * cohesion with the rest of our Bitwarden color palette and for accessibility color contrast.
 * We reference color variables defined in tw-theme.css to ensure the avatar color handles light and
 * dark mode.
 */
export const defaultAvatarColors: Record<AvatarColor, string> = {
  teal: "#007c95",
  coral: "#c71800",
  brand: "#175ddc",
  green: "#008236",
  purple: "#8200db",
};

/**
 * Hover colors for each default avatar color, for use when the avatar is interactive. We reference
 * color variables defined in tw-theme.css to ensure the avatar color handles light and
 * dark mode.
 */
export const defaultAvatarHoverColors: Record<AvatarColor, string> = {
  teal: "#006278",
  coral: "#a81400",
  brand: "#0d43af",
  green: "#016630",
  purple: "#6e11b0",
};

// Typeguard to check if a given color is an AvatarColor
export function isAvatarColor(color: string | undefined): color is AvatarColor {
  if (color === undefined) {
    return false;
  }
  return AvatarDefaultColors.includes(color as AvatarColor);
}
