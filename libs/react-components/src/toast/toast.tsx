import { useI18n } from "@bitwarden/react-core";

import { IconButton } from "../icon-button/icon-button";
import { cx } from "../shared/cx";
import { HostAttributes } from "../shared/host-elements";
import { Typography } from "../typography/typography";

export type ToastVariant = "success" | "error" | "info" | "warning";

const variants: Record<ToastVariant, { icon: string; bgColor: string }> = {
  success: { icon: "bwi-check-circle", bgColor: "tw-bg-success-100" },
  error: { icon: "bwi-error", bgColor: "tw-bg-danger-100" },
  info: { icon: "bwi-info-circle", bgColor: "tw-bg-info-100" },
  warning: { icon: "bwi-exclamation-triangle", bgColor: "tw-bg-warning-100" },
};

/**
 * Given a toast message, the ideal timeout: a minimum of 5 seconds plus 1 second per 120 words.
 */
export const calculateToastTimeout = (message: string | string[]): number => {
  const paragraphs = Array.isArray(message) ? message : [message];
  const numWords = paragraphs
    .map((paragraph) => paragraph.split(/\s+/).filter((word) => word !== ""))
    .flat().length;
  return 5000 + Math.floor(numWords / 120) * 1000;
};

export type ToastProps = HostAttributes & {
  variant?: ToastVariant;
  /** Pass an array to render several paragraphs. */
  message: string | string[];
  title?: string;
  /** The progress bar's width, 0–100. */
  progressWidth?: number;
  /** The close button was pressed. */
  onClose?: () => void;
};

/** `<bit-toast>`: one toast's content. Toasts are shown with {@link ToastService}. */
export function Toast({
  variant = "info",
  message,
  title,
  progressWidth = 0,
  onClose,
  ...rest
}: ToastProps) {
  const { t } = useI18n();
  const messages = Array.isArray(message) ? message : [message];
  return (
    <bit-toast {...rest}>
      <div
        className={cx(
          "tw-mb-1 tw-min-w-[--bit-toast-width] tw-text-main tw-flex tw-flex-col tw-justify-between tw-rounded-md tw-pointer-events-auto tw-cursor-default tw-overflow-hidden tw-shadow-lg",
          variants[variant].bgColor,
        )}
        role={variant === "error" ? "alert" : undefined}
      >
        <div className="tw-flex tw-items-center tw-gap-4 tw-px-2 tw-pb-1 tw-pt-2">
          <i
            aria-hidden="true"
            className={cx("bwi tw-text-xl tw-py-1.5 tw-px-2.5", variants[variant].icon)}
          ></i>
          <div>
            <span className="tw-sr-only">{t(variant)}</span>
            {title && (
              <p data-testid="toast-title" className="tw-font-medium tw-mb-0">
                {title}
              </p>
            )}
            {messages.map((m) => (
              <Typography
                key={m}
                as="p"
                variant="body2"
                data-testid="toast-message"
                className="tw-mb-2 last:tw-mb-0"
              >
                {m}
              </Typography>
            ))}
          </div>
          {/* Overriding hover and focus-visible colors for a11y against colored background */}
          <IconButton
            className="tw-ms-auto hover:tw-border-text-main focus-visible:before:tw-ring-text-main"
            icon="bwi-close"
            buttonType="primaryGhost"
            type="button"
            size="small"
            onClick={() => onClose?.()}
            label={t("close")}
          />
        </div>
        <div
          className="tw-h-1 tw-w-full tw-bg-text-main/30"
          style={{ width: progressWidth + "%" }}
        ></div>
      </div>
    </bit-toast>
  );
}
