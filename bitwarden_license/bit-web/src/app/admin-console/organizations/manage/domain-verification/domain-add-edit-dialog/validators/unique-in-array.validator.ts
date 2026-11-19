import { AbstractControl, ValidationErrors, ValidatorFn } from "@angular/forms";

import { isUniqueDomainName } from "../domain-validation";
export function uniqueInArrayValidator(values: Array<string>, errorMessage: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;

    if (!value) {
      return null;
    }

    // check if the entered value is unique
    if (!isUniqueDomainName(value, values)) {
      return {
        nonUniqueValue: {
          message: errorMessage,
        },
      };
    }

    return null;
  };
}
