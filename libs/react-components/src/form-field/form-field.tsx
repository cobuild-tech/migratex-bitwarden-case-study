import {
  Children,
  cloneElement,
  isValidElement,
  ReactElement,
  ReactNode,
  useCallback,
  useMemo,
  useState,
} from "react";

import { useI18n } from "@bitwarden/react-core";

import { asHint } from "../hint/hint";
import { IconButton } from "../icon-button/icon-button";
import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

import { ControlState, controlHasError, firstError } from "./control-state";
import { ErrorMessage, nextErrorId } from "./error";
import { fieldContainerClasses, FieldContainerSize } from "./field-container";
import {
  FormFieldContext,
  FormFieldContextValue,
  HintIdContext,
  InputTypes,
} from "./form-field-context";

// Increments for each instance, like `BitFormFieldControlDirective`'s default ids.
let nextId = 0;

/** A new `bit-form-field-N` id: the default id of the control in a field. */
export function nextFormFieldId(): string {
  return `bit-form-field-${nextId++}`;
}

export const prefixClasses = [
  "tw-transition-colors",
  "tw-text-fg-body",
  "group-[&:hover:not(:has(:is(input,textarea):disabled))]/form-field:tw-text-fg-brand",
  "group-has-[:focus-visible]/form-field:!tw-text-fg-body-subtle",
];

/**
 * `[bitPrefix]`/`[bitSuffix]`: adds the affix classes and attribute to each element, and makes
 * icon buttons small, as the directives do.
 */
function affixes(nodes: ReactNode, kind: "prefix" | "suffix"): ReactNode {
  return Children.map(nodes, (node) => {
    if (!isValidElement(node)) {
      return node;
    }
    const element = node as ReactElement<{ className?: string; size?: string }>;
    const isIconButton =
      element.type === IconButton ||
      !!(element.type as { rendersIconButton?: boolean }).rendersIconButton;
    const classes = kind === "prefix" ? prefixClasses : isIconButton ? [] : ["tw-text-fg-body"];
    return cloneElement(element, {
      [kind === "prefix" ? "bitprefix" : "bitsuffix"]: "",
      className: cx(element.props.className, classes),
      ...(isIconButton ? { size: "small" } : {}),
    } as Record<string, unknown>);
  });
}

export type FormFieldProps = Omit<HostAttributes, "prefix"> & {
  /** `<bit-label>` */
  label?: ReactNode;
  /** `<bit-hint>`, shown while the control has no error. */
  hint?: ReactNode;
  /** `[bitPrefix]` elements. */
  prefix?: ReactNode;
  /** `[bitSuffix]` elements. */
  suffix?: ReactNode;
  /** `[slot='inline-end']` */
  inlineEnd?: ReactNode;
  /**
   * `[bitCustomInput]`: a composing wrapper's own control layout, replacing the bordered
   * container (`FileDropzone` uses it).
   */
  customInput?: ReactNode;
  /** The control's state; drives the required marker, the error and `aria-describedby`. */
  control?: ControlState;
  /** The control's id. Defaults to `bit-form-field-N`. */
  controlId?: string;
  /** The id the field's `<label for>` targets. Defaults to `controlId`. */
  labelForId?: string;
  /** The control's `required` input (also true when `control` has `Validators.required`). */
  required?: boolean;
  /** The control's `readonly` input. */
  readOnly?: boolean;
  /** Also show errors while disabled (`showErrorsWhenDisabled`). */
  showErrorsWhenDisabled?: boolean;
  disableMargin?: boolean;
  size?: FieldContainerSize;
  className?: string;
  /** The control: `Input`, `Textarea`, a native `select`, or a CL control. */
  children?: ReactNode;
};

/** `<bit-form-field>`: label, bordered control container, hint or error. */
export function FormField({
  label,
  hint,
  prefix,
  suffix,
  inlineEnd,
  customInput,
  control,
  controlId,
  labelForId,
  required: requiredInput = false,
  readOnly = false,
  showErrorsWhenDisabled = false,
  disableMargin = false,
  size = "base",
  className,
  children,
  ...rest
}: FormFieldProps) {
  const { t } = useI18n();
  const [generatedId] = useState(nextFormFieldId);
  const [errorId] = useState(nextErrorId);
  const [hintId, setHintId] = useState<string | undefined>(undefined);
  const [inputType, setInputType] = useState<InputTypes | undefined>(undefined);
  const [registeredLabelForId, setRegisteredLabelForId] = useState<string | undefined>(undefined);
  const [overrides, setOverrides] = useState<{
    type: InputTypes | undefined;
    spellcheck: boolean | undefined;
  }>({ type: undefined, spellcheck: undefined });

  const id = controlId ?? generatedId;
  const required = requiredInput || !!control?.required;

  const hasError = showErrorsWhenDisabled
    ? !!(
        (control?.status === "INVALID" || control?.status === "DISABLED") &&
        control?.touched &&
        control?.errors != null
      )
    : controlHasError(control);

  const ariaDescribedBy = hasError ? errorId : hintId;

  const setOverridesCallback = useCallback(
    (type: InputTypes | undefined, spellcheck: boolean | undefined) =>
      setOverrides({ type, spellcheck }),
    [],
  );

  const context = useMemo<FormFieldContextValue>(
    () => ({
      id,
      ariaDescribedBy,
      hintId,
      required,
      readOnly,
      hasError,
      control,
      typeOverride: overrides.type,
      spellcheckOverride: overrides.spellcheck,
      registerType: setInputType,
      inputType,
      setOverrides: setOverridesCallback,
      setLabelForId: setRegisteredLabelForId,
    }),
    [
      id,
      ariaDescribedBy,
      hintId,
      required,
      readOnly,
      hasError,
      control,
      overrides,
      inputType,
      setOverridesCallback,
    ],
  );

  const prefixNodes = affixes(prefix, "prefix");
  const suffixNodes = affixes(suffix, "suffix");
  const prefixHasChildren = Children.count(prefixNodes) > 0;
  const suffixHasChildren = Children.count(suffixNodes) > 0;

  return (
    <FormFieldContext.Provider value={context}>
      <HintIdContext.Provider value={setHintId}>
        <bit-form-field
          {...rest}
          className={cx(className, "tw-block", !disableMargin && "tw-mb-4 bit-compact:tw-mb-3")}
        >
          <div
            className={cx(
              "tw-flex tw-flex-col has-[:is(input,textarea):disabled]:!tw-text-fg-inactive [&_bit-hint]:tw-m-0 [&_bit-error]:tw-m-0 has-[bit-label.tw-sr-only]:tw-gap-0",
              !readOnly && "tw-gap-2",
            )}
          >
            <label
              className="tw-flex tw-items-center tw-gap-0.5 tw-text-sm/5 tw-font-medium tw-max-w-full"
              htmlFor={labelForId ?? registeredLabelForId ?? id}
            >
              {label}
              {required && (
                <>
                  <sup className="tw-text-sm/5 tw-text-fg-danger tw-relative tw-top-[-1px]">*</sup>
                  <span className="tw-sr-only">{` (${t("required")})`}</span>
                </>
              )}
            </label>
            {customInput != null ? (
              customInput
            ) : (
              <div className="tw-flex tw-gap-2 tw-items-center">
                <div
                  {...{ bitfieldcontainer: "" }}
                  className={fieldContainerClasses({ size, hasError, readOnly })}
                >
                  <div
                    hidden={!prefixHasChildren}
                    className="tw-flex tw-items-center tw-border-e tw-border-border-base tw-px-3 tw-bg-bg-quaternary tw-rounded-s-[11px]"
                  >
                    {prefixNodes}
                  </div>
                  <div className="tw-flex tw-w-full tw-items-center tw-pe-3 has-[[biticonbutton]:last-child]:tw-pe-1 has-[bit-select]:tw-pe-0 has-[select]:tw-pe-0 has-[bit-multi-select]:tw-pe-0 has-[textarea]:!tw-items-start has-[bit-file-name]:tw-min-w-0">
                    <div
                      data-default-content=""
                      className={cx(
                        "tw-size-full tw-min-w-0 tw-relative [&>*]:tw-p-0 [&>*::selection]:tw-bg-bg-brand-medium [&>*::selection]:tw-text-fg-heading has-[bit-select]:tw-p-0 has-[bit-multi-select]:tw-p-0 has-[textarea]:tw-pe-0 has-[textarea]:!tw-py-3",
                        !readOnly && "tw-px-3",
                      )}
                    >
                      {children}
                    </div>
                    <div
                      hidden={!suffixHasChildren}
                      className="tw-flex tw-items-center group-has-[textarea]/form-field:tw-pt-1"
                    >
                      {suffixNodes}
                    </div>
                  </div>
                </div>
                {inlineEnd}
              </div>
            )}
            {hasError ? <ErrorMessage id={errorId} error={firstError(control)} /> : asHint(hint)}
          </div>
        </bit-form-field>
      </HintIdContext.Provider>
    </FormFieldContext.Provider>
  );
}
