import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { withServices } from "../../.storybook/story-services";
import { FormControl, FormControlCard, FormControlGroup } from "../form-control/form-control";
import { Label } from "../form-control/label";
import { Hint } from "../hint/hint";

import { Switch } from "./switch";

export default {
  title: "Component Library/Form/Switch",
  component: Switch,
  decorators: [
    (Story) => (
      <div className="tw-max-w-[600px] ">
        <Story />
      </div>
    ),
    withServices({
      i18n: {
        required: "required",
        inputRequired: "Input is required.",
        inputEmail: "Input is not an email-address.",
      },
    }),
  ],
} as Meta<typeof Switch>;

type Story = StoryObj<typeof Switch>;

/** A `formControlName` switch. */
function Bound({ disabled }: { disabled?: boolean }) {
  const [value, setValue] = useState(false);
  return <Switch selected={value} onChange={setValue} disabled={disabled} />;
}

export const Default: Story = {
  render: (args) => (
    <FormControl
      label={<Label>Example switch</Label>}
      hint={<Hint>This is a hint for the switch</Hint>}
    >
      <Switch {...args} />
    </FormControl>
  ),
  args: { disabled: false, selected: true },
};

export const WithLongLabel: Story = {
  render: (args) => (
    <FormControl
      label={
        <Label>
          This example switch has a super long label. This is not recommended. Switch labels should
          be clear and concise. They should tell the user what turning on the switch will do.
        </Label>
      }
      hint={<Hint>This is a hint for the switch</Hint>}
    >
      <Switch {...args} />
    </FormControl>
  ),
  args: { disabled: false, selected: true },
};

export const WithForm: Story = {
  render: () => (
    <form>
      <FormControl
        label={<Label>Example switch</Label>}
        hint={<Hint>This is a hint for the switch</Hint>}
      >
        <Bound />
      </FormControl>
    </form>
  ),
};

export const Inactive: Story = {
  render: (args) => (
    <FormControl
      label={<Label>Example switch</Label>}
      hint={<Hint>This is a hint for the switch</Hint>}
    >
      <Switch {...args} />
    </FormControl>
  ),
  args: { disabled: true, selected: false },
};

export const FormControlCard_: Story = {
  // Keep the Angular story title while avoiding the imported component's identifier.
  // eslint-disable-next-line storybook/no-redundant-story-name
  name: "Form Control Card",
  render: () => (
    <form>
      <FormControlCard
        icon="bwi-clock"
        label={<Label>Enable feature</Label>}
        hint={<Hint>This feature does some pretty cool stuff</Hint>}
      >
        <Bound />
      </FormControlCard>
    </form>
  ),
};

export const InactiveFormControlCard: Story = {
  render: () => (
    <form>
      <FormControlCard
        icon="bwi-clock"
        label={<Label>Enable feature</Label>}
        hint={<Hint>Enabling this feature will allow you to do cool things.</Hint>}
      >
        <Bound disabled />
      </FormControlCard>
    </form>
  ),
};

export const FormControlCardGroup: Story = {
  render: () => (
    <form>
      <FormControlGroup label={<Label>Notification preferences</Label>}>
        <FormControlCard
          icon="bwi-envelope"
          label={<Label>Email notifications</Label>}
          hint={<Hint>Receive email updates for important activity</Hint>}
        >
          <Bound />
        </FormControlCard>
        <FormControlCard
          icon="bwi-lock"
          label={<Label>Auto-lock</Label>}
          hint={<Hint>Automatically lock after inactivity</Hint>}
        >
          <Bound />
        </FormControlCard>
      </FormControlGroup>
    </form>
  ),
};
