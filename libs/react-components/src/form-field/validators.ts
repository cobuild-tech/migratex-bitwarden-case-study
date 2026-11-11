/**
 * Angular's `Validators` and the CL's `bit-validators`, as plain functions with the same rules,
 * the same error keys and the same error payloads, so `bit-error` shows the same messages.
 */

export type ValidationErrors = Record<string, any>;

/** What a validator sees: the value, and a way to change it (`trimValidator` uses it). */
export type ValidatorControl<T = unknown> = {
  value: T;
  setValue?: (value: T) => void;
};

export type ValidatorFn = (control: ValidatorControl<any>) => ValidationErrors | null;

function isEmptyInputValue(value: unknown): boolean {
  // Angular's check: null/undefined, or anything with a zero length (strings, arrays, sets).
  if (value == null) {
    return true;
  }
  if (typeof value === "string" || Array.isArray(value)) {
    return value.length === 0;
  }
  if (value instanceof Set) {
    return value.size === 0;
  }
  return false;
}

function lengthOf(value: unknown): number | null {
  if (value == null) {
    return null;
  }
  if (Array.isArray(value) || typeof value === "string") {
    return value.length;
  }
  if (value instanceof Set) {
    return value.size;
  }
  return null;
}

// Angular's email pattern (WHATWG-based, with a 254-char total and 64-char local-part cap).
const EMAIL_REGEXP =
  /^(?=.{1,254}$)(?=.{1,64}@)[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

const required: ValidatorFn = ({ value }) => (isEmptyInputValue(value) ? { required: true } : null);

const requiredTrue: ValidatorFn = ({ value }) => (value === true ? null : { required: true });

const email: ValidatorFn = ({ value }) =>
  isEmptyInputValue(value) || EMAIL_REGEXP.test(String(value)) ? null : { email: true };

/** `control.value?.length ?? lengthOrSize(control.value)`, as Angular reads it. */
function valueLength(value: unknown): number | null {
  const length = (value as { length?: unknown } | null | undefined)?.length;
  return typeof length === "number" ? length : lengthOf(value);
}

function minLength(requiredLength: number): ValidatorFn {
  return ({ value }) => {
    const length = valueLength(value);
    if (length === null || length === 0) {
      return null;
    }
    return length < requiredLength ? { minlength: { requiredLength, actualLength: length } } : null;
  };
}

function maxLength(requiredLength: number): ValidatorFn {
  return ({ value }) => {
    const length = valueLength(value);
    return length != null && length > requiredLength
      ? { maxlength: { requiredLength, actualLength: length } }
      : null;
  };
}

function min(minimum: number): ValidatorFn {
  return ({ value }) => {
    if (value == null || minimum == null) {
      return null;
    }
    const n = parseFloat(String(value));
    return !isNaN(n) && n < minimum ? { min: { min: minimum, actual: value } } : null;
  };
}

function max(maximum: number): ValidatorFn {
  return ({ value }) => {
    if (value == null || maximum == null) {
      return null;
    }
    const n = parseFloat(String(value));
    return !isNaN(n) && n > maximum ? { max: { max: maximum, actual: value } } : null;
  };
}

function pattern(source: string | RegExp): ValidatorFn {
  let regex: RegExp;
  let requiredPattern: string;
  if (typeof source === "string") {
    requiredPattern = "";
    if (source.charAt(0) !== "^") {
      requiredPattern += "^";
    }
    requiredPattern += source;
    if (source.charAt(source.length - 1) !== "$") {
      requiredPattern += "$";
    }
    regex = new RegExp(requiredPattern);
  } else {
    requiredPattern = source.toString();
    regex = source;
  }
  return ({ value }) => {
    if (isEmptyInputValue(value)) {
      return null;
    }
    const v = String(value);
    regex.lastIndex = 0;
    return regex.test(v) ? null : { pattern: { requiredPattern, actualValue: value } };
  };
}

/** The counterparts of Angular's `Validators`. `required` and `requiredTrue` are checked by identity. */
export const Validators = Object.freeze({
  required,
  requiredTrue,
  email,
  minLength,
  maxLength,
  min,
  max,
  pattern,
});

/** Ported from libs/components/src/form-field/bit-validators/forbidden-characters.validator.ts. */
export function forbiddenCharacters(characters: string[]): ValidatorFn {
  return ({ value }) => {
    if (value === null || value === undefined) {
      return null;
    }

    for (const char of String(value)) {
      if (characters.includes(char)) {
        return { forbiddenCharacters: { value, characters } };
      }
    }

    return null;
  };
}

/**
 * Ported from libs/components/src/form-field/bit-validators/trim.validator.ts: trims the value
 * through `setValue`, and errors if it is only whitespace.
 */
export const trimValidator: ValidatorFn = (
  control: ValidatorControl<string | null | undefined>,
) => {
  const value = control.value;
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (!value.trim().length) {
    return {
      trim: {
        message: "input is only whitespace",
      },
    };
  }
  if (value !== value.trim()) {
    control.setValue?.(value.trim());
  }
  return null;
};

/** Runs validators in order and merges their errors, as Angular's `Validators.compose` does. */
export function runValidators(
  validators: ValidatorFn[] | undefined,
  control: ValidatorControl,
): ValidationErrors | null {
  if (!validators?.length) {
    return null;
  }
  let errors: ValidationErrors | null = null;
  for (const validator of validators) {
    const result = validator(control);
    if (result != null) {
      errors = { ...(errors ?? {}), ...result };
    }
  }
  return errors;
}
