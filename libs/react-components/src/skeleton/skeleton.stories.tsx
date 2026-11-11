import type { Meta, StoryObj } from "@storybook/react-vite";

import { Skeleton, SkeletonProps } from "./skeleton";

export default {
  title: "Component Library/Skeleton/Skeleton",
  component: Skeleton,
  args: {
    edgeShape: "box",
  },
  argTypes: {
    edgeShape: {
      control: { type: "radio" },
      options: ["box", "circle"],
    },
  },
} as Meta<SkeletonProps>;

type Story = StoryObj<SkeletonProps>;

export const BoxEdgeShape: Story = {
  render: (args) => (
    <>
      {/* One text node, as Angular interpolation makes; two nodes would break kerning at "=". */}
      <div className="tw-mb-4">{`Examples of different size shapes with edgeShape=${args.edgeShape}`}</div>
      <div className="tw-flex tw-flex-row tw-gap-8 tw-items-center">
        <Skeleton {...args} className="tw-size-32" />
        <Skeleton {...args} className="tw-w-40 tw-h-5" />
      </div>
    </>
  ),
  args: {
    edgeShape: "box",
  },
};

export const CircleEdgeShape: Story = {
  ...BoxEdgeShape,
  args: {
    edgeShape: "circle",
  },
};
