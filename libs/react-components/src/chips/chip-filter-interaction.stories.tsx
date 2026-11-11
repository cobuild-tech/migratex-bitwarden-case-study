import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { ChipFilter, ChipFilterOption } from "./chip-filter";

type Args = { options: ChipFilterOption<string>[]; value?: string; disabled?: boolean };

export default {
  title: "Component Library/Chips/Chip Filter/Interaction States",
  tags: ["!autodocs"],
} as Meta<Args>;

type Story = StoryObj<Args>;

const options: ChipFilterOption<string>[] = [
  { label: "Foo", value: "foo", icon: "bwi-folder" },
  {
    label: "Bar",
    value: "bar",
    icon: "bwi-exclamation-triangle",
    iconClass: "tw-text-danger",
  },
  { label: "Baz", value: "baz", disabled: true },
];

const focusChipButton: Story["play"] = async ({ canvas }) => {
  await waitFor(async () => {
    const chipFilterFocus = await canvas.findByTestId("chip-filter-focus");
    const chipFilterBtn = chipFilterFocus.querySelector<HTMLButtonElement>("[bit-chip-content]");
    await expect(chipFilterBtn).toBeInTheDocument();
    chipFilterBtn?.focus();
    await expect(chipFilterBtn).toHaveFocus();
  });
};

export const FocusUnselected: Story = {
  render: (args) => (
    <ChipFilter
      placeholderText="Folder"
      placeholderIcon="bwi-folder"
      options={args.options}
      disabled={args.disabled}
      data-testid="chip-filter-focus"
    />
  ),
  args: { options },
  play: focusChipButton,
};

export const FocusSelected: Story = {
  render: (args) => (
    <ChipFilter
      placeholderText="Folder"
      placeholderIcon="bwi-folder"
      options={args.options}
      value={args.value}
      disabled={args.disabled}
      data-testid="chip-filter-focus"
    />
  ),
  args: { options, value: "foo" },
  play: focusChipButton,
};
