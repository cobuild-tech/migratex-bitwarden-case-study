import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";

import { FilterMenu, type FilterOptionNode } from "./filter-menu";

const nestedOptions: readonly FilterOptionNode<string>[] = [
  {
    label: "Engineering",
    section: true,
    options: [
      {
        value: "platform",
        label: "Platform",
        options: [
          { value: "identity", label: "Identity" },
          { value: "clients", label: "Clients" },
        ],
      },
      { value: "security", label: "Security", disabled: true },
    ],
  },
  { value: "finance", label: "Finance", dividerBefore: true },
  { value: "legal", label: "Legal" },
  { value: "marketing", label: "Marketing" },
  { value: "operations", label: "Operations" },
  { value: "people", label: "People" },
  { value: "product", label: "Product" },
  { value: "sales", label: "Sales" },
  { value: "support", label: "Support" },
];

export default {
  title: "Component Library/Filter Menu",
  component: FilterMenu,
} satisfies Meta<typeof FilterMenu>;

type Story = StoryObj<typeof FilterMenu<string>>;

/** Reusable Unit 11 scenario for tree navigation, search, mixed, disabled, and recovery states. */
export const NestedTreeQa: Story = {
  args: {
    filterKey: "team",
    placeholderText: "Team",
    multiple: true,
    options: nestedOptions,
    defaultValue: ["identity"],
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /Team/ }));
  },
};
