import { ReactNode, useState } from "react";

import { useI18n } from "@bitwarden/react-core";

import type { BitwardenIcon } from "../shared/icon";

import { Icon } from "../icon/icon";
import { IconButton } from "../icon-button/icon-button";
import { cx } from "../shared/cx";
import { HostAttributes } from "../shared/host-elements";
import { Typography } from "../typography/typography";

export type CalloutTypes = "success" | "info" | "warning" | "danger" | "subtle";

const defaultIcon: Record<CalloutTypes, BitwardenIcon> = {
  success: "bwi-check-circle",
  info: "bwi-info-circle",
  warning: "bwi-exclamation-triangle",
  danger: "bwi-error",
  subtle: "bwi-info-circle",
};

const defaultI18n: Partial<Record<CalloutTypes, string>> = {
  warning: "warning",
  danger: "error",
};

const variantClass: Record<CalloutTypes, string> = {
  danger: "tw-bg-bg-danger-soft tw-border-border-danger-soft",
  info: "tw-bg-bg-brand-softer tw-border-border-brand-soft",
  success: "tw-bg-bg-success-soft tw-border-border-success-soft",
  warning: "tw-bg-bg-warning-soft tw-border-border-warning-soft",
  subtle: "tw-bg-bg-secondary tw-border-border-base",
};

const fgClass: Record<CalloutTypes, string> = {
  danger: "!tw-text-fg-danger-strong",
  info: "!tw-text-fg-brand-strong",
  success: "!tw-text-fg-success-strong",
  warning: "!tw-text-fg-warning-strong",
  subtle: "!tw-text-fg-heading",
};

// Increments for each instance of this component
let nextId = 0;

export type CalloutProps = HostAttributes & {
  /** Defaults to "info". */
  type?: CalloutTypes;
  /** Defaults to an icon for the type. `null` shows no icon. */
  icon?: BitwardenIcon | null;
  /** Defaults to a title for `warning` and `danger`. `null` shows no title. */
  title?: string | null;
  /** Without a title, a screen-reader name for this callout. */
  accessibleName?: string;
  /** `(dismiss)`: when set, the callout shows a close button. */
  onDismiss?: () => void;
  /** `[slot=title]`: rendered before the title text. */
  titleSlot?: ReactNode;
  /** `[slot=end]` */
  end?: ReactNode;
  children?: ReactNode;
};

/**
 * Information for the user, such as success or error messages, within the normal flow of a page.
 * Unlike a banner, which is global, a callout is contextual.
 */
export function Callout({
  type = "info",
  icon,
  title,
  accessibleName,
  onDismiss,
  titleSlot,
  end,
  children,
  ...rest
}: CalloutProps) {
  const { t } = useI18n();
  const [calloutId] = useState(() => nextId++);
  const titleId = `bit-callout-title-${calloutId}`;
  const dismissible = onDismiss != null;

  const shownIcon = icon === null ? undefined : icon || defaultIcon[type];
  const shownTitle =
    title === null
      ? undefined
      : title == null && defaultI18n[type] != null
        ? t(defaultI18n[type])
        : title;

  const accessibleLandmarkName = accessibleName ?? `${t("callout")} ${calloutId + 1}, ${type}`;

  const content = (
    <Typography variant="body2" className="tw-pr-4">
      {children}
    </Typography>
  );

  return (
    <bit-callout {...rest}>
      <aside
        className={cx(
          "tw-mb-4 tw-border tw-border-solid tw-rounded-xl tw-ps-4 tw-pe-2 tw-flex tw-flex-col tw-relative",
          variantClass[type],
          fgClass[type],
          // Angular checks the `title` input here, not the computed title.
          title ? "tw-pt-3 tw-pb-4" : "tw-py-2",
        )}
        aria-labelledby={shownTitle ? titleId : undefined}
        aria-label={!shownTitle ? accessibleLandmarkName : undefined}
      >
        <div className="tw-flex tw-flex-col tw-gap-2">
          <div className="tw-flex tw-justify-between">
            <div className={cx("tw-flex tw-gap-2 tw-items-baseline", dismissible && "tw-pt-1.5")}>
              {shownIcon && <Icon name={shownIcon} />}
              {shownTitle ? (
                <header id={titleId} className="tw-text-base tw-font-medium">
                  {titleSlot} {shownTitle}
                </header>
              ) : (
                content
              )}
            </div>
            {dismissible && (
              <IconButton
                type="button"
                icon="bwi-close"
                buttonType="subtleGhost"
                size="small"
                onClick={() => onDismiss()}
                className={cx("tw-shrink-0", fgClass[type])}
                label={t("close")}
              />
            )}
          </div>
          {shownTitle && content}
        </div>
        <div className="tw-flex tw-gap-3 [&>*]:tw-mt-4">{end}</div>
      </aside>
    </bit-callout>
  );
}
