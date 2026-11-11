import type { Meta, StoryObj } from "@storybook/react-vite";

import { BITWARDEN_ICONS } from "../../../components/src/shared/icon";

import { Icon, IconProps } from "./icon";

export default {
  title: "Component Library/Icon",
  component: Icon,
  argTypes: {
    name: {
      control: { type: "select" },
      options: BITWARDEN_ICONS,
    },
  },
} as Meta<IconProps>;

type Story = StoryObj<IconProps>;

export const Default: Story = {
  args: {
    name: "bwi-lock",
  },
};

export const AllIcons: Story = {
  render: () => (
    <div className="tw-grid tw-grid-cols-[repeat(auto-fit,minmax(150px,1fr))] tw-gap-4 tw-p-4">
      {BITWARDEN_ICONS.map((icon) => (
        <div
          key={icon}
          className="tw-flex tw-flex-col tw-items-center tw-p-2 tw-border tw-border-secondary-300 tw-rounded"
        >
          <Icon name={icon} className="tw-text-2xl tw-mb-2" />
          <span className="tw-text-xs tw-text-center">{icon}</span>
        </div>
      ))}
    </div>
  ),
};

export const WithAriaLabel: Story = {
  args: {
    name: "bwi-lock",
    ariaLabel: "Secure lock icon",
  },
};

export const FixedWidth: Story = {
  args: {
    name: "bwi-lock",
    fixedWidth: true,
  },
};

export const FixedWidthComparison: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-2">
      {(["bwi-lock", "bwi-eye", "bwi-collection"] as const).map((name) => (
        <div key={name} className="tw-flex tw-items-center tw-gap-2">
          <Icon name={name} fixedWidth />
          <span>{name} (fixed width)</span>
        </div>
      ))}
      <hr className="tw-my-2" />
      {(["bwi-lock", "bwi-eye", "bwi-collection"] as const).map((name) => (
        <div key={name} className="tw-flex tw-items-center tw-gap-2">
          <Icon name={name} />
          <span>{name} (default)</span>
        </div>
      ))}
    </div>
  ),
};

export const CompareWithLegacy: Story = {
  // No space between the two: Angular templates drop whitespace-only text between elements.
  render: () => (
    <>
      <Icon name="bwi-lock" />
      <i className="bwi bwi-lock"></i>
    </>
  ),
};
