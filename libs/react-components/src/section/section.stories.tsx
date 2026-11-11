import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";

import { Card } from "../card/card";
import { IconButton } from "../icon-button/icon-button";
import { Item, ItemContent, ItemGroup } from "../item/item";
import { Typography, typographyClasses } from "../typography/typography";

import { Section, SectionHeader, SectionProps } from "./section";

const iconButton = (story: string) =>
  story === "header-variants" ? (
    <IconButton type="button" label="Refresh" icon="bwi-refresh" size="small" />
  ) : (
    <IconButton type="button" label="Favorite" icon="bwi-star" size="small" slot="end" />
  );

const wrapper: Decorator = (Story) => (
  <div className="tw-text-main">
    <Story />
  </div>
);

export default {
  title: "Component Library/Section",
  component: Section,
  decorators: [wrapper],
} as Meta<SectionProps>;

type Story = StoryObj<SectionProps>;

const lorem =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Cras vitae congue risus. Interdum et malesuada fames ac ante ipsum primis in faucibus. Nunc elementum odio nibh, eget pellentesque sem ornare vitae. Etiam vel ante et velit fringilla egestas a sed sem. Fusce molestie nisl et nisi accumsan dapibus. Interdum et malesuada fames ac ante ipsum primis in faucibus. Sed eu risus ex. ";

export const Default: Story = {
  render: () => (
    <>
      {(["Foo", "Bar", "Baz"] as const).map((title) => (
        <Section key={title} disableMargin={title === "Baz"}>
          <SectionHeader>
            <Typography as="h2" variant="h2">
              {title}
            </Typography>
          </SectionHeader>
          <Typography as="p" variant="body1">
            {lorem}
          </Typography>
        </Section>
      ))}
    </>
  ),
};

export const HeaderVariants: Story = {
  render: () => (
    <>
      <SectionHeader>
        <Typography as="h2" variant="h6">
          Title only
        </Typography>
      </SectionHeader>
      <SectionHeader>
        <Typography as="h2" variant="h6">
          Title with icon button suffix
        </Typography>
        {iconButton("header-variants")}
      </SectionHeader>
    </>
  ),
};

export const HeaderEndSlotVariants: Story = {
  render: () => (
    <>
      <SectionHeader
        end={
          <Typography as="span" variant="body2" slot="end">
            13
          </Typography>
        }
      >
        <Typography as="h2" variant="h6">
          Title with end slot text
        </Typography>
      </SectionHeader>
      <SectionHeader end={iconButton("header-end-slot-variants")}>
        <Typography as="h2" variant="h6">
          Title with end slot icon button
        </Typography>
      </SectionHeader>
    </>
  ),
};

const header = (title: string, story: string) => (
  <SectionHeader end={iconButton(story)}>
    <Typography as="h2" variant="h6">
      {title}
    </Typography>
  </SectionHeader>
);

const h3 = (text: string) => (
  <Typography as="h3" variant="h3">
    {text}
  </Typography>
);

const item = (
  <Item>
    {/* `<bit-item-content bitTypography="body1">`: the directive sits on the host itself. */}
    <ItemContent {...{ bittypography: "body1" }} className={typographyClasses("body1").join(" ")}>
      bit-section-header has padding
    </ItemContent>
  </Item>
);

export const HeaderWithPadding: Story = {
  render: () => (
    <div className="tw-bg-background-alt tw-p-2">
      <Section>
        {header("Card as immediate sibling", "header-with-padding")}
        <Card>{h3("bit-section-header has padding")}</Card>
      </Section>
      <Section>
        {header("Card nested in immediate sibling", "header-with-padding")}
        <div>
          <Card>{h3("bit-section-header has padding")}</Card>
        </div>
      </Section>
      <Section>
        {header("Item as immediate sibling", "header-with-padding")}
        {item}
      </Section>
      <Section>
        {header("Item nested in immediate sibling", "header-with-padding")}
        <ItemGroup>{item}</ItemGroup>
      </Section>
    </div>
  ),
};

export const HeaderWithoutPadding: Story = {
  render: () => (
    <div className="tw-bg-background-alt tw-p-2">
      <Section>
        {header("No card or item used", "header-without-padding")}
        <div>{h3("just a div, so bit-section-header has no padding")}</div>
      </Section>
      <Section>
        {header("Card nested in non-immediate sibling", "header-without-padding")}
        <div className="tw-text-main">a div here</div>
        <Card>{h3("bit-section-header has no padding")}</Card>
      </Section>
    </div>
  ),
};
