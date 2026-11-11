import { ReactNode, useCallback, useEffect, useRef } from "react";
import { FieldValues, FormProvider, useForm, UseFormProps, UseFormReturn } from "react-hook-form";

import { FunctionReturningAwaitable } from "../async-actions/async-action";
import { SubmitForm, SubmitFormProps } from "../async-actions/submit-form";

import { markAllAsTouched } from "./control-state";

/**
 * The React counterpart of `DirtyFormService`: every mounted `BitForm` registers here, so a
 * caller (an unsaved-changes prompt) can ask whether any form has unsaved changes.
 */
const registeredForms = new Set<() => boolean>();

export const DirtyForms = Object.freeze({
  hasDirtyForm(): boolean {
    for (const isDirty of registeredForms) {
      if (isDirty()) {
        return true;
      }
    }
    return false;
  },
});

export type BitFormApi<T extends FieldValues> = UseFormReturn<T> & {
  /** `FormGroup.markAllAsTouched()`: shows every field's error. */
  markAllAsTouched: () => void;
};

/**
 * `useForm` from react-hook-form, plus `markAllAsTouched`. Pair it with `BitForm` and bind
 * fields with `useBitField`.
 */
export function useBitForm<T extends FieldValues = FieldValues>(
  props?: UseFormProps<T>,
): BitFormApi<T> {
  const form = useForm<T>(props);
  const control = form.control;
  const markAll = useCallback(() => markAllAsTouched(control), [control]);
  return { ...form, markAllAsTouched: markAll };
}

export type BitFormProps<T extends FieldValues> = Omit<
  SubmitFormProps,
  "onSubmit" | "formDisabled" | "formStatus"
> & {
  form: BitFormApi<T>;
  /**
   * `[bitSubmit]`: called on every submit, valid or not, as with Angular's `ngSubmit`. Check
   * `form.formState.isValid` (or call `form.trigger()`) and `markAllAsTouched()` in it.
   */
  onSubmit: FunctionReturningAwaitable;
  children?: ReactNode;
};

/**
 * `<form [formGroup] [bitSubmit]>` for a react-hook-form form: provides the form to `useBitField`,
 * runs `onSubmit` with `SubmitForm`'s loading and disabled handling, follows the form's disabled
 * state, and registers with `DirtyForms` while mounted.
 */
export function BitForm<T extends FieldValues>({
  form,
  onSubmit,
  children,
  ...rest
}: BitFormProps<T>) {
  const { isDirty, disabled, isValidating, isValid } = form.formState;
  // Angular's `FormGroup.status`, so a VALID/INVALID change also resets `disabled` mid-submit.
  const formStatus = disabled
    ? "DISABLED"
    : isValidating
      ? "PENDING"
      : isValid
        ? "VALID"
        : "INVALID";
  const dirtyRef = useRef(isDirty);
  useEffect(() => {
    dirtyRef.current = isDirty;
  }, [isDirty]);
  useEffect(() => {
    const check = () => dirtyRef.current;
    registeredForms.add(check);
    return () => {
      registeredForms.delete(check);
    };
  }, []);

  return (
    <FormProvider {...form}>
      <SubmitForm {...rest} onSubmit={onSubmit} formStatus={formStatus}>
        {children}
      </SubmitForm>
    </FormProvider>
  );
}
