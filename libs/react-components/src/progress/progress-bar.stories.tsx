import type { Meta, StoryObj } from "@storybook/react-vite";

import { ng } from "../../.storybook/angular-dom";
import { Hint } from "../hint/hint";

import { ProgressBar, ProgressBarProps } from "./progress-bar";

const ID = "component-library-progress-progress-bar";

/** `<bit-label>` (u06) as the Angular story renders it. */
const label = (story: string, index: number) => ng(`${ID}--${story}`, "bit-label", index);

export default {
  title: "Component Library/Progress/Progress Bar",
  component: ProgressBar,
  args: {
    variant: "primary",
    value: 50,
    accessibleName: "Upload progress",
  },
} as Meta<ProgressBarProps>;

type Story = StoryObj<ProgressBarProps>;

export const Base: Story = {
  render: (args) => (
    <div className="tw-w-[552px]">
      <ProgressBar {...args} />
    </div>
  ),
};

export const AllVariants: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-w-[552px] tw-gap-4">
      {(["primary", "subtle", "success", "warning", "danger"] as const).map((variant, i) => (
        <ProgressBar
          key={variant}
          variant={variant}
          value={(i + 1) * 20}
          hideStartHint={true}
          label={label("all-variants", i)}
        />
      ))}
    </div>
  ),
};

export const WithLabelAndHelperHint: Story = {
  render: () => (
    <div className="tw-w-[552px]">
      <ProgressBar
        value={50}
        label={label("with-label-and-helper-hint", 0)}
        start={<Hint>50% complete</Hint>}
        end={<Hint>50MB</Hint>}
      />
    </div>
  ),
};

export const StartHint: Story = {
  render: () => (
    <>
      <div className="tw-w-[552px] tw-mb-8">
        <ProgressBar value={10} label={label("start-hint", 0)} />
      </div>
      <div className="tw-w-[552px] tw-mb-8">
        <ProgressBar value={10} hideStartHint={true} label={label("start-hint", 1)} />
      </div>
      <div className="tw-flex tw-flex-col tw-w-[552px] tw-gap-4">
        {(
          [
            ["danger", 25, "Weak"],
            ["warning", 50, "Weak2"],
            ["primary", 75, "Good"],
            ["success", 100, "Strong"],
          ] as const
        ).map(([variant, value, hint], i) => (
          <ProgressBar
            key={variant}
            variant={variant}
            value={value}
            label={label("start-hint", i + 2)}
            start={<Hint>{hint}</Hint>}
          />
        ))}
      </div>
    </>
  ),
};

export const WithAccessibleNameFallback: Story = {
  ...Base,
  args: {
    accessibleName: undefined,
  },
};
