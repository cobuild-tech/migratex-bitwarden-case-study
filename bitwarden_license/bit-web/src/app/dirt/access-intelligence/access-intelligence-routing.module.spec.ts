import { Route } from "@angular/router";

let enabledReactIds: string[] = [];

jest.mock("@bitwarden/common/platform/misc/flags", () => ({
  ...jest.requireActual("@bitwarden/common/platform/misc/flags"),
  devFlagEnabled: (flag: string) => flag === "reactRoutes",
  devFlagValue: () => enabledReactIds,
}));

/* eslint-disable @typescript-eslint/no-require-imports -- each case re-evaluates the routes under its own dev flag */
/** Evaluates the routes with `reactIds` enabled, plus the class identities from the same module registry. */
function loadRoutes(reactIds: string[]) {
  enabledReactIds = reactIds;
  let loaded!: {
    routes: Route[];
    REACT_PAGE: string;
    ReactRouteHostComponent: unknown;
    RiskInsightsComponent: unknown;
    RiskInsightsPage: unknown;
    AccessIntelligencePageComponent: unknown;
    AccessIntelligencePage: unknown;
  };
  jest.isolateModules(() => {
    const bridge = require("@bitwarden/angular/react-bridge");
    loaded = {
      routes: require("./access-intelligence-routing.module").routes,
      REACT_PAGE: bridge.REACT_PAGE,
      ReactRouteHostComponent: bridge.ReactRouteHostComponent,
      RiskInsightsComponent: require("./risk-insights.component").RiskInsightsComponent,
      RiskInsightsPage: require("./risk-insights.react").RiskInsightsPage,
      AccessIntelligencePageComponent:
        require("./v2/access-intelligence-page/access-intelligence-page.component")
          .AccessIntelligencePageComponent,
      AccessIntelligencePage:
        require("./v2/access-intelligence-page/access-intelligence-page.react")
          .AccessIntelligencePage,
    };
  });
  return loaded;
}
/* eslint-enable @typescript-eslint/no-require-imports */

describe("Access intelligence routing", () => {
  it("should keep the v2 route first, gated by canMatch, and v1 as the fallback", () => {
    const m = loadRoutes([]);
    const [v2, v1, redirect] = m.routes;

    expect(v2.path).toBe("");
    expect(v2.canMatch).toHaveLength(1);
    expect(v2.component).toBe(m.AccessIntelligencePageComponent);
    expect(v1.path).toBe("");
    expect(v1.canMatch).toBeUndefined();
    expect(v1.component).toBe(m.RiskInsightsComponent);
    expect(redirect).toEqual({ path: "risk-insights", redirectTo: "", pathMatch: "full" });
  });

  it("should keep the guard, title and route-scoped providers on both branches", () => {
    const [v2, v1] = loadRoutes([]).routes;

    for (const route of [v1, v2]) {
      expect(route.canActivate).toHaveLength(1);
      expect(route.data?.titleId).toBe("accessIntelligence");
      expect(route.providers?.length).toBeGreaterThan(0);
    }
    expect(v1.providers).not.toBe(v2.providers);
  });

  it("should serve the v2 React page only for its rollback id", () => {
    const m = loadRoutes(["access-intelligence-v2"]);
    const [v2, v1] = m.routes;

    expect(v2.component).toBe(m.ReactRouteHostComponent);
    expect(v2.data?.[m.REACT_PAGE]).toBe(m.AccessIntelligencePage);
    expect(v2.canMatch).toHaveLength(1);
    expect(v1.component).toBe(m.RiskInsightsComponent);
  });

  it("should serve the v1 React page only for its rollback id", () => {
    const m = loadRoutes(["access-intelligence-v1"]);
    const [v2, v1] = m.routes;

    expect(v1.component).toBe(m.ReactRouteHostComponent);
    expect(v1.data?.[m.REACT_PAGE]).toBe(m.RiskInsightsPage);
    expect(v1.data?.titleId).toBe("accessIntelligence");
    expect(v2.component).toBe(m.AccessIntelligencePageComponent);
  });
});
