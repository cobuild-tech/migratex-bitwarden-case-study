import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { isValidSendAccessEmail, SendAccessExplainerPage } from "./send-access";

const locator: ServiceLocator = {
  get: <T>(token: abstract new (...args: never[]) => T) => {
    if (token === I18nService) {
      return { t: (key: string) => key } as T;
    }
    throw new Error(`Missing test service: ${String(token)}`);
  },
  getOptional: <T>() => null as T | null,
};

function renderPage() {
  return render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(
        NavigationProvider,
        {
          navigation: {
            navigate: jest.fn().mockResolvedValue(true),
            params$: of({}),
            queryParams$: of({}),
          },
        },
        createElement(SendAccessExplainerPage),
      ),
    ),
  );
}

describe("unit 13 React tools pages", () => {
  describe("Send access email validation", () => {
    it.each(["person@example.com", "first.last+send@example.co.uk", "a@subdomain.example.org"])(
      "accepts an RFC-shaped address: %s",
      (email) => {
        expect(isValidSendAccessEmail(email)).toBe(true);
      },
    );

    it.each([
      "",
      "missing-at.example.com",
      "two@@example.com",
      "person@localhost",
      `${"a".repeat(65)}@example.com`,
      `${"a".repeat(245)}@example.com`,
    ])("rejects the same invalid/boundary cases as Angular: %s", (email) => {
      expect(isValidSendAccessEmail(email)).toBe(false);
    });
  });

  it("keeps the public Send product and signup links", () => {
    renderPage();

    expect(screen.getByText("Bitwarden Send").closest("a")?.getAttribute("href")).toBe(
      "https://www.bitwarden.com/products/send?source=web-vault",
    );
    expect(screen.getByText("sendAccessTaglineSignUp").closest("a")?.getAttribute("href")).toBe(
      "#/signup",
    );
  });
});
