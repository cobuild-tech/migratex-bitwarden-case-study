import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { withServices } from "../../.storybook/story-services";
import { FormField } from "../form-field/form-field";
import { Label } from "../form-control/label";
import { Hint } from "../hint/hint";

import { MultiSelect, MultiSelectProps, SelectItemView } from "./multi-select";

const groups: SelectItemView[] = Array.from({ length: 7 }, (_, index) => ({
  id: String(index + 1),
  listName: `Group ${index + 1}`,
  labelName: `Group ${index + 1}`,
  icon: "bwi-family",
}));

function BoundMultiSelect({
  name,
  hint,
  ...props
}: MultiSelectProps & { name: string; hint: string }) {
  const [value, setValue] = useState<SelectItemView[]>([]);
  const [baseItems, setBaseItems] = useState(props.baseItems);
  return (
    <FormField label={<Label>{name}</Label>} hint={<Hint>{hint}</Hint>} required>
      <MultiSelect
        {...props}
        baseItems={baseItems}
        value={value}
        onChange={setValue}
        onBaseItemsChange={setBaseItems}
      />
    </FormField>
  );
}

export default {
  title: "Component Library/Form/Multi Select",
  component: MultiSelect,
  decorators: [
    withServices({
      i18n: {
        multiSelectPlaceholder: "-- Type to Filter --",
        multiSelectLoading: "Retrieving options...",
        multiSelectNotFound: "No items found",
        multiSelectClearAll: "Clear all",
        required: "required",
        removeItem: "remove item",
      },
    }),
  ],
  parameters: {
    design: {
      type: "figma",
      url: "https://www.figma.com/design/Zt3YSeb6E6lebAffrNLa0h/Tailwind-Component-Library?node-id=13213-55392&t=b5tDKylm5sWm2yKo-4",
    },
  },
} as Meta<typeof MultiSelect>;

type Story = StoryObj<typeof MultiSelect>;

export const Loading: Story = {
  render: () => (
    <BoundMultiSelect
      name="Loading"
      hint="This is what a loading multi-select looks like"
      baseItems={[]}
      loading
    />
  ),
};

export const Disabled: Story = {
  render: () => (
    <BoundMultiSelect
      name="Disabled"
      hint="This is what a disabled multi-select looks like"
      baseItems={[]}
      disabled
    />
  ),
};

export const Groups: Story = {
  render: () => (
    <BoundMultiSelect
      name="Select groups"
      hint="Groups will be assigned to the associated member"
      baseItems={groups}
    />
  ),
};

export const IconTiles: Story = {
  render: () => (
    <BoundMultiSelect
      name="Select item types"
      hint="Item types will be included in the export"
      baseItems={[
        {
          id: "1",
          listName: "Login",
          labelName: "Login",
          icon: "bwi-globe",
          iconTile: { icon: "bwi-globe", variant: "brand" },
        },
        {
          id: "2",
          listName: "Card",
          labelName: "Card",
          icon: "bwi-credit-card",
          iconTile: { icon: "bwi-credit-card", variant: "teal" },
        },
        {
          id: "3",
          listName: "Identity",
          labelName: "Identity",
          icon: "bwi-id-card",
          iconTile: { icon: "bwi-id-card", variant: "purple", emphasis: "bold" },
        },
        {
          id: "4",
          listName: "Note with a custom color",
          labelName: "Note",
          icon: "bwi-sticky-note",
          iconTile: { icon: "bwi-sticky-note", color: "#f8e71c" },
        },
        {
          id: "5",
          listName: "SSH key",
          labelName: "SSH key",
          icon: "bwi-key",
          iconTile: { icon: "bwi-key", variant: "green" },
        },
      ]}
    />
  ),
};

export const Members: Story = {
  render: () => (
    <BoundMultiSelect
      name="Select members"
      hint="Members will be assigned to the associated group/collection"
      baseItems={groups.map((item, index) => ({
        ...item,
        listName: `Person ${index + 1} (person${index + 1}@mail.me)`,
        labelName: `Person ${index + 1}`,
        icon: "bwi-user",
      }))}
    />
  ),
};

export const Collections: Story = {
  render: () => (
    <BoundMultiSelect
      name="Select collections"
      hint="Collections will be assigned to the associated member"
      baseItems={groups.map((item, index) => ({
        ...item,
        listName: `Collection ${index + 1}`,
        labelName: `Collection ${index + 1}`,
        icon: "bwi-collection-shared",
        parentGrouping: index === 3 || index === 4 ? "Parent 1" : undefined,
      }))}
    />
  ),
};

export const MembersAndGroups: Story = {
  render: () => (
    <BoundMultiSelect
      name="Select groups and members"
      hint="Members/Groups will be assigned to the associated collection"
      baseItems={[
        ...groups.slice(0, 5),
        {
          id: "6",
          listName: "Joe Smith (jsmith@mail.me)",
          labelName: "Joe Smith",
          icon: "bwi-user",
        },
        {
          id: "7",
          listName: "Tania Stone (tstone@mail.me)",
          labelName: "(tstone@mail.me)",
          icon: "bwi-user",
        },
      ]}
    />
  ),
};

export const RemoveSelected: Story = {
  render: () => (
    <BoundMultiSelect
      name="Select groups"
      hint="Groups will be removed from the list once the dropdown is closed"
      baseItems={groups}
      removeSelectedItems
    />
  ),
};
