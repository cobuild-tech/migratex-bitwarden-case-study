import {
  FormEvent,
  InputHTMLAttributes,
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { ControlState, controlHasError } from "../form-field/control-state";
import { InputTypes, useFormField } from "../form-field/form-field-context";
import { nextFormFieldId } from "../form-field/form-field";
import { cx } from "../shared/cx";

export function inputBorderClasses(error: boolean) {
  return [
    "tw-border",
    "!tw-border-solid",
    error ? "tw-border-danger-600" : "tw-border-secondary-500",
    "focus:tw-outline-none",
  ];
}

type FieldElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

type InputOwnProps = {
  /**
   * The control's state when the input stands alone; inside a `FormField` the field's `control`
   * is used instead.
   */
  control?: ControlState;
  showErrorsWhenDisabled?: boolean;
  ref?: Ref<FieldElement | null>;
};

export type InputProps =
  | ({ as?: "input"; type?: InputTypes } & InputOwnProps &
      Omit<InputHTMLAttributes<HTMLInputElement>, "type">)
  | ({ as: "textarea" } & InputOwnProps & TextareaHTMLAttributes<HTMLTextAreaElement>)
  | ({ as: "select" } & InputOwnProps & SelectHTMLAttributes<HTMLSelectElement>);

function adjustTextareaHeight(el: FieldElement | null) {
  if (el == null || el.tagName.toLowerCase() !== "textarea") {
    return;
  }
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

/**
 * `input[bitInput]`, `textarea[bitInput]`, `select[bitInput]`. Inside a `FormField` it takes its
 * id, `aria-describedby`, `required`, `readonly` and error state from the field.
 */
export function Input(props: InputProps) {
  const {
    as = "input",
    control: ownControl,
    showErrorsWhenDisabled = false,
    className,
    ref,
    onInput,
    ...rest
  } = props as InputOwnProps & {
    as?: "input" | "textarea" | "select";
    className?: string;
    onInput?: (e: FormEvent<FieldElement>) => void;
    type?: InputTypes;
    spellCheck?: boolean;
    readOnly?: boolean;
    required?: boolean;
    value?: string | number | readonly string[];
    id?: string;
    "aria-describedby"?: string;
  };
  const field = useFormField();
  const [standaloneId] = useState(nextFormFieldId);
  const elementRef = useRef<FieldElement | null>(null);
  useImperativeHandle(ref, () => elementRef.current as FieldElement, []);

  const registerType = field?.registerType;
  useLayoutEffect(() => {
    registerType?.(rest.type);
  }, [registerType, rest.type]);

  useLayoutEffect(() => {
    adjustTextareaHeight(elementRef.current);
    // Read-only textareas can mount inside a dialog/template before their final width is known.
    // Re-measure on the next frame, matching the deferred Angular autosize directive.
    const frame = requestAnimationFrame(() => adjustTextareaHeight(elementRef.current));
    return () => cancelAnimationFrame(frame);
  }, [as, rest.value]);

  const control = field?.control ?? ownControl;
  const readOnly = !!field?.readOnly || !!rest.readOnly;
  const hasError = field
    ? field.hasError
    : showErrorsWhenDisabled
      ? !!(
          (control?.status === "INVALID" || control?.status === "DISABLED") &&
          control?.touched &&
          control?.errors != null
        )
      : controlHasError(control);
  const required = field ? field.required : !!rest.required || !!control?.required;
  const type = field?.typeOverride ?? rest.type;
  const spellCheck = field?.spellcheckOverride ?? rest.spellCheck;
  const isReadonlyTextarea = as === "textarea" && readOnly;

  const handleInput = (event: FormEvent<FieldElement>) => {
    onInput?.(event);
    control?.markAsUntouched?.();
    adjustTextareaHeight(elementRef.current);
  };

  const Tag = as;
  return (
    <Tag
      ref={elementRef as Ref<never>}
      {...({
        ...rest,
        bitinput: "",
        id: field?.id ?? rest.id ?? standaloneId,
        type,
        spellCheck,
        required,
        readOnly: readOnly || undefined,
        "aria-describedby": field?.ariaDescribedBy ?? rest["aria-describedby"],
        "aria-invalid": hasError ? "true" : undefined,
        onInput: handleInput,
        className: cx(
          className,
          "tw-block tw-w-full [&:is(input,select)]:tw-h-full [&:is(textarea)]:tw-h-auto [&:is(textarea)]:tw-min-h-[30px]",
          !isReadonlyTextarea && "tw-max-h-[50vh] tw-overflow-y-auto",
          "[&:is(textarea)]:tw-resize-none tw-px-1 tw-placeholder-fg-body-subtle tw-border-none focus:tw-outline-none tw-bg-transparent tw-text-fg-heading [&_option]:tw-bg-background [&_option]:tw-text-main [&:is(input,textarea):disabled]:tw-bg-bg-secondary [&:is(input,textarea):disabled]:!tw-placeholder-fg-inactive [&:is(input,textarea):disabled]:!tw-text-fg-inactive",
          field == null && [
            ...inputBorderClasses(hasError),
            "tw-px-3",
            "tw-py-2",
            "tw-rounded-lg",
            hasError ? "hover:tw-border-border-danger" : "hover:tw-border-border-brand",
            "disabled:tw-bg-bg-secondary",
            "disabled:hover:tw-border-border-base",
            "focus:tw-border-border-brand",
            "focus:tw-ring-1",
            "focus:tw-ring-border-brand",
            "focus:tw-z-10",
          ],
        ),
      } as Record<string, unknown>)}
    />
  );
}
