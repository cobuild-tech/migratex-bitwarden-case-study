import {
  ValidationErrors,
  ValidatorControl,
  ValidatorFn,
} from "@bitwarden/react-components/form-field/validators";

/**
 * Supplied by the caller rather than imported from the SDK, so this file runs without a booted
 * WASM module. The app passes {@link CidrValidationService}; tests and stories pass a stand-in.
 */
export type CidrPredicate = (value: string) => boolean;

/** For individual row controls; a blank row passes. */
export function cidrValidator(invalidMessage: string, isValid: CidrPredicate): ValidatorFn {
  return (control: ValidatorControl<string | null | undefined>): ValidationErrors | null => {
    const value: string = (control.value ?? "").trim();
    if (value === "") {
      return null;
    }
    return isValid(value) ? null : { invalidCidr: { message: invalidMessage } };
  };
}

/** Shared by {@link noDuplicateCidrsValidator} and the editor's row marks, so they agree. */
export function duplicateCidrValues(values: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const duplicated = new Set<string>();
  for (const value of values) {
    const trimmed = value.trim();
    if (trimmed === "") {
      continue;
    }
    if (seen.has(trimmed)) {
      duplicated.add(trimmed);
    }
    seen.add(trimmed);
  }
  return duplicated;
}

/** For the row list: the control's value is every row's value, in order. */
export function noDuplicateCidrsValidator(): ValidatorFn {
  return (control: ValidatorControl<unknown>): ValidationErrors | null => {
    if (!Array.isArray(control.value)) {
      return null;
    }
    return duplicateCidrValues(control.value).size > 0 ? { duplicateCidrs: true } : null;
  };
}

/** For the row list: the control's value is every row's value, in order. */
export function atLeastOneNonEmptyCidrValidator(): ValidatorFn {
  return (control: ValidatorControl<unknown>): ValidationErrors | null => {
    if (!Array.isArray(control.value)) {
      return null;
    }
    const hasNonEmpty = (control.value as string[]).some((value) => value.trim() !== "");
    return hasNonEmpty ? null : { atLeastOneCidr: true };
  };
}
