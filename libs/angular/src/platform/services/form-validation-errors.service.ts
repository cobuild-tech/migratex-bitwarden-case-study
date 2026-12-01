import {
  FormGroupControls,
  FormValidationErrorsService as FormValidationErrorsAbstraction,
  AllValidationErrors,
  ValidationErrorsControl,
} from "../abstractions/form-validation-errors.service";

/** `control instanceof FormGroup`, read from the shape: a group's `controls` is a record. */
function groupControls(control: ValidationErrorsControl): FormGroupControls | null {
  const controls = control.controls;
  return controls != null && !Array.isArray(controls) ? controls : null;
}

export class FormValidationErrorsService implements FormValidationErrorsAbstraction {
  getFormValidationErrors(controls: FormGroupControls): AllValidationErrors[] {
    let errors: AllValidationErrors[] = [];
    Object.keys(controls).forEach((key) => {
      const control = controls[key];
      const children = groupControls(control);
      if (children != null) {
        errors = errors.concat(this.getFormValidationErrors(children));
      }

      const controlErrors = control.errors;
      if (controlErrors !== null) {
        Object.keys(controlErrors).forEach((keyError) => {
          errors.push({
            controlName: key,
            errorName: keyError,
          });
        });
      }
    });

    return errors;
  }
}
