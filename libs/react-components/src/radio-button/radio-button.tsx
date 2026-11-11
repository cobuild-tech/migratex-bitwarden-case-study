import { InputHTMLAttributes, ReactNode, Ref, useLayoutEffect, useState } from "react";

import { ControlState, controlHasError, firstError } from "../form-field/control-state";
import { FormControl } from "../form-control/form-control";
import {
  cardAria,
  useFormControlCard,
  useFormControlGroup,
  useRegisterFormControlChild,
} from "../form-control/form-control-context";
import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

let nextId = 0;
let nextButtonId = 0;

/**
 * The radio control's own rendering. Exported so a surface that can't host this component
 * still draws the same control from the same definition.
 */
export const radioInputClasses = [
  "tw-appearance-none",
  /**
   * tailwind's outline-none does not fully remove it because it supports forced colors mode, so
   * we need to do it manually
   */
  "focus-visible:[outline:none]",
  "tw-relative",
  "tw-transition",
  "tw-cursor-pointer",
  "tw-inline-block",
  "tw-w-6",
  "tw-h-6",
  "tw-rounded-full",
  "tw-flex-none", // Flexbox fix for bit-form-control
  "hover:tw-bg-bg-hover",
  "focus-visible:tw-bg-bg-hover",
  "[&>label:hover]:tw-bg-bg-hover",
  "disabled:hover:tw-bg-transparent",
  "disabled:[&>label:hover]:!tw-bg-transparent",

  "hover:before:tw-border-2",
  "[&>label:hover]:before:tw-border-2",
  "focus-visible:before:tw-border-2",
  "[&>label:focus-visible]:before:tw-border-2",

  // if it exists, the parent form control handles focus
  "[&:not(bit-form-control_*,bit-form-control-card_*)]:focus-visible:before:tw-ring-2",
  "[&:not(bit-form-control_*,bit-form-control-card_*)]:focus-visible:before:tw-ring-offset-2",
  "[&:not(bit-form-control_*,bit-form-control-card_*)]:focus-visible:before:tw-ring-border-focus",
  // use outline instead of unsupported ring for forced colors mode
  "[&:not(bit-form-control_*,bit-form-control-card_*)]:focus-visible:forced-colors:tw-outline-none",

  "tw-transition-colors",
  "before:tw-content-['']",
  "before:tw-block",
  "before:tw-inset-1",
  "before:tw-absolute",
  "before:tw-size-4",
  "before:tw-rounded-full",
  "before:tw-border",
  "before:tw-border-solid",
  "before:tw-border-border-strong",
  "before:tw-box-border",
  "before:tw-bg-bg-tertiary",

  "after:tw-content-['']",
  "after:tw-block",
  "after:tw-absolute",
  "after:tw-inset-2",
  "after:tw-size-2",
  "after:tw-box-border",
  "after:tw-rounded-full",

  "disabled:tw-cursor-auto",
  "disabled:tw-pointer-events-none",
  "disabled:tw-bg-transparent",
  "disabled:before:tw-bg-bg-inactive",
  "disabled:before:tw-border-border-base",

  "checked:hover:tw-bg-transparent",
  "checked:focus-visible:tw-bg-transparent",

  "checked:after:tw-bg-bg-brand",
  // forced-colors strips the background; use CanvasText so the svg stays visible
  "forced-colors:checked:after:tw-bg-[CanvasText]",

  "checked:before:tw-border-2",
  "checked:before:tw-border-border-brand",

  "checked:disabled:after:tw-bg-fg-inactive",
  "checked:disabled:hover:before:tw-border-border-base",
];

export type RadioInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value"> & {
  /** The value the surrounding `FormControlGroup` takes when this radio is chosen. */
  value?: unknown;
  /** The control's state, when the radio is bound on its own. */
  control?: ControlState;
  ref?: Ref<HTMLInputElement>;
};

/** `input[type=radio][bitRadio]` */
export function RadioInput({
  id: idProp,
  value,
  control,
  disabled: disabledProp = false,
  className,
  onChange,
  onBlur,
  ...rest
}: RadioInputProps) {
  const [generatedId] = useState(() => `bit-radio-input-${nextId++}`);
  const id = idProp ?? generatedId;
  const group = useFormControlGroup();
  const card = useFormControlCard();

  const registerRadioChild = group?.registerRadioChild;
  useLayoutEffect(() => {
    registerRadioChild?.();
  }, [registerRadioChild]);

  const disabled =
    disabledProp || control?.status === "DISABLED" || !!group?.groupDisabled || false;

  useRegisterFormControlChild({
    disabled,
    required: !!control?.requiredTrue,
    hasError: controlHasError(control),
    error: firstError(control),
    inputId: id,
  });

  const aria = cardAria(card);

  return (
    <input
      {...rest}
      {...{ bitradio: "" }}
      type="radio"
      id={id}
      checked={group?.selectedValues.includes(value) ?? false}
      disabled={disabled}
      name={group?.name ?? rest.name}
      aria-labelledby={aria.labelledBy ?? rest["aria-labelledby"]}
      aria-describedby={aria.describedBy ?? rest["aria-describedby"]}
      className={cx(className, radioInputClasses)}
      onChange={(event) => {
        onChange?.(event);
        group?.onItemChange(value);
      }}
      onBlur={(event) => {
        onBlur?.(event);
        group?.onBlur();
      }}
    />
  );
}

export type RadioButtonProps = HostAttributes & {
  value?: unknown;
  disabled?: boolean;
  /** `<bit-label>` */
  label?: ReactNode;
  /** `<bit-hint>` */
  hint?: ReactNode;
  className?: string;
};

/**
 * `<bit-radio-button>`.
 *
 * @deprecated Use `FormControl` or `FormControlCard` with a `RadioInput` directly.
 */
export function RadioButton({
  id: idProp,
  value,
  disabled = false,
  label,
  hint,
  className,
  ...rest
}: RadioButtonProps) {
  const [generatedId] = useState(() => `bit-radio-button-${nextButtonId++}`);
  const id = idProp ?? generatedId;
  const group = useFormControlGroup();
  const block = group?.block ?? false;

  return (
    <bit-radio-button
      {...rest}
      id={id}
      className={cx(className, "[&_bit-hint]:tw-mt-0", block ? "tw-block" : "tw-inline-block")}
    >
      <FormControl inline={!block} disableMargin label={label} hint={hint}>
        <RadioInput id={`${id}-input`} value={value} disabled={disabled} />
      </FormControl>
    </bit-radio-button>
  );
}
