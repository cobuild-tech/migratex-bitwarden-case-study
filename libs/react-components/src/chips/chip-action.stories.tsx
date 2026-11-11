import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import type { BitwardenIcon } from "../shared/icon";

import { ChipSize, ChipVariant } from "./base-chip";
import { ChipAction } from "./chip";

type ChipActionProps = ComponentProps<typeof ChipAction>;

export default {
  title: "Component Library/Chips/Chip Action",
  component: ChipAction,
  args: {
    disabled: false,
    label: "Chip Label",
  },
} as Meta<ChipActionProps>;

type Story = StoryObj<ChipActionProps>;

export const Default: Story = {
  render: ({ disabled, startIcon, label, variant, size }: ChipActionProps) => (
    <ChipAction
      disabled={disabled}
      startIcon={startIcon}
      label={label}
      variant={variant}
      size={size}
    />
  ),
};

export const WithStartIcon: Story = {
  ...Default,
  args: {
    startIcon: "bwi-check-circle",
  },
};

export const Inactive: Story = {
  ...Default,
  args: {
    startIcon: "bwi-filter",
    disabled: true,
  },
};

export const WithLongLabel: Story = {
  ...Default,
  args: {
    startIcon: "bwi-filter",
    label: "This is a chip action with a very long label that should truncate",
  },
};

const variants: [string, ChipVariant, BitwardenIcon][] = [
  ["Primary", "primary", "bwi-check"],
  ["Subtle", "subtle", "bwi-folder"],
  ["Accent Primary", "accent-primary", "bwi-info-circle"],
  ["Accent Secondary", "accent-secondary", "bwi-exclamation-triangle"],
];

export const AllVariants: Story = {
  render: () => (
    <div className="tw-space-y-4">
      {variants.map(([label, variant, icon]) => (
        <div key={variant}>
          <h3 className="tw-text-sm tw-font-semibold tw-mb-2">{label}</h3>
          <ChipAction label={label} variant={variant} startIcon={icon} />
        </div>
      ))}
    </div>
  ),
};

const sizeGroups: [string, ChipSize][] = [
  ["Small", "small"],
  ["Large", "large"],
];

export const AllSizes: Story = {
  render: () => (
    <div className="tw-space-y-4">
      {sizeGroups.map(([sizeLabel, size]) => (
        <div key={size}>
          <h3 className="tw-text-sm tw-font-semibold tw-mb-2">{sizeLabel}</h3>
          <div className="tw-flex tw-flex-wrap tw-gap-2 tw-items-center">
            {variants.map(([label, variant]) => (
              <ChipAction
                key={variant}
                label={`${sizeLabel} ${label}`}
                size={size}
                variant={variant}
                startIcon="bwi-tag"
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  ),
};

const states: [string, string | undefined][] = [
  ["Default", undefined],
  ["Hover", "tw-test-hover"],
  ["Focus", "tw-test-focus-visible"],
];

export const InteractionStates: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-6">
      {states.map(([name, cls]) => (
        <div key={name} className="tw-flex tw-items-center tw-gap-6">
          <span className="tw-text-sm tw-text-fg-body tw-w-24">{name}</span>
          {variants.map(([, variant]) => (
            <ChipAction
              key={variant}
              type="button"
              label="Chip Label"
              startIcon="bwi-tag"
              variant={variant}
              className={cls}
            />
          ))}
        </div>
      ))}
    </div>
  ),
};
