import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { withServices } from "../../.storybook/story-services";
import { Label } from "../form-control/label";
import { Input } from "../input/input";

import { FormField } from "./form-field";
import { PasswordInputToggle } from "./password-input-toggle";

export default {
  title: "Component Library/Form/Password Toggle",
  component: PasswordInputToggle,
  decorators: [
    withServices({ i18n: { toggleVisibility: "Toggle visibility", loading: "Loading" } }),
  ],
} as Meta;

type Story = StoryObj<{ toggled?: boolean }>;

export const Default: Story = {
  render: () => (
    <form>
      <FormField label={<Label>Password</Label>} suffix={<PasswordInputToggle type="button" />}>
        <Input type="password" />
      </FormField>
    </form>
  ),
};

function BindingExample({ initial }: { initial: boolean }) {
  const [toggled, setToggled] = useState(initial);
  return (
    <form>
      <FormField
        label={<Label>Password</Label>}
        suffix={
          <PasswordInputToggle type="button" toggled={toggled} onToggledChange={setToggled} />
        }
      >
        <Input type="password" />
      </FormField>
      <label className="tw-text-main">
        Checked:{" "}
        <input type="checkbox" checked={toggled} onChange={(e) => setToggled(e.target.checked)} />
      </label>
    </form>
  );
}

export const Binding: Story = {
  render: (args) => <BindingExample initial={!!args.toggled} />,
  args: { toggled: false },
};
