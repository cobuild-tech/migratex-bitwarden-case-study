import { withThemeByClassName } from "@storybook/addon-themes";
import type { Decorator, Preview } from "@storybook/react-vite";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import "./styles.scss";
import "../../components/src/styles.css";

/** The union of the `I18nMockService` tables the matching Angular stories provide. */
const messages: Record<string, string | ((...p: (string | number | undefined)[]) => string)> = {
  loading: "Loading",
  progressBar: "Progress bar",
  percentageCompleted: "__$1__% complete",
  plusNMore: (n) => `+ ${n} more`,
  close: "Close",
  warning: "Warning",
  error: "Error",
  callout: "Callout",
  removeItem: (name) => `Remove ${name}`,
};

/** Mirrors the CL's `I18nMockService`. */
const i18n: Pick<I18nService, "t"> = {
  t: (id: string, ...params: (string | number | undefined)[]) => {
    const entry = messages[id];
    if (typeof entry === "function") {
      return entry(...params);
    }
    let value = entry ?? id;
    params.forEach((p, i) => (value = value.replace(`__$${i + 1}__`, String(p ?? ""))));
    return value;
  },
};

const locator: ServiceLocator = {
  get: <T,>(token: unknown) => {
    if (token === I18nService) {
      return i18n as T;
    }
    throw new Error(`No story mock for ${String(token)}`);
  },
  // Like the Angular stories, which provide no ConfigService, ValidationService or LogService.
  getOptional: <T,>(token: unknown) => (token === I18nService ? (i18n as T) : null),
};

/** Same wrapper as the Angular Storybook preview. */
const wrapper: Decorator = (Story) => {
  return (
    <ServicesProvider locator={locator}>
      <div className="tw-bg-bg-primary tw-px-5 tw-py-10 tw-@container">
        <Story />
      </div>
    </ServicesProvider>
  );
};

const preview: Preview = {
  decorators: [
    withThemeByClassName({
      themes: {
        light: "theme_light",
        dark: "theme_dark",
      },
      defaultTheme: "light",
    }),
    wrapper,
  ],
  parameters: {
    options: { storySort: { method: "alphabetical" } },
  },
};

export default preview;
