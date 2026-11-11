import type { Meta, StoryObj } from "@storybook/react-vite";

import { BadgeList, BadgeListProps } from "./badge-list";

export default {
  title: "Component Library/Badge/List (Deprecated)",
  component: BadgeList,
  args: {
    variant: "primary",
    truncate: false,
  },
} as Meta<BadgeListProps>;

type Story = StoryObj<BadgeListProps>;

export const Default: Story = {
  render: (args) => <BadgeList {...args} />,
  args: {
    variant: "primary",
    maxItems: 3,
    items: ["Badge 1", "Badge 2", "Badge 3", "Badge 4", "Badge 5"],
    truncate: false,
  },
};

export const Truncated: Story = {
  ...Default,
  args: {
    variant: "primary",
    maxItems: 3,
    items: ["Badge 1", "Badge 2 containing lengthy text", "Badge 3", "Badge 4", "Badge 5"],
    truncate: true,
  },
};
