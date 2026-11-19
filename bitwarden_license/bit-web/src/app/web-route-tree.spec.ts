// Must stay first: it registers the guard-tagging mocks before any routing module loads.
import "@bitwarden/web-vault/app/web-route-tree-guards";
import * as fs from "fs";
import * as path from "path";

import { TestBed } from "@angular/core/testing";
import { Route, Router } from "@angular/router";

import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { OssRoutingModule } from "@bitwarden/web-vault/app/oss-routing.module";
import { dumpRouteTree } from "@bitwarden/web-vault/app/web-route-tree-dump";
import { WildcardRoutingModule } from "@bitwarden/web-vault/app/wildcard-routing.module";

import { OrganizationsModule } from "./admin-console/organizations/organizations.module";
import { AppRoutingModule } from "./app-routing.module";

// Serve every React page: the tree must describe the React build, not the Angular fallbacks.
jest.mock("@bitwarden/common/platform/misc/flags", () => {
  class AllIds extends Array<string> {
    override includes(): boolean {
      return true;
    }
  }
  const actual = jest.requireActual("@bitwarden/common/platform/misc/flags");
  return {
    ...actual,
    devFlagEnabled: (flag: string) => flag === "reactRoutes" || actual.devFlagEnabled(flag),
    devFlagValue: (flag: string) =>
      flag === "reactRoutes" ? new AllIds() : actual.devFlagValue(flag),
  };
});

// `reactRoute()` drops its `reactId`; keep it so the tree can name the page registry key.
jest.mock("@bitwarden/angular/react-bridge/react-route", () => {
  const actual = jest.requireActual("@bitwarden/angular/react-bridge/react-route");
  return {
    ...actual,
    reactRoute: (options: { reactId: string }) =>
      actual.reactRoute(options).map((route: Route) => ({
        ...route,
        data: { ...route.data, __reactId: options.reactId },
      })),
  };
});

// `organizationReport(Page, tag)` returns a new component; keep what it wraps so the registry can
// rebuild it.
jest.mock("@bitwarden/web-vault/react/reports/organization-report-scope", () => {
  const actual = jest.requireActual("@bitwarden/web-vault/react/reports/organization-report-scope");
  return {
    ...actual,
    organizationReport: (Page: { name: string }, logTag: string) =>
      Object.assign(actual.organizationReport(Page, logTag), { wraps: Page.name, logTag }),
  };
});

// Tag the commercial guard factory like the OSS ones (see web-route-tree-guards.ts).
jest.mock("./admin-console/providers/guards/provider-permissions.guard", () =>
  jest
    .requireActual("@bitwarden/web-vault/app/web-route-tree-guards")
    .tagGuardFactories(
      jest.requireActual("./admin-console/providers/guards/provider-permissions.guard"),
      ["providerPermissionsGuard"],
    ),
);

// Charts register a date adapter for side effects only; routing never draws one.
jest.mock("chartjs-adapter-date-fns", () => ({}));

const OUTPUT = path.join(__dirname, "web-route-tree.bit.json");

describe("bit web route tree", () => {
  // webpack's DefinePlugin supplies these in a real build; lazy modules read them at import time.
  beforeAll(() => {
    process.env.ENV ??= "development";
    process.env.NODE_ENV ??= "test";
  });

  /** Same module order as bit's `AppModule`; see `apps/web/src/app/web-route-tree.spec.ts`. */
  it("matches the committed commercial tree", async () => {
    TestBed.configureTestingModule({
      imports: [AppRoutingModule, OssRoutingModule, OrganizationsModule, WildcardRoutingModule],
      providers: [{ provide: ConfigService, useValue: { getFeatureFlag$: jest.fn() } }],
    });
    const json = JSON.stringify(await dumpRouteTree(TestBed.inject(Router).config), null, 2) + "\n";

    if (process.env.UPDATE_WEB_ROUTE_TREE === "1") {
      fs.writeFileSync(OUTPUT, json);
    }
    expect(JSON.parse(fs.readFileSync(OUTPUT, "utf8"))).toEqual(JSON.parse(json));
  });
});
