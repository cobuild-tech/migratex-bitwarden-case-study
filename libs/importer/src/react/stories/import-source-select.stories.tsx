import type { Meta, StoryObj } from "@storybook/react-vite";
import { of } from "rxjs";

import { AbstractThemingService } from "@bitwarden/angular/platform/services/theming/theming.service.abstraction";
import { ThemeTypes } from "@bitwarden/common/platform/enums";

import { ImportSourceSelect } from "../import-source-select";

import { ImporterStoryHost, ImporterStorySetup, storyAction, StoryMessages } from "./story-kit";

export const messages: StoryMessages = {
  search: "Search",
  resetSearch: "Reset search",
  clearSearchTooltip: "Clear by clicking here or pressing Esc.",
  continue: "Continue",
  importSourceBrowsers: "Browsers",
  importSourcePasswordManagers: "Password managers",
  importSourceSelectTitle: "Select your source",
  importSourceSelectDescription: "Choose the password manager or browser you are importing from.",
  importSourceShowAll: "Show all",
  importSourceShowLess: "Show less",
  noMatchingItems: "No matching items",
};

export const setup: ImporterStorySetup = {
  messages,
  providers: [{ provide: AbstractThemingService, useValue: { theme$: of(ThemeTypes.Light) } }],
};

export default {
  title: "Tools/Import/Source Select",
  // Data shared with the specs, not stories.
  excludeStories: /^[a-z]/,
  render: () => (
    <ImporterStoryHost setup={setup}>
      <ImportSourceSelect onContinue={storyAction("onContinue")} />
    </ImporterStoryHost>
  ),
} as Meta;

export const Default: StoryObj = {};
