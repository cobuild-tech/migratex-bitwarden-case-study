import type { Meta, StoryObj } from "@storybook/react-vite";
import { NavDivider, NavGroup, NavItem, NavSection, SideNav, SideNavProvider } from "./side-nav";

function Example({
  collapsed = false,
  version = "default" as const,
}: {
  collapsed?: boolean;
  version?: "default" | "vfo1";
}) {
  return (
    <div className="tw-h-[500px]">
      <SideNavProvider defaultOpen={!collapsed} version={version}>
        <SideNav>
          <NavItem text="Vault" icon="bwi-lock" active />
          <NavDivider />
          <NavSection label="Manage">
            <NavGroup text="Settings" icon="bwi-cog" defaultOpen>
              <NavItem text="Security" />
            </NavGroup>
          </NavSection>
        </SideNav>
      </SideNavProvider>
    </div>
  );
}
const meta = { title: "Component Library/Nav/Side Nav", component: Example } satisfies Meta<
  typeof Example
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const DefaultVfo1: Story = { args: { version: "vfo1" } };
export const CollapsedVfo1: Story = { args: { version: "vfo1", collapsed: true } };
