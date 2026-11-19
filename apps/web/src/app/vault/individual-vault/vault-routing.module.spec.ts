import { Route, Routes } from "@angular/router";

import {
  REACT_COMPONENT_PROVIDERS,
  REACT_PAGE,
  ReactRouteHostComponent,
} from "@bitwarden/angular/react-bridge";

import { SharedFoldersPage, VaultNextPage, VaultPage } from "./react";
import { SharedFoldersComponent } from "./shared-folders/shared-folders.component";
import { VaultNextComponent } from "./vault-next.component";
import { vaultNextReactProviders, vaultReactProviders } from "./vault-routing.module";
import { VaultComponent } from "./vault.component";

/** `reactRoute` reads the dev flag when the routes are declared, so load them per test. */
function loadRoutes(reactRoutes: string[]): Routes {
  process.env.ENV = "development";
  process.env.DEV_FLAGS = JSON.stringify({ reactRoutes });
  let routes: Routes = [];
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    routes = require("./vault-routing.module").vaultRoutes;
  });
  return routes;
}

/** Component name, or the React page's display name when the route is React-hosted. */
function served(route: Route): string | undefined {
  if (route.component?.name === ReactRouteHostComponent.name) {
    return (route.data?.[REACT_PAGE] as { displayName?: string }).displayName;
  }
  return route.component?.name;
}

const PATHS = [
  "",
  "",
  ":vaultId",
  ":vaultId/my-items",
  ":vaultId/shared-folders",
  ":vaultId/shared-folders/:collectionId",
];

describe("vaultRoutes", () => {
  const originalEnv = { ENV: process.env.ENV, DEV_FLAGS: process.env.DEV_FLAGS };

  afterEach(() => {
    process.env.ENV = originalEnv.ENV;
    process.env.DEV_FLAGS = originalEnv.DEV_FLAGS;
  });

  it("serves every Angular component with all ids off", () => {
    const routes = loadRoutes([]);

    expect(routes.map((r) => r.path)).toEqual(PATHS);
    expect(routes.map(served)).toEqual([
      VaultNextComponent.name,
      VaultComponent.name,
      VaultNextComponent.name,
      VaultNextComponent.name,
      SharedFoldersComponent.name,
      VaultNextComponent.name,
    ]);
  });

  it("keeps every guard, the VFO1 split and the route data", () => {
    const routes = loadRoutes([]);
    const [next, legacy, scoped, myItems, sharedFolders, drilled] = routes;

    // featureFlaggedRoute puts the flagged route first, behind a canMatch.
    expect(next.canMatch).toHaveLength(1);
    expect(legacy.canMatch).toBeUndefined();
    expect(legacy.canActivate).toHaveLength(1);
    expect(legacy.data).toEqual({ titleId: "vaults" });
    expect(next.canActivate).toHaveLength(2);
    expect(next.data).toEqual({ titleId: "vaults", vaultFilterScope: true });
    for (const route of [scoped, myItems, drilled]) {
      expect(route.canActivate).toHaveLength(3);
      expect(route.data).toMatchObject({ titleId: "vaults", vaultFilterScope: true });
    }
    expect(myItems.data?.collectionId).toBe("my-items");
    expect(sharedFolders.canActivate).toHaveLength(3);
    expect(sharedFolders.data).toEqual({ titleId: "sharedFolders" });
  });

  it("swaps only the legacy page for the vault id", () => {
    const routes = loadRoutes(["vault"]);
    expect(routes.map(served)).toEqual([
      VaultNextComponent.name,
      VaultPage.displayName,
      VaultNextComponent.name,
      VaultNextComponent.name,
      SharedFoldersComponent.name,
      VaultNextComponent.name,
    ]);
    expect(routes[1].canActivate).toHaveLength(1);
  });

  it("swaps every VaultNextComponent route for the vault-next id, keeping guards and data", () => {
    const routes = loadRoutes(["vault-next"]);
    expect(routes.map(served)).toEqual([
      VaultNextPage.displayName,
      VaultComponent.name,
      VaultNextPage.displayName,
      VaultNextPage.displayName,
      SharedFoldersComponent.name,
      VaultNextPage.displayName,
    ]);
    expect(routes[0].canMatch).toHaveLength(1);
    expect(routes[3].canActivate).toHaveLength(3);
    expect(routes[3].data).toMatchObject({ collectionId: "my-items", vaultFilterScope: true });
  });

  it("swaps the shared folders list for the shared-folders id", () => {
    const routes = loadRoutes(["shared-folders"]);
    expect(served(routes[4])).toBe(SharedFoldersPage.displayName);
    expect(routes[4].canActivate).toHaveLength(3);
    expect(routes[4].data).toMatchObject({ titleId: "sharedFolders" });
  });

  it("binds VaultComponent's providers to the React vault page", () => {
    const routes = loadRoutes(["vault"]);
    expect(VaultPage.displayName).toBe("VaultPage");
    // `isolateModules` loads its own copy of the module, so compare the provided tokens.
    const provided = (routes[1].data?.[REACT_COMPONENT_PROVIDERS] as { provide: unknown }[]).map(
      (p) => (p.provide as { name?: string; toString(): string }).name ?? String(p.provide),
    );
    expect(provided).toEqual(
      (vaultReactProviders as { provide: { name?: string; toString(): string } }[]).map(
        (p) => p.provide.name ?? String(p.provide),
      ),
    );
    expect(provided).toHaveLength(8);
  });

  it("binds VaultNextComponent's providers to every React vault-next route", () => {
    const routes = loadRoutes(["vault-next"]);
    expect(VaultNextPage.displayName).toBe("VaultNextPage");
    const names = (providers: { provide: unknown }[]) =>
      providers.map(
        (p) => (p.provide as { name?: string; toString(): string }).name ?? String(p.provide),
      );
    const expected = names(vaultNextReactProviders as { provide: unknown }[]);
    expect(expected).toHaveLength(7);
    for (const i of [0, 2, 3, 5]) {
      expect(names(routes[i].data?.[REACT_COMPONENT_PROVIDERS] as { provide: unknown }[])).toEqual(
        expected,
      );
    }
  });
});
