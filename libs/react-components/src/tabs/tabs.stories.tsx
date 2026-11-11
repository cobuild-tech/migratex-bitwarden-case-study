import type { Meta, StoryObj } from "@storybook/react-vite";
import { Tab, TabGroup, TabNavBar } from "./tabs";

const meta = { title: "Component Library/Tabs", component: TabGroup } satisfies Meta<
  typeof TabGroup
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ContentTabs: Story = {
  render: () => (
    <TabGroup>
      <Tab label="Tab one">First tab content</Tab>
      <Tab label="Tab two">Second tab content</Tab>
      <Tab label="Disabled" disabled>
        Disabled content
      </Tab>
    </TabGroup>
  ),
};
export const NavigationTabs: Story = {
  render: () => (
    <TabNavBar
      links={[
        { label: "Vault", href: "#vault", active: true },
        { label: "Settings", href: "#settings" },
      ]}
    />
  ),
};
export const PreserveContentTabs: Story = {
  render: () => (
    <TabGroup preserveContent>
      <Tab label="Audio">Preserved content</Tab>
      <Tab label="Other">Other content</Tab>
    </TabGroup>
  ),
};
export const TabsWithIcons: Story = {
  render: () => (
    <TabGroup>
      <Tab label="Vault" startIcon="bwi-lock" berryValue={2}>
        Vault
      </Tab>
      <Tab label="Send" endIcon="bwi-angle-right">
        Send
      </Tab>
    </TabGroup>
  ),
};
