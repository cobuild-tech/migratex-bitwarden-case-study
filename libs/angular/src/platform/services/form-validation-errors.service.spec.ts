import { FormArray, FormControl, FormGroup, Validators } from "@angular/forms";

import { FormValidationErrorsService } from "./form-validation-errors.service";

describe("FormValidationErrorsService", () => {
  const service = new FormValidationErrorsService();

  it("lists every error of every control, recursing into nested groups", () => {
    const form = new FormGroup({
      name: new FormControl("", [Validators.required, Validators.minLength(2)]),
      email: new FormControl("not-an-email", Validators.email),
      address: new FormGroup({
        street: new FormControl("", Validators.required),
      }),
      ok: new FormControl("fine", Validators.required),
    });

    expect(service.getFormValidationErrors(form.controls)).toEqual([
      { controlName: "name", errorName: "required" },
      { controlName: "email", errorName: "email" },
      { controlName: "street", errorName: "required" },
    ]);
  });

  it("reports a group's own errors after its children's", () => {
    const group = new FormGroup(
      { inner: new FormControl("", Validators.required) },
      { validators: () => ({ groupInvalid: true }) },
    );

    expect(service.getFormValidationErrors({ group })).toEqual([
      { controlName: "inner", errorName: "required" },
      { controlName: "group", errorName: "groupInvalid" },
    ]);
  });

  it("does not recurse into form arrays", () => {
    const list = new FormArray([new FormControl("", Validators.required)]);

    expect(service.getFormValidationErrors({ list })).toEqual([]);
  });
});
