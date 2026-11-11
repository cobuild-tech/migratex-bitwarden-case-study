import { ButtonHTMLAttributes, MouseEvent, Ref } from "react";

import { useAriaDisabledClickCapture } from "../a11y/aria-disabled-click-capture";
import { AsyncButtonProps, useButtonState } from "../async-actions/use-button-state";
import { ButtonType, getButtonColorStyles, useShowLoadingStyle } from "../shared/button-styles";
import { cx } from "../shared/cx";
import { useMergeRefs } from "../shared/merge-refs";
import { Spinner } from "../spinner/spinner";
import { TooltipPositionIdentifier, useTooltip } from "../tooltip/tooltip";

export type IconButtonSize = "default" | "xsmall" | "small" | "large";

const iconButtonSizes: Record<IconButtonSize, string[]> = {
  xsmall: ["tw-text-xl", "tw-size-6"],
  small: ["tw-text-xl", "tw-size-8"],
  default: ["tw-text-2xl", "tw-size-10"],
  large: ["tw-text-[2rem]", "tw-size-11"],
};

export type IconButtonProps = AsyncButtonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled" | "type"> & {
    /** `bitIconButton`: the `bwi-*` icon, also rendered as the `bitIconButton` attribute. */
    icon: string;
    /** Sets `aria-label`, and the tooltip when neither `tooltip` nor `title` is set. */
    label?: string;
    /** `bitTooltip`: tooltip content; wins over `title` and `label`. */
    tooltip?: string;
    tooltipPosition?: TooltipPositionIdentifier;
    ref?: Ref<HTMLButtonElement>;
    buttonType?: ButtonType;
    size?: IconButtonSize;
  };

/**
 * `button[bitIconButton]`: a button with only an icon. Spacing between icon buttons is .5rem.
 * It shows a tooltip from `tooltip`, else its `title`, else its `label`.
 */
export function IconButton({
  icon,
  label,
  buttonType = "primaryGhost",
  size = "default",
  loading,
  disabled,
  action,
  formButton,
  type,
  tooltip,
  tooltipPosition,
  ref,
  className,
  onClick,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  ...rest
}: IconButtonProps) {
  useAriaDisabledClickCapture();
  const {
    tooltip: tooltipElement,
    triggerRef,
    triggerProps,
  } = useTooltip({
    content: tooltip || rest.title || label || "",
    position: tooltipPosition,
    describedBy: rest["aria-describedby"],
  });
  const buttonRef = useMergeRefs(ref, triggerRef);
  const state = useButtonState({ loading, disabled, action, formButton, type });
  const showLoadingStyle = useShowLoadingStyle(state.loading);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    state.onActionClick?.(event);
  };

  return (
    <>
      <button
        {...rest}
        ref={buttonRef}
        aria-describedby={triggerProps["aria-describedby"]}
        onMouseEnter={(event) => {
          onMouseEnter?.(event);
          triggerProps.onMouseEnter();
        }}
        onMouseLeave={(event) => {
          onMouseLeave?.(event);
          triggerProps.onMouseLeave();
        }}
        onFocus={(event) => {
          onFocus?.(event);
          triggerProps.onFocus(event);
        }}
        onBlur={(event) => {
          onBlur?.(event);
          triggerProps.onBlur();
        }}
        type={type}
        {...{ biticonbutton: icon }}
        bit-aria-disable="true"
        aria-disabled={state.disabledAttr ? "true" : undefined}
        aria-label={label || rest["aria-label"]}
        className={cx(
          className,
          getButtonColorStyles({
            buttonType: buttonType || "secondary",
            isDisabled: showLoadingStyle || state.disabledAttr,
          }),
          "tw-relative tw-inline-block tw-align-middle tw-shrink-0",
          iconButtonSizes[size] || iconButtonSizes.default,
          size === "xsmall" ? "tw-rounded" : "tw-rounded-xl",
        )}
        onClick={handleClick}
      >
        <span className="tw-absolute tw-top-[50%] tw-left-[50%] tw-translate-x-[-50%] tw-translate-y-[-50%] tw-leading-[0px]">
          {showLoadingStyle ? (
            <Spinner size={size === "small" ? "sm" : "md"} />
          ) : (
            <i className={cx("bwi", icon, "!tw-m-0")} aria-hidden="true"></i>
          )}
        </span>
      </button>
      {tooltipElement}
    </>
  );
}
