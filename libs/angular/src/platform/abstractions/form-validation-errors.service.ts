export interface AllValidationErrors {
  controlName: string;
  errorName: string;
}

/**
 * The parts of an Angular `AbstractControl` the service reads, so it runs without
 * `@angular/forms`. A `FormGroup` (or `FormRecord`) has a `controls` record; a `FormArray`'s
 * `controls` is an array.
 */
export interface ValidationErrorsControl {
  errors: Record<string, unknown> | null;
  controls?: FormGroupControls | ValidationErrorsControl[];
}

export interface FormGroupControls {
  [key: string]: ValidationErrorsControl;
}

export abstract class FormValidationErrorsService {
  abstract getFormValidationErrors(controls: FormGroupControls): AllValidationErrors[];
}
