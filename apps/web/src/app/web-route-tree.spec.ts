// Must stay first: it registers the guard-tagging mocks before any routing module loads.
import "./web-route-tree-guards";
import * as fs from "fs";
import * as path from "path";

import { TestBed } from "@angular/core/testing";
import { Route, Router } from "@angular/router";

import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";

import { OssRoutingModule } from "./oss-routing.module";
import { dumpRouteTree } from "./web-route-tree-dump";
import { WildcardRoutingModule } from "./wildcard-routing.module";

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
jest.mock("../react/reports/organization-report-scope", () => {
  const actual = jest.requireActual("../react/reports/organization-report-scope");
  return {
    ...actual,
    organizationReport: (Page: { name: string }, logTag: string) =>
      Object.assign(actual.organizationReport(Page, logTag), { wraps: Page.name, logTag }),
  };
});

const OUTPUT = path.join(__dirname, "web-route-tree.oss.json");

describe("web route tree", () => {
  // webpack's DefinePlugin supplies these in a real build; lazy modules read them at import time.
  beforeAll(() => {
    process.env.ENV ??= "development";
    process.env.NODE_ENV ??= "test";
  });

  /**
   * Dumps the OSS Angular route tree, as the router sees it, to `web-route-tree.oss.json`. React
   * Router's table is built from that file, so the Angular modules stay the source of truth until
   * u32 deletes them. Without `UPDATE_WEB_ROUTE_TREE=1` the spec fails when the file is stale.
   */
  it("matches the committed OSS tree", async () => {
    TestBed.configureTestingModule({
      imports: [OssRoutingModule, WildcardRoutingModule], // same order as AppModule
      providers: [{ provide: ConfigService, useValue: { getFeatureFlag$: jest.fn() } }],
    });
    const json = JSON.stringify(await dumpRouteTree(TestBed.inject(Router).config), null, 2) + "\n";

    if (process.env.UPDATE_WEB_ROUTE_TREE === "1") {
      fs.writeFileSync(OUTPUT, json);
    }
    // Compare parsed content: Prettier reflows the committed file.
    expect(JSON.parse(fs.readFileSync(OUTPUT, "utf8"))).toEqual(JSON.parse(json));
  });
});
