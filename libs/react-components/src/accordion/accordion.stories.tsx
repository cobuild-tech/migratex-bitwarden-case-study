import type { Meta, StoryObj } from "@storybook/react-vite";
import { Accordion, AccordionGroup } from "./accordion";

const meta = {
  title: "Component Library/Accordion",
  component: Accordion,
  args: {
    title: "Advanced settings",
    subtitle: "Additional configurations for custom settings",
    children: "Accordion body",
  },
} satisfies Meta<typeof Accordion>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Subtle: Story = { args: { variant: "subtle" } };
export const WithStartIcon: Story = { args: { startIcon: "bwi-cog" } };
export const SmallSize: Story = { args: { size: "sm" } };
export const DefaultExpanded: Story = { args: { defaultOpen: true } };
export const SingleSelect: Story = {
  render: () => (
    <AccordionGroup singleSelect>
      <Accordion title="First">First body</Accordion>
      <Accordion title="Second">Second body</Accordion>
    </AccordionGroup>
  ),
};
