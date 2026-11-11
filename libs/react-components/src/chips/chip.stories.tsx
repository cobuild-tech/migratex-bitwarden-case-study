import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { Icon } from "../icon/icon";

import { Chip, ChipDismissButton } from "./chip";

type ChipProps = ComponentProps<typeof Chip>;

export default {
  title: "Component Library/Chips/Chip",
  component: Chip,
  args: {
    disabled: false,
    label: "Chip Label",
  },
} as Meta<ChipProps>;

type Story = StoryObj<ChipProps>;

export const Default: Story = {
  render: ({ disabled, startIcon, label, size }) => (
    <Chip disabled={disabled} startIcon={startIcon} label={label} size={size} />
  ),
  args: {
    startIcon: "bwi-filter",
  },
};

export const Inactive: Story = {
  ...Default,
  args: {
    ...Default.args,
    startIcon: "bwi-filter",
    disabled: true,
  },
};

export const Small: Story = {
  ...Default,
  args: {
    ...Default.args,
    startIcon: "bwi-filter",
    size: "small",
  },
};

export const WithLongLabel: Story = {
  ...Default,
  args: {
    ...Default.args,
    startIcon: "bwi-filter",
    label: "This is a chip with a very long label that should truncate",
  },
};

/** Matches what `baseChipClasses` produces for the primary variant at each size. */
const chipWrapperLarge =
  "tw-inline-flex tw-items-center tw-gap-1.5 tw-rounded-md tw-border tw-font-medium tw-transition-colors " +
  "tw-bg-bg-brand-softer tw-border-border-brand-soft tw-text-fg-brand-strong " +
  "tw-text-sm/5 tw-ps-2 tw-py-[calc(theme(spacing.1)_-_1px)] tw-pe-1 tw-max-w-52";
const chipWrapperSmall =
  "tw-inline-flex tw-items-center tw-gap-1 tw-rounded-md tw-border tw-font-medium tw-transition-colors " +
  "tw-bg-bg-brand-softer tw-border-border-brand-soft tw-text-fg-brand-strong " +
  "tw-text-xs/4 tw-ps-1.5 tw-py-[calc(theme(spacing[0.5])_-_1px)] tw-pe-0.5 tw-max-w-52";

const manualChips = (state: string) => (
  <>
    <div className={chipWrapperLarge}>
      <Icon name="bwi-filter" className="tw-text-base/5" />
      <span className="tw-text-start tw-truncate tw-leading-5 tw-min-w-0 tw-flex-1">
        Chip Label
      </span>
      <ChipDismissButton type="button" aria-label="Remove Chip Label" className={state} />
    </div>
    <div className={chipWrapperSmall}>
      <Icon name="bwi-filter" className="tw-text-base/5" />
      <span className="tw-text-start tw-truncate tw-min-w-0 tw-flex-1">Chip Label</span>
      <ChipDismissButton
        type="button"
        aria-label="Remove Chip Label"
        size="small"
        className={state}
      />
    </div>
  </>
);

export const InteractionStates: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-6">
      <div className="tw-flex tw-items-center tw-gap-6">
        <span className="tw-text-sm tw-text-fg-body tw-w-24">Default</span>
        <Chip label="Chip Label" startIcon="bwi-filter" />
        <Chip label="Chip Label" startIcon="bwi-filter" size="small" />
      </div>
      <div className="tw-flex tw-items-center tw-gap-6">
        <span className="tw-text-sm tw-text-fg-body tw-w-24">Hover</span>
        {manualChips("tw-test-hover")}
      </div>
      <div className="tw-flex tw-items-center tw-gap-6">
        <span className="tw-text-sm tw-text-fg-body tw-w-24">Focus</span>
        {manualChips("tw-test-focus-visible")}
      </div>
      <div className="tw-flex tw-items-center tw-gap-6">
        <span className="tw-text-sm tw-text-fg-body tw-w-24">Inactive</span>
        <Chip label="Chip Label" startIcon="bwi-filter" disabled />
        <Chip label="Chip Label" startIcon="bwi-filter" disabled size="small" />
      </div>
    </div>
  ),
};
