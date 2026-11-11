import type { Meta, StoryObj } from "@storybook/react-vite";
import { Step, Stepper } from "./stepper";

const meta = { title: "Component Library/Stepper", component: Stepper } satisfies Meta<
  typeof Stepper
>;
export default meta;
type Story = StoryObj<typeof meta>;
const steps = (
  <>
    <Step label="Account" completed>
      Account content
    </Step>
    <Step label="Profile" subLabel="Optional">
      Profile content
    </Step>
    <Step label="Finish">Finish content</Step>
  </>
);
export const Default: Story = { args: { children: steps } };
export const Horizontal: Story = { args: { children: steps, orientation: "horizontal" } };
