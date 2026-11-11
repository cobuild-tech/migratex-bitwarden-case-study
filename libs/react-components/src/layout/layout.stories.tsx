import type { Meta, StoryObj } from "@storybook/react-vite";
import { Header } from "../header/header";
import { NavItem, SideNav, SideNavProvider } from "../navigation/side-nav";
import { Layout } from "./layout";

const meta = {
  title: "Component Library/Layout",
  component: Layout,
  decorators: [
    (Story) => (
      <SideNavProvider defaultOpen>
        <Story />
      </SideNavProvider>
    ),
  ],
} satisfies Meta<typeof Layout>;
export default meta;
type Story = StoryObj<typeof meta>;
const nav = (
  <SideNav>
    <NavItem text="Vault" icon="bwi-lock" active />
    <NavItem text="Settings" icon="bwi-cog" />
  </SideNav>
);
export const Empty: Story = { args: { children: "" } };
export const WithContent: Story = {
  args: {
    sideNav: nav,
    children: (
      <>
        <Header title="Vault" />
        <p>Main content</p>
      </>
    ),
  },
};
export const Rounded: Story = {
  args: { sideNav: nav, rounded: true, children: <Header title="Settings" /> },
};
