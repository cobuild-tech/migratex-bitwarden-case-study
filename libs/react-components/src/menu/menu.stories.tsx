import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "../button/button";
import { Icon } from "../icon/icon";
import { IconTile } from "../icon-tile/icon-tile";

import { InlineMenu, Menu, MenuDivider, MenuItem, MenuTrigger } from "./menu";

export default {
  title: "Component Library/Menu",
} as Meta;

type Story = StoryObj;

const defaultMenu = (
  <Menu>
    <MenuItem as="a" href="#">
      Anchor link
    </MenuItem>
    <MenuItem as="a" href="#">
      Another link
    </MenuItem>
    <MenuItem type="button">Button</MenuItem>
    <MenuItem type="button" variant="danger">
      Danger button
    </MenuItem>
    <MenuDivider />
    <MenuItem
      type="button"
      start={<Icon name="bwi-key" slot="start" />}
      end={<Icon name="bwi-angle-right" slot="end" />}
    >
      Button with icons
    </MenuItem>
    <MenuItem type="button" variant="danger" start={<Icon name="bwi-trash" slot="start" />}>
      Danger button with icon
    </MenuItem>
    <MenuItem type="button" disabled start={<Icon name="bwi-clone" slot="start" />}>
      Disabled button
    </MenuItem>
  </Menu>
);

export const OpenMenu: Story = {
  render: () => (
    <>
      <div className="tw-h-72">
        <div className="cdk-overlay-pane bit-menu-panel">
          <InlineMenu>{defaultMenu}</InlineMenu>
        </div>
      </div>
      <bit-menu />
    </>
  ),
};

export const ClosedMenu: Story = {
  render: () => (
    <div className="tw-h-80">
      <MenuTrigger menu={defaultMenu} host={false}>
        <Button type="button" buttonType="secondary">
          Open menu
        </Button>
      </MenuTrigger>
    </div>
  ),
  // The Angular template declares `<bit-menu>` after the wrapper, outside it.
  decorators: [
    (Story) => (
      <>
        <Story />
        <bit-menu />
      </>
    ),
  ],
};

export const IconTileMenu: Story = {
  render: () => (
    <>
      <bit-menu />
      <div className="tw-w-[200px]">
        <InlineMenu>
          <Menu>
            <MenuItem
              type="button"
              start={<IconTile icon="bwi-globe" variant="brand" size="xs" slot="start" />}
            >
              Login
            </MenuItem>
            <MenuItem
              type="button"
              start={<IconTile icon="bwi-credit-card" variant="teal" size="xs" slot="start" />}
            >
              Card
            </MenuItem>
            <MenuItem
              type="button"
              start={<IconTile icon="bwi-id-card" variant="purple" size="xs" slot="start" />}
            >
              Identity
            </MenuItem>
            <MenuItem
              type="button"
              start={<IconTile icon="bwi-sticky-note" variant="orange" size="xs" slot="start" />}
            >
              Note
            </MenuItem>
            <MenuItem
              type="button"
              start={<IconTile icon="bwi-key" variant="green" size="xs" slot="start" />}
            >
              SSH Key
            </MenuItem>
            <MenuDivider />
            <MenuItem
              type="button"
              disabled
              start={<IconTile icon="bwi-folder" variant="gray" size="xs" slot="start" />}
            >
              Disabled item
            </MenuItem>
          </Menu>
        </InlineMenu>
      </div>
    </>
  ),
};

export const ActionMenu: Story = {
  render: () => (
    <>
      <bit-menu />
      <bit-menu />
      <div className="tw-flex tw-gap-4">
        <div className="tw-w-[200px]">
          <InlineMenu>
            <Menu>
              <MenuItem type="button" start={<Icon name="bwi-globe" slot="start" />}>
                Login
              </MenuItem>
              <MenuItem type="button" start={<Icon name="bwi-credit-card" slot="start" />}>
                Card
              </MenuItem>
              <MenuItem type="button" start={<Icon name="bwi-id-card" slot="start" />}>
                Identity
              </MenuItem>
              <MenuItem type="button" start={<Icon name="bwi-sticky-note" slot="start" />}>
                Note
              </MenuItem>
              <MenuItem type="button" start={<Icon name="bwi-key" slot="start" />}>
                SSH Key
              </MenuItem>
              <MenuDivider />
              <MenuItem type="button" start={<Icon name="bwi-folder" slot="start" />}>
                Folder
              </MenuItem>
              <MenuItem type="button" start={<Icon name="bwi-collection" slot="start" />}>
                Collection
              </MenuItem>
            </Menu>
          </InlineMenu>
        </div>
        <div className="tw-w-[200px]">
          <InlineMenu>
            <Menu>
              <MenuItem type="button">Autofill</MenuItem>
              <MenuItem type="button">Favorite</MenuItem>
              <MenuItem type="button">Edit</MenuItem>
              <MenuItem type="button">Clone</MenuItem>
              <MenuItem type="button">Assign to collections</MenuItem>
              <MenuDivider />
              <MenuItem type="button" variant="danger">
                Delete
              </MenuItem>
            </Menu>
          </InlineMenu>
        </div>
      </div>
    </>
  ),
};
