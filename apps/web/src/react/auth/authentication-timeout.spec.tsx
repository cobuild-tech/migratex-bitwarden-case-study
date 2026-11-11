import { fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { of } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { AuthenticationTimeoutPage } from "./authentication-timeout";

const navigate = jest.fn().mockResolvedValue(true);

function renderPage() {
  const services = new Map<unknown, unknown>([[I18nService, { t: (key: string) => key }]]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  return render(
    <StrictMode>
      <ServicesProvider locator={locator}>
        <NavigationProvider navigation={{ navigate, params$: of({}), queryParams$: of({}) }}>
          <AuthenticationTimeoutPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

describe("unit 19 authentication-timeout route", () => {
  beforeEach(() => jest.clearAllMocks());

  it("renders the centered timeout message", () => {
    renderPage();

    const message = screen.getByText("authenticationSessionTimedOut");
    expect(message.tagName).toBe("P");
    expect(message.className).toBe("tw-text-center");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("renders a full-width primary log-in link to /login", () => {
    renderPage();

    const link = screen.getByText("logIn").closest("a")!;
    expect(link.getAttribute("href")).toBe("#/login");
    expect(link.className).toContain("tw-w-full");
    expect(link.className).toContain("tw-block");
    expect(link.className).toContain("tw-bg-bg-brand");
  });

  it("navigates to /login in-app when the link is clicked", () => {
    renderPage();

    const link = screen.getByText("logIn").closest("a")!;
    const notPrevented = fireEvent.click(link);

    expect(notPrevented).toBe(false);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/login");
  });
});
