import type { Meta, StoryObj } from "@storybook/react-vite";

import { Berry, BerryProps, BerryVariant } from "./berry";

export default {
  title: "Component Library/Berry",
  component: Berry,
  args: {
    type: "count",
    variant: "primary",
    value: 5,
    maxDigits: undefined,
  },
} as Meta<BerryProps>;

type Story = StoryObj<BerryProps>;

export const Primary: Story = {
  render: ({ type, variant, value }) => <Berry type={type} variant={variant} value={value} />,
};

// The Angular story uses this name; matching it keeps the story ids paired.
// eslint-disable-next-line storybook/prefer-pascal-case
export const statusType: Story = {
  render: () => (
    <div className="tw-flex tw-items-center tw-gap-4">
      <Berry type="status" variant="primary" />
      <Berry type="status" variant="subtle" />
      <Berry type="status" variant="success" />
      <Berry type="status" variant="warning" />
      <Berry type="status" variant="danger" />
      <Berry type="status" variant="accentPrimary" />
      <div className="tw-p-2 tw-bg-bg-contrast">
        <Berry type="status" variant="contrast" />
      </div>
    </div>
  ),
};

// The Angular story uses this name; matching it keeps the story ids paired.
// eslint-disable-next-line storybook/prefer-pascal-case
export const countType: Story = {
  render: () => (
    <div className="tw-flex tw-items-center tw-gap-4">
      <Berry value={5} />
      <Berry value={50} />
      <Berry value={500} />
      <Berry value={5000} />
    </div>
  ),
};

export const WithMaxDigits: Story = {
  render: ({ maxDigits, type, variant, value }) => (
    <Berry maxDigits={maxDigits} type={type} variant={variant} value={value} />
  ),
  args: {
    value: 100,
    maxDigits: 2,
  },
};

const rows: [string, BerryVariant][] = [
  ["Primary:", "primary"],
  ["Subtle:", "subtle"],
  ["Success:", "success"],
  ["Warning:", "warning"],
  ["Danger:", "danger"],
  ["Accent primary:", "accentPrimary"],
];

const counts = (variant: BerryVariant) => [
  <Berry key="s" type="status" variant={variant} />,
  ...[5, 50, 500, 5000].map((v) => <Berry key={v} variant={variant} value={v} />),
];

export const AllVariants: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-4">
      {rows.map(([label, variant]) => (
        <div key={variant} className="tw-flex tw-items-center tw-gap-4">
          <span className="tw-w-20">{label}</span>
          {counts(variant)}
        </div>
      ))}

      <div className="tw-flex tw-items-center tw-gap-4 tw-bg-bg-contrast">
        <span className="tw-w-20 tw-text-fg-contrast">Contrast:</span>
        {counts("contrast")}
      </div>
    </div>
  ),
};
