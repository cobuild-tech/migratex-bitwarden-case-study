import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { ButtonType } from "../shared/button-styles";
import { Typography } from "../typography/typography";

import { IconButton } from "./icon-button";

type IconButtonProps = ComponentProps<typeof IconButton>;

export default {
  title: "Component Library/Icon Button",
  component: IconButton,
  args: {
    icon: "bwi-plus",
    label: "Your button label here",
    disabled: false,
    loading: false,
  },
} as Meta<IconButtonProps>;

type Story = StoryObj<IconButtonProps>;

export const Default: Story = {
  render: (args) => <IconButton type="button" {...args} />,
};

const rows: [ButtonType, string][][] = [
  [
    ["primary", "Primary"],
    ["primaryOutline", "Primary outline"],
    ["primaryGhost", "Primary ghost"],
  ],
  [["secondary", "Secondary"]],
  [
    ["subtle", "Subtle"],
    ["subtleOutline", "Subtle outline"],
    ["subtleGhost", "Subtle ghost"],
  ],
  [
    ["danger", "Danger"],
    ["dangerOutline", "Danger outline"],
    ["dangerGhost", "Danger ghost"],
  ],
  [
    ["warning", "Warning"],
    ["warningOutline", "Warning outline"],
    ["warningGhost", "Warning ghost"],
  ],
  [
    ["success", "Success"],
    ["successOutline", "Success outline"],
    ["successGhost", "Success ghost"],
  ],
];

const contrastRow: [ButtonType, string][] = [
  ["contrast", "Contrast"],
  ["contrastOutline", "Contrast outline"],
  ["contrastGhost", "Contrast ghost"],
];

export const AllVariants: Story = {
  render: (args) => {
    const cell = ([type, label]: [ButtonType, string]) => (
      <div key={type} className="tw-flex tw-flex-col tw-items-center tw-gap-2">
        <IconButton {...args} buttonType={type} icon="bwi-plus" label={label} />
        <Typography as="p" variant="helper" className="tw-m-0">
          {type}
        </Typography>
      </div>
    );
    return (
      <div className="tw-flex tw-flex-col tw-gap-8">
        {rows.map((row) => (
          <div key={row[0][0]} className="tw-flex tw-gap-4">
            {row.map(cell)}
          </div>
        ))}
        <div className="tw-flex tw-gap-4 tw-bg-bg-contrast tw-text-contrast tw-p-4">
          {contrastRow.map(cell)}
        </div>
      </div>
    );
  },
};

const SizeTemplate = ({ disabled, loading, size }: IconButtonProps) => (
  <div className="tw-flex tw-flex-col tw-gap-8">
    {rows.map((row) => (
      <div key={row[0][0]} className="tw-flex tw-gap-4 tw-items-center">
        {row.map(([type, label]) => (
          <IconButton
            key={type}
            type="button"
            icon="bwi-plus"
            label={label}
            disabled={disabled}
            loading={loading}
            buttonType={type}
            size={size}
          />
        ))}
      </div>
    ))}
  </div>
);

export const Small: Story = {
  render: (args) => <SizeTemplate {...args} />,
  args: {
    size: "small",
  },
};

export const Large: Story = {
  render: (args) => <SizeTemplate {...args} />,
  args: {
    size: "large",
  },
};

export const Loading: Story = {
  ...Default,
  args: {
    disabled: false,
    loading: true,
  },
};

export const Inactive: Story = {
  ...Default,
  args: {
    disabled: true,
    loading: false,
  },
};

const interactionRows: [ButtonType, string][] = [
  ["primary", "Primary"],
  ["primaryOutline", "Primary Outline"],
  ["primaryGhost", "Primary Ghost"],
  ["secondary", "Secondary"],
  ["subtle", "Subtle"],
  ["subtleOutline", "Subtle Outline"],
  ["subtleGhost", "Subtle Ghost"],
  ["danger", "Danger"],
  ["dangerOutline", "Danger Outline"],
  ["dangerGhost", "Danger Ghost"],
  ["warning", "Warning"],
  ["warningOutline", "Warning Outline"],
  ["warningGhost", "Warning Ghost"],
  ["success", "Success"],
  ["successOutline", "Success Outline"],
  ["successGhost", "Success Ghost"],
];

const interactionContrast: [ButtonType, string][] = [
  ["contrast", "Contrast"],
  ["contrastOutline", "Contrast Outline"],
  ["contrastGhost", "Contrast Ghost"],
];

const states: [string | undefined, string][] = [
  [undefined, ""],
  ["tw-test-hover", ":hover"],
  ["tw-test-focus-visible", ":focus-visible"],
];

const interactionCells = ([type, label]: [ButtonType, string]) =>
  states.map(([cls, suffix]) => (
    <div key={`${type}${suffix}`} className="tw-flex tw-flex-col tw-items-center tw-gap-2">
      <IconButton buttonType={type} icon="bwi-plus" label={label} className={cls} />
      <Typography as="p" variant="helper" className="tw-m-0">
        {`${type}${suffix}`}
      </Typography>
    </div>
  ));

export const InteractionStates: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-4 tw-max-w-[800px]">
      <div className="tw-grid tw-grid-cols-3 tw-gap-4">{interactionRows.map(interactionCells)}</div>
      <div className="tw-grid tw-grid-cols-3 tw-gap-4 tw-bg-bg-contrast tw-text-contrast tw-p-4">
        {interactionContrast.map(interactionCells)}
      </div>
    </div>
  ),
};
