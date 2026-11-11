import { createContext, useContext } from "react";

import { ControlState } from "./control-state";

export type InputTypes =
  | "text"
  | "password"
  | "number"
  | "datetime-local"
  | "email"
  | "checkbox"
  | "search"
  | "file"
  | "date"
  | "time";

/**
 * What `bit-form-field` and the control inside it share. In Angular the field reads the projected
 * `BitFormFieldControlDirective`; here the field owns that state and the control reads it.
 */
export type FormFieldContextValue = {
  /** The control's id; the field's `<label for>` points at it. */
  id: string;
  ariaDescribedBy: string | undefined;
  /** The projected hint's id, whether or not it is showing. */
  hintId: string | undefined;
  required: boolean;
  readOnly: boolean;
  hasError: boolean;
  control: ControlState | undefined;
  /** Set by `PasswordInputToggle`; wins over the input's own `type`. */
  typeOverride: InputTypes | undefined;
  spellcheckOverride: boolean | undefined;
  /** The input reports its own `type`, so `PasswordInputToggle` can start from it. */
  registerType: (type: InputTypes | undefined) => void;
  inputType: InputTypes | undefined;
  setOverrides: (type: InputTypes | undefined, spellcheck: boolean | undefined) => void;
  /** Lets composite controls point the field label at their inner focus target. */
  setLabelForId: (id: string | undefined) => void;
};

export const FormFieldContext = createContext<FormFieldContextValue | null>(null);

/** The surrounding `FormField`, or `null` outside one. */
export function useFormField(): FormFieldContextValue | null {
  return useContext(FormFieldContext);
}

/** Lets a `Hint` tell the field (or card, or group) around it its id, for `aria-describedby`. */
export const HintIdContext = createContext<((id: string | undefined) => void) | null>(null);
