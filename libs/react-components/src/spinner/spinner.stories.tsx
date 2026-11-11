import type { Meta, StoryObj } from "@storybook/react-vite";

import { Spinner, SpinnerProps, SpinnerVariant } from "./spinner";

export default {
  title: "Component Library/Spinner",
  component: Spinner,
} as Meta<SpinnerProps>;

type Story = StoryObj<SpinnerProps>;

export const Primary: Story = {
  args: {
    variant: "primary",
    size: "base",
  },
};

const column = (variant: SpinnerVariant) =>
  (["sm", "md", "base", "lg"] as const).map((size) => (
    <Spinner key={size} variant={variant} size={size} />
  ));

export const AllVariants: Story = {
  render: () => (
    <div className="tw-grid tw-grid-cols-6 tw-gap-8 tw-p-8 tw-bg-neutral-100">
      {(
        [
          ["Primary", "primary"],
          ["Subtle", "subtle"],
          ["Success", "success"],
          ["Warning", "warning"],
          ["Danger", "danger"],
        ] as const
      ).map(([label, variant]) => (
        <div key={variant} className="tw-flex tw-flex-col tw-gap-4 tw-items-center">
          <span className="tw-text-sm tw-font-semibold">{label}</span>
          {column(variant)}
        </div>
      ))}

      <div className="tw-bg-bg-contrast">
        <div className="tw-flex tw-flex-col tw-gap-4 tw-items-center tw-text-fg-contrast">
          <span className="tw-text-sm tw-font-semibold tw-text-base">Contrast</span>
          {column("contrast")}
        </div>
      </div>
    </div>
  ),
};

export const SmallSize: Story = {
  args: {
    variant: "primary",
    size: "sm",
  },
};

export const MediumSize: Story = {
  args: {
    variant: "primary",
    size: "md",
  },
};

export const BaseSize: Story = {
  args: {
    variant: "primary",
    size: "base",
  },
};

export const LargeSize: Story = {
  args: {
    variant: "primary",
    size: "lg",
  },
};
