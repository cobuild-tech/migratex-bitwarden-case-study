import type { Meta, StoryObj } from "@storybook/react-vite";

import { SpotReport } from "@bitwarden/assets/svg";

import { ng } from "../../.storybook/angular-dom";
import { Hint } from "../hint/hint";
import { Svg } from "../svg/svg";

import { ProgressBar, ProgressBarLockup, ProgressBarLockupProps } from "./progress-bar";

const ID = "component-library-progress-progress-bar-lockup";

export default {
  title: "Component Library/Progress/Progress Bar Lockup",
  component: ProgressBarLockup,
} as Meta<ProgressBarLockupProps>;

type Story = StoryObj<ProgressBarLockupProps>;

const progressBar = (story: string) => (
  <ProgressBar value={50} label={ng(`${ID}--${story}`, "bit-label")} end={<Hint>50MB</Hint>} />
);

export const Base: Story = {
  render: () => (
    <div className="tw-w-[552px]">
      <ProgressBarLockup
        illustration={<Svg content={SpotReport} aria-hidden="true" className="tw-w-[120px]" />}
        title={<span>Uploading file</span>}
        description={<span>This might take a few minutes.</span>}
        progressBar={progressBar("base")}
      />
    </div>
  ),
};

export const WithoutIllustration: Story = {
  render: () => (
    <div className="tw-w-[552px]">
      <ProgressBarLockup
        title={<span>Uploading file</span>}
        description={<span>This might take a few minutes.</span>}
        progressBar={progressBar("without-illustration")}
      />
    </div>
  ),
};
