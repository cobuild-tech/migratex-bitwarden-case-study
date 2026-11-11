import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChangeEvent, useState } from "react";

import { withServices } from "../../.storybook/story-services";
import { Label } from "../form-control/label";
import { Input } from "../input/input";

import { useControlState } from "./control-state";
import { FormField } from "./form-field";
import { forbiddenCharacters, trimValidator, ValidatorFn } from "./validators";

export default {
  title: "Component Library/Form/Custom Validators",
  component: FormField,
  decorators: [
    withServices({
      i18n: {
        inputForbiddenCharacters: (chars) => `The following characters are not allowed: ${chars}`,
        inputTrimValidator: "Input must not contain only whitespace.",
      },
    }),
  ],
} as Meta;

function NameForm({ validators }: { validators: ValidatorFn[] }) {
  const [value, setValue] = useState("");
  const { state, markAsTouched } = useControlState({ value, validators });
  return (
    <form>
      <FormField label={<Label>Name</Label>} control={state}>
        <Input
          value={value}
          onChange={(e: ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
          onBlur={markAsTouched}
        />
      </FormField>
    </form>
  );
}

export const ForbiddenCharacters: StoryObj = {
  render: () => (
    <NameForm
      validators={[forbiddenCharacters(["\\", "/", "@", "#", "$", "%", "^", "&", "*", "(", ")"])]}
    />
  ),
};

/** Angular runs this validator only on submit (`updateOn: "submit"`). */
export const TrimValidator: StoryObj = {
  render: () => <NameForm validators={[trimValidator]} />,
};
