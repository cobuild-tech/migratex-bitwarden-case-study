import type { Meta, StoryObj } from "@storybook/react-vite";
import { getByRole, userEvent } from "storybook/test";

import { Button } from "../button/button";
import { IconButton } from "../icon-button/icon-button";

import { Tooltip, TooltipPositionIdentifier } from "./tooltip";

type Args = { tooltipPosition?: TooltipPositionIdentifier };

export default {
  title: "Component Library/Tooltip",
} as Meta<Args>;

type Story = StoryObj<Args>;

export const Default: Story = {
  args: {
    tooltipPosition: "above-center",
  },
  render: (args) => (
    <div className="tw-p-4">
      <IconButton
        icon="bwi-ellipsis-v"
        label="Your tooltip content here"
        tooltipPosition={args.tooltipPosition}
      />
    </div>
  ),
  play: async (context) => {
    const button = getByRole(context.canvasElement, "button");
    await userEvent.hover(button);
  },
};

export const AllPositions: Story = {
  render: () => (
    <div className="tw-p-16 tw-grid tw-grid-cols-2 tw-gap-8 tw-place-items-center">
      <IconButton icon="bwi-angle-up" label="Top tooltip" tooltipPosition="above-center" />
      <IconButton icon="bwi-angle-right" label="Right tooltip" tooltipPosition="right-center" />
      <IconButton icon="bwi-angle-left" label="Left tooltip" tooltipPosition="left-center" />
      <IconButton icon="bwi-angle-down" label="Bottom tooltip" tooltipPosition="below-center" />
    </div>
  ),
};

export const LongContent: Story = {
  render: () => (
    <div className="tw-p-16 tw-flex tw-items-center tw-justify-center">
      <IconButton
        icon="bwi-ellipsis-v"
        label="This is a very long tooltip that will wrap to multiple lines to demonstrate how the tooltip handles long content. This is not recommended for usability."
      />
    </div>
  ),
};

export const OnDisabledButton: Story = {
  render: () => (
    <div className="tw-p-16 tw-flex tw-items-center tw-justify-center">
      <IconButton icon="bwi-ellipsis-v" label="Tooltip on disabled button" disabled={true} />
    </div>
  ),
};

export const OnNonIconButton: Story = {
  render: () => (
    <div className="tw-p-16 tw-flex tw-items-center tw-justify-center">
      <Tooltip
        content="Some additional tooltip text to describe the button"
        addTooltipToDescribedby
      >
        <Button>Button label</Button>
      </Tooltip>
    </div>
  ),
};
