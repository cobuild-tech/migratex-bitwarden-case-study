import type { Meta, StoryObj } from "@storybook/react-vite";

import { Avatar, AvatarProps, AvatarSize } from "./avatar";

export default {
  title: "Component Library/Avatar",
  component: Avatar,
  args: {
    id: undefined,
    text: "Walt Walterson",
    size: "base",
  },
} as Meta<AvatarProps>;

type Story = StoryObj<AvatarProps>;

export const Default: Story = {
  render: (args) => <Avatar {...args} />,
  args: {
    color: "brand",
  },
};

export const Interactive: Story = {
  render: (args) => <Avatar as="button" {...args} />,
  args: {
    color: "brand",
  },
};

const sizes: [string, AvatarSize | undefined][] = [
  ["small", "sm"],
  ["base", undefined],
  ["large", "lg"],
  ["xlarge", "xl"],
  ["2xlarge", "2xl"],
];

export const Sizes: Story = {
  render: () => (
    <>
      <span className="tw-font-bold">Static</span>
      <div className="tw-flex tw-gap-4 tw-mb-10">
        {sizes.map(([label, size]) => (
          <div key={label} className="tw-flex tw-flex-col tw-gap-2 tw-items-center">
            <span> {label} </span>
            <Avatar color="brand" text="Walt Walterson" size={size} />
          </div>
        ))}
      </div>

      <span className="tw-font-bold">Interactive</span>
      <div className="tw-flex tw-gap-4 tw-mb-10">
        {sizes.map(([label, size]) => (
          <div key={label} className="tw-flex tw-flex-col tw-gap-2 tw-items-center">
            <span> {label} </span>
            <Avatar as="button" color="brand" text="Walt Walterson" size={size} />
          </div>
        ))}
      </div>
    </>
  ),
};

const colors = ["brand", "teal", "coral", "green", "purple"];
const hexes = ["#175ddc", "#007c95", "#c71800", "#008236", "#8200db"];

export const DefaultColors: Story = {
  render: () => (
    <>
      <span className="tw-font-bold">Static</span>
      <div className="tw-flex tw-gap-2 tw-mb-10">
        {colors.map((c) => (
          <Avatar key={c} color={c} text="Walt Walterson" />
        ))}
      </div>

      <span className="tw-font-bold">Interactive</span>
      <div className="tw-flex tw-gap-2 tw-mb-10">
        {colors.map((c) => (
          <Avatar key={c} as="button" color={c} text="Walt Walterson" />
        ))}
      </div>

      <span className="tw-font-bold">Interactive (Defaults as Hexes)</span>
      <div className="tw-flex tw-gap-2">
        {hexes.map((c) => (
          <Avatar key={c} as="button" color={c} text="Walt Walterson" />
        ))}
      </div>
    </>
  ),
};

export const ColorByID: Story = {
  render: (args) => (
    <div className="tw-flex tw-gap-4">
      <div className="tw-flex tw-flex-col tw-gap-2 tw-items-center">
        <span className="tw-font-bold"> Static </span>
        <Avatar {...args} />
      </div>

      <div className="tw-flex tw-flex-col tw-gap-2 tw-items-center">
        <span className="tw-font-bold"> Interactive </span>
        <Avatar as="button" {...args} />
      </div>
    </div>
  ),
  args: {
    id: "236478",
  },
};

export const ColorByText: Story = {
  ...ColorByID,
  args: {
    text: "Jason Doe",
  },
};

export const CustomColor: Story = {
  ...ColorByID,
  args: {
    color: "#fbd9fe",
  },
};

export const InteractionStates: Story = {
  render: () => (
    <div className="tw-grid tw-grid-cols-[auto_repeat(3,minmax(0,1fr))] tw-gap-x-4 tw-gap-y-4 tw-items-center tw-max-w-[700px]">
      <span></span>
      <span className="tw-text-center">Avatar</span>
      <span className="tw-text-center">Hover</span>
      <span className="tw-text-center">Focus-visible</span>

      {[
        ["Default Color", "brand"],
        ["Custom Color", "#fbd9fe"],
      ].map(([label, color]) => [
        <span key={label} className="tw-font-bold">
          {label}
        </span>,
        ...["", "tw-test-hover ", "tw-test-focus-visible "].map((state) => (
          <Avatar
            key={label + state}
            as="button"
            color={color}
            text="Walt Walterson"
            className={`${state}tw-justify-self-center`}
          />
        )),
      ])}
    </div>
  ),
};

export const Inactive: Story = {
  render: (args) => <Avatar as="button" {...args} />,
  args: {
    disabled: true,
  },
};
