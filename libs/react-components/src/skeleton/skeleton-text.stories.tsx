import type { Meta, StoryObj } from "@storybook/react-vite";

import { SkeletonText, SkeletonTextProps } from "./skeleton";

export default {
  title: "Component Library/Skeleton/Skeleton Text",
  component: SkeletonText,
  args: {
    lines: 1,
  },
  argTypes: {
    lines: {
      control: { type: "number", min: 1 },
    },
  },
} as Meta<SkeletonTextProps>;

type Story = StoryObj<SkeletonTextProps>;

export const Text: Story = {
  render: (args) => <SkeletonText {...args} />,
};

export const TextMultiline: Story = {
  render: (args) => <SkeletonText {...args} />,
  args: {
    lines: 5,
  },
};
