import { ReactElement, ReactNode, useState } from "react";

import { useI18n } from "@bitwarden/react-core";

import { Hint } from "../hint/hint";
import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";
import { Typography } from "../typography/typography";

export type ProgressBarVariant = "primary" | "subtle" | "success" | "warning" | "danger";

const variantClasses: Record<ProgressBarVariant, string[]> = {
  primary: ["tw-bg-primary-600"],
  subtle: ["tw-bg-bg-contrast"],
  success: ["tw-bg-success-600"],
  warning: ["tw-bg-warning-600"],
  danger: ["tw-bg-danger-600"],
};

// Increments for each instance, like the Angular component.
let nextId = 0;

export type ProgressBarProps = HostAttributes & {
  /** Hides the default start hint text. */
  hideStartHint?: boolean;
  variant?: ProgressBarVariant;
  /** Percentage filled. Clamped between 0 and 100. */
  value?: number;
  /** Overrides the default accessible value text. */
  ariaValueText?: string;
  /** The id of the progressbar element, for `aria-describedby`. */
  progressBarId?: string;
  /** The accessible name when no `label` is given. */
  accessibleName?: string;
  /** Replaces the screen-reader-only name with a visible label (the `[slot=label]` content). */
  label?: ReactNode;
  /** Replaces the default "N% completed" hint (the `[slot=start]` content). */
  start?: ReactNode;
  /** The `[slot=end]` content. */
  end?: ReactNode;
};

/** A determinate progress bar. */
export function ProgressBar({
  hideStartHint = false,
  variant = "primary",
  value = 0,
  ariaValueText,
  progressBarId,
  accessibleName,
  label,
  start,
  end,
  ...rest
}: ProgressBarProps) {
  const { t } = useI18n();
  const [id] = useState(() => nextId++);
  const labelId = `bit-progress-bar-label-${id}`;
  const clampedValue = Math.max(0, Math.min(100, value));

  return (
    <bit-progress-bar {...rest}>
      <div className="tw-flex tw-flex-col">
        {/* Angular sets the bottom margin with `has-[[slot='label']]`, which needs the projected
            element's slot attribute. Here the label is a prop, so the margin is chosen directly. */}
        <Typography id={labelId} variant="h5" className={label != null ? "!tw-mb-1" : "!tw-mb-0"}>
          {label ?? (
            <span className="tw-sr-only">{accessibleName ?? `${t("progressBar")} ${id + 1}`}</span>
          )}
        </Typography>
        <div className="tw-overflow-hidden tw-rounded tw-bg-secondary-100 tw-h-2 tw-my-1">
          <div
            id={progressBarId ?? `bit-progress-bar-${id}`}
            className={cx("tw-transition-all tw-h-2 tw-rounded", variantClasses[variant])}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clampedValue}
            aria-valuetext={ariaValueText}
            aria-labelledby={labelId}
            style={{ width: clampedValue + "%" }}
          ></div>
        </div>
        <Typography variant="body2" className="tw-flex tw-text-fg-body">
          {!hideStartHint && (
            <div className="tw-me-auto">
              {start ?? <Hint>{t("percentageCompleted", clampedValue.toString())}</Hint>}
            </div>
          )}
          <div className="tw-ms-auto">{end}</div>
        </Typography>
      </div>
    </bit-progress-bar>
  );
}

export type ProgressBarLockupProps = HostAttributes & {
  illustration?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  /** Required, as the Angular lockup requires a projected `bit-progress-bar`. */
  progressBar: ReactElement<ProgressBarProps>;
};

/** A progress bar with an illustration, title and description. */
export function ProgressBarLockup({
  illustration,
  title,
  description,
  progressBar,
  ...rest
}: ProgressBarLockupProps) {
  return (
    <bit-progress-bar-lockup {...rest}>
      <div className="tw-flex tw-w-full tw-gap-8">
        <div className="tw-flex tw-justify-center tw-items-center">{illustration}</div>
        <div className="tw-flex tw-flex-col tw-justify-center tw-flex-1 tw-gap-6">
          <div className="tw-flex tw-flex-col tw-gap-1">
            <Typography variant="h2" noMargin>
              {title}
            </Typography>
            <Typography variant="body1">{description}</Typography>
          </div>
          {progressBar}
        </div>
      </div>
    </bit-progress-bar-lockup>
  );
}
