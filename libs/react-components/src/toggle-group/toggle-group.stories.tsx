import type { Meta, StoryObj } from "@storybook/react-vite";
import { ReactNode, useState } from "react";

import { withServices } from "../../.storybook/story-services";
import { Berry } from "../berry/berry";
import { Card } from "../card/card";

import { Toggle, ToggleGroup } from "./toggle-group";

export default {
  title: "Component Library/Toggle Group",
  component: ToggleGroup,
  args: { selected: "all" },
  decorators: [withServices({ i18n: { selectPlaceholder: "-- Select --" } })],
} as Meta;

type Story = StoryObj<{ selected?: string; fullWidth?: boolean }>;

/** `[(selected)]="selected"` */
function Bound({
  initial,
  children,
  ...props
}: {
  initial: string | undefined;
  label: string;
  fullWidth?: boolean;
  inline?: boolean;
  children: ReactNode;
}) {
  const [selected, setSelected] = useState(initial);
  return (
    <ToggleGroup selected={selected} onSelectedChange={setSelected} {...props}>
      {children}
    </ToggleGroup>
  );
}

export const Default: Story = {
  render: (args) => (
    <Bound initial={args.selected} label="People list filter">
      <Toggle value="all" berry={<Berry value={3} variant="danger" />}>
        All
      </Toggle>
      <Toggle value="invited">Invited</Toggle>
      <Toggle value="accepted" berry={<Berry value={2} variant="danger" />}>
        Accepted
      </Toggle>
      <Toggle value="deactivated" berry={<Berry value={0} variant="danger" />}>
        Deactivated
      </Toggle>
    </Bound>
  ),
  args: { selected: "all" },
};

export const FullWidth: Story = {
  render: (args) => (
    <Bound initial={args.selected} label="People list filter" fullWidth={args.fullWidth}>
      <Toggle value="all" berry={<Berry value={3} />}>
        All
      </Toggle>
      <Toggle value="invited">Invited</Toggle>
      <Toggle value="accepted" berry={<Berry value={2} />}>
        Accepted
      </Toggle>
      <Toggle value="deactivated">Deactivated</Toggle>
    </Bound>
  ),
  args: { selected: "all", fullWidth: true },
};

export const Inline: Story = {
  render: (args) => (
    <Card>
      <Bound initial={args.selected} label="People list filter" inline>
        <Toggle value="all">All</Toggle>
        <Toggle value="invited">Invited</Toggle>
        <Toggle value="accepted">Accepted</Toggle>
      </Bound>
    </Card>
  ),
  args: { selected: "all" },
};

export const UnsetSelection: Story = {
  render: (args) => (
    <Bound initial={args.selected} label="People list filter">
      <Toggle value="all">All</Toggle>
      <Toggle value="invited">Invited</Toggle>
      <Toggle value="accepted">Accepted</Toggle>
      <Toggle value="deactivated">Deactivated</Toggle>
    </Bound>
  ),
  args: { selected: undefined },
};

/** At this width the toggles fit, so the group stays inline (the dropdown fallback is u07). */
export const Overflow: Story = {
  render: (args) => (
    <>
      <p className="tw-text-sm tw-mb-2 tw-text-fg-muted">
        Resize the browser window to see inline → full-width → dropdown transitions.
      </p>
      <Bound initial={args.selected} label="Status filter">
        <Toggle value="all" berry={<Berry value={3} variant="danger" />}>
          All
        </Toggle>
        <Toggle value="invited">Invited</Toggle>
        <Toggle value="accepted" berry={<Berry value={2} variant="danger" />}>
          Accepted
        </Toggle>
        <Toggle value="deactivated">Deactivated</Toggle>
      </Bound>
    </>
  ),
  args: { selected: "all" },
};
