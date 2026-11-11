import { ButtonHTMLAttributes, createElement, CSSProperties } from "react";

import { Utils } from "@bitwarden/common/platform/misc/utils";

import { useAriaDisabledClickCapture } from "../a11y/aria-disabled-click-capture";
import "../shared/host-elements";
import { cx } from "../shared/cx";

import { AvatarColor, AvatarDefaultColors, getAvatarDefaultColor } from "./avatar-color";

export type AvatarSize = "2xl" | "xl" | "lg" | "base" | "sm";

const sizeClasses: Record<AvatarSize, string[]> = {
  "2xl": ["tw-size-16", "tw-min-w-16"],
  xl: ["tw-size-14", "tw-min-w-14"],
  lg: ["tw-size-11", "tw-min-w-11"],
  base: ["tw-size-8", "tw-min-w-8"],
  sm: ["tw-size-6", "tw-min-w-6"],
};

export const defaultAvatarColors: Record<AvatarColor, string> = {
  teal: "#007c95",
  coral: "#c71800",
  brand: "#175ddc",
  green: "#008236",
  purple: "#8200db",
};

export const defaultAvatarHoverColors: Record<AvatarColor, string> = {
  teal: "#006278",
  coral: "#a81400",
  brand: "#0d43af",
  green: "#016630",
  purple: "#6e11b0",
};

export function isAvatarColor(color: string | undefined): color is AvatarColor {
  if (color === undefined) {
    return false;
  }
  return AvatarDefaultColors.includes(color as AvatarColor);
}

const hostClass =
  "tw-inline-block tw-leading-[0px] focus-visible:tw-outline-none tw-rounded-full focus-visible:tw-ring-2 focus-visible:tw-ring-offset-1 focus-visible:tw-ring-border-focus !focus-visible:tw-border-[transparent] focus-visible:tw-z-10 tw-group/avatar aria-disabled:tw-cursor-not-allowed [&.tw-test-hover_svg]:tw-bg-[--avatar-bg-hover] [&.tw-test-focus-visible_svg]:tw-bg-[--avatar-bg-hover]";

const svgCharCount = 2;
const svgFontSize = 12;
const svgFontWeight = 400;
const svgSize = 32;

export function avatarColors(color: string | undefined, id?: string, text?: string) {
  const colorIsAvatarColor = isAvatarColor(color);
  const colorIsDefined = color !== null && color !== undefined && color.trim() !== "";

  if (!colorIsAvatarColor && colorIsDefined) {
    return {
      bg: color,
      bgHover: `hsl(from ${color} h calc(s - 10) calc(l - 10))`,
      text: Utils.pickTextColorBasedOnBgColor(color, 135, true),
    };
  }
  const chosen = colorIsAvatarColor ? color : getAvatarDefaultColor(id, text);
  return {
    bg: defaultAvatarColors[chosen],
    bgHover: defaultAvatarHoverColors[chosen],
    text: "white",
  };
}

function unicodeSafeSubstring(str: string, count: number) {
  const characters = str.match(/./gu);
  return characters != null ? characters.slice(0, count).join("") : "";
}

function getFirstLetters(data: string, count: number): string | undefined {
  const parts = data.split(" ");
  if (parts.length > 1) {
    let text = "";
    for (let i = 0; i < count; i++) {
      // Kept from the Angular component: a missing part (e.g. "A ") throws on `undefined.match`.
      text += unicodeSafeSubstring(parts[i], 1);
    }
    return text;
  }
  return undefined;
}

export function avatarDisplayChars(text: string | undefined): string {
  const upperCaseText = text?.toUpperCase() ?? "";
  let chars = getFirstLetters(upperCaseText, svgCharCount);
  if (chars == null) {
    chars = unicodeSafeSubstring(upperCaseText, svgCharCount);
  }
  const emojiMatch = chars.match(Utils.regexpEmojiPresentation);
  if (emojiMatch) {
    chars = emojiMatch[0];
  }
  return chars;
}

export type AvatarProps = Omit<ButtonHTMLAttributes<HTMLElement>, "color" | "id" | "title"> & {
  /** `"button"` renders an interactive `<button bit-avatar>`. */
  as?: "bit-avatar" | "button";
  /** One of the AvatarColors, or a custom hex code. */
  color?: AvatarColor | string;
  /** Used to generate a consistent background color when `color` is not provided. */
  id?: string;
  text?: string;
  /** Falls back to `text`. */
  title?: string;
  size?: AvatarSize;
  /** For button avatars only. Sets `aria-disabled` instead of `disabled`. */
  disabled?: boolean;
};

/** A visual representation of a user profile. */
export function Avatar({
  as = "bit-avatar",
  color,
  id,
  text,
  title,
  size = "base",
  disabled = false,
  className,
  style,
  ...rest
}: AvatarProps) {
  useAriaDisabledClickCapture();
  const colors = avatarColors(color, id, text);

  return createElement(
    as,
    {
      ...rest,
      ...(as === "button" ? { "bit-avatar": "" } : {}),
      "bit-aria-disable": "true",
      "aria-disabled": disabled ? "true" : undefined,
      className: cx(className, hostClass, sizeClasses[size]),
      style: {
        ...style,
        "--avatar-bg": colors.bg,
        "--avatar-bg-hover": colors.bgHover,
      } as CSSProperties,
    },
    <svg
      xmlns="http://www.w3.org/2000/svg"
      pointerEvents="none"
      className="tw-rounded-full tw-size-full tw-min-w-full tw-bg-[--avatar-bg] group-aria-disabled/avatar:tw-bg-bg-inactive [&:is(button:not([aria-disabled='true'])_*)]:group-hover/avatar:tw-bg-[--avatar-bg-hover] [&:is(button:not([aria-disabled='true'])_*)]:group-focus-visible/avatar:tw-bg-[--avatar-bg-hover]"
      viewBox={`0 0 ${svgSize} ${svgSize}`}
    >
      <title>{title || text}</title>
      <text
        textAnchor="middle"
        y="50%"
        x="50%"
        dy="0.35em"
        pointerEvents="auto"
        className={cx(
          "[&:is(button:is([aria-disabled='true'])_*)]:tw-fill-fg-inactive",
          colors.text.includes("white") ? "tw-fill-fg-white" : "tw-fill-black",
        )}
        style={{ fontWeight: svgFontWeight, fontSize: `${svgFontSize}px`, lineHeight: "16px" }}
        fontFamily='Inter,"Helvetica Neue",Helvetica,Arial,sans-serif,"Apple Color Emoji","Segoe UI Emoji","Segoe UI Symbol"'
      >
        {avatarDisplayChars(text)}
      </text>
    </svg>,
  );
}
