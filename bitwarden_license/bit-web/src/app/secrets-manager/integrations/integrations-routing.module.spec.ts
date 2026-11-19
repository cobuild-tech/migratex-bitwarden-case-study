import { Route } from "@angular/router";

import { REACT_PAGE, ReactRouteHostComponent } from "@bitwarden/angular/react-bridge";
import { IntegrationType } from "@bitwarden/common/enums";

import { routes } from "./integrations-routing.module";
import { SecretsManagerIntegrationsPage } from "./integrations.react";
import { SmIntegrationsPage, SmSdksPage } from "./sm-integrations-tab/sm-integrations-tab.react";

jest.mock("@bitwarden/common/platform/misc/flags", () => ({
  ...jest.requireActual("@bitwarden/common/platform/misc/flags"),
  devFlagEnabled: (flag: string) => flag === "reactRoutes",
  devFlagValue: () => ["sm-integrations"],
}));

describe("Secrets Manager integrations routing", () => {
  const childRoutes = routes[0].children as Route[];
  const childFor = (path: string) => childRoutes.find((r) => r.path === path);

  it("should configure the React page shell", () => {
    expect(routes[0].component).toBe(ReactRouteHostComponent);
    expect(routes[0].data?.[REACT_PAGE]).toBe(SecretsManagerIntegrationsPage);
  });

  it("should default to the integrations tab", () => {
    const indexRoute = childFor("");

    expect(indexRoute?.pathMatch).toBe("full");
    expect(indexRoute?.redirectTo).toBe("integrations");
  });

  it("should configure the integrations tab", () => {
    const route = childFor("integrations");

    expect(route?.component).toBe(ReactRouteHostComponent);
    expect(route?.data).toEqual({
      integrationType: IntegrationType.Integration,
      descriptionKey: "integrationsDesc",
      tooltipKey: "smIntegrationTooltip",
      ariaKey: "smIntegrationCardAriaLabel",
      [REACT_PAGE]: SmIntegrationsPage,
    });
  });

  it("should configure the sdks tab", () => {
    const route = childFor("sdks");

    expect(route?.component).toBe(ReactRouteHostComponent);
    expect(route?.data).toEqual({
      integrationType: IntegrationType.SDK,
      descriptionKey: "sdksDesc",
      tooltipKey: "smSdkTooltip",
      ariaKey: "smSdkAriaLabel",
      [REACT_PAGE]: SmSdksPage,
    });
  });
});
