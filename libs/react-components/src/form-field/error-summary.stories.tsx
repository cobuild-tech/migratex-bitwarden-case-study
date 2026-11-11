import type { Meta, StoryObj } from "@storybook/react-vite";

import { withServices } from "../../.storybook/story-services";
import { Button } from "../button/button";
import { Label } from "../form-control/label";
import { Input } from "../input/input";

import { BitForm, useBitForm } from "./bit-form";
import { useBitField } from "./control-state";
import { ErrorSummary } from "./error";
import { FormField } from "./form-field";
import { Validators } from "./validators";

export default {
  title: "Component Library/Form/Error Summary",
  component: FormField,
  decorators: [
    withServices({
      i18n: {
        required: "required",
        inputRequired: "Input is required.",
        inputEmail: "Input is not an email-address.",
        fieldsNeedAttention: "__$1__ field(s) above need your attention.",
      },
    }),
  ],
} as Meta;

function Example() {
  const form = useBitForm({ defaultValues: { name: "", email: "" } });
  const name = useBitField({
    control: form.control,
    name: "name",
    validators: [Validators.required],
  });
  const email = useBitField({
    control: form.control,
    name: "email",
    validators: [Validators.required, Validators.email],
  });
  return (
    <BitForm form={form} onSubmit={() => form.markAllAsTouched()}>
      <FormField label={<Label>Name</Label>} control={name.control}>
        <Input {...name.field} />
      </FormField>
      <FormField label={<Label>Email</Label>} control={email.control}>
        <Input {...email.field} />
      </FormField>
      <Button type="submit" buttonType="primary">
        Submit
      </Button>
      <ErrorSummary controls={{ name: name.control, email: email.control }} />
    </BitForm>
  );
}

export const Default: StoryObj = {
  render: () => <Example />,
};
