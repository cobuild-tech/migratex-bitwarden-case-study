import type { Meta, StoryObj } from "@storybook/react-vite";
import { FormEvent, useState } from "react";
import { getByText, userEvent } from "storybook/test";

import { withServices } from "../../.storybook/story-services";
import { Button } from "../button/button";
import { Checkbox } from "../checkbox/checkbox";
import { Label } from "../form-control/label";
import { FormControl, FormControlGroup } from "../form-control/form-control";
import { BitForm, useBitForm } from "../form-field/bit-form";
import { useBitField } from "../form-field/control-state";
import { ErrorSummary } from "../form-field/error";
import { FormField } from "../form-field/form-field";
import {
  forbiddenCharacters,
  trimValidator,
  ValidatorFn,
  Validators,
} from "../form-field/validators";
import { Hint } from "../hint/hint";
import { Input } from "../input/input";
import { MultiSelect, SelectItemView } from "../select/multi-select";
import { Select } from "../select/select";
import { RadioButton } from "../radio-button/radio-button";

export default {
  title: "Component Library/Form",
  decorators: [
    withServices({
      i18n: {
        selectPlaceholder: "-- Select --",
        required: "required",
        checkboxRequired: "Option is required",
        inputRequired: "Input is required.",
        inputEmail: "Input is not an email address.",
        inputForbiddenCharacters: (char) => `The following characters are not allowed: "${char}"`,
        inputMinValue: (min) => `Input value must be at least ${min}.`,
        inputMaxValue: (max) => `Input value must not exceed ${max}.`,
        inputMinLength: (min) => `Input value must be at least ${min} characters long.`,
        inputMaxLength: (max) => `Input value must not exceed ${max} characters in length.`,
        inputTrimValidator: `Input must not contain only whitespace.`,
        multiSelectPlaceholder: "-- Type to Filter --",
        multiSelectLoading: "Retrieving options...",
        multiSelectNotFound: "No items found",
        multiSelectClearAll: "Clear all",
        removeItem: "remove item",
        fieldsNeedAttention: "__$1__ field(s) above need your attention.",
      },
    }),
  ],
} as Meta;

type Story = StoryObj;

const countries = [
  { value: "us", label: "United States" },
  { value: "ca", label: "Canada" },
  { value: "gb", label: "United Kingdom" },
];
const groups: SelectItemView[] = Array.from({ length: 7 }, (_, index) => ({
  id: String(index + 1),
  listName: `Group ${index + 1}`,
  labelName: `Group ${index + 1}`,
  icon: "bwi-family",
}));

function FullExampleForm() {
  const [country, setCountry] = useState<string | null>();
  const [selectedGroups, setSelectedGroups] = useState<SelectItemView[]>([]);
  const [terms, setTerms] = useState(false);
  const [updates, setUpdates] = useState("yes");
  const submit = (event: FormEvent) => event.preventDefault();
  return (
    <form onSubmit={submit}>
      <FormField label={<Label>Name</Label>} required>
        <Input />
      </FormField>
      <FormField label={<Label>Email</Label>} required>
        <Input type="email" />
      </FormField>
      <FormField label={<Label>Country</Label>} required>
        <Select items={countries} value={country} onChange={setCountry} />
      </FormField>
      <FormField label={<Label>Groups</Label>} required>
        <MultiSelect baseItems={groups} value={selectedGroups} onChange={setSelectedGroups} />
      </FormField>
      <FormField label={<Label>Age</Label>}>
        <Input type="number" min={0} max={150} />
      </FormField>
      <FormControl
        label={<Label>Agree to terms</Label>}
        hint={<Hint>Required for the service to work properly</Hint>}
      >
        <Checkbox checked={terms} onChange={(event) => setTerms(event.target.checked)} />
      </FormControl>
      <FormControlGroup value={updates} onChange={(value) => setUpdates(String(value))}>
        <RadioButton value="yes" label={<Label>Yes</Label>} />
        <RadioButton value="no" label={<Label>No</Label>} />
        <RadioButton value="later" label={<Label>Decide later</Label>} />
      </FormControlGroup>
      <Button type="submit" buttonType="primary">
        Submit
      </Button>
    </form>
  );
}

export const FullExample: Story = { render: () => <FullExampleForm /> };

type Values = {
  required: string;
  whitespace: string;
  email: string;
  minLength: string;
  maxLength: string;
  minValue: number;
  maxValue: number;
  forbiddenChars: string;
};

const fields: {
  name: keyof Values;
  label: string;
  hint: string;
  type?: "email" | "number";
  validators: ValidatorFn[];
}[] = [
  {
    name: "required",
    label: "Required validation",
    validators: [Validators.required],
    hint: "This field is required. Submit form or blur input to see error",
  },
  {
    name: "email",
    type: "email",
    label: "Email validation",
    validators: [Validators.email],
    hint: "This field contains a malformed email address. Submit form or blur input to see error",
  },
  {
    name: "minLength",
    label: "Min length validation",
    validators: [Validators.minLength(8)],
    hint: "Value must be at least 8 characters. Submit form or blur input to see error",
  },
  {
    name: "maxLength",
    label: "Max length validation",
    validators: [Validators.maxLength(8)],
    hint: "Value must be less then 8 characters. Submit form or blur input to see error",
  },
  {
    name: "minValue",
    type: "number",
    label: "Min number value validation",
    validators: [Validators.min(10)],
    hint: "Value must be greater than 10. Submit form or blur input to see error",
  },
  {
    name: "maxValue",
    type: "number",
    label: "Max number value validation",
    validators: [Validators.max(10)],
    hint: "Value must be less than than 10. Submit form or blur input to see error",
  },
  {
    name: "forbiddenChars",
    label: "Forbidden characters validation",
    validators: [forbiddenCharacters(["#", "!", "$"])],
    hint: "Value must not contain '#', '!' or '$'. Submit form or blur input to see error",
  },
  {
    name: "whitespace",
    label: "White space validation",
    validators: [trimValidator],
    hint: "This input contains only white space. Submit form or blur input to see error",
  },
];

function ValidationsForm() {
  const form = useBitForm<Values>({
    defaultValues: {
      required: "",
      whitespace: "    ",
      email: "example?bad-email",
      minLength: "Hello",
      maxLength: "Hello there",
      minValue: 9,
      maxValue: 15,
      forbiddenChars: "Th!$ value cont#in$ forbidden char$",
    },
  });
  // Keep each hook call explicit. The fields are static, but calling a hook from `map` still
  // violates React's Rules of Hooks and makes future conditional edits unsafe.
  const required = useBitField({
    control: form.control,
    name: "required",
    validators: fields[0].validators,
  });
  const email = useBitField({
    control: form.control,
    name: "email",
    validators: fields[1].validators,
  });
  const minLength = useBitField({
    control: form.control,
    name: "minLength",
    validators: fields[2].validators,
  });
  const maxLength = useBitField({
    control: form.control,
    name: "maxLength",
    validators: fields[3].validators,
  });
  const minValue = useBitField({
    control: form.control,
    name: "minValue",
    validators: fields[4].validators,
  });
  const maxValue = useBitField({
    control: form.control,
    name: "maxValue",
    validators: fields[5].validators,
  });
  const forbiddenChars = useBitField({
    control: form.control,
    name: "forbiddenChars",
    validators: fields[6].validators,
  });
  const whitespace = useBitField({
    control: form.control,
    name: "whitespace",
    validators: fields[7].validators,
  });
  const bound = [
    required,
    email,
    minLength,
    maxLength,
    minValue,
    maxValue,
    forbiddenChars,
    whitespace,
  ];
  const controls = Object.fromEntries(fields.map((f, i) => [f.name, bound[i].control]));
  return (
    <BitForm form={form} onSubmit={() => form.markAllAsTouched()}>
      {fields.map((f, i) => (
        <FormField
          key={f.name}
          label={<Label>{f.label}</Label>}
          hint={<Hint>{f.hint}</Hint>}
          control={bound[i].control}
        >
          <Input type={f.type} {...bound[i].field} />
        </FormField>
      ))}
      <Button type="submit" buttonType="primary">
        Submit
      </Button>
      <ErrorSummary controls={controls} />
    </BitForm>
  );
}

export const Validations: Story = {
  render: () => <ValidationsForm />,
  play: async ({ canvasElement }) => {
    await userEvent.click(getByText(canvasElement, "Submit"));
  },
};
