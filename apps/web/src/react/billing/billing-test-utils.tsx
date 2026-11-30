import { render } from "@testing-library/react";
import { createElement, ReactElement } from "react";
import { of } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { DialogService, ReactDialogService } from "@bitwarden/react-components";
import {
  Navigation,
  NavigationProvider,
  ServiceLocator,
  ServicesProvider,
} from "@bitwarden/react-core";

import { withWebHeaderTestServices } from "../web-header-test-services";

export const t = (key: string, ...args: unknown[]) =>
  [key, ...args.filter((a) => a != null && a !== "")].join(":");

/** Renders `ui` with the given services (I18nService is added) and a mock navigation. */
export function renderWithServices(
  ui: ReactElement,
  entries: [unknown, unknown][],
  queryParams: Record<string, string> = {},
  params: Record<string, string> = {},
  navigationOverrides: Partial<Navigation> = {},
) {
  const navigate = jest.fn().mockResolvedValue(true);
  const services = withWebHeaderTestServices(
    new Map<unknown, unknown>([
      [I18nService, { t, locale$: of("en-US"), translationLocale: "en-US" }],
      [DialogService, new ReactDialogService()],
      ...entries,
    ]),
  );
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      if (!services.has(token)) throw new Error(`Missing test service: ${String(token)}`);
      return services.get(token) as T;
    },
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  const result = render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(
        NavigationProvider,
        {
          navigation: {
            navigate,
            params$: of(params),
            queryParams$: of(queryParams),
            ...navigationOverrides,
          },
        },
        ui,
      ),
    ),
  );
  return { ...result, navigate };
}
