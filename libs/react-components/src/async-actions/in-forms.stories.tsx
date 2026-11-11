import type { Meta, StoryObj } from "@storybook/react-vite";
import { delay, of } from "rxjs";

import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";

import { withServices } from "../../.storybook/story-services";
import { Button } from "../button/button";
import { Label } from "../form-control/label";
import { BitForm, useBitForm } from "../form-field/bit-form";
import { useBitField } from "../form-field/control-state";
import { FormField } from "../form-field/form-field";
import { Validators } from "../form-field/validators";
import { IconButton } from "../icon-button/icon-button";
import { Input } from "../input/input";

type Handlers = {
  refresh: () => unknown;
  submit: (valid: boolean) => unknown;
  remove: () => unknown;
};

// The Angular story's wrapper components render `<app-promise-example>`/`<app-observable-example>`.
function Example({ host, handlers }: { host: string; handlers: Handlers }) {
  const Host = host as unknown as "span";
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
  const submit = () => {
    form.markAllAsTouched();
    return handlers.submit(!name.control.errors && !email.control.errors);
  };
  return (
    <Host>
      <BitForm form={form} onSubmit={submit}>
        <FormField label={<Label>Name</Label>} control={name.control}>
          <Input {...name.field} />
        </FormField>

        <FormField
          label={<Label>Email</Label>}
          control={email.control}
          suffix={
            <IconButton
              type="button"
              label="Refresh"
              icon="bwi-refresh"
              formButton
              action={handlers.refresh}
            />
          }
        >
          <Input {...email.field} />
        </FormField>

        <Button className="tw-me-2" type="submit" buttonType="primary" formButton>
          Submit
        </Button>
        <Button className="tw-me-2" type="button" buttonType="secondary" formButton>
          Cancel
        </Button>
        <Button
          className="tw-me-2"
          type="button"
          buttonType="danger"
          formButton
          action={handlers.remove}
        >
          Delete
        </Button>
        <Button className="tw-me-2" type="button" buttonType="secondary" formButton disabled>
          Inactive
        </Button>
        <IconButton
          className="tw-me-2"
          type="button"
          buttonType="primaryGhost"
          icon="bwi-trash"
          label="Delete"
          formButton
          action={handlers.remove}
        />
      </BitForm>
    </Host>
  );
}

const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 2000));

const promiseHandlers: Handlers = {
  refresh: wait,
  submit: async (valid) => {
    if (!valid) {
      return;
    }
    await wait();
  },
  remove: wait,
};

const observableHandlers: Handlers = {
  refresh: () => of("fake observable").pipe(delay(2000)),
  submit: (valid) => (valid ? of("fake observable").pipe(delay(2000)) : undefined),
  remove: () => of("fake observable").pipe(delay(2000)),
};

export default {
  title: "Component Library/Async Actions/In Forms",
  decorators: [
    withServices({
      i18n: {
        required: "required",
        inputRequired: "Input is required.",
        inputEmail: "Input is not an email-address.",
        loading: "Loading",
      },
      services: [
        [
          ValidationService,
           
          { showError: (e: unknown) => console.log("ValidationService.showError", e) },
        ],
      ],
    }),
  ],
} as Meta;

type Story = StoryObj;

export const UsingPromise: Story = {
  render: () => <Example host="app-promise-example" handlers={promiseHandlers} />,
};

export const UsingObservable: Story = {
  render: () => <Example host="app-observable-example" handlers={observableHandlers} />,
};
