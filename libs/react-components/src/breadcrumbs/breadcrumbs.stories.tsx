import type { Meta, StoryObj } from "@storybook/react-vite";
import { Breadcrumb, Breadcrumbs } from "./breadcrumbs";

const meta = { title: "Component Library/Breadcrumbs", component: Breadcrumbs } satisfies Meta<
  typeof Breadcrumbs
>;
export default meta;
type Story = StoryObj<typeof meta>;
const trail = (
  <>
    <Breadcrumb href="#home">Home</Breadcrumb>
    <Breadcrumb href="#org">Organization</Breadcrumb>
    <Breadcrumb active>Current page</Breadcrumb>
  </>
);
export const Default: Story = { args: { children: trail } };
export const Small: Story = { args: { children: trail, size: "small" } };
export const DefaultAsButtons: Story = {
  args: {
    children: (
      <>
        <Breadcrumb onClick={() => undefined}>Home</Breadcrumb>
        <Breadcrumb active>Current</Breadcrumb>
      </>
    ),
  },
};
export const WithTrailingArrow: Story = { args: { children: trail, showTrailingArrow: true } };
export const ResponsiveOverflow: Story = { args: { children: trail, maxVisible: 2 } };
