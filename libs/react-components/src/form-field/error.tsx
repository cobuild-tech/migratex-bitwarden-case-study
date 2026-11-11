import { useState } from "react";

import { useI18n } from "@bitwarden/react-core";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

import { ControlState } from "./control-state";

type T = (key: string, ...params: (string | number | undefined)[]) => string;

/** The payloads `bit-error` reads from Angular's error objects. */
type ErrorPayload =
  | {
      requiredLength?: number;
      min?: number;
      max?: number;
      characters?: string[];
      message?: string;
    }
  | undefined;

/** `[key, payload]` of a control's first error. */
export type ErrorTuple = [string, unknown];

/** `BitErrorComponent.displayError`. */
export function formFieldErrorMessage(error: ErrorTuple | undefined, t: T): string {
  if (!error) {
    return "";
  }
  const payload = error[1] as ErrorPayload;

  switch (error[0]) {
    case "required":
      return t("inputRequired");
    case "email":
      return t("inputEmail");
    case "minlength":
      return t("inputMinLength", payload?.requiredLength);
    case "maxlength":
      return t("inputMaxLength", payload?.requiredLength);
    case "min":
      return t("inputMinValue", payload?.min);
    case "max":
      return t("inputMaxValue", payload?.max);
    case "forbiddenCharacters":
      return t("inputForbiddenCharacters", payload?.characters?.join(", "));
    case "multipleEmails":
      return t("multipleInputEmails");
    case "trim":
      return t("inputTrimValidator");
    default:
      // Attempt to show a custom error message.
      if (payload?.message) {
        return payload?.message;
      }
      // Angular interpolates the `[key, payload]` tuple itself.
      return String(error);
  }
}

/** `FormControlBaseDirective.displayError`, used by `bit-form-control(-card)` and the group. */
export function formControlErrorMessage(error: ErrorTuple, t: T, tupleFallback = true): string {
  const payload = error[1] as ErrorPayload;
  switch (error[0]) {
    case "required":
      return t("inputRequired");
    default:
      if (payload?.message) {
        return payload?.message;
      }
      // The control's getter returns the tuple, the group's computed returns the key.
      return tupleFallback ? String(error) : error[0];
  }
}

// Increments for each instance of this component
let nextId = 0;

/** A new `bit-error-N` id, for a field that renders its error and points `aria-describedby` at it. */
export function nextErrorId(): string {
  return `bit-error-${nextId++}`;
}

export type ErrorMessageProps = HostAttributes & {
  error?: ErrorTuple;
  className?: string;
};

/** `<bit-error>` */
export function ErrorMessage({ error, className, ...rest }: ErrorMessageProps) {
  const { t } = useI18n();
  const [ownId] = useState(nextErrorId);
  return (
    <bit-error
      {...rest}
      id={rest.id ?? ownId}
      aria-live="assertive"
      className={cx(className, "tw-block tw-mt-1 tw-text-danger tw-text-xs")}
    >
      <i className="bwi bwi-error"></i>
      {` ${formFieldErrorMessage(error, t)}`}
    </bit-error>
  );
}

export type ErrorSummaryProps = HostAttributes & {
  /** The form's controls, by name. Nested groups are records of their own. */
  controls?: ErrorSummaryControls;
  className?: string;
};

export type ErrorSummaryControls = { [name: string]: ControlState | ErrorSummaryControls };

function isControlState(value: ControlState | ErrorSummaryControls): value is ControlState {
  return typeof (value as ControlState).status === "string";
}

function errorCount(controls: ErrorSummaryControls): number {
  return Object.values(controls).reduce((acc: number, control) => {
    if (!isControlState(control)) {
      return acc + errorCount(control);
    }
    if (control.errors == null) {
      return acc;
    }
    if (!control.dirty && !control.touched) {
      return acc;
    }
    return acc + Object.keys(control.errors).length;
  }, 0);
}

/** `<bit-error-summary>`: "N fields need attention" for touched or dirty controls with errors. */
export function ErrorSummary({ controls, className, ...rest }: ErrorSummaryProps) {
  const { t } = useI18n();
  const count = controls ? errorCount(controls) : 0;
  return (
    <bit-error-summary
      {...rest}
      aria-live="assertive"
      className={cx(className, "tw-block tw-text-danger tw-mt-2")}
    >
      {count > 0 && (
        <>
          <i className="bwi bwi-error"></i>
          {` ${t("fieldsNeedAttention", count.toString())}`}
        </>
      )}
    </bit-error-summary>
  );
}
