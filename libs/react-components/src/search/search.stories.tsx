import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { withServices } from "../../.storybook/story-services";

import { Search, SearchProps } from "./search";

export default {
  title: "Component Library/Form/Search",
  component: Search,
  decorators: [
    withServices({
      i18n: {
        search: "Search",
        resetSearch: "Reset search",
        clearSearchTooltip: "Clear by clicking here or pressing Esc.",
        close: "Close",
      },
    }),
  ],
  args: {
    placeholder: "search",
    disabled: false,
  },
} as Meta<typeof Search>;

type Story = StoryObj<typeof Search>;

/** `[(ngModel)]="searchText"` */
function Bound(props: SearchProps) {
  const [value, setValue] = useState<string | undefined>(undefined);
  return <Search {...props} value={value} onChange={setValue} />;
}

export const Default: Story = {
  render: (args) => <Bound {...args} />,
};

export const WithShortcutHints: Story = {
  render: (args) => <Bound {...args} />,
  args: { useKeyShortcuts: true },
};

/**
 * The Angular stories provide a fake `DOCUMENT` whose `navigator.platform` picks the modifier
 * glyph. The React `Kbd` reads `navigator` directly, so the story overrides `navigator.platform`.
 */
const withPlatform =
  (platform: string): Decorator =>
  (Story) => {
    // Like the Angular story's fake `DOCUMENT`, whose navigator has only a `platform`.
    Object.defineProperty(navigator, "platform", { value: platform, configurable: true });
    Object.defineProperty(navigator, "userAgent", { value: "", configurable: true });
    return <Story />;
  };

export const WithShortcutHintsWindows: Story = {
  decorators: [withPlatform("Win32")],
  render: () => <Search useKeyShortcuts />,
};

export const WithShortcutHintsMac: Story = {
  decorators: [withPlatform("MacIntel")],
  render: () => <Search useKeyShortcuts />,
};
