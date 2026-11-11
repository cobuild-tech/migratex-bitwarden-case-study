import type { Meta, StoryObj } from "@storybook/react-vite";
import { getAllByRole, userEvent } from "storybook/test";

import { ChipFilter, ChipFilterOption } from "./chip-filter";

type Args = { options: ChipFilterOption<string>[]; value?: string; disabled?: boolean };

export default {
  title: "Component Library/Chips/Chip Filter (Deprecated)",
} as Meta<Args>;

type Story = StoryObj<Args>;

const basicOptions: ChipFilterOption<string>[] = [
  { label: "Foo", value: "foo", icon: "bwi-folder" },
  {
    label: "Bar",
    value: "bar",
    icon: "bwi-exclamation-triangle",
    iconClass: "tw-text-danger",
  },
  { label: "Baz", value: "baz", disabled: true },
];

export const Default: Story = {
  render: (args) => (
    <>
      <ChipFilter
        placeholderText="Folder"
        placeholderIcon="bwi-folder"
        options={args.options}
        disabled={args.disabled}
      />
      <ChipFilter
        placeholderText="Folder"
        placeholderIcon="bwi-folder"
        options={args.options}
        value={args.value}
        disabled={args.disabled}
      />
    </>
  ),
  args: {
    options: basicOptions,
    value: "foo",
  },
};

export const MenuOpen: Story = {
  render: (args) => (
    <ChipFilter
      placeholderText="Folder"
      placeholderIcon="bwi-folder"
      options={args.options}
      value={args.value}
    />
  ),
  args: {
    options: basicOptions,
  },
  play: async (context) => {
    const buttons = getAllByRole(context.canvasElement, "button");
    await userEvent.click(buttons[0]);
  },
};

export const FullWidth: Story = {
  render: (args) => (
    <ChipFilter
      placeholderText="Folder"
      placeholderIcon="bwi-folder"
      options={args.options}
      value={args.value}
      fullWidth
    />
  ),
  args: {
    options: basicOptions,
  },
};

export const NestedOptions: Story = {
  ...Default,
  args: {
    options: [
      {
        label: "Foo",
        value: "foo",
        icon: "bwi-folder",
        children: [
          {
            label: "Foo1 very long name of folder but even longer than you thought",
            value: "foo1",
            icon: "bwi-folder",
            children: [
              {
                label: "Foo2",
                value: "foo2",
                icon: "bwi-folder",
                children: [{ label: "Foo3", value: "foo3" }],
              },
            ],
          },
        ],
      },
      { label: "Bar", value: "bar", icon: "bwi-folder" },
      { label: "Baz", value: "baz", icon: "bwi-folder" },
    ],
    value: "foo1",
  },
};

/** An option's `iconTile` renders in place of its `icon`; a disabled option's tile turns gray. */
export const IconTiles: Story = {
  ...MenuOpen,
  args: {
    options: [
      { label: "Login", value: "login", iconTile: { icon: "bwi-globe", variant: "brand" } },
      { label: "Card", value: "card", iconTile: { icon: "bwi-credit-card", variant: "teal" } },
      {
        label: "Note with a custom color",
        value: "note",
        iconTile: { icon: "bwi-sticky-note", color: "#f8e71c" },
      },
      {
        label: "SSH key",
        value: "sshKey",
        iconTile: { icon: "bwi-key", variant: "green" },
        disabled: true,
      },
    ],
  },
};

export const TextOverflow: Story = {
  ...Default,
  args: {
    options: [{ label: "Fooooooooooooooooooooooooooooooooooooooooooooo", value: "foo" }],
    value: "foo",
  },
};

export const Inactive: Story = {
  render: (args) => (
    <>
      <ChipFilter
        placeholderText="Folder"
        placeholderIcon="bwi-folder"
        options={args.options}
        disabled
      />
      <ChipFilter
        placeholderText="Folder"
        placeholderIcon="bwi-folder"
        options={args.options}
        value={args.value}
        disabled
      />
    </>
  ),
  args: {
    options: [{ label: "Foo", value: "foo", icon: "bwi-folder" }],
    value: "foo",
  },
};
