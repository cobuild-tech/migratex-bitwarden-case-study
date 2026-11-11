import type { Meta, StoryObj } from "@storybook/react-vite";

import { Kbd, KbdProps } from "./kbd";

export default {
  title: "Component Library/Kbd",
  component: Kbd,
  args: {
    keys: ["modifier", "F"],
  },
} as Meta<KbdProps>;

type Story = StoryObj<KbdProps>;

export const Default: Story = {
  render: (args) => <Kbd {...args} />,
};

export const SingleKey: Story = {
  ...Default,
  args: {
    keys: ["Esc"],
  },
};
