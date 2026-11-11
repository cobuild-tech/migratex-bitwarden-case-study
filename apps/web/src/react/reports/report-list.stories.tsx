import type { Meta, StoryObj } from "@storybook/react-vite";

import { ReportBreach, ReportExposedPasswords, UnlockedIcon } from "@bitwarden/assets/svg";

import { ReportList, ReportVariant } from "./report-components";

const meta = {
  title: "Web/Reports/List (React)",
  component: ReportList,
  args: {
    premiumLabel: "Upgrade",
    upgradeLabel: "Upgrade",
    reports: [
      {
        title: "Exposed Passwords",
        description: "Find passwords exposed in known data breaches.",
        route: "/reports/exposed-passwords-report",
        icon: ReportExposedPasswords,
        variant: ReportVariant.RequiresPremium,
      },
      {
        title: "Weak Passwords",
        description: "Find passwords that are easy to guess.",
        route: "/reports/weak-passwords-report",
        icon: UnlockedIcon,
        variant: ReportVariant.RequiresUpgrade,
      },
      {
        title: "Data Breach",
        description: "Check whether an email appears in a known breach.",
        route: "/reports/breach-report",
        icon: ReportBreach,
        variant: ReportVariant.Enabled,
      },
    ],
  },
} satisfies Meta<typeof ReportList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
