import {
  FocusEvent,
  ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useI18n } from "@bitwarden/react-core";

import type { BitwardenIcon } from "../shared/icon";

import { ControlState, firstError } from "../form-field/control-state";
import { formControlErrorMessage } from "../form-field/error";
import { HintIdContext } from "../form-field/form-field-context";
import { asHint } from "../hint/hint";
import { Icon } from "../icon/icon";
import { IconTile } from "../icon-tile/icon-tile";
import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";
import { Typography } from "../typography/typography";

import {
  FormControlCardContext,
  FormControlChildState,
  FormControlGroupContext,
  FormControlGroupContextValue,
  FormControlHostContext,
} from "./form-control-context";
import { InsideFormControlContext } from "./label";

// `FormControlBaseDirective` ids start at 1.
let nextBaseId = 0;

const emptyChild: FormControlChildState = {
  disabled: false,
  required: false,
  hasError: false,
  error: [undefined as unknown as string, undefined],
  inputId: "",
};

/** `FormControlBaseDirective`: the id, and the state the projected control reports. */
function useFormControlBase() {
  const [id] = useState(() => `bit-form-control-${++nextBaseId}`);
  const [child, setChild] = useState<FormControlChildState | undefined>(undefined);
  const register = useCallback((state: FormControlChildState | undefined) => setChild(state), []);
  const hostContext = useMemo(() => ({ register }), [register]);
  return { id, control: child ?? emptyChild, hostContext };
}

export type FormControlProps = HostAttributes & {
  /** `<bit-label>` */
  label?: ReactNode;
  /** `<bit-hint>`, shown while the control has no error. */
  hint?: ReactNode;
  inline?: boolean;
  disableMargin?: boolean;
  className?: string;
  /** The checkbox, radio or switch. */
  children?: ReactNode;
};

/** `<bit-form-control>`: an inline row with a checkbox, radio or switch and its label. */
export function FormControl({
  label,
  hint,
  inline = false,
  disableMargin = false,
  className,
  children,
  ...rest
}: FormControlProps) {
  const { t } = useI18n();
  const { control, hostContext } = useFormControlBase();

  return (
    <FormControlHostContext.Provider value={hostContext}>
      <InsideFormControlContext.Provider value={true}>
        <bit-form-control
          {...rest}
          className={cx(
            className,
            inline ? "tw-inline-block tw-me-4" : "tw-block",
            !disableMargin && "tw-mb-4",
          )}
        >
          {/* tw-outline-none supports forced colors mode; ring utility does not */}
          <label
            className={cx(
              "tw-transition tw-items-start tw-gap-2 tw-select-none tw-mb-0 tw-inline-flex tw-rounded has-[:focus-visible]:tw-ring has-[:focus-visible]:tw-ring-border-focus has-[:focus-visible]:tw-outline-none",
              control.disabled ? "tw-cursor-auto" : "tw-cursor-pointer",
            )}
          >
            {children}
            {/* minor padding adjustment for visual alignment */}
            <span
              className={cx(
                "tw-inline-flex tw-flex-col tw-pt-px",
                control.disabled ? "tw-text-fg-inactive" : "tw-text-fg-heading",
              )}
            >
              <Typography as="span" variant="body2" className="tw-leading-5 tw-font-medium">
                {label}
                {control.required && (
                  <span className="tw-text-xs tw-font-normal">{` (${t("required")})`}</span>
                )}
              </Typography>
              {!control.hasError && (
                <span className="[&_bit-hint]:tw-mt-0 tw-leading-none">{asHint(hint)}</span>
              )}
            </span>
          </label>
          {control.hasError && (
            <div className="tw-mt-1 tw-text-danger tw-text-xs tw-ms-0.5">
              <Icon name="bwi-error" />
              {` ${formControlErrorMessage(control.error, t)}`}
            </div>
          )}
        </bit-form-control>
      </InsideFormControlContext.Provider>
    </FormControlHostContext.Provider>
  );
}

export type FormControlCardProps = HostAttributes & {
  /** `<bit-label>` */
  label?: ReactNode;
  /** `<bit-hint>` */
  hint?: ReactNode;
  /** An icon tile before the label. */
  icon?: BitwardenIcon;
  /** `[slot=start]`, used when there is no `icon`. */
  start?: ReactNode;
  /** Native tooltip text. Defaults to the label's text. */
  title?: string;
  className?: string;
  /** The checkbox, radio or switch. */
  children?: ReactNode;
};

/** `<bit-form-control-card>`: a bordered, clickable card around a checkbox, radio or switch. */
export function FormControlCard({
  label,
  hint,
  icon,
  start,
  title,
  className,
  children,
  ...rest
}: FormControlCardProps) {
  const { t } = useI18n();
  const { id, control, hostContext } = useFormControlBase();
  const group = useContext(FormControlGroupContext);
  const [ownHintId, setOwnHintId] = useState<string | undefined>(undefined);
  const labelRef = useRef<HTMLSpanElement>(null);
  const [labelText, setLabelText] = useState<string | null>(null);

  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const effectiveErrorId = group?.errorId ?? errorId;
  const effectiveHintId = group ? (group.hintId ?? null) : (ownHintId ?? null);

  // `BitLabelComponent.title` reads the label's live text; mirror it after each render. The
  // equality check stops the loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const text =
      labelRef.current?.querySelector(":scope > span > bit-label")?.textContent?.trim() ?? null;
    if (text !== labelText) {
      setLabelText(text);
    }
  });
  const titleText = title ?? labelText ?? null;

  const cardContext = useMemo(
    () => ({ labelId, effectiveErrorId, effectiveHintId }),
    [labelId, effectiveErrorId, effectiveHintId],
  );

  return (
    <FormControlHostContext.Provider value={hostContext}>
      <FormControlCardContext.Provider value={cardContext}>
        <HintIdContext.Provider value={setOwnHintId}>
          <bit-form-control-card
            {...rest}
            className={cx(
              className,
              "tw-block tw-min-w-0 [&_bit-hint]:tw-leading-4 [&_bit-hint]:tw-mt-0",
            )}
          >
            <div className="tw-flex tw-h-full tw-flex-col tw-gap-2">
              {/* tw-outline-none supports forced colors mode; ring utility does not */}
              <div
                className={cx(
                  "tw-flex tw-flex-1 tw-items-center tw-relative tw-isolate tw-p-4 tw-border tw-border-solid tw-border-border-base tw-rounded-xl tw-justify-between tw-gap-4 has-[input:focus-visible]:tw-ring-2 has-[input:focus-visible]:tw-outline-none has-[input:focus-visible]:tw-ring-border-focus has-[input:focus-visible]:tw-border-transparent tw-transition-colors",
                  !control.disabled &&
                    "has-[label:hover]:tw-border-border-brand-soft has-[input:checked]:tw-bg-bg-brand-softer has-[input:checked]:hover:tw-bg-bg-brand-soft",
                )}
              >
                <label
                  htmlFor={control.inputId}
                  aria-labelledby={labelId}
                  className={cx(
                    "tw-absolute tw-inset-0 tw-rounded-xl",
                    control.disabled ? "tw-cursor-default" : "tw-cursor-pointer",
                  )}
                  title={titleText || undefined}
                ></label>

                <div className="tw-flex tw-items-center tw-gap-4 tw-relative tw-pointer-events-none tw-min-w-0 [&_a]:tw-pointer-events-auto [&_button]:tw-pointer-events-auto">
                  {icon ? (
                    // this positioning style to account for tile staying top aligned when text wraps
                    <IconTile
                      variant={control.disabled ? "gray" : "primary"}
                      className="tw-self-start tw-relative tw-top-[2px]"
                      icon={icon}
                    />
                  ) : (
                    // wrapper keeps a projected leading element top-aligned when text wraps
                    <div className="tw-self-start tw-relative empty:tw-hidden">{start}</div>
                  )}

                  <span
                    ref={labelRef}
                    className={cx(
                      "tw-inline-flex tw-flex-col tw-min-w-0",
                      control.disabled
                        ? "[&_bit-hint]:!tw-text-fg-inactive tw-text-fg-inactive"
                        : "tw-text-fg-heading",
                    )}
                  >
                    <Typography
                      as="span"
                      id={labelId}
                      variant="body2"
                      className="tw-flex tw-gap-0.5 tw-items-center tw-leading-5 tw-font-medium"
                    >
                      {label}
                      {control.required && (
                        <>
                          <sup
                            aria-hidden="true"
                            className="tw-text-sm tw-text-fg-danger tw-relative tw-top-[-1px]"
                          >
                            *
                          </sup>
                          <span className="tw-sr-only">{` (${t("required")})`}</span>
                        </>
                      )}
                    </Typography>
                    {asHint(hint)}
                  </span>
                </div>
                <div className="tw-relative tw-pointer-events-none tw-flex [&_a]:tw-pointer-events-auto [&_button]:tw-pointer-events-auto">
                  {children}
                </div>
              </div>
              <div
                id={errorId}
                className="tw-text-fg-danger tw-text-xs tw-ms-0.5"
                hidden={!control.hasError}
              >
                {control.hasError && (
                  <>
                    <Icon name="bwi-error" />
                    {` ${formControlErrorMessage(control.error, t)}`}
                  </>
                )}
              </div>
            </div>
          </bit-form-control-card>
        </HintIdContext.Provider>
      </FormControlCardContext.Provider>
    </FormControlHostContext.Provider>
  );
}

// Increments for each instance of this component
let nextGroupId = 0;

export type FormControlGroupProps<T = unknown> = HostAttributes & {
  /** `<bit-label>`: when set, the group is a `<fieldset>` with this as its legend. */
  label?: ReactNode;
  /** `<bit-hint>`, shown while the group has no error. */
  hint?: ReactNode;
  /** Radios: the selected value. Checkboxes and switches: the selected values. */
  value?: T | T[] | null;
  onChange?: (value: unknown) => void;
  /** Called when focus leaves the group or a radio blurs (`markAsTouched`). */
  onBlur?: () => void;
  /** The group's control state (required, touched, errors). */
  control?: ControlState;
  /** `name` for the radios, as `formControlName` provides it. */
  name?: string;
  disabled?: boolean;
  block?: boolean;
  /** Lay children out in a responsive grid (radio and checkbox cards). */
  grid?: boolean;
  /** Render as `bit-radio-group` instead of `bit-form-control-group`. */
  as?: "bit-form-control-group" | "bit-radio-group";
  className?: string;
  children?: ReactNode;
};

/**
 * `<bit-form-control-group>` / `<bit-radio-group>`: a value accessor for the radios or checkboxes
 * inside it. A group with radios holds one value; otherwise it holds an array.
 */
export function FormControlGroup<T = unknown>({
  label,
  hint,
  value,
  onChange,
  onBlur,
  control,
  name,
  disabled = false,
  block = false,
  grid = false,
  as = "bit-form-control-group",
  className,
  children,
  ...rest
}: FormControlGroupProps<T>) {
  const { t } = useI18n();
  const [id] = useState(() => `bit-form-control-group-${nextGroupId++}`);
  const errorId = `${id}-error`;
  const [hasRadioChildren, setHasRadioChildren] = useState(false);
  const [hintId, setHintId] = useState<string | undefined>(undefined);
  const [touched, setTouched] = useState(false);
  const mode = hasRadioChildren ? "single" : "multi";

  // writeValue: infer single vs multi from the value's shape.
  const selectedValues: unknown[] = Array.isArray(value) ? value : value != null ? [value] : [];

  const required = !!control?.required;
  const hasError = control?.status === "INVALID" && (touched || !!control?.touched);
  const [errorKey, errorPayload] = firstError(control);
  const displayError = formControlErrorMessage([errorKey, errorPayload], t, false);

  const markTouched = useCallback(() => {
    setTouched(true);
    onBlur?.();
  }, [onBlur]);

  const groupContext = useMemo<FormControlGroupContextValue>(
    () => ({
      name,
      block,
      errorId,
      hintId,
      selectedValues,
      groupDisabled: disabled,
      onItemChange: (item) => {
        if (mode === "single") {
          onChange?.(item);
        } else {
          onChange?.(
            selectedValues.includes(item)
              ? selectedValues.filter((v) => v !== item)
              : [...selectedValues, item],
          );
        }
        markTouched();
      },
      onBlur: markTouched,
      registerRadioChild: () => setHasRadioChildren(true),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, block, errorId, hintId, value, disabled, mode, onChange, markTouched],
  );

  const containerClass = grid
    ? "tw-grid tw-grid-cols-[repeat(auto-fit,minmax(min(100%,225px),1fr))] tw-gap-2"
    : block || mode === "multi"
      ? "tw-flex tw-flex-col tw-gap-2 [&_bit-form-control-card]:!tw-mb-0 [&_bit-radio-button-card]:!tw-mb-0 [&_bit-radio-button]:!tw-mb-0"
      : "tw-flex [&_bit-form-control]:tw-flex";

  const content = (
    <div className="tw-flex tw-flex-col tw-gap-2">
      <div className={containerClass}>{children}</div>
      {hasError ? (
        <div id={errorId} className="tw-text-fg-danger tw-text-xs tw-ms-0.5">
          <Icon name="bwi-error" />
          {` ${displayError}`}
        </div>
      ) : (
        hint
      )}
    </div>
  );

  const Host = as;
  const onFocusOut = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
      markTouched();
    }
  };

  return (
    <FormControlGroupContext.Provider value={groupContext}>
      <HintIdContext.Provider value={setHintId}>
        <Host {...rest} onBlur={onFocusOut} className={cx(className, "tw-block tw-mb-4")}>
          {label ? (
            <fieldset className="tw-border-none tw-m-0 tw-p-0">
              <legend className="tw-flex tw-gap-0.5 tw-items-center tw-mb-2 tw-text-sm/5 tw-font-medium">
                {label}
                {required && (
                  <>
                    <sup
                      className="tw-text-sm tw-text-fg-danger tw-relative tw-top-[-1px]"
                      aria-hidden="true"
                    >
                      *
                    </sup>
                    <span className="tw-sr-only">{` (${t("required")})`}</span>
                  </>
                )}
              </legend>
              {content}
            </fieldset>
          ) : (
            content
          )}
        </Host>
      </HintIdContext.Provider>
    </FormControlGroupContext.Provider>
  );
}
