import { createContext, useContext, useLayoutEffect } from "react";

/**
 * `BitFormControlAbstraction`: what a checkbox, radio or switch tells the `bit-form-control` or
 * `bit-form-control-card` around it.
 */
export type FormControlChildState = {
  disabled: boolean;
  required: boolean;
  hasError: boolean;
  error: [string, any];
  inputId: string;
};

export type FormControlHostContextValue = {
  register: (state: FormControlChildState | undefined) => void;
};

export const FormControlHostContext = createContext<FormControlHostContextValue | null>(null);

/** Reports a control's state to the surrounding form control or card, like `contentChild` does. */
export function useRegisterFormControlChild(state: FormControlChildState) {
  const host = useContext(FormControlHostContext);
  const register = host?.register;
  const { disabled, required, hasError, error, inputId } = state;
  const [errorKey, errorPayload] = error;
  useLayoutEffect(() => {
    register?.({ disabled, required, hasError, error: [errorKey, errorPayload], inputId });
  }, [register, disabled, required, hasError, errorKey, errorPayload, inputId]);
  useLayoutEffect(() => () => register?.(undefined), [register]);
}

/** The ids a control inside a `bit-form-control-card` points its aria attributes at. */
export type FormControlCardContextValue = {
  labelId: string;
  effectiveErrorId: string;
  effectiveHintId: string | null;
};

export const FormControlCardContext = createContext<FormControlCardContextValue | null>(null);

export function useFormControlCard(): FormControlCardContextValue | null {
  return useContext(FormControlCardContext);
}

/** `aria-labelledby`/`aria-describedby` for a control inside a card; nulls outside one. */
export function cardAria(card: FormControlCardContextValue | null) {
  if (!card) {
    return { labelledBy: undefined, describedBy: undefined };
  }
  return {
    labelledBy: card.labelId,
    describedBy:
      [card.effectiveErrorId, card.effectiveHintId].filter(Boolean).join(" ") || undefined,
  };
}

/** What `bit-form-control-group`/`bit-radio-group` shares with its checkboxes and radios. */
export type FormControlGroupContextValue = {
  name: string | undefined;
  block: boolean;
  errorId: string;
  hintId: string | undefined;
  selectedValues: unknown[];
  groupDisabled: boolean;
  onItemChange: (value: unknown) => void;
  onBlur: () => void;
  registerRadioChild: () => void;
};

export const FormControlGroupContext = createContext<FormControlGroupContextValue | null>(null);

export function useFormControlGroup(): FormControlGroupContextValue | null {
  return useContext(FormControlGroupContext);
}
