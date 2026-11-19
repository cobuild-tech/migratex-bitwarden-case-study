import { AbstractControl, ValidationErrors, ValidatorFn } from "@angular/forms";

import { SsoType } from "@bitwarden/common/auth/enums/sso";

import { validSsoType } from "./sso-validation";

export function ssoTypeValidator(errorMessage: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;

    if (!validSsoType(value as SsoType)) {
      return {
        validSsoTypeRequired: {
          message: errorMessage,
        },
      };
    }

    return null;
  };
}
