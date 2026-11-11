import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { Section } from "../section/section";
import { Typography } from "../typography/typography";

import { Card, CardContent, SegmentedCard } from "./card";

type CardProps = ComponentProps<typeof Card>;

const wrapper: Decorator = (Story) => (
  <div className="tw-bg-background-alt tw-p-10 tw-text-main">
    <Story />
  </div>
);

export default {
  title: "Component Library/Cards/Card",
  component: Card,
  decorators: [wrapper],
} as Meta<CardProps>;

type Story = StoryObj<CardProps>;

const lorem =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Cras vitae congue risus. Interdum et malesuada fames ac ante ipsum primis in faucibus. Nunc elementum odio nibh, eget pellentesque sem ornare vitae. Etiam vel ante et velit fringilla egestas a sed sem. Fusce molestie nisl et nisi accumsan dapibus. Interdum et malesuada fames ac ante ipsum primis in faucibus. Sed eu risus ex. ";

/** Cards are presentational containers. */
export const Default: Story = {
  render: () => (
    <Card>
      <Typography as="p" variant="body1" className="!tw-mb-0">
        {lorem}
      </Typography>
    </Card>
  ),
};

/** Cards are often paired with Sections. */
export const WithinSections: Story = {
  render: () => (
    <>
      {[0, 1, 2].map((i) => (
        <Section key={i}>
          <Typography as="h2" variant="h5">
            Bar
          </Typography>
          <Card>
            <Typography as="p" variant="body1" className="!tw-mb-0">
              {lorem}
            </Typography>
          </Card>
        </Section>
      ))}
    </>
  ),
};

const segments = [
  ["Section one", "Lorem ipsum dolor sit amet, consectetur adipiscing elit."],
  ["Section two", "Interdum et malesuada fames ac ante ipsum primis in faucibus."],
  ["Section three", "Nunc elementum odio nibh."],
];

/** A segmented card draws a full-width divider between each direct child. */
export const Segmented: Story = {
  render: () => (
    <SegmentedCard className="tw-max-w-2xl">
      {segments.map(([title, body]) => (
        <CardContent key={title}>
          <Typography as="h3" variant="h4" className="!tw-mb-1">
            {title}
          </Typography>
          <Typography as="p" variant="body1" className="!tw-mb-0">
            {body}
          </Typography>
        </CardContent>
      ))}
    </SegmentedCard>
  ),
};
