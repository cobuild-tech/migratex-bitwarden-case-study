import type { Meta, StoryObj } from "@storybook/react-vite";
import { findByRole, fn, userEvent } from "storybook/test";

import { StoryServices } from "../../.storybook/story-services";

import { ChipGroup, ChipGroupItem, ChipGroupProps } from "./chip-group";

const chips: ChipGroupItem[] = [
  { id: "personal", label: "Personal", variant: "subtle" },
  { id: "work", label: "Work", variant: "subtle" },
  { id: "shared", label: "Shared", variant: "subtle" },
  { id: "archived", label: "Archived", variant: "subtle" },
  { id: "favorite", label: "Favorite", variant: "subtle" },
];

const singleChip: ChipGroupItem[] = [{ id: "personal", label: "Personal", variant: "subtle" }];

const variants = ["primary", "subtle", "accent-primary", "accent-secondary"] as const;
const manyChips: ChipGroupItem[] = Array.from({ length: 30 }, (_, i) => ({
  id: `label-${i + 1}`,
  label: `Label ${i + 1}`,
  variant: variants[i % variants.length],
}));

export default {
  title: "Component Library/Chips/Chip Group",
  decorators: [
    (Story) => (
      <StoryServices
        messages={{
          showMore: "Show more",
          showMoreCount: "Show 5 more",
          removeItem: (name) => `Remove ${name}`,
        }}
      >
        <Story />
      </StoryServices>
    ),
  ],
  args: {
    onChipSelect: fn(),
    onChipDismiss: fn(),
  },
} as Meta<ChipGroupProps>;

type Story = StoryObj<ChipGroupProps>;

const inWidth = (width: string) => (args: ChipGroupProps) => (
  <div style={{ width }}>
    <ChipGroup chips={args.chips} onChipSelect={args.onChipSelect} />
  </div>
);

export const Default: Story = {
  render: inWidth("600px"),
  args: { chips },
};

export const Narrow: Story = {
  render: inWidth("200px"),
  args: { chips },
};

export const WithIcons: Story = {
  render: inWidth("300px"),
  args: {
    chips: [
      {
        id: "engineering",
        label: "Engineering",
        variant: "subtle",
        startIcon: "bwi-collection-shared",
      },
      { id: "design", label: "Design", variant: "subtle", startIcon: "bwi-collection-shared" },
      { id: "support", label: "Support", variant: "subtle", startIcon: "bwi-collection-shared" },
      { id: "sales", label: "Sales", variant: "subtle", startIcon: "bwi-collection-shared" },
    ],
  },
};

/** Each chip carries a dismiss button; `accessibleName` qualifies it and the tooltip. */
export const Dismissible: Story = {
  render: (args) => (
    <div style={{ width: "300px" }}>
      <ChipGroup dismissible chips={args.chips} onChipDismiss={args.onChipDismiss} />
    </div>
  ),
  args: {
    chips: [
      { id: "type:0", label: "Login", accessibleName: "Type: Login", startIcon: "bwi-list" },
      { id: "type:1", label: "Card", accessibleName: "Type: Card", startIcon: "bwi-list" },
      { id: "folder", label: "Folder: Work" },
      { id: "vault", label: "Vault: My vault" },
    ],
  },
};

/** The size applies to the "+N" chip too. */
export const Small: Story = {
  render: (args) => (
    <div style={{ width: "300px" }}>
      <ChipGroup size="small" chips={args.chips} onChipSelect={args.onChipSelect} />
    </div>
  ),
  args: { chips },
};

/** With no chips, the group renders an empty container and no "+N" chip. */
export const Empty: Story = {
  render: inWidth("300px"),
  args: { chips: [] },
};

/** Nearly all chips collapse into "+N"; the popover scrolls past its max height. */
export const ScrollingOverflow: Story = {
  render: inWidth("200px"),
  args: { chips: manyChips },
  play: async (context) => {
    const chip = await findByRole(context.canvasElement, "button", { name: "Show 5 more" });
    await userEvent.click(chip);
  },
};

export const Truncation: Story = {
  render: (args) => (
    <>
      <div>The visible pinned chip should truncate at very small container sizes</div>
      <div className="tw-w-28 tw-border tw-border-solid tw-border-secondary-300">
        <ChipGroup chips={args.chips} onChipSelect={args.onChipSelect} />
      </div>
      <div className="tw-mt-4 tw-w-16 tw-border tw-border-solid tw-border-secondary-300">
        <ChipGroup chips={singleChip} onChipSelect={args.onChipSelect} />
      </div>
    </>
  ),
  args: { chips },
};

/** Drag the corner to resize and watch chips move in and out of "+N". */
export const Resizable: Story = {
  render: (args) => (
    <div
      className="tw-resize-x tw-overflow-hidden tw-rounded tw-border tw-border-solid tw-border-secondary-300 tw-p-2"
      style={{ width: "400px", maxWidth: "100%" }}
    >
      <ChipGroup chips={args.chips} onChipSelect={args.onChipSelect} />
    </div>
  ),
  args: { chips },
};
