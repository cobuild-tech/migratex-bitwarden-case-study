import type { Meta, StoryObj } from "@storybook/react-vite";

import { Badge, BadgeProps } from "./badge";

export default {
  title: "Component Library/Badge",
  component: Badge,
} as Meta<BadgeProps>;

type Story = StoryObj<BadgeProps>;

export const Default: Story = {
  render: (args) => (
    <Badge as="bit-badge" {...args}>
      Badge text
    </Badge>
  ),
  args: {
    variant: "primary",
  },
};

export const NoStartIcon: Story = {
  render: (args) => (
    <>
      <p>
        Passing <code>[startIcon]="null"</code> to badge component will prevent the icon from
        rendering the default icon
      </p>
      <Badge as="bit-badge" startIcon={args.startIcon}>
        Badge text
      </Badge>
    </>
  ),
  args: {
    startIcon: null,
  },
};

const variants = [
  ["Primary", "primary", "Primary"],
  ["Subtle", "subtle", "Subtle"],
  ["Success", "success", "Success"],
  ["Warning", "warning", "Warning"],
  ["Danger", "danger", "Danger"],
  ["Accent Primary (Has no default icon)", "accent-primary", "Accent Primary"],
] as const;

export const AllVariants: Story = {
  render: () => (
    <div className="tw-space-y-4">
      {variants.map(([heading, variant, text]) => (
        <div key={variant}>
          <h3 className="tw-text-sm tw-font-semibold tw-mb-2">{heading}</h3>
          <Badge as="bit-badge" variant={variant}>
            {text}
          </Badge>
        </div>
      ))}
    </div>
  ),
};

export const Small: Story = {
  ...Default,
  args: {
    size: "small",
    startIcon: "bwi-folder",
  },
};

export const Truncated: Story = {
  render: (args) => (
    <div className="tw-flex tw-flex-col tw-gap-4">
      <div>
        <span className="tw-text-main tw-block tw-mb-2">
          Long text (auto-truncates with tooltip on hover; default behavior):
        </span>
        <Badge as="bit-badge" {...args}>
          This is a very long badge text that will automatically truncate
        </Badge>
      </div>
      <div>
        <span className="tw-text-main tw-block tw-mb-2">
          Long text (with <code>[truncate]="false"</code>):
        </span>
        <Badge as="bit-badge" truncate={false}>
          This is a very long badge text that will NOT automatically truncate
        </Badge>
      </div>
    </div>
  ),
};

export const CustomTooltip: Story = {
  render: (args) => (
    <div className="tw-ms-10">
      <Badge as="bit-badge" {...args}>
        Custom text and position
      </Badge>
    </div>
  ),
  args: {
    variant: "primary",
    tooltip: "Different text than badge text",
    tooltipPosition: "below-center",
  },
};
