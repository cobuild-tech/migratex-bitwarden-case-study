import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";

import { Avatar } from "../avatar/avatar";
import { Badge } from "../badge/badge";
import { Button } from "../button/button";
import { ChipAction } from "../chips/chip";
import { IconButton } from "../icon-button/icon-button";
import { Link } from "../link/link";

import { Item, ItemAction, ItemContent, ItemGroup, ItemProps } from "./item";

const chip = <ChipAction type="button" variant="primary" label="Fill" />;

const clone = <IconButton type="button" icon="bwi-clone" size="small" label="Clone" />;
const more = <IconButton type="button" icon="bwi-ellipsis-v" size="small" label="More options" />;
const launch = <IconButton type="button" icon="bwi-external-link" size="small" label="Launch" />;
/** The `i`-th icon button in the Angular story: clone/more pairs, except in EndSlotSpacing. */
const iconButton = (story: string, i: number) =>
  story === "end-slot-spacing"
    ? [clone, more, clone, more, more, clone, launch, more][i]
    : i % 2 === 0
      ? clone
      : more;
const link = <Link href="#">Manage</Link>;
const button = (
  <Button type="button" buttonType="secondary" size="small">
    Manage
  </Button>
);

const wrapper: Decorator = (Story) => (
  <div className="tw-bg-background-alt tw-p-2">
    <Story />
  </div>
);

export default {
  title: "Component Library/Item",
  component: Item,
  decorators: [wrapper],
  argTypes: {
    size: {
      control: "radio",
      options: ["base", "lg"],
    },
  },
} as Meta<ItemProps>;

type Story = StoryObj<ItemProps>;

const globe = <i className="bwi bwi-globe tw-text-2xl tw-text-muted" aria-hidden="true"></i>;
const hello =
  "Helloooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooo!";
const world =
  "Worlddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd!";

/** Fill chip, clone and more-options icon buttons; `n` is the item's index in the story. */
const threeActions = (story: string, n = 0) => (
  <>
    <ItemAction>{chip}</ItemAction>
    <ItemAction>{iconButton(story, n * 2)}</ItemAction>
    <ItemAction>{iconButton(story, n * 2 + 1)}</ItemAction>
  </>
);

const fooBar = (story: string, n = 0) => (
  <Item key={n} end={threeActions(story, n)}>
    <ItemContent as="button" type="button" start={globe} secondary={<span>Bar</span>}>
      Foo
    </ItemContent>
  </Item>
);

export const Default: Story = {
  render: (args) => (
    <Item {...args} end={threeActions("default")}>
      <ItemContent as="button" type="button" start={globe} secondary={<span>Bar</span>}>
        Foo
      </ItemContent>
    </Item>
  ),
};

export const Sizes: Story = {
  render: () => (
    <>
      <Item size="base">
        <ItemContent as="button" type="button" start={globe}>
          Base
        </ItemContent>
      </Item>
      <Item size="lg">
        <ItemContent as="button" type="button" start={globe}>
          Large
        </ItemContent>
      </Item>
    </>
  ),
};

export const ContentSlots: Story = {
  render: () => (
    <Item>
      <ItemContent
        as="button"
        type="button"
        start={<Avatar text="Foo" size="lg" />}
        secondary={
          <>
            <div>Bitwarden.com</div>
            <div>
              <em>locked</em>
            </div>
          </>
        }
        end={<i className="bwi bwi-lock" aria-hidden="true"></i>}
      >
        foo@bitwarden.com
      </ItemContent>
    </Item>
  ),
};

export const ContentTypes: Story = {
  render: () => (
    <>
      <Item>
        <ItemContent as="a" href="#">
          Hi, I am a link.
        </ItemContent>
      </Item>
      <Item>
        <ItemContent as="button" type="button" {...{ href: "#" }}>
          And I am a button.
        </ItemContent>
      </Item>
      <Item>
        <ItemContent as="button" type="button" disabled title="I'm a disabled button">
          And I am a disabled button.
        </ItemContent>
      </Item>
      <Item>
        <ItemContent>I'm just static :(</ItemContent>
      </Item>
    </>
  ),
};

const overflow = (story: string, truncate: boolean) => (
  <Item
    end={
      <>
        <ItemAction>{iconButton(story, 0)}</ItemAction>
        <ItemAction>{iconButton(story, 1)}</ItemAction>
      </>
    }
  >
    <ItemContent truncate={truncate} start={globe} secondary={world}>
      {hello}
    </ItemContent>
  </Item>
);

export const TextOverflowTruncate: Story = {
  render: () => overflow("text-overflow-truncate", true),
};

export const TextOverflowWrap: Story = {
  render: () => overflow("text-overflow-wrap", false),
};

const multipleActionList = (story: string) => (
  <ItemGroup>{[0, 1, 2, 3, 4, 5].map((n) => fooBar(story, n))}</ItemGroup>
);

export const MultipleActionList: Story = {
  render: () => multipleActionList("multiple-action-list"),
};

const angleRight = <i className="bwi bwi-angle-right" aria-hidden="true"></i>;

export const SingleActionList: Story = {
  render: () => (
    <ItemGroup>
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <Item key={n}>
          <ItemContent as="a" href="#" end={angleRight}>
            Foobar
          </ItemContent>
        </Item>
      ))}
    </ItemGroup>
  ),
};

const fill = (
  <Badge variant="primary" slot="default-trailing">
    Fill
  </Badge>
);

export const SingleActionWithBadge: Story = {
  render: () => (
    <ItemGroup>
      <Item>
        <ItemContent as="a" href="#" defaultTrailing={fill} end={angleRight}>
          Foobar
        </ItemContent>
      </Item>
      <Item>
        <ItemContent as="a" href="#" defaultTrailing={fill} end={angleRight}>
          {hello}
        </ItemContent>
      </Item>
    </ItemGroup>
  ),
};

export const CompactMode: Story = {
  render: () => <div className="tw-bit-compact">{multipleActionList("compact-mode")}</div>,
};

// `VirtualScrolling` is not ported: it needs CDK virtual scroll, which u11 replaces.

const subtle = (text: string) => <Badge variant="subtle">{text}</Badge>;

export const EndSlotSpacing: Story = {
  render: () => {
    const s = "end-slot-spacing";
    return (
      <ItemGroup>
        <Item
          end={
            <>
              <span>Updated today</span>
              {link}
              {subtle("Shared")}
              <ItemAction>{chip}</ItemAction>
              <ItemAction>{iconButton(s, 0)}</ItemAction>
              <ItemAction>{iconButton(s, 1)}</ItemAction>
            </>
          }
        >
          <ItemContent>Every content type at once</ItemContent>
        </Item>
        <Item
          end={
            <>
              <span>Updated today</span>
              {subtle("Shared")}
              <ItemAction>{iconButton(s, 2)}</ItemAction>
              <ItemAction>{iconButton(s, 3)}</ItemAction>
            </>
          }
        >
          <ItemContent>Text, badge, then two icon buttons</ItemContent>
        </Item>
        <Item
          end={
            <>
              <span>Foo</span>
              <span>Bar</span>
            </>
          }
        >
          <ItemContent>Two plain text nodes</ItemContent>
        </Item>
        <Item
          end={
            <>
              {link}
              <ItemAction>{iconButton(s, 4)}</ItemAction>
            </>
          }
        >
          <ItemContent>Link next to an icon button</ItemContent>
        </Item>
        <Item
          end={
            <>
              <ItemAction>{iconButton(s, 5)}</ItemAction>
              <div>
                <ItemAction>{iconButton(s, 6)}</ItemAction>
              </div>
              <ItemAction>{iconButton(s, 7)}</ItemAction>
            </>
          }
        >
          <ItemContent>Icon buttons wrapped at different depths</ItemContent>
        </Item>
        <Item
          end={
            <>
              <span>Updated today</span>
              {subtle("Shared")}
              {button}
            </>
          }
        >
          <ItemContent>Button next to a badge and plain text</ItemContent>
        </Item>
        <Item
          end={
            <>
              <ItemAction>{chip}</ItemAction>
              {subtle("One")}
              {subtle("Two")}
            </>
          }
        >
          <ItemContent>Chip next to two badges</ItemContent>
        </Item>
      </ItemGroup>
    );
  },
};
