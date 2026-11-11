import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { ButtonType } from "../shared/button-styles";
import { Typography } from "../typography/typography";

import { Button } from "./button";

type ButtonProps = ComponentProps<typeof Button>;

export default {
  title: "Component Library/Button",
  component: Button,
  args: {
    disabled: false,
    loading: false,
  },
} as Meta<ButtonProps>;

type Story = StoryObj<ButtonProps>;

export const Default: Story = {
  render: (args: ButtonProps) => (
    <Button type="button" {...args}>
      Button
    </Button>
  ),
  args: {
    buttonType: "secondary",
  },
};

const variantRows: ButtonType[][] = [
  ["primary", "primaryOutline", "primaryGhost"],
  ["secondary"],
  ["subtle", "subtleOutline", "subtleGhost"],
  ["danger", "dangerOutline", "dangerGhost"],
  ["warning", "warningOutline", "warningGhost"],
  ["success", "successOutline", "successGhost"],
];

export const AllVariants: Story = {
  render: (args: ButtonProps) => (
    <div className="tw-flex tw-flex-col tw-gap-8">
      {variantRows.map((row) => (
        <div key={row[0]} className="tw-flex tw-gap-4">
          {row.map((type) => (
            <div key={type} className="tw-flex tw-flex-col tw-items-center tw-gap-2">
              <Button {...args} buttonType={type}>
                Button
              </Button>
              <Typography as="p" variant="helper" className="tw-m-0">
                {type}
              </Typography>
            </div>
          ))}
        </div>
      ))}
      <div className="tw-flex tw-p-4 tw-gap-4 tw-bg-bg-contrast">
        {(["contrast", "contrastOutline", "contrastGhost"] as ButtonType[]).map((type) => (
          <div
            key={type}
            className="tw-flex tw-text-fg-contrast tw-flex-col tw-items-center tw-gap-2"
          >
            <Button {...args} buttonType={type}>
              Button
            </Button>
            <Typography as="p" variant="helper" className="tw-m-0">
              {type}
            </Typography>
          </div>
        ))}
      </div>
    </div>
  ),
};

const sizeRows: [ButtonType, string][][] = [
  [
    ["primary", "Primary"],
    ["primaryOutline", "Primary Outline"],
    ["primaryGhost", "Primary Ghost"],
  ],
  [["secondary", "Secondary"]],
  [
    ["subtle", "Subtle"],
    ["subtleOutline", "Subtle Outline"],
    ["subtleGhost", "Subtle Ghost"],
  ],
  [
    ["danger", "Danger"],
    ["dangerOutline", "Danger Outline"],
    ["dangerGhost", "Danger Ghost"],
  ],
  [
    ["warning", "Warning"],
    ["warningOutline", "Warning Outline"],
    ["warningGhost", "Warning Ghost"],
  ],
  [
    ["success", "Success"],
    ["successOutline", "Success Outline"],
    ["successGhost", "Success Ghost"],
  ],
];

const SizeTemplate = ({ disabled, loading, size, block }: ButtonProps) => (
  <div className="tw-flex tw-flex-col tw-gap-8">
    {sizeRows.map((row) => (
      <div key={row[0][0]} className="tw-flex tw-gap-4 tw-items-center">
        {row.map(([type, label]) => (
          <Button
            key={type}
            type="button"
            disabled={disabled}
            loading={loading}
            buttonType={type}
            size={size}
            block={block}
          >
            {label}
          </Button>
        ))}
      </div>
    ))}
  </div>
);

export const Small: Story = {
  render: (args: ButtonProps) => <SizeTemplate {...args} />,
  args: {
    size: "small",
  },
};

export const Large: Story = {
  render: (args: ButtonProps) => <SizeTemplate {...args} />,
  args: {
    size: "large",
  },
};

export const Loading: Story = {
  ...Default,
  args: {
    loading: true,
  },
};

export const Inactive: Story = {
  render: ({ disabled, loading, size, block }: ButtonProps) => (
    <div className="tw-flex tw-gap-4 tw-items-center">
      {(
        [
          ["primary", "Inactive Primary"],
          ["primaryOutline", "Inactive Primary Outline"],
          ["primaryGhost", "Inactive Primary Ghost"],
        ] as [ButtonType, string][]
      ).map(([type, label]) => (
        <Button
          key={type}
          type="button"
          disabled={disabled}
          loading={loading}
          buttonType={type}
          size={size}
          block={block}
        >
          {label}
        </Button>
      ))}
    </div>
  ),
  args: {
    disabled: true,
  },
};

export const InactiveWithAttribute: Story = {
  render: ({ disabled, loading, block }: ButtonProps) => (
    <>
      {(
        [
          ["primary", "Primary"],
          ["secondary", "Secondary"],
          ["danger", "Danger"],
        ] as [ButtonType, string][]
      ).map(([type, label]) => (
        <Button
          key={type}
          type="button"
          disabled={disabled ? true : undefined}
          loading={loading}
          block={block}
          buttonType={type}
          className="tw-me-2"
        >
          {label}
        </Button>
      ))}
    </>
  ),
  args: {
    disabled: true,
    loading: false,
  },
};

export const Block: Story = {
  render: ({ buttonType, block }: ButtonProps) => (
    <span className="tw-flex">
      <Button type="button" buttonType={buttonType} block={block}>
        [block]=&quot;true&quot; Button
      </Button>
      <Button as="a" buttonType={buttonType} block={block} href="#" className="tw-ms-2">
        [block]=&quot;true&quot; Link
      </Button>
      <Button type="button" buttonType={buttonType} block className="tw-ms-2">
        block Button
      </Button>
      <Button as="a" buttonType={buttonType} block href="#" className="tw-ms-2">
        block Link
      </Button>
    </span>
  ),
  args: {
    block: true,
  },
};

export const WithIcon: Story = {
  render: ({ buttonType, block }: ButtonProps) => (
    <span className="tw-flex tw-gap-8">
      <div>
        <Button type="button" startIcon="bwi-plus" buttonType={buttonType} block={block}>
          Button label
        </Button>
      </div>
      <div>
        <Button type="button" endIcon="bwi-plus" buttonType={buttonType} block={block}>
          Button label
        </Button>
      </div>
    </span>
  ),
};

const interactionTypes: ButtonType[] = [
  "primary",
  "secondary",
  "subtle",
  "subtleOutline",
  "subtleGhost",
  "danger",
  "dangerOutline",
  "dangerGhost",
  "warning",
  "warningOutline",
  "warningGhost",
  "success",
  "successOutline",
  "successGhost",
  "contrast",
  "contrastOutline",
  "contrastGhost",
];

const states: [string | undefined, string][] = [
  [undefined, ""],
  ["tw-test-hover", ":hover"],
  ["tw-test-focus-visible", ":focus-visible"],
  ["tw-test-active", ":active"],
];

export const InteractionStates: Story = {
  render: ({ disabled, loading, size, block }: ButtonProps) => {
    const common = { disabled, loading, size, block };
    return (
      <div className="tw-flex tw-flex-col tw-gap-8">
        {interactionTypes.flatMap((type) => {
          const rowClass = type.startsWith("contrast")
            ? "tw-flex tw-gap-4 tw-items-center tw-bg-bg-contrast tw-p-4"
            : "tw-flex tw-gap-4 tw-items-center";
          return [
            <div key={`${type}-button`} className={rowClass}>
              {states.map(([cls, suffix]) => (
                <Button key={suffix} type="button" {...common} buttonType={type} className={cls}>
                  {`Button${suffix}`}
                </Button>
              ))}
            </div>,
            <div key={`${type}-anchor`} className={rowClass}>
              {states.map(([cls, suffix]) => (
                <Button key={suffix} as="a" href="#" {...common} buttonType={type} className={cls}>
                  {`Anchor${suffix}`}
                </Button>
              ))}
            </div>,
          ];
        })}
      </div>
    );
  },
};
