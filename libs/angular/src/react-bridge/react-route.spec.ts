import { ChangeDetectionStrategy, Component } from "@angular/core";

import { reactRoute } from "./react-route";
import {
  REACT_COMPONENT_PROVIDERS,
  REACT_PAGE,
  ReactRouteHostComponent,
} from "./react-route-host.component";

@Component({ template: "", changeDetection: ChangeDetectionStrategy.OnPush })
class AngularPageComponent {}

function ReactPage(): null {
  return null;
}

describe("reactRoute", () => {
  const originalEnv = { ENV: process.env.ENV, DEV_FLAGS: process.env.DEV_FLAGS };

  function setReactRoutes(reactRoutes: string[] | undefined, env = "development") {
    process.env.ENV = env;
    process.env.DEV_FLAGS = JSON.stringify(reactRoutes ? { reactRoutes } : {});
  }

  afterEach(() => {
    process.env.ENV = originalEnv.ENV;
    process.env.DEV_FLAGS = originalEnv.DEV_FLAGS;
  });

  it("serves the React page when its id is in the reactRoutes dev flag", () => {
    setReactRoutes(["appearance"]);

    const [route] = reactRoute({
      path: "appearance",
      reactId: "appearance",
      react: ReactPage,
      angular: AngularPageComponent,
      data: { titleId: "appearance" },
    });

    expect(route.path).toBe("appearance");
    expect(route.component).toBe(ReactRouteHostComponent);
    expect(route.data).toEqual({ titleId: "appearance", [REACT_PAGE]: ReactPage });
  });

  it("keeps Angular children on both the React and the Angular route", () => {
    const children = [{ path: "child", component: AngularPageComponent }];
    const options = {
      path: "",
      reactId: "security",
      react: ReactPage,
      angular: AngularPageComponent,
      children,
    };

    setReactRoutes(["security"]);
    expect(reactRoute(options)[0].children).toBe(children);
    setReactRoutes([]);
    expect(reactRoute(options)[0].children).toBe(children);
  });

  it("adds reactProviders to the route only while the React page is served", () => {
    class RouteService {}
    class ReactOnlyService {}
    const options = {
      path: "sends",
      reactId: "sends",
      react: ReactPage,
      angular: AngularPageComponent,
      providers: [RouteService],
      reactProviders: [ReactOnlyService],
    };

    setReactRoutes(["sends"]);
    expect(reactRoute(options)[0].providers).toEqual([RouteService, ReactOnlyService]);

    setReactRoutes([]);
    const [angularRoute] = reactRoute(options);
    expect(angularRoute.providers).toEqual([RouteService]);
    expect(angularRoute).not.toHaveProperty("reactProviders");
  });

  it("puts reactComponentProviders in the route data only while the React page is served", () => {
    class PageService {}
    const componentProviders = [{ provide: PageService, useClass: PageService, deps: [] }];
    const options = {
      path: "reports/weak",
      reactId: "reports",
      react: ReactPage,
      angular: AngularPageComponent,
      data: { titleId: "weak" },
      reactComponentProviders: componentProviders,
    };

    setReactRoutes(["reports"]);
    const [reactRouteConfig] = reactRoute(options);
    expect(reactRouteConfig.data).toEqual({
      titleId: "weak",
      [REACT_PAGE]: ReactPage,
      [REACT_COMPONENT_PROVIDERS]: componentProviders,
    });
    expect(reactRouteConfig.providers).toEqual([]);

    setReactRoutes([]);
    const [angularRoute] = reactRoute(options);
    expect(angularRoute.data).toEqual({ titleId: "weak" });
    expect(angularRoute).not.toHaveProperty("reactComponentProviders");
  });

  it("falls back to the Angular component when the id isn't listed", () => {
    setReactRoutes(["something-else"]);

    const [route] = reactRoute({
      path: "appearance",
      reactId: "appearance",
      react: ReactPage,
      angular: AngularPageComponent,
    });

    expect(route.component).toBe(AngularPageComponent);
  });

  it("falls back to Angular outside development, whatever the flag says", () => {
    setReactRoutes(["appearance"], "production");

    const [route] = reactRoute({
      path: "appearance",
      reactId: "appearance",
      react: ReactPage,
      angular: AngularPageComponent,
    });

    expect(route.component).toBe(AngularPageComponent);
  });

  it("registers no route when the React page is off and there is no Angular fallback", () => {
    setReactRoutes(undefined);

    expect(reactRoute({ path: "new-page", reactId: "new-page", react: ReactPage })).toEqual([]);
  });
});
