import type { Meta, StoryObj } from "@storybook/react-vite";

import { IconTile, IconTileProps, IconTileVariant } from "./icon-tile";

export default {
  title: "Component Library/Icon Tile",
  component: IconTile,
  args: {
    icon: "bwi-star",
    variant: "primary",
    emphasis: "subtle",
    size: "base",
  },
} as Meta<IconTileProps>;

type Story = StoryObj<IconTileProps>;

export const Default: Story = {
  render: (args) => <IconTile {...args} />,
};

const tile = (variant: IconTileVariant, label: string, bold = false) => (
  <div key={label} className="tw-flex tw-flex-col tw-items-center tw-gap-2">
    <IconTile icon="bwi-clock" variant={variant} emphasis={bold ? "bold" : undefined} />
    <span className="tw-text-sm tw-text-muted">{label}</span>
  </div>
);

const decorative: [IconTileVariant, string][] = [
  ["brand", "Brand"],
  ["teal", "Teal"],
  ["green", "Green"],
  ["orange", "Orange"],
  ["red", "Red"],
  ["purple", "Purple"],
  ["gray", "Gray"],
];

export const AllVariants: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-8">
      <div>
        <h3 className="tw-text-lg tw-font-semibold tw-mb-4">Semantic</h3>
        <div className="tw-flex tw-gap-4 tw-items-center tw-flex-wrap">
          {tile("primary", "Primary")}
          {tile("success", "Success")}
          {tile("danger", "Danger")}
          {tile("warning", "Warning")}
          {tile("dark", "Dark")}
        </div>
      </div>

      <div>
        <h3 className="tw-text-lg tw-font-semibold tw-mb-4">Decorative — Subtle</h3>
        <div className="tw-flex tw-gap-4 tw-items-center tw-flex-wrap">
          {decorative.map(([v, l]) => tile(v, l))}
        </div>
      </div>

      <div>
        <h3 className="tw-text-lg tw-font-semibold tw-mb-4">Decorative — Bold</h3>
        <div className="tw-flex tw-gap-4 tw-items-center tw-flex-wrap">
          {decorative.map(([v, l]) => tile(v, l, true))}
        </div>
      </div>
    </div>
  ),
};

export const CustomColor: Story = {
  ...Default,
  args: {
    color: "#f8e71c",
  },
};

export const AllSizes: Story = {
  render: () => (
    <div className="tw-flex tw-gap-4 tw-items-end">
      {(
        [
          ["xs", "XS (16px)"],
          ["sm", "SM (24px)"],
          ["base", "Base (32px)"],
          ["lg", "LG (48px)"],
          ["xl", "XL (64px)"],
        ] as const
      ).map(([size, label]) => (
        <div key={size} className="tw-flex tw-flex-col tw-items-center tw-gap-2">
          <IconTile icon="bwi-star" variant="primary" size={size} />
          <span className="tw-text-sm tw-text-muted">{label}</span>
        </div>
      ))}
    </div>
  ),
};
