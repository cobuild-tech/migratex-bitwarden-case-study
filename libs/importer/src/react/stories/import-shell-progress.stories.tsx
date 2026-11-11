import { LiveAnnouncer } from "@angular/cdk/a11y";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";

import { ScrollLayoutService } from "@bitwarden/components";

import { ImportShellProgress } from "../import-shell-progress";

import { ImporterStoryHost, ImporterStorySetup } from "./story-kit";

/** Same i18n table as the Angular "Tools/Import/Shell Progress" story. */
const shellProgressStorySetup: ImporterStorySetup = {
  messages: {
    importSourceBreadcrumb: "Select source",
    importData: "Import data",
    importSourceStepCount: (current, total) => `Step ${current} of ${total}`,
  },
  react: [
    [LiveAnnouncer, { announce: () => Promise.resolve() }],
    [ScrollLayoutService, { scrollableRef: (): null => null }],
  ],
};

const withHost: Decorator = (Story) => (
  <ImporterStoryHost setup={shellProgressStorySetup}>
    <Story />
  </ImporterStoryHost>
);

export default {
  title: "Tools/Import/Shell Progress",
  component: ImportShellProgress,
  decorators: [withHost],
} as Meta<typeof ImportShellProgress>;

type Story = StoryObj<typeof ImportShellProgress>;

/** Step 1: "Select source" heading, progress bar at half. */
export const StepOne: Story = { args: { step: 1 } };

/** Step 2: "Import data" heading, progress bar full. */
export const StepTwo: Story = { args: { step: 2 } };
