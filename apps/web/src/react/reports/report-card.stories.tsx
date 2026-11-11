import type { Meta, StoryObj } from "@storybook/react-vite";

import { ReportExposedPasswords } from "@bitwarden/assets/svg";

import { ReportCard, ReportVariant } from "./report-components";

const meta = {
  title: "Web/Reports/Card (React)",
  component: ReportCard,
  args: {
    title: "Exposed Passwords",
    description:
      "Passwords exposed in a data breach are easy targets for attackers. Change these passwords to prevent potential break-ins.",
    route: "/reports/exposed-passwords-report",
    icon: ReportExposedPasswords,
    variant: ReportVariant.Enabled,
    premiumLabel: "Upgrade",
    upgradeLabel: "Upgrade",
  },
} satisfies Meta<typeof ReportCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Enabled: Story = {};
export const RequiresPremium: Story = { args: { variant: ReportVariant.RequiresPremium } };
export const RequiresUpgrade: Story = { args: { variant: ReportVariant.RequiresUpgrade } };
export const RequiresEnterprise: Story = { args: { variant: ReportVariant.RequiresEnterprise } };
