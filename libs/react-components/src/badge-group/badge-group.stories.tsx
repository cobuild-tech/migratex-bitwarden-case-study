import type { Meta, StoryObj } from "@storybook/react-vite";
import { findByRole, userEvent } from "storybook/test";

import { withServices } from "../../.storybook/story-services";

import { BadgeGroup, BadgeGroupItem } from "./badge-group";

const badges: BadgeGroupItem[] = [
  { label: "Personal", variant: "subtle" },
  { label: "Work", variant: "subtle" },
  { label: "Shared", variant: "success" },
  { label: "Archived", variant: "warning" },
  { label: "Favorite", variant: "primary" },
];

const singleBadge: BadgeGroupItem[] = [{ label: "Personal", variant: "subtle" }];

const variants = ["subtle", "success", "warning", "primary", "danger"] as const;
const manyBadges: BadgeGroupItem[] = Array.from({ length: 30 }, (_, i) => ({
  label: `Label ${i + 1}`,
  variant: variants[i % variants.length],
}));

type Args = { badges: BadgeGroupItem[] };

export default {
  title: "Component Library/Badge/Group",
  decorators: [withServices({ i18n: { showMore: "Show more", showMoreCount: "Show 5 more" } })],
} as Meta<Args>;

type Story = StoryObj<Args>;

export const Default: Story = {
  render: (args) => (
    <div style={{ width: "600px" }}>
      <BadgeGroup badges={args.badges} />
    </div>
  ),
  args: { badges },
};

export const Narrow: Story = {
  render: (args) => (
    <div style={{ width: "200px" }}>
      <BadgeGroup badges={args.badges} />
    </div>
  ),
  args: { badges },
};

export const WithIcons: Story = {
  render: (args) => (
    <div style={{ width: "300px" }}>
      <BadgeGroup badges={args.badges} />
    </div>
  ),
  args: {
    badges: [
      { label: "Active", variant: "success", startIcon: "bwi-check-circle" },
      { label: "Expired", variant: "danger" },
      { label: "Draft", variant: "subtle" },
      { label: "Pinned", variant: "primary" },
    ],
  },
};

/** With no badges, the group renders an empty container and no "+N" chip. */
export const Empty: Story = {
  render: (args) => (
    <div style={{ width: "300px" }}>
      <BadgeGroup badges={args.badges} />
    </div>
  ),
  args: { badges: [] },
};

/** Nearly all badges collapse into "+N"; the popover list scrolls past 400px. */
export const ScrollingOverflow: Story = {
  render: (args) => (
    <div style={{ width: "200px" }}>
      <BadgeGroup badges={args.badges} />
    </div>
  ),
  args: { badges: manyBadges },
  play: async (context) => {
    const chip = await findByRole(context.canvasElement, "button");
    await userEvent.click(chip);
  },
};

export const Truncation: Story = {
  render: (args) => (
    <>
      <div>The visible pinned badge should truncate at very small container sizes</div>
      <div className="tw-w-28 tw-border tw-border-solid tw-border-secondary-300">
        <BadgeGroup badges={args.badges} />
      </div>

      <div className="tw-mt-4 tw-w-20 tw-border tw-border-solid tw-border-secondary-300">
        <BadgeGroup badges={singleBadge} />
      </div>
    </>
  ),
  args: { badges },
};

/** Resize the container to move badges in and out of the "+N" chip. */
export const Resizable: Story = {
  render: (args) => (
    <div
      className="tw-resize-x tw-overflow-hidden tw-rounded tw-border tw-border-solid tw-border-secondary-300 tw-p-2"
      style={{ width: "400px", maxWidth: "100%" }}
    >
      <BadgeGroup badges={args.badges} />
    </div>
  ),
  args: { badges },
};
