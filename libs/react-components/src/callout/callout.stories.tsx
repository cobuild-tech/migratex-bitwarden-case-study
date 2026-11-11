import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { Button } from "../button/button";
import { Link } from "../link/link";

import { Callout } from "./callout";

type CalloutProps = ComponentProps<typeof Callout>;

export default {
  title: "Component Library/Callout",
  component: Callout,
} as Meta<CalloutProps>;

type Story = StoryObj<CalloutProps>;

const calloutTitle = "Callout Title";
const calloutContent =
  "Great job! You've read some important information regarding your current action.";

export const Base: Story = {
  render: ({ type, icon, title }) => (
    <Callout type={type} icon={icon} title={title}>
      {calloutContent}
    </Callout>
  ),
  args: {
    title: calloutTitle,
    type: "info",
  },
};

export const AllVariants: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-4">
      <Callout type="info" title="Info">
        {calloutContent}
      </Callout>
      <Callout type="success" title="Success">
        {calloutContent}
      </Callout>
      <Callout type="warning" title="Warning">
        {calloutContent}
      </Callout>
      <Callout type="danger" title="Danger">
        {calloutContent}
      </Callout>
      <Callout type="subtle" title="Subtle">
        {calloutContent}
      </Callout>
    </div>
  ),
};

export const CustomIcon: Story = {
  render: () => (
    <Callout title={calloutTitle} icon="bwi-star">
      {calloutContent}
    </Callout>
  ),
};

export const NoTitle: Story = {
  render: () => (
    <Callout title={null} accessibleName="Success callout">
      {calloutContent}
    </Callout>
  ),
};

export const WithAccessibleNameFallback: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-4">
      <Callout type="info">{calloutContent}</Callout>
      <Callout type="success">{calloutContent}</Callout>
    </div>
  ),
};

export const NoIcon: Story = {
  render: () => (
    <Callout title={calloutTitle} icon={null}>
      {calloutContent}
    </Callout>
  ),
};

export const WithInlineLink: Story = {
  render: () => (
    <Callout accessibleName="Success callout">
      {calloutContent}{" "}
      <Link endIcon="bwi-angle-right" className="tw-ml-2">
        Visit the help center
      </Link>
    </Callout>
  ),
};

const footer = (primary: "primary" | "warning") => (
  <>
    <Button slot="end" type="button" buttonType={primary}>
      Button text
    </Button>
    <Button slot="end" type="button" buttonType={`${primary}Outline`}>
      Button text
    </Button>
  </>
);

export const WithFooterButtons: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-4">
      <Callout title={calloutTitle} end={footer("primary")}>
        {calloutContent}
      </Callout>
      <Callout type="warning" end={footer("warning")}>
        {calloutContent}
      </Callout>
    </div>
  ),
};

export const WithCloseButton: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-4">
      <Callout onDismiss={() => {}} accessibleName="Success callout">
        {calloutContent}
      </Callout>
      <Callout title={calloutTitle} onDismiss={() => {}} end={footer("primary")}>
        {calloutContent}
      </Callout>
    </div>
  ),
};
