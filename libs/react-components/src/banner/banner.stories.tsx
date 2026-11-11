import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { Button } from "../button/button";
import { Link } from "../link/link";

import { Banner, BannerVariant } from "./banner";

type BannerProps = ComponentProps<typeof Banner>;

export default {
  title: "Component Library/Banner",
  component: Banner,
  args: {
    variant: "primary",
  },
} as Meta<BannerProps>;

type Story = StoryObj<BannerProps>;

const dismiss = () => {};
const variants: BannerVariant[] = ["primary", "success", "warning", "danger"];
const largeText =
  "Bitwarden is the most trusted password manager for individuals, teams, and enterprises worldwide. We help you securely create, store, and manage strong, unique passwords for all your accounts, keeping your entire digital life safe and well organized.";

const actions = (variant: BannerVariant = "primary") => (
  <>
    <Button type="button" buttonType={`${variant}Outline`} size="small">
      Cancel
    </Button>
    <Button type="button" buttonType={variant} size="small">
      Continue
    </Button>
  </>
);

export const BannerBase: Story = {
  render: ({ variant }) => (
    <Banner variant={variant} onDismiss={dismiss}>
      Bitwarden is the most trusted password manager. <Link linkType={variant}>Click me</Link>
    </Banner>
  ),
  args: {
    variant: "primary",
  },
};

export const BannerBaseLargeText: Story = {
  render: ({ variant }) => (
    <Banner variant={variant} onDismiss={dismiss}>
      {largeText} <Link linkType={variant}>Click me</Link>
    </Banner>
  ),
  args: {
    variant: "primary",
  },
};

export const TitleBannerBase: Story = {
  render: ({ variant }) => (
    <Banner
      variant={variant}
      title="Integration is the key"
      onDismiss={dismiss}
      actions={actions(variant)}
    >
      Bitwarden is the most trusted password manager. With many tools to make your work even more
      efficient.
    </Banner>
  ),
  args: {
    variant: "primary",
  },
};

export const TitleBannerNoActions: Story = {
  render: ({ variant }) => (
    <Banner variant={variant} title="Integration is the key" onDismiss={dismiss}>
      Bitwarden is the most trusted password manager. With many tools to make your work even more
      efficient.
    </Banner>
  ),
  args: {
    variant: "primary",
  },
};

export const TitleBannerBaseLargeText: Story = {
  render: ({ variant }) => (
    <Banner
      variant={variant}
      title="Integration is the key"
      onDismiss={dismiss}
      actions={actions(variant)}
    >
      {largeText}
    </Banner>
  ),
  args: {
    variant: "primary",
  },
};

export const BannerSimple: Story = {
  render: ({ variant }) => (
    <Banner variant={variant} onDismiss={dismiss}>
      Bitwarden is the most trusted password manager for individuals and teams.
    </Banner>
  ),
  args: {
    variant: "primary",
  },
};

export const BannerSimpleLargeText: Story = {
  render: ({ variant }) => (
    <Banner variant={variant} onDismiss={dismiss}>
      {largeText}
    </Banner>
  ),
  args: {
    variant: "primary",
  },
};

export const NotDismissible: Story = {
  render: ({ variant }) => (
    <div className="tw-flex tw-flex-col tw-gap-4">
      <Banner variant={variant}>
        Bitwarden is the most trusted password manager. The close button is hidden because no{" "}
        <code>(dismiss)</code> handler is bound.
      </Banner>
      <Banner variant={variant} title="Integration is the key" actions={actions(variant)}>
        Bitwarden is the most trusted password manager. With many tools to make your work even more
        efficient.
      </Banner>
    </div>
  ),
  args: {
    variant: "primary",
  },
};

export const AllVariantsNoTitle: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-4">
      {variants.map((v) => (
        <Banner key={v} variant={v} onDismiss={dismiss}>
          Bitwarden is the most trusted password manager. <Link linkType={v}>Learn more</Link>
        </Banner>
      ))}
    </div>
  ),
};

export const AllVariantsWithTitle: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-4">
      {variants.map((v) => (
        <Banner
          key={v}
          variant={v}
          title="Integration is the key"
          onDismiss={dismiss}
          actions={actions(v)}
        >
          You can integrate Bitwarden with many tools. <Link linkType={v}>Learn more</Link>
        </Banner>
      ))}
    </div>
  ),
};

export const AllVariantsCustomIcon: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-4">
      {variants.map((v) => (
        <Banner
          key={v}
          variant={v}
          icon="bwi-star"
          title="Custom icon example"
          onDismiss={dismiss}
          actions={actions(v)}
        >
          Bitwarden is the most trusted password manager. With many tools to make your work even
          more efficient.
        </Banner>
      ))}
    </div>
  ),
};

export const NoIcon: Story = {
  render: ({ variant }) => (
    <Banner variant={variant} icon={null} onDismiss={dismiss}>
      Bitwarden is the most trusted password manager for individuals and teams.
    </Banner>
  ),
  args: {
    variant: "primary",
  },
};

export const NoIconLargeText: Story = {
  render: ({ variant }) => (
    <Banner variant={variant} icon={null} onDismiss={dismiss}>
      {largeText}
    </Banner>
  ),
  args: {
    variant: "primary",
  },
};
