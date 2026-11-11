import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { cx } from "../shared/cx";

import { Link, LinkType } from "./link";

type LinkProps = ComponentProps<typeof Link>;

export default {
  title: "Component Library/Link",
  component: Link,
} as Meta<LinkProps>;

type Story = StoryObj<LinkProps>;

const backgroundClass = (linkType?: LinkType) =>
  linkType === "contrast"
    ? "tw-bg-bg-contrast"
    : linkType === "light"
      ? "tw-bg-bg-brand"
      : "tw-bg-transparent";

export const Default: Story = {
  render: ({ linkType }: LinkProps) => (
    <div className={cx("tw-p-2", backgroundClass(linkType))}>
      <Link href="#" linkType={linkType}>
        Your text here
      </Link>
    </div>
  ),
  args: {
    linkType: "primary",
  },
};

const variations: [LinkType, string, string, string?][] = [
  ["primary", "Primary (Deprecated -- use Default instead)", "Primary"],
  ["default", "Default", "Default"],
  ["secondary", "Secondary (Deprecated -- use Subtle instead)", "Secondary"],
  ["subtle", "Subtle", "Subtle"],
  ["contrast", "Contrast", "Contrast", "tw-bg-bg-contrast"],
  ["light", "Light", "Light", "tw-bg-bg-brand"],
  ["success", "Success", "Success"],
  ["warning", "Warning", "Warning"],
  ["danger", "Danger", "Danger"],
];

export const AllVariations: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-6">
      {variations.map(([type, label, , bg]) => (
        <div key={type} className={cx("tw-flex tw-gap-4 tw-p-2", bg)}>
          <Link linkType={type} href="#">
            {label}
          </Link>
        </div>
      ))}
    </div>
  ),
};

export const InteractionStates: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-6">
      {variations.map(([type, label, short, bg]) => (
        <div key={type} className={cx("tw-flex tw-gap-4 tw-p-2", bg)}>
          <Link linkType={type} href="#">
            {label}
          </Link>
          <Link linkType={type} href="#" className="tw-test-hover">
            {short}
          </Link>
          <Link linkType={type} href="#" className="tw-test-focus-visible">
            {short}
          </Link>
          <Link linkType={type} href="#" className="tw-test-hover tw-test-focus-visible">
            {short}
          </Link>
        </div>
      ))}
    </div>
  ),
};

export const Buttons: Story = {
  render: ({ linkType }: LinkProps) => (
    <div className={cx("tw-p-2", backgroundClass(linkType))}>
      <div className="tw-block tw-p-2">
        <Link as="button" type="button" linkType={linkType}>
          Button
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link as="button" type="button" linkType={linkType} startIcon="bwi-plus-circle">
          Add Icon Button
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link as="button" type="button" linkType={linkType} endIcon="bwi-angle-right">
          Chevron Icon Button
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link as="button" type="button" linkType={linkType} className="tw-text-sm">
          Small Button
        </Link>
      </div>
    </div>
  ),
  args: {
    linkType: "primary",
  },
};

export const Anchors: Story = {
  render: ({ linkType }: LinkProps) => (
    <div className={cx("tw-p-2", backgroundClass(linkType))}>
      <div className="tw-block tw-p-2">
        <Link linkType={linkType} href="#">
          Anchor
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link linkType={linkType} href="#" startIcon="bwi-plus-circle">
          Add Icon Anchor
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link linkType={linkType} href="#" endIcon="bwi-angle-right">
          Chevron Icon Anchor
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link linkType={linkType} className="tw-text-sm" href="#">
          Small Anchor
        </Link>
      </div>
    </div>
  ),
  args: {
    linkType: "primary",
  },
};

export const Inline: Story = {
  render: () => (
    // Each run of text is one string: Angular renders one text node per run, and React would
    // split `text{" "}` into two, which kerns differently.
    <span className="tw-text-main">
      {"On the internet paragraphs often contain "}
      <Link href="#">inline links with very long text that might break</Link>
      {", but few know that "}
      <Link as="button" type="button">
        buttons
      </Link>
      {" can be used for similar purposes."}
    </span>
  ),
};

export const WithIcons: Story = {
  render: ({ linkType }: LinkProps) => (
    <div
      className={cx(
        "tw-p-2",
        linkType !== "contrast" && "tw-bg-transparent",
        linkType === "contrast" && "tw-bg-primary-600",
      )}
    >
      <div className="tw-block tw-p-2">
        <Link linkType={linkType} href="#" startIcon="bwi-star">
          Start icon link
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link linkType={linkType} href="#" endIcon="bwi-external-link">
          External link
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link linkType={linkType} href="#" startIcon="bwi-angle-left" endIcon="bwi-angle-right">
          Both icons
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link as="button" type="button" linkType={linkType} startIcon="bwi-plus-circle">
          Add item
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link as="button" type="button" linkType={linkType} endIcon="bwi-angle-right">
          Next
        </Link>
      </div>
      <div className="tw-block tw-p-2">
        <Link
          as="button"
          type="button"
          linkType={linkType}
          startIcon="bwi-download"
          endIcon="bwi-check"
        >
          Download complete
        </Link>
      </div>
    </div>
  ),
  args: {
    linkType: "primary",
  },
};

export const Truncated: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-gap-4 tw-p-2 tw-w-64">
      <Link truncate href="#">
        Anchor with a really long name that does not fit
      </Link>
      <Link truncate href="#" startIcon="bwi-star" endIcon="bwi-external-link">
        Anchor with icons and a really long name that does not fit
      </Link>
      <Link as="button" type="button" truncate>
        Button with a really long name that does not fit
      </Link>
      <Link truncate href="#">
        Short
      </Link>
      <Link href="#">
        Without truncate, a really long name that does not fit wraps or overflows
      </Link>
    </div>
  ),
};

export const Inactive: Story = {
  render: () => (
    <>
      <Link
        as="button"
        type="button"
        onClick={() => alert("Button clicked! (This should not appear when disabled)")}
        disabled
        linkType="primary"
        className="tw-me-2"
      >
        Primary button
      </Link>
      <Link href="" {...{ disabled: "" }} linkType="primary" className="tw-me-2">
        Links can not be inactive
      </Link>
      <Link as="button" type="button" disabled linkType="secondary" className="tw-me-2">
        Secondary button
      </Link>
      <div className="tw-bg-primary-600 tw-p-2 tw-inline-block">
        <Link as="button" type="button" disabled linkType="contrast">
          Contrast button
        </Link>
      </div>
    </>
  ),
};
