import { render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { AccountBillingClient } from "../../app/billing/clients/account-billing.client";

import { SubscriptionShellPage } from "./subscription-shell";

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  Outlet: () => createElement("div", { "data-testid": "outlet" }),
}));
jest.mock("../web-header", () => ({
  WebHeader: ({ title, breadcrumbs, tabs }: Record<string, unknown>) =>
    createElement("header", null, title as never, breadcrumbs as never, tabs as never),
}));

function setup({
  selfHosted = false,
  vfo1 = false,
  account = { id: "user-1" } as unknown,
  getSubscription = jest.fn().mockResolvedValue({ id: "sub" }),
  activePath = "payment-details",
} = {}) {
  const log = { error: jest.fn() };
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (k: string) => k, locale$: of("en-US"), translationLocale: "en-US" }],
    [AccountService, { activeAccount$: of(account) }],
    [AccountBillingClient, { getSubscription }],
    [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
    [LogService, log],
    [PlatformUtilsService, { isSelfHost: () => selfHosted }],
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
        createElement(SubscriptionShellPage),
      ),
    ),
  );
  return { navigate, log, getSubscription };
}

const tabLinks = () =>
  Array.from(document.querySelectorAll("bit-tab-nav-bar a")) as HTMLAnchorElement[];

describe("SubscriptionShellPage", () => {
  it("renders three tabs in Angular's order and the outlet", async () => {
    setup();
    expect(tabLinks().map((a) => a.textContent)).toEqual([
      "subscription",
      "paymentDetails",
      "billingHistory",
    ]);
    expect(tabLinks()[2].getAttribute("href")).toBe("#/settings/subscription/billing-history");
    expect(screen.getByTestId("outlet")).toBeTruthy();
  });

  it("links the subscription tab to user-subscription when a subscription exists", async () => {
    setup();
    await waitFor(() =>
      expect(tabLinks()[0].getAttribute("href")).toBe("#/settings/subscription/user-subscription"),
    );
  });

  it("links to premium when there is no subscription", async () => {
    const { getSubscription } = setup({ getSubscription: jest.fn().mockResolvedValue(null) });
    await waitFor(() => expect(getSubscription).toHaveBeenCalled());
    expect(tabLinks()[0].getAttribute("href")).toBe("#/settings/subscription/premium");
  });

  it("logs a failed lookup and links to premium", async () => {
    const error = new Error("boom");
    const { log } = setup({ getSubscription: jest.fn().mockRejectedValue(error) });
    await waitFor(() =>
      expect(log.error).toHaveBeenCalledWith("Failed to fetch subscription for tab link", error),
    );
    expect(tabLinks()[0].getAttribute("href")).toBe("#/settings/subscription/premium");
  });

  it("skips the lookup with no active account", () => {
    const { getSubscription } = setup({ account: null });
    expect(getSubscription).not.toHaveBeenCalled();
    expect(tabLinks()[0].getAttribute("href")).toBe("#/settings/subscription/premium");
  });

  it("hides the tabs when self-hosted but keeps the outlet", () => {
    setup({ selfHosted: true });
    expect(tabLinks()).toHaveLength(0);
    expect(screen.getByTestId("outlet")).toBeTruthy();
  });

  it("marks the active tab", () => {
    setup({ activePath: "billing-history" });
    expect(tabLinks()[2].getAttribute("aria-current")).toBe("page");
    expect(tabLinks()[1].getAttribute("aria-current")).toBeNull();
  });

  it("shows breadcrumbs only with VFO1, and the settings crumb navigates", () => {
    const { navigate } = setup({ vfo1: true });
    screen.getByText("settings").click();
    expect(navigate).toHaveBeenCalledWith("/settings");
  });

  it("has no breadcrumbs without VFO1", () => {
    setup();
    expect(screen.queryByText("settings")).toBeNull();
  });
});
