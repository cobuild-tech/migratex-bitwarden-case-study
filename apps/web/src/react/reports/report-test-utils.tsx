import { render } from "@testing-library/react";
import { ReactElement } from "react";
import { of } from "rxjs";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  Navigation,
  NavigationProvider,
  ServiceLocator,
  ServicesProvider,
} from "@bitwarden/react-core";

import { withWebHeaderTestServices } from "../web-header-test-services";

/** Test-only harness shared by the Unit 15 RTL specs (same shape as `reports.spec.tsx`). */
export const reportI18n = {
  t: (key: string, p1?: string | number, p2?: string | number) =>
    [key, p1, p2].filter((value) => value !== undefined).join(":"),
  translationLocale: "en-US",
};

export function reportConfig(vfo1 = false) {
  return {
    getFeatureFlag: jest.fn(async () => false),
    getFeatureFlag$: jest.fn((flag: FeatureFlag) =>
      of(flag === FeatureFlag.VFO1Foundation ? vfo1 : false),
    ),
  };
}

export function renderReport(
  element: ReactElement,
  services: Map<unknown, unknown>,
  {
    params = {},
    navigate = jest.fn().mockResolvedValue(true),
    vfo1 = false,
    i18n = reportI18n,
  }: {
    params?: Record<string, string>;
    navigate?: jest.Mock;
    vfo1?: boolean;
    i18n?: typeof reportI18n;
  } = {},
) {
  services.set(I18nService, i18n);
  if (!services.has(ConfigService)) services.set(ConfigService, reportConfig(vfo1));
  withWebHeaderTestServices(services);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      const service = services.get(token);
      if (service == null) throw new Error(`Missing service: ${token.name}`);
      return service as T;
    },
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T | undefined) ?? null,
  };
  const navigation: Navigation = { navigate, params$: of(params), queryParams$: of({}) };
  const view = render(
    <ServicesProvider locator={locator}>
      <NavigationProvider navigation={navigation}>{element}</NavigationProvider>
    </ServicesProvider>,
  );
  return { ...view, navigate };
}

/** The header breadcrumb trail: one entry per crumb (Angular `span[bitOverflowItem]`). */
export function breadcrumbItems(container: HTMLElement) {
  const trail = container.querySelector("bit-breadcrumbs");
  if (trail == null) return [];
  return Array.from(trail.querySelectorAll("button, a, [aria-current='page']")).filter(
    (el) => el.closest("[role='menu']") == null && !el.hasAttribute("aria-haspopup"),
  );
}
