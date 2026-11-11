import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, ReactElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DeviceType } from "@bitwarden/common/enums";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import {
  Navigation,
  NavigationProvider,
  ServiceLocator,
  ServicesProvider,
} from "@bitwarden/react-core";

import {
  BrowserExtensionPromptService,
  BrowserPromptState,
} from "../../app/vault/services/browser-extension-prompt.service";

import {
  BrowserExtensionPromptInstallPage,
  PremiumCheckoutSuccessPage,
  resolveSmLanding,
  SmLandingPage,
} from "./static-pages";

const navigate = jest.fn().mockResolvedValue(true);
const navigation: Navigation = {
  navigate,
  params$: of({}),
  queryParams$: of({}),
};

const i18n = {
  t: (key: string) => key,
  translationLocale: "en-US",
};

function renderPage(page: ReactElement, services = new Map<unknown, unknown>()) {
  services.set(I18nService, i18n);
  const locator: ServiceLocator = {
    get: <T>(token: abstract new (...args: never[]) => T) => {
      const value = services.get(token);
      if (value == null) {
        throw new Error(`Missing test service: ${String(token)}`);
      }
      return value as T;
    },
    getOptional: <T>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T | undefined) ?? null,
  };
  return render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(NavigationProvider, { navigation }, page),
    ),
  );
}

describe("unit 12 static React pages", () => {
  beforeEach(() => {
    navigate.mockClear();
  });

  describe("resolveSmLanding", () => {
    const organization = (properties: Partial<Organization>) => properties as Organization;

    it("sends a user with no enabled organization to organization creation", () => {
      expect(resolveSmLanding([]).tryItNowUrl).toBe("/create-organization");
    });

    it("shows member-access instructions to an admin of an SM organization", () => {
      const state = resolveSmLanding([
        organization({
          id: "org-id" as Organization["id"],
          isAdmin: true,
          useSecretsManager: true,
        }),
      ]);

      expect(state).toEqual(
        expect.objectContaining({
          information: false,
          instructions: true,
          imageSrc: "../images/sm-give-access.png",
          tryItNowUrl: "/organizations/org-id/members",
        }),
      );
    });

    it("sends an owner without SM to the subscription page", () => {
      const state = resolveSmLanding([
        organization({
          id: "org-id" as Organization["id"],
          isOwner: true,
          useSecretsManager: false,
        }),
      ]);

      expect(state.tryItNowUrl).toBe("/organizations/org-id/billing/subscription");
    });

    it("sends non-admin members to the access request page", () => {
      expect(resolveSmLanding([organization({})]).tryItNowUrl).toBe("/request-sm-access");
    });
  });

  it("loads the SM organizations and navigates using the bridge", async () => {
    const organizations$ = jest.fn(() =>
      of([
        {
          enabled: true,
          id: "org-id",
          isOwner: true,
          isAdmin: false,
          useSecretsManager: false,
        },
      ]),
    );
    const services = new Map<unknown, unknown>([
      [AccountService, { activeAccount$: of({ id: "user-id" }) }],
      [
        OrganizationService,
        {
          organizations$,
        },
      ],
    ]);

    renderPage(createElement(SmLandingPage), services);
    await waitFor(() => {
      expect(organizations$).toHaveBeenCalledWith("user-id");
    });
    fireEvent.click(screen.getByText("tryItNow").closest("button")!);

    expect(navigate).toHaveBeenCalledWith("/organizations/org-id/billing/subscription");
  });

  describe("browser extension install panel", () => {
    const pageState$ = new BehaviorSubject<BrowserPromptState>(BrowserPromptState.Loading);
    const services = new Map<unknown, unknown>([
      [BrowserExtensionPromptService, { pageState$ }],
      [PlatformUtilsService, { getDevice: () => DeviceType.ChromeBrowser }],
    ]);

    it("is hidden outside the error states", () => {
      const view = renderPage(createElement(BrowserExtensionPromptInstallPage), services);
      expect(view.container.textContent).toBe("");
    });

    it("shows the browser-specific install link for an error", () => {
      pageState$.next(BrowserPromptState.Error);
      renderPage(createElement(BrowserExtensionPromptInstallPage), services);

      expect(screen.getByText("doNotHaveExtension")).toBeTruthy();
      expect(screen.getByText("installExtension").closest("a")?.getAttribute("href")).toBe(
        "https://chrome.google.com/webstore/detail/bitwarden-password-manage/nngceckbapebfimnlniiiahkandclblb",
      );
    });
  });

  describe("premium checkout success", () => {
    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date("2026-05-15T12:00:00Z"));
    });
    afterEach(() => jest.useRealTimers());

    it("renders the same receipt fields, dates, status, and manage link", () => {
      renderPage(createElement(PremiumCheckoutSuccessPage));

      expect(screen.getByText("paymentSuccessful").closest("h1")).toBeTruthy();
      expect(screen.getByText("paymentSuccessfulProcessingMessage")).toBeTruthy();
      expect(screen.getByText("May 15, 2026")).toBeTruthy();
      expect(screen.getByText("May 15, 2027")).toBeTruthy();
      expect(screen.getByTestId("upgrade-status-badge").textContent).toBe("processing");
      expect(screen.getByTestId("manage-plan-button").getAttribute("href")).toBe(
        "/settings/subscription/premium",
      );
    });

    it("routes the manage action through the coexistence navigation adapter", () => {
      renderPage(createElement(PremiumCheckoutSuccessPage));
      fireEvent.click(screen.getByTestId("manage-plan-button"));

      expect(navigate).toHaveBeenCalledWith("/settings/subscription/premium");
    });
  });
});
