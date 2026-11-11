import { Injector } from "@angular/core";
import { Routes } from "@angular/router";

import {
  REACT_COMPONENT_PROVIDERS,
  REACT_PAGE,
  ReactRouteHostComponent,
} from "@bitwarden/angular/react-bridge";

import { OrgVaultPage } from "../../../../react/admin-console/collections";

import { VaultComponent } from "./vault.component";

/** `reactRoute` reads the dev flag when the routes are declared, so load them per test. */
function loadRoutes(reactRoutes: string[]): Routes {
  process.env.ENV = "development";
  process.env.DEV_FLAGS = JSON.stringify({ reactRoutes });
  let routes: Routes = [];
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    routes = require("./organization-vault.routes").organizationVaultRoutes;
  });
  return routes;
}

function tokenName(token: unknown): string {
  return typeof token === "function" ? token.name : String(token);
}

describe("organizationVaultRoutes", () => {
  const originalEnv = { ENV: process.env.ENV, DEV_FLAGS: process.env.DEV_FLAGS };

  afterEach(() => {
    process.env.ENV = originalEnv.ENV;
    process.env.DEV_FLAGS = originalEnv.DEV_FLAGS;
  });

  it("serves the React org vault page when organization-vault is enabled", () => {
    const routes = loadRoutes(["organization-vault"]);

    expect(routes).toHaveLength(1);
    expect(routes[0].path).toBe("");
    expect((routes[0].component as typeof ReactRouteHostComponent).name).toBe(
      ReactRouteHostComponent.name,
    );
    // Compare by name: isolateModules loads a fresh copy of the React module.
    expect((routes[0].data?.[REACT_PAGE] as typeof OrgVaultPage).name).toBe(OrgVaultPage.name);
    expect(routes[0].data?.titleId).toBe("vaults");
    expect(routes[0].canActivate).toHaveLength(1);
  });

  it("gives the React page the Angular component's providers, minus the action services", () => {
    const routes = loadRoutes(["organization-vault"]);
    const providers = routes[0].data?.[REACT_COMPONENT_PROVIDERS] as {
      provide: unknown;
      useClass: unknown;
    }[];

    expect(providers.map((p) => [tokenName(p.provide), tokenName(p.useClass)])).toEqual([
      ["RoutedVaultFilterService", "RoutedVaultFilterService"],
      ["RoutedVaultFilterBridgeService", "RoutedVaultFilterBridgeService"],
      ["CipherFormConfigService", "AdminConsoleCipherFormConfigService"],
      ["VaultCollectionService", "DefaultVaultCollectionService"],
      ["VaultBatchBarService", "VaultBatchBarService"],
      // The abstraction class is named `VaultFilterService` too.
      ["VaultFilterService", "VaultFilterService"],
      ["InjectionToken ASSIGN_COLLECTIONS_DIALOG", "AssignCollectionsWebDialogAdapter"],
      ["InjectionToken BULK_DELETE_DIALOG", "BulkDeleteDialogWebAdapter"],
      [
        "InjectionToken BULK_EDIT_COLLECTION_ACCESS_DIALOG",
        "BulkEditCollectionAccessWebDialogAdapter",
      ],
    ]);
    // Accepted by Injector.create (no deps: Angular factories are used).
    expect(() => Injector.create({ providers: providers as never })).not.toThrow();
  });

  it("falls back to the Angular vault component when the flag is off", () => {
    const routes = loadRoutes([]);

    expect(routes).toHaveLength(1);
    expect(routes[0].path).toBe("");
    expect((routes[0].component as typeof VaultComponent).name).toBe(VaultComponent.name);
    expect(routes[0].data).toEqual({ titleId: "vaults" });
    expect(routes[0].canActivate).toHaveLength(1);
  });
});
