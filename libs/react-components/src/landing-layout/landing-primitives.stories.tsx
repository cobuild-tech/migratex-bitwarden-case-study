import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  LandingCard,
  LandingContent,
  LandingFooter,
  LandingHeader,
  LandingHero,
  LandingLayout,
} from "./landing-layout";

function Example({
  header = true,
  footer = true,
  hideBackgroundIllustration = false,
}: {
  header?: boolean;
  footer?: boolean;
  hideBackgroundIllustration?: boolean;
}) {
  return (
    <LandingLayout
      hideBackgroundIllustration={hideBackgroundIllustration}
      header={header ? <LandingHeader logo={<strong>Bitwarden</strong>} /> : undefined}
      footer={footer ? <LandingFooter>© Bitwarden</LandingFooter> : undefined}
    >
      <LandingContent hero={<LandingHero title="Welcome" subtitle="Sign in to continue" />}>
        <LandingCard>Landing page content</LandingCard>
      </LandingContent>
    </LandingLayout>
  );
}
const meta = { title: "Component Library/Landing Layout", component: Example } satisfies Meta<
  typeof Example
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const WithHeader: Story = { args: { footer: false } };
export const WithFooter: Story = { args: { header: false } };
export const WithHeaderAndFooter: Story = {};
export const NoBackgroundIllustration: Story = { args: { hideBackgroundIllustration: true } };
