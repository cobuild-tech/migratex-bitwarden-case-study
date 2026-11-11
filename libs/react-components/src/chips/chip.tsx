import {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  createElement,
  MouseEvent,
  ReactNode,
  Ref,
} from "react";

import { useI18n } from "@bitwarden/react-core";

import type { BitwardenIcon } from "../shared/icon";

import { useAriaDisabledClickCapture } from "../a11y/aria-disabled-click-capture";
import { Icon } from "../icon/icon";
import { cx } from "../shared/cx";
import { HostAttributes } from "../shared/host-elements";

import { baseChipClasses, ChipSize, ChipVariant } from "./base-chip";

type ChipContentProps = {
  startIcon?: BitwardenIcon;
  endIcon?: BitwardenIcon;
  size?: ChipSize;
  /** `[slot=start]` */
  start?: ReactNode;
  /** `[slot=end]` */
  end?: ReactNode;
  children?: ReactNode;
};

/** `<bit-chip-content>`: the shared chip layout. Internal to the CL, as in Angular. */
export function ChipContent({
  startIcon,
  endIcon,
  size = "large",
  start,
  end,
  children,
}: ChipContentProps) {
  return (
    <bit-chip-content
      className={cx(
        "tw-inline-flex tw-min-w-0 tw-w-full tw-max-w-full tw-items-center tw-justify-between",
        (size || "large") === "large" ? "tw-gap-1.5" : "tw-gap-1",
      )}
    >
      {start}
      {startIcon && <Icon name={startIcon} className="tw-text-base/5" />}
      <span className="tw-text-start tw-truncate tw-leading-5 tw-min-w-0 tw-flex-1">
        {children}
      </span>
      {endIcon && <Icon name={endIcon} className="tw-text-base/5" />}
      {end}
    </bit-chip-content>
  );
}

type ChipDismissButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled"> & {
  disabled?: boolean;
  size?: ChipSize;
};

/** `button[bit-chip-dismiss-button]`. Internal to the CL, as in Angular. */
export function ChipDismissButton({
  disabled = false,
  size = "large",
  className,
  ...rest
}: ChipDismissButtonProps) {
  useAriaDisabledClickCapture();
  return (
    <button
      {...rest}
      {...{ "bit-chip-dismiss-button": "" }}
      bit-aria-disable="true"
      aria-disabled={disabled ? "true" : undefined}
      className={cx(
        className,
        "tw-bg-transparent hover:tw-bg-bg-hover focus-visible:tw-bg-bg-hover tw-outline-none tw-rounded-md tw-p-0.5 tw-text-[color:inherit] tw-text-[length:inherit] tw-border-solid tw-border tw-border-transparent tw-flex tw-items-center tw-justify-center focus-visible:tw-ring-2 tw-ring-border-focus hover:aria-disabled:tw-bg-transparent focus-visible:aria-disabled:tw-bg-transparent",
        size === "small" ? "tw-text-xs tw-size-4" : "tw-text-sm tw-size-5",
        disabled && "tw-cursor-not-allowed",
      )}
    >
      <Icon name="bwi-close" />
    </button>
  );
}

export type ChipProps = HostAttributes & {
  label?: string;
  startIcon?: BitwardenIcon;
  size?: ChipSize;
  disabled?: boolean;
  /** Accessible name for the dismiss button, when it should differ from `label`. */
  accessibleName?: string;
  /** Called when the dismiss button is clicked. Not called while the chip is disabled. */
  onDismiss?: () => void;
  ref?: Ref<HTMLElement>;
};

/**
 * `<bit-chip>`: a user-provided value, entity, or selection that can be removed.
 *
 * Angular's `getFocusTarget()` (the `FocusableElement` provider) has no counterpart yet; it is
 * used by chip-group, which arrives in u08.
 */
export function Chip({
  label = "",
  startIcon,
  size = "large",
  disabled = false,
  accessibleName,
  onDismiss,
  className,
  ...rest
}: ChipProps) {
  const { t } = useI18n();
  useAriaDisabledClickCapture();

  const handleDismiss = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!disabled) {
      onDismiss?.();
    }
  };

  return (
    <bit-chip
      {...rest}
      bit-aria-disable="true"
      aria-disabled={disabled ? "true" : undefined}
      className={cx(className, baseChipClasses({ size, hasTrailingIcon: true }))}
    >
      <ChipContent
        startIcon={startIcon}
        size={size}
        end={
          <ChipDismissButton
            slot="end"
            type="button"
            aria-label={t("removeItem", accessibleName ?? label)}
            disabled={disabled}
            onClick={handleDismiss}
            size={size}
          />
        }
      >
        {label}
      </ChipContent>
    </bit-chip>
  );
}

type ChipActionOwnProps = {
  label?: string;
  startIcon?: BitwardenIcon;
  variant?: ChipVariant;
  size?: ChipSize;
  disabled?: boolean;
  maxWidthClass?: `tw-max-w-${string}`;
  ref?: Ref<HTMLElement>;
};

export type ChipActionProps =
  | ({ as?: "button" } & ChipActionOwnProps &
      Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled">)
  | ({ as: "a" } & ChipActionOwnProps & AnchorHTMLAttributes<HTMLAnchorElement>);

/** `button[bit-chip-action]` / `a[bit-chip-action]`: triggers one contextual action. */
export function ChipAction({
  as = "button",
  label = "",
  startIcon,
  variant = "primary",
  size = "large",
  disabled = false,
  maxWidthClass,
  className,
  ...rest
}: ChipActionProps) {
  useAriaDisabledClickCapture();
  return createElement(
    as,
    {
      ...rest,
      "bit-chip-action": "",
      "bit-aria-disable": "true",
      "aria-disabled": disabled ? "true" : undefined,
      className: cx(className, baseChipClasses({ variant, size, maxWidthClass })),
    },
    <ChipContent startIcon={startIcon} size={size}>
      {label}
    </ChipContent>,
  );
}
