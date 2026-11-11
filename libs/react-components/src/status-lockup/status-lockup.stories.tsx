import type { Meta, StoryObj } from "@storybook/react-vite";

import { NoResults } from "@bitwarden/assets/svg";

import { Button } from "../button/button";
import { Icon } from "../icon/icon";
import { IconTile } from "../icon-tile/icon-tile";
import { Svg } from "../svg/svg";

import { StatusLockup, StatusLockupProps } from "./status-lockup";

export default {
  title: "Component Library/Status Lockup",
  component: StatusLockup,
} as Meta<StatusLockupProps>;

type Story = StoryObj<StatusLockupProps>;

const description =
  "Your description here. It could be a bit of a longer description, but ideally not too long for this type of component. Enough to give some context!";

const newItem = (
  <Button slot="button" type="button" buttonType="secondary">
    <Icon name="bwi-plus" /> New item
  </Button>
);

const graphic = <Svg content={NoResults} />;

export const Default: Story = {
  render: () => (
    <StatusLockup
      className="tw-text-main"
      graphic={graphic}
      title="No items found"
      description={description}
      button={newItem}
    />
  ),
};

export const Small: Story = {
  render: () => (
    <StatusLockup
      className="tw-text-main"
      size="small"
      graphic={graphic}
      title="No items found"
      description={description}
      button={newItem}
    />
  ),
};

export const Responsive: Story = {
  render: () => (
    <div
      className="tw-border tw-border-solid tw-border-secondary-300 tw-resize-x tw-overflow-auto"
      style={{ width: "24rem", maxWidth: "100%" }}
    >
      <StatusLockup
        className="tw-text-main"
        graphic={graphic}
        title="No items found"
        description={description}
        button={newItem}
      />
    </div>
  ),
};

export const WithIconTile: Story = {
  render: () => (
    <StatusLockup
      className="tw-text-main"
      graphic={<IconTile icon="bwi-wrench" />}
      title="No items found"
      description={description}
      button={newItem}
    />
  ),
};

export const NoGraphic: Story = {
  render: () => (
    <StatusLockup
      className="tw-text-main"
      title="No items found"
      description={description}
      button={newItem}
    />
  ),
};

export const NoButton: Story = {
  render: () => (
    <StatusLockup
      className="tw-text-main"
      graphic={graphic}
      title="No items found"
      description={description}
    />
  ),
};

/** An unbroken search term has no break opportunity, so it must wrap mid-word to stay in bounds. */
export const LongUnbrokenTitle: Story = {
  render: () => (
    <div className="tw-border tw-border-solid tw-border-secondary-300" style={{ width: "380px" }}>
      <StatusLockup
        className="tw-text-main"
        graphic={graphic}
        title={'No items match "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWO"'}
        button={newItem}
      />
    </div>
  ),
};
