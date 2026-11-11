import type { Meta, StoryObj } from "@storybook/react-vite";

import { withServices } from "../../.storybook/story-services";

import {
  BulkAction,
  BulkActionsBar,
  BulkActionsBarProps,
  BulkAdditionalAction,
} from "./bulk-actions-bar";

const noop = () => {
  /* story callback */
};

const action = (id: string, label: string, icon: BulkAction["icon"]): BulkAction => ({
  id,
  label,
  icon,
  action: noop,
});
const primary = [
  action("move", "Move", "bwi-folder"),
  action("archive", "Archive", "bwi-archive"),
  action("delete", "Delete", "bwi-trash"),
];

export default {
  title: "Component Library/Bulk Actions Bar",
  component: BulkActionsBar,
  decorators: [
    withServices({
      i18n: {
        selectedLowercase: "selected",
        selectionCleared: "Selection cleared",
        clear: "Clear",
        bulkActionsBar: "Bulk actions",
        bulkActionsBarAnnouncement:
          "__$1__ item(s) selected. The bulk actions bar is now available at the bottom of the screen. Press __$2__ to toggle focus to the bulk action bar.",
        close: "Close",
        loading: "Loading",
        move: "Move",
        archive: "Archive",
        delete: "Delete",
        additionalActions: "Additional actions",
      },
    }),
  ],
  args: {
    selectedCount: 3,
  },
} as Meta<BulkActionsBarProps>;

type Story = StoryObj<BulkActionsBarProps>;

export const Default: Story = {
  render: (args) => <BulkActionsBar {...args} actions={primary} />,
};

export const WithAdditionalActions: Story = {
  render: (args) => (
    <BulkActionsBar
      {...args}
      actions={primary}
      additionalActions={
        [
          { id: "export", label: "Export", icon: "bwi-upload", action: noop },
          { id: "share", label: "Share", icon: "bwi-share", action: noop },
          { id: "org", label: "Move to organization", action: noop },
        ] satisfies BulkAdditionalAction[]
      }
    />
  ),
};

export const Compact: Story = {
  render: (args) => (
    <div className="tw-relative tw-w-[325px] tw-h-32" style={{ transform: "translateX(0)" }}>
      <BulkActionsBar {...args} actions={primary} />
    </div>
  ),
};

export const WithOverflow: Story = {
  render: (args) => (
    <div
      className="tw-relative tw-h-20 tw-border tw-border-solid tw-border-border-base"
      style={{ transform: "translateX(0)", width: 260, resize: "horizontal", overflow: "hidden" }}
    >
      <BulkActionsBar
        {...args}
        actions={[
          ...primary,
          action("favorite", "Favorite", "bwi-star"),
          action("lock", "Lock", "bwi-lock"),
        ]}
        additionalActions={[
          { id: "export", label: "Export", icon: "bwi-upload", action: noop },
          { id: "org", label: "Move to organization", action: noop },
        ]}
      />
    </div>
  ),
};
