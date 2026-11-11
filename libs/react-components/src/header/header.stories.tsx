import type { Meta, StoryObj } from "@storybook/react-vite";
import { Breadcrumb, Breadcrumbs } from "../breadcrumbs/breadcrumbs";
import { Header } from "./header";

const meta = {
  title: "Component Library/Header",
  component: Header,
  args: { title: "Page title" },
} satisfies Meta<typeof Header>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Basic: Story = {};
export const WithLongTitle: Story = {
  args: { title: "An exceptionally long page title that demonstrates truncation behavior" },
};
export const TitleWithSubtitleVfo1: Story = { args: { subtitle: "Helpful context for this page" } };
export const WithBreadcrumbsVfo1: Story = {
  args: {
    breadcrumbs: (
      <Breadcrumbs size="small">
        <Breadcrumb href="#home">Home</Breadcrumb>
        <Breadcrumb active>Page</Breadcrumb>
      </Breadcrumbs>
    ),
  },
};
export const TitleWithPrimaryContentVfo1: Story = {
  args: { children: <button type="button">New item</button> },
};
export const WithPrefixVfo1: Story = { args: { titlePrefix: <span>★</span> } };
