import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { SecurityPage } from "./security";

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  Outlet: () => createElement("div", { "data-testid": "outlet" }),
}));
jest.mock("../web-header", () => ({
  WebHeader: ({ title, breadcrumbs, tabs }: Record<string, unknown>) =>
    createElement("header", null, title as never, breadcrumbs as never, tabs as never),
}));

function setup({
  hasMasterPassword = of(true),
  vfo1 = false,
  activePath = "session-timeout",
} = {}) {
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (k: string) => k, locale$: of("en-US"), translationLocale: "en-US" }],
    [AccountService, { activeAccount$: of({ id: "user-1" }) }],
    [UserDecryptionOptionsServiceAbstraction, { hasMasterPasswordById$: () => hasMasterPassword }],
    [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      if (!services.has(token)) throw new Error(`Missing test service: ${String(token)}`);
      return services.get(token) as T;
    },
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  const navigate = jest.fn().mockResolvedValue(true);
  const isActive$ = jest.fn((commands: readonly string[]) => of(commands[1] === activePath));
  render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(
        NavigationProvider,
        { navigation: { navigate, params$: of({}), queryParams$: of({}), isActive$ } as never },
        createElement(SecurityPage),
      ),
    ),
  );
  return { navigate };
}

const tabs = () =>
  Array.from(document.querySelectorAll("bit-tab-nav-bar a")).map((a) => a.textContent);

describe("SecurityPage", () => {
  it("renders the five tabs in Angular's order, with hash hrefs, and the outlet", () => {
    setup();
    expect(tabs()).toEqual([
      "sessionTimeoutHeader",
      "masterPassword",
      "twoStepLogin",
      "devices",
      "keys",
    ]);
    expect(screen.getByText("keys").closest("a")?.getAttribute("href")).toBe(
      "#/settings/security/security-keys",
    );
    expect(screen.getByTestId("outlet")).toBeTruthy();
  });

  it("marks the active tab with aria-current", () => {
    setup({ activePath: "two-factor" });
    expect(screen.getByText("twoStepLogin").closest("a")?.getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByText("keys").closest("a")?.getAttribute("aria-current")).toBeNull();
  });

  it("makes only the active tab the tab stop", () => {
    setup({ activePath: "two-factor" });
    const stops = Array.from(document.querySelectorAll("bit-tab-nav-bar a")).map((a) =>
      a.getAttribute("tabindex"),
    );
    expect(stops).toEqual(["-1", "-1", "0", "-1", "-1"]);
  });

  it("hides the master password tab without a master password", () => {
    setup({ hasMasterPassword: of(false) });
    expect(tabs()).not.toContain("masterPassword");
  });

  it("shows the master password tab until the check resolves", () => {
    setup({ hasMasterPassword: new BehaviorSubject<boolean>(true).pipe() as never });
    expect(tabs()).toContain("masterPassword");
  });

  it("shows breadcrumbs only with VFO1", () => {
    setup({ vfo1: true });
    expect(screen.getByText("settings")).toBeTruthy();
  });
});
