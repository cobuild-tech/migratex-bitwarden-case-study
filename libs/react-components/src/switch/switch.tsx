import { ChangeEvent, useState } from "react";

import { useAriaDisabledClickCapture } from "../a11y/aria-disabled-click-capture";
import { ControlState, controlHasError, firstError } from "../form-field/control-state";
import {
  cardAria,
  useFormControlCard,
  useRegisterFormControlChild,
} from "../form-control/form-control-context";
import { Icon } from "../icon/icon";
import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

let nextId = 0;

export type SwitchProps = Omit<HostAttributes, "onChange"> & {
  /** Whether the switch is on. Uncontrolled when omitted. */
  selected?: boolean;
  onChange?: (selected: boolean) => void;
  /** Marks the control touched, after each change. */
  onBlur?: () => void;
  disabled?: boolean;
  control?: ControlState;
  className?: string;
};

/**
 * `<bit-switch>`: toggles between two states. Its action takes place immediately; don't use it
 * in a form that is saved with a submit button.
 */
export function Switch({
  id: idProp,
  selected: selectedProp,
  onChange,
  onBlur,
  disabled: disabledInput = false,
  control,
  className,
  ...rest
}: SwitchProps) {
  useAriaDisabledClickCapture();
  const [generatedId] = useState(() => `bit-switch-${nextId++}`);
  const id = idProp ?? generatedId;
  const inputId = `${id}-input`;
  const card = useFormControlCard();
  const size = card ? "large" : "base";
  const [ownSelected, setOwnSelected] = useState(false);
  const selected = selectedProp ?? ownSelected;
  const disabled = disabledInput || control?.status === "DISABLED" || false;

  useRegisterFormControlChild({
    disabled,
    required: !!control?.requiredTrue,
    hasError: controlHasError(control),
    error: firstError(control),
    inputId,
  });

  const aria = cardAria(card);

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const checked = event.target.checked;
    setOwnSelected(checked);
    onChange?.(checked);
    onBlur?.();
  };

  return (
    <bit-switch
      {...rest}
      id={id}
      aria-disabled={disabled ? "true" : "false"}
      bit-aria-disable="true"
      className={className}
    >
      <div className="tw-p-[3px] tw-relative">
        <span
          className={cx(
            // outline supports forced-colors mode
            "tw-outline-none tw-flex tw-relative tw-shrink-0 tw-rounded-full tw-text-fg-brand after:tw-transition-[background-color] after:tw-absolute after:tw-inset-0 after:tw-rounded-full after:tw-size-full",
            size === "large" ? "!tw-w-11 !tw-h-6" : "!tw-w-8 tw-h-[1.125rem]",
            disabled
              ? // design calls for using a bg color as a text color which the config does not allow
                "tw-bg-bg-inactive tw-text-[var(--color-bg-inactive)]"
              : selected
                ? "tw-bg-bg-brand [&:has(input:focus-visible)]:after:tw-bg-bg-brand-strong [&:has(input:focus-visible)]:tw-text-fg-brand-strong [label:hover_&]:after:tw-bg-bg-brand-strong [label:hover_&]:tw-text-fg-brand-strong"
                : "tw-bg-bg-gray [&:has(input:focus-visible)]:after:tw-bg-bg-gray-strong [label:hover_&]:after:tw-bg-bg-gray-strong",
          )}
        >
          <input
            type="checkbox"
            role="switch"
            id={inputId}
            checked={selected}
            aria-disabled={disabled ? "true" : "false"}
            aria-labelledby={aria.labelledBy}
            aria-describedby={aria.describedBy}
            onChange={onInputChange}
            className="tw-sr-only tw-absolute tw-size-full"
          />
          <span
            className={cx(
              // outline supports forced-colors mode
              "tw-outline-none tw-flex tw-items-center tw-justify-center tw-absolute tw-z-[2] tw-block tw-bg-text-alt2 tw-rounded-full tw-shadow-md tw-transform tw-transition-transform",
              size === "large"
                ? "tw-size-[1.125rem] tw-top-[3px] tw-start-[3px]"
                : "tw-size-3.5 tw-top-[2px] tw-start-[2px]",
              size === "large" &&
                selected &&
                "tw-translate-x-[calc(theme(spacing.11)_-_(1.125rem_+_6px))] rtl:-tw-translate-x-[calc(theme(spacing.11)_-_(1.125rem_+_6px))]",
              size === "base" &&
                selected &&
                "tw-translate-x-[calc(theme(spacing.8)_-_(.875rem_+_4px))] rtl:-tw-translate-x-[calc(theme(spacing.8)_-_(.875rem_+_4px))]",
              // design calls for using a fg color as a bg color which the config does not allow
              disabled && selected && "tw-bg-[var(--color-fg-inactive)]",
            )}
          >
            <Icon
              name="bwi-check"
              className={cx(
                "tw-transition-opacity",
                selected ? "tw-opacity-100" : "tw-opacity-0",
                size === "large" ? "tw-text-[.875rem]" : "tw-text-[.75rem]",
              )}
            />
          </span>
        </span>
      </div>
    </bit-switch>
  );
}
