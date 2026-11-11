import { AnchorHTMLAttributes, ButtonHTMLAttributes, createElement, MouseEvent } from "react";

import type { BitwardenIcon } from "../shared/icon";

import { useAriaDisabledClickCapture } from "../a11y/aria-disabled-click-capture";
import { AsyncButtonProps, useButtonState } from "../async-actions/use-button-state";
import { ButtonType, getButtonColorStyles, useShowLoadingStyle } from "../shared/button-styles";
import { cx } from "../shared/cx";
import { Spinner } from "../spinner/spinner";

export type ButtonSize = "default" | "small" | "large";

const buttonSizeStyles: Record<ButtonSize, string[]> = {
  // 1px to account for 1px border. This ensures the overall size of the button remains consistent with icon buttons
  small: [
    "tw-pt-[calc(theme(spacing.2)_-_1px)]",
    "tw-pb-[calc(theme(spacing.2)_-_1px)]",
    "tw-px-3",
    "tw-text-xs/4",
  ],
  // 625rem = spacing2.5. I could not use the value directly in the calc
  default: [
    "tw-pt-[calc(0.625rem_-_1px)]",
    "tw-pb-[calc(0.625rem_-_1px)]",
    "tw-px-4",
    "tw-text-sm/5",
  ],
  large: [
    "tw-pt-[calc(theme(spacing.3)_-_1px)]",
    "tw-pb-[calc(theme(spacing.3)_-_1px)]",
    "tw-px-4",
    "tw-text-base/6",
  ],
};

type ButtonOwnProps = AsyncButtonProps & {
  buttonType?: ButtonType;
  size?: ButtonSize;
  block?: boolean;
  /** Bitwarden icon displayed **before** the label. */
  startIcon?: BitwardenIcon;
  /** Bitwarden icon (`bwi-*`) displayed **after** the label. */
  endIcon?: BitwardenIcon;
};

export type ButtonProps =
  | ({ as?: "button" } & ButtonOwnProps &
      Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled" | "type">)
  | ({ as: "a" } & ButtonOwnProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "type">);

/** `button[bitButton]` / `a[bitButton]`. */
export function Button({
  as = "button",
  buttonType = "secondary",
  size = "default",
  block = false,
  startIcon,
  endIcon,
  loading,
  disabled,
  action,
  formButton,
  type,
  className,
  onClick,
  children,
  ...rest
}: ButtonProps) {
  useAriaDisabledClickCapture();
  const state = useButtonState({ loading, disabled, action, formButton, type });
  const showLoadingStyle = useShowLoadingStyle(state.loading);

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    (onClick as ((e: MouseEvent<HTMLElement>) => void) | undefined)?.(event);
    state.onActionClick?.(event);
  };

  return createElement(
    as,
    {
      ...rest,
      ...(as === "button" ? { type } : {}),
      bitbutton: "",
      "bit-aria-disable": "true",
      "aria-disabled": state.disabledAttr ? "true" : undefined,
      className: cx(
        className,
        getButtonColorStyles({
          buttonType: buttonType || "secondary",
          isDisabled: showLoadingStyle || state.disabledAttr,
        }),
        "tw-rounded-xl",
        block ? ["tw-w-full", "tw-block"] : "tw-inline-block",
        buttonSizeStyles[size] || buttonSizeStyles.default,
      ),
      onClick: handleClick,
    },
    <span className="tw-relative tw-flex tw-items-center tw-justify-center">
      <span className={cx("tw-flex tw-items-center tw-gap-2", showLoadingStyle && "tw-invisible")}>
        {startIcon && <i className={cx("bwi", startIcon)}></i>}
        <div>{children}</div>
        {endIcon && <i className={cx("bwi", endIcon)}></i>}
      </span>
      {showLoadingStyle && (
        <span className="tw-absolute tw-inset-0 tw-flex tw-items-center tw-justify-center">
          <Spinner size={size === "small" ? "sm" : "md"} />
        </span>
      )}
    </span>,
  );
}
