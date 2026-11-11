import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { withServices } from "../../.storybook/story-services";
import { FormField } from "../form-field/form-field";
import { Label } from "../form-control/label";

import { Select, SelectOptionValue } from "./select";

const items: SelectOptionValue<string>[] = [
  {
    value: "value1",
    label: "Value 1",
    icon: "bwi-collection-shared",
    description:
      "Very cool hint text that is also incredibly long, so helpful that it will need to truncate if you shrink the window width",
  },
  {
    value: "value2",
    label: "Value 2 very long label though so it will truncate on small screen",
    icon: "bwi-collection-shared",
  },
  { value: "value3", label: "Value 3", icon: "bwi-collection-shared" },
  { value: "value4", label: "Value 4", icon: "bwi-collection-shared", disabled: true },
];

const tileItems: SelectOptionValue<string>[] = [
  {
    value: "login",
    label: "Login",
    iconTile: { icon: "bwi-globe", variant: "brand" },
    description:
      "Very cool hint text that is also incredibly long, so helpful that it will need to truncate if you shrink the window width",
  },
  {
    value: "card",
    label: "Card with a very long label though so it will truncate on small screens",
    iconTile: { icon: "bwi-credit-card", variant: "teal" },
  },
  {
    value: "identity",
    label: "Identity",
    iconTile: { icon: "bwi-id-card", variant: "purple", emphasis: "bold" },
  },
  {
    value: "note",
    label: "Note with a custom color",
    iconTile: { icon: "bwi-sticky-note", color: "#f8e71c" },
  },
  {
    value: "sshKey",
    label: "SSH key",
    iconTile: { icon: "bwi-key", variant: "green" },
    disabled: true,
  },
];

function BoundSelect({
  options = items,
  disabled = false,
}: {
  options?: SelectOptionValue<string>[];
  disabled?: boolean;
}) {
  const [value, setValue] = useState<string | null>();
  return (
    <FormField label={<Label>Choose a value</Label>}>
      <Select items={options} value={value} onChange={setValue} disabled={disabled} />
    </FormField>
  );
}

export default {
  title: "Component Library/Form/Select",
  component: Select,
  decorators: [withServices({ i18n: { selectPlaceholder: "-- Select --", required: "required" } })],
  args: { disabled: false },
  parameters: {
    design: {
      type: "figma",
      url: "https://www.figma.com/design/Zt3YSeb6E6lebAffrNLa0h/Tailwind-Component-Library?node-id=13213-55392&t=b5tDKylm5sWm2yKo-4",
    },
  },
} as Meta<typeof Select>;

type Story = StoryObj<typeof Select>;

export const Default: Story = { render: (args) => <BoundSelect disabled={args.disabled} /> };
export const Disabled: Story = { render: () => <BoundSelect disabled /> };
export const IconTiles: Story = {
  render: (args) => <BoundSelect options={tileItems} disabled={args.disabled} />,
};
