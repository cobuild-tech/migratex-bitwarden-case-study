import { ReactNode, useMemo } from "react";
import { of } from "rxjs";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { useI18n, useObservable, useOptionalService } from "@bitwarden/react-core";

import type { BitwardenIcon } from "../shared/icon";

import { IconButton } from "../icon-button/icon-button";
import { IconTile } from "../icon-tile/icon-tile";
import { cx } from "../shared/cx";
import { HostAttributes } from "../shared/host-elements";
import { Typography } from "../typography/typography";

export type BannerVariant = "primary" | "success" | "warning" | "danger";

const defaultIcon: Record<BannerVariant, BitwardenIcon> = {
  primary: "bwi-info-circle",
  success: "bwi-star",
  warning: "bwi-exclamation-triangle",
  danger: "bwi-error",
};

const bannerColors: Record<BannerVariant, string> = {
  primary: "tw-bg-bg-brand-softer tw-border-b-border-brand-soft",
  success: "tw-bg-bg-success-soft tw-border-b-border-success-soft",
  warning: "tw-bg-bg-warning-soft tw-border-b-border-warning-soft",
  danger: "tw-bg-bg-danger-soft tw-border-b-border-danger-soft",
};

export type BannerProps = HostAttributes & {
  variant?: BannerVariant;
  /** Shown above the body text. When set, the actions slot shows and the layout expands. */
  title?: string | null;
  /** Defaults to an icon for the variant. `null` shows no icon. */
  icon?: BitwardenIcon | null;
  /** Use `role="status"` and `aria-live="polite"`. */
  useAlertRole?: boolean;
  /** `(dismiss)`: when set, the banner shows a close button. */
  onDismiss?: () => void;
  /** `[slot='actions']` */
  actions?: ReactNode;
  children?: ReactNode;
};

/**
 * A prominent, page-level message. Always dismissible, never on a timeout; avoid stacking them.
 */
export function Banner({
  variant = "primary",
  title,
  icon,
  useAlertRole = true,
  onDismiss,
  actions,
  className,
  children,
  ...rest
}: BannerProps) {
  const { t } = useI18n();
  const configService = useOptionalService(ConfigService);
  // remove when VFO1 flag is removed
  const vfo1$ = useMemo(
    () => configService?.getFeatureFlag$(FeatureFlag.VFO1Foundation) ?? of(false),
    [configService],
  );
  const vfo1Enabled = useObservable(vfo1$, false);

  const dismissible = onDismiss != null;
  const displayIcon = icon === null ? null : (icon ?? defaultIcon[variant]);

  const closeButton = (extraClass?: string) => (
    <IconButton
      type="button"
      icon="bwi-close"
      buttonType="primaryGhost"
      size="small"
      onClick={() => onDismiss?.()}
      label={t("close")}
      className={extraClass}
      data-testid="bit-banner-close-btn"
    />
  );

  return (
    <bit-banner
      {...rest}
      className={cx(
        className,
        "tw-@container tw-flex tw-flex-col",
        // Account for bit-layout's padding
        "[bit-layout_&]:-tw-mt-6 [bit-layout_&]:tw-pb-6",
        vfo1Enabled
          ? [
              "[bit-layout_&]:-tw-mx-10",
              // bit-layout zeroes <main>'s top padding when the page renders a bit-header, leaving
              // the -mt-6 above nothing to cancel. Inside a bit-page the -mt-6 still cancels that
              // element's own py-6, so this only applies to banners projected straight into <main>.
              "[bit-layout_main:has(bit-header)_&]:tw-mt-0",
              "[bit-layout:has(bit-header)_&]:tw-pb-0",
            ]
          : "[bit-layout_&]:-tw-mx-8",
      )}
    >
      <div
        className={cx(
          "tw-relative tw-border-solid tw-border-b tw-border-0 tw-p-4",
          bannerColors[variant],
        )}
        role={useAlertRole ? "status" : undefined}
        aria-live={useAlertRole ? "polite" : undefined}
      >
        {title ? (
          <div>
            <div className="tw-flex tw-gap-3 tw-w-full">
              {displayIcon && (
                <>
                  {/* Two tiles because `size` can't follow a container query: sm below @3xl, lg above. */}
                  <IconTile
                    icon={displayIcon}
                    variant={variant}
                    size="sm"
                    className="@3xl:tw-hidden"
                    aria-hidden="true"
                  />
                  <IconTile
                    icon={displayIcon}
                    variant={variant}
                    size="lg"
                    className="tw-hidden @3xl:tw-block"
                    aria-hidden="true"
                  />
                </>
              )}
              <div className="tw-flex tw-flex-col tw-gap-3 @3xl:tw-flex-row tw-pe-6 @3xl:tw-pe-0 tw-w-full">
                <div className="@3xl:tw-me-auto">
                  <div className="!tw-text-sm @3xl:!tw-text-lg tw-text-main tw-font-medium @3xl:!tw-leading-6">
                    {title}
                  </div>
                  <Typography as="span" variant="body2" className="tw-max-w-[800px]">
                    {children}
                  </Typography>
                </div>
                <div className="empty:tw-hidden tw-flex tw-gap-3 tw-items-start tw-shrink-0">
                  {actions}
                </div>
                {dismissible && closeButton("tw-hidden @3xl:tw-block")}
              </div>
              {dismissible && (
                <div className="tw-absolute tw-end-2 tw-top-2 tw-block @3xl:tw-hidden">
                  {closeButton()}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className={dismissible ? "tw-pe-6" : ""}>
            <div className="tw-flex tw-items-start tw-gap-3 @3xl:tw-justify-center">
              {displayIcon && (
                <IconTile icon={displayIcon} variant={variant} size="sm" aria-hidden="true" />
              )}
              <Typography as="span" variant="body2" className="tw-mt-0.5 tw-max-w-[800px]">
                {children}
              </Typography>
            </div>
            {dismissible && <div className="tw-absolute tw-end-2 tw-top-3">{closeButton()}</div>}
          </div>
        )}
      </div>
    </bit-banner>
  );
}
