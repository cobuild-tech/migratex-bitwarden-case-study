import { useI18n } from "@bitwarden/react-core";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

export type SpinnerVariant = "primary" | "subtle" | "success" | "warning" | "danger" | "contrast";

export type SpinnerSize = "sm" | "md" | "base" | "lg";

export const spinnerSizeStyles: Record<SpinnerSize, string[]> = {
  sm: ["tw-size-4"],
  md: ["tw-size-6"],
  base: ["tw-size-14"],
  lg: ["tw-size-20"],
};

const spinnerVariantStyles: Record<SpinnerVariant, { foreground: string; background: string }> = {
  primary: { foreground: "tw-stroke-bg-brand", background: "tw-stroke-bg-quaternary" },
  subtle: { foreground: "tw-stroke-bg-contrast", background: "tw-stroke-bg-quaternary" },
  success: { foreground: "tw-stroke-bg-success", background: "tw-stroke-bg-quaternary" },
  warning: { foreground: "tw-stroke-bg-warning", background: "tw-stroke-bg-quaternary" },
  danger: { foreground: "tw-stroke-bg-danger", background: "tw-stroke-bg-quaternary" },
  contrast: { foreground: "tw-stroke-bg-primary", background: "tw-stroke-bg-contrast-soft" },
};

export type SpinnerProps = HostAttributes & {
  variant?: SpinnerVariant;
  size?: SpinnerSize;
  /** For accessibility, not visually rendered. Defaults to the "loading" message. */
  title?: string;
  className?: string;
};

export function Spinner({
  variant = "primary",
  size = "base",
  title,
  className,
  ...rest
}: SpinnerProps) {
  const { t } = useI18n();
  const label = title === undefined ? t("loading") : title;
  const colors = spinnerVariantStyles[variant];

  return (
    <bit-spinner {...rest} className={cx(className, "tw-inline-block")}>
      <div className={cx(spinnerSizeStyles[size])}>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 56 56"
          fill="none"
          className="tw-size-full tw-animate-spin tw-flex"
          aria-hidden="true"
        >
          <circle cx="28" cy="28" r="23" className={colors.background} strokeWidth="5" />
          <circle
            cx="28"
            cy="28"
            r="23"
            className={colors.foreground}
            pathLength="4"
            strokeWidth="5"
            strokeDasharray="1 3"
            strokeLinecap="round"
          />
        </svg>
        {label && <span className="tw-sr-only">{label}</span>}
      </div>
    </bit-spinner>
  );
}
