import { useState, useSyncExternalStore } from "react";
import {
  FieldPath,
  FieldValues,
  RegisterOptions,
  useController,
  UseControllerProps,
  useFormContext,
  UseControllerReturn,
} from "react-hook-form";

import { runValidators, ValidationErrors, ValidatorFn, Validators } from "./validators";

/**
 * What the CL's form components read from Angular's `NgControl`: status, touched state, errors and
 * whether the control has a `required` validator. Pass it to `FormField`, `FormControl`,
 * `FormControlCard` or `FormControlGroup` through their `control` prop.
 */
export type ControlState = {
  status: "VALID" | "INVALID" | "DISABLED";
  touched: boolean;
  dirty: boolean;
  errors: ValidationErrors | null;
  /** `hasValidator(Validators.required)` */
  required: boolean;
  /** `hasValidator(Validators.requiredTrue)`, which checkboxes and switches look for. */
  requiredTrue: boolean;
  /** `markAsUntouched()`: `bitInput` calls it on every keystroke, hiding the error while typing. */
  markAsUntouched?: () => void;
};

/** The `[key, payload]` pair `BitFormFieldControlDirective.error` returns: the first error. */
export function firstError(state: ControlState | undefined | null): [string, any] {
  const errors = state?.errors ?? {};
  const key = Object.keys(errors)[0];
  return [key, errors[key]];
}

/** `status === "INVALID" && touched`, the condition every CL control uses to show its error. */
export function controlHasError(state: ControlState | undefined | null): boolean {
  return !!(state?.status === "INVALID" && state.touched);
}

/**
 * `markAllAsTouched` per react-hook-form form, keyed by the form's `control`. A version counter
 * that fields subscribe to: each bump marks every field of that form touched.
 */
type TouchStore = { version: number; listeners: Set<() => void> };
const touchStores = new WeakMap<object, TouchStore>();

function touchStore(control: object): TouchStore {
  let store = touchStores.get(control);
  if (!store) {
    store = { version: 0, listeners: new Set() };
    touchStores.set(control, store);
  }
  return store;
}

/** `FormGroup.markAllAsTouched()` for the react-hook-form form that owns `control`. */
export function markAllAsTouched(control: object) {
  const store = touchStore(control);
  store.version++;
  store.listeners.forEach((listener) => listener());
}

const noControl = {};

function useTouchAllVersion(control: object | undefined): number {
  const store = touchStore(control ?? noControl);
  return useSyncExternalStore(
    (listener) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
    () => store.version,
  );
}

export type UseControlStateOptions<T> = {
  value: T;
  validators?: ValidatorFn[];
  disabled?: boolean;
  /** Initial value, for `dirty`. Defaults to the first `value` seen. */
  defaultValue?: T;
  /** A counter; each increase marks the control touched (`markAllAsTouched`). */
  touchAllVersion?: number;
};

/**
 * Builds a `ControlState` for a value held anywhere (React state, react-hook-form, a store), with
 * Angular's timing: errors are computed on every value change, `touched` turns on at `onBlur` (or
 * when `touchAllVersion` increases) and off at `markAsUntouched`.
 */
export function useControlState<T>({
  value,
  validators,
  disabled = false,
  defaultValue,
  touchAllVersion = 0,
}: UseControlStateOptions<T>) {
  const [touched, setTouched] = useState(false);
  const [initial] = useState(() => (defaultValue === undefined ? value : defaultValue));
  const [seenTouchAll, setSeenTouchAll] = useState(touchAllVersion);
  if (seenTouchAll !== touchAllVersion) {
    setSeenTouchAll(touchAllVersion);
    setTouched(true);
  }

  // Validators that change the value (`trimValidator`) only do so in react-hook-form's `validate`
  // (see `useBitField`), never during render.
  const errors = runValidators(validators, { value });
  const state: ControlState = {
    // Angular reports DISABLED (and no errors) for a disabled control.
    status: disabled ? "DISABLED" : errors ? "INVALID" : "VALID",
    touched,
    dirty: value !== initial,
    errors: disabled ? null : errors,
    required: !!validators?.includes(Validators.required),
    requiredTrue: !!validators?.includes(Validators.requiredTrue),
    markAsUntouched: () => setTouched(false),
  };

  return {
    state,
    markAsTouched: () => setTouched(true),
  };
}

export type UseBitFieldProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
> = Omit<UseControllerProps<TFieldValues, TName>, "rules"> & {
  /** Angular-style validators: the same keys and payloads `bit-error` turns into messages. */
  validators?: ValidatorFn[];
  rules?: Omit<RegisterOptions<TFieldValues, TName>, "validate">;
};

export type UseBitFieldReturn<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
> = UseControllerReturn<TFieldValues, TName> & { control: ControlState };

/**
 * Binds a react-hook-form field to the CL: the counterpart of `formControlName`. Returns `field`
 * (spread onto `Input`, or pass `value`/`onChange`/`onBlur` to a CL control) and `control`
 * (the `ControlState` for `FormField`/`FormControl`). Validators also run as the field's
 * react-hook-form `validate` rule, so `handleSubmit` and `formState.isValid` agree with them.
 */
export function useBitField<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>({
  validators,
  rules,
  ...props
}: UseBitFieldProps<TFieldValues, TName>): UseBitFieldReturn<TFieldValues, TName> {
  const formContext = useFormContext<TFieldValues>();
  const touchAllVersion = useTouchAllVersion(props.control ?? formContext?.control);
  const controller = useController<TFieldValues, TName>({
    ...props,
    rules: {
      ...rules,
      validate: (value) =>
        runValidators(validators, {
          value,
          // Deferred: react-hook-form is mid-validation here.
          setValue: (v) => queueMicrotask(() => controller.field.onChange(v)),
        }) == null || "invalid",
    } as UseControllerProps<TFieldValues, TName>["rules"],
  });
  const { field } = controller;

  const { state, markAsTouched } = useControlState({
    value: field.value,
    validators,
    disabled: field.disabled,
    touchAllVersion,
  });
  return {
    ...controller,
    field: {
      ...field,
      onBlur: () => {
        markAsTouched();
        field.onBlur();
      },
    },
    // react-hook-form knows the real default; use its dirty flag.
    control: { ...state, dirty: controller.fieldState.isDirty },
  };
}
