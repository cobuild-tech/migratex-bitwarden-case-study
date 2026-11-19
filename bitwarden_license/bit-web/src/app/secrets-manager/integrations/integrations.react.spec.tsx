import { screen } from "@testing-library/react";

import { IntegrationStateService } from "@bitwarden/bit-common/dirt/organization-integrations/shared/integration-state.service";
import { IntegrationType } from "@bitwarden/common/enums";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { SecretsIntegrationsState } from "./secrets-integrations.state";
import { SecretsManagerIntegrationsPage } from "./integrations.react";

beforeAll(() => {
  jest.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        display: "block",
        visibility: "visible",
        getPropertyValue: () => "",
      }) as unknown as CSSStyleDeclaration,
  );
});

jest.mock("../shared/new-menu.react", () => ({ NewMenu: () => <button>newMenu</button> }));
jest.mock("@bitwarden/web-vault/react/angular-router-outlet", () => ({
  AngularRouterOutlet: () => <div>routerOutlet</div>,
}));
jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({
    title,
    tabs,
    children,
  }: {
    title: string;
    tabs: React.ReactNode;
    children: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {tabs}
      {children}
    </header>
  ),
}));

function setup() {
  const state = new SecretsIntegrationsState();
  const result = renderWithServices(
    <SecretsManagerIntegrationsPage />,
    [[IntegrationStateService, state]],
    {},
    { organizationId: "org-1" },
  );
  return { state, ...result };
}

describe("SecretsManagerIntegrationsPage", () => {
  it("renders the page shell", () => {
    setup();

    expect(screen.getByRole("heading", { name: "integrations" })).toBeTruthy();
    expect(screen.getByText("newMenu")).toBeTruthy();
    expect(screen.getByText("routerOutlet")).toBeTruthy();
  });

  it("initializes integrations in shared state", () => {
    const { state } = setup();
    const integrations = state.integrations();

    expect(integrations.length).toBeGreaterThan(0);
    expect(integrations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "GitHub Actions", type: IntegrationType.Integration }),
        expect.objectContaining({ name: "Rust", type: IntegrationType.SDK }),
      ]),
    );
  });

  it("renders a link for each integration category", () => {
    setup();

    expect(screen.getByRole("link", { name: "integrations" }).getAttribute("href")).toBe(
      "#/sm/org-1/integrations/integrations",
    );
    expect(screen.getByRole("link", { name: "sdks" }).getAttribute("href")).toBe(
      "#/sm/org-1/integrations/sdks",
    );
  });

  it("includes required properties for all integrations", () => {
    const { state } = setup();

    state.integrations().forEach((integration) => {
      expect(integration.name).toBeDefined();
      expect(integration.linkURL).toBeDefined();
      expect(integration.image).toBeDefined();
      expect(integration.type).toBeDefined();
      expect([IntegrationType.Integration, IntegrationType.SDK]).toContain(integration.type);
    });
  });

  it("has valid link URLs for all integrations", () => {
    const { state } = setup();

    state.integrations().forEach((integration) => {
      expect(integration.linkURL).toMatch(/^https?:\/\//);
    });
  });
});
