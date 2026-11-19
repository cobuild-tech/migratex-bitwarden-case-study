import { Routes } from "@angular/router";

import { REACT_PAGE, ReactRouteHostComponent } from "@bitwarden/angular/react-bridge";

import { MembersPage } from "../../../../react/admin-console/members";
import { FreeBitwardenFamiliesComponent } from "../../../billing/members/free-bitwarden-families.component";

import { MembersComponent } from "./members.component";
import { UserStatusPipe } from "./pipes";
import { MemberExportService } from "./services";

/** `reactRoute` reads the dev flag when the routes are declared, so load them per test. */
function loadRoutes(reactRoutes: string[]): Routes {
  process.env.ENV = "development";
  process.env.DEV_FLAGS = JSON.stringify({ reactRoutes });
  let routes: Routes = [];
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    routes = require("./members.routes").membersRoutes;
  });
  return routes;
}

function providedTokens(routes: Routes): unknown[] {
  return (routes[0].providers ?? []).map((p) => (p as { provide: unknown }).provide);
}

describe("membersRoutes", () => {
  const originalEnv = { ENV: process.env.ENV, DEV_FLAGS: process.env.DEV_FLAGS };

  afterEach(() => {
    process.env.ENV = originalEnv.ENV;
    process.env.DEV_FLAGS = originalEnv.DEV_FLAGS;
  });

  it("serves the React members page when organization-members is enabled", () => {
    const routes = loadRoutes(["organization-members"]);

    expect(routes[0].path).toBe("");
    expect((routes[0].component as typeof ReactRouteHostComponent).name).toBe(
      ReactRouteHostComponent.name,
    );
    // Compare by name: isolateModules loads a fresh copy of the React module.
    expect((routes[0].data?.[REACT_PAGE] as typeof MembersPage).name).toBe(MembersPage.name);
    expect(routes[0].data?.titleId).toBe("members");
    expect(routes[0].canActivate).toHaveLength(1);
  });

  it("falls back to the Angular members component when the flag is off", () => {
    const routes = loadRoutes([]);

    expect(routes[0].path).toBe("");
    expect((routes[0].component as typeof MembersComponent).name).toBe(MembersComponent.name);
    expect(routes[0].data).toEqual({ titleId: "members" });
    expect(routes[0].canActivate).toHaveLength(1);
  });

  it.each([[["organization-members"]], [[]]])(
    "provides MemberExportService and UserStatusPipe on the route (reactRoutes=%j)",
    (reactRoutes) => {
      const tokens = providedTokens(loadRoutes(reactRoutes)).map(
        (t) => (t as { name: string }).name,
      );

      expect(tokens).toEqual([MemberExportService.name, UserStatusPipe.name]);
    },
  );

  it.each([[["organization-members"]], [[]]])(
    "keeps the Angular sponsored-families child (reactRoutes=%j)",
    (reactRoutes) => {
      const routes = loadRoutes(reactRoutes);

      expect(routes).toHaveLength(2);
      expect(routes[1].path).toBe("sponsored-families");
      expect((routes[1].component as typeof FreeBitwardenFamiliesComponent).name).toBe(
        FreeBitwardenFamiliesComponent.name,
      );
      expect(routes[1].canActivate).toHaveLength(2);
      expect(routes[1].data).toEqual({ titleId: "sponsoredFamilies" });
    },
  );
});
