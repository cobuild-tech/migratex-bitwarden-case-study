import type { Meta, StoryObj } from "@storybook/react-vite";
import { AnonLayout } from "./landing-layout";

const meta = {
  title: "Component Library/Anon Layout",
  component: AnonLayout,
  args: {
    title: "The Page Title",
    subtitle: "The subtitle (optional)",
    children: <div>Primary content</div>,
    logo: <strong>Bitwarden</strong>,
    version: "2026.10.0",
  },
} satisfies Meta<typeof AnonLayout>;
export default meta;
type Story = StoryObj<typeof meta>;
export const NormalPrimaryContent: Story = {};
export const SecondaryContent: Story = { args: { secondary: <a href="#help">Need help?</a> } };
export const WithHeaderActions: Story = { args: { headerActions: <a href="#login">Log in</a> } };
export const NoWrapper: Story = { args: { hideCardWrapper: true } };
export const NoLogo: Story = { args: { hideLogo: true } };
export const NoFooter: Story = { args: { hideFooter: true } };
export const NoBackgroundIllustration: Story = { args: { hideBackgroundIllustration: true } };
