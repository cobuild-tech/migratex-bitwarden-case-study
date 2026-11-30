import * as fs from "fs";
import * as path from "path";

import { matchRoutes } from "react-router-dom";

import {
  createWebRouteTable,
  MATCH_GROUP_PAGE_ID,
  RoutePageModule,
  RouteTreeNode,
  WebRouteHandle,
  WebRouteSource,
} from "@bitwarden/react-core";

import {
  PLACEHOLDER_ORG_ID,
  PLACEHOLDER_PROVIDER_ID,
  ROUTES as ANGULAR_BASELINE_ROUTES,
} from "../../../web/smoke/support/route-manifest";

import { WEB_LAYOUT_LOADERS } from "./web-layouts";
import { WEB_PAGE_LOADERS } from "./web-page-registry";
import { createWebRouteSources, PageLoaders } from "./web-route-sources";

const root = path.resolve(__dirname, "../../../..");

// Loaded at run time (not imported) so this OSS project never type-checks bitwarden_license code.
function readTree(file: string, name: string): readonly RouteTreeNode[] {
  return jest.requireActual<Record<string, readonly RouteTreeNode[]>>(path.join(root, file))[name];
}

const ossTree = readTree("apps/web/src/react/routes/web-routes.oss.ts", "WEB_ROUTES_OSS");
const bitTree = readTree(
  "bitwarden_license/bit-web/src/app/react-shell/web-routes.bit.ts",
  "WEB_ROUTES_BIT",
);
// The licensed registry is read as text so this OSS project never imports bitwarden_license code.
const bitRegistry = fs.readFileSync(
  path.join(root, "bitwarden_license/bit-web/src/app/react-shell/bit-page-registry.ts"),
  "utf8",
);
const bitLayouts = fs.readFileSync(
  path.join(root, "bitwarden_license/bit-web/src/app/react-shell/bit-layouts.tsx"),
  "utf8",
);

const noop = async (): Promise<RoutePageModule> => ({ Component: () => null });
const loaders: PageLoaders = new Proxy(
  { ...WEB_PAGE_LOADERS, ...WEB_LAYOUT_LOADERS },
  { get: (target, name: string) => target[name] ?? noop },
);

function walk(sources: readonly WebRouteSource[], visit: (source: WebRouteSource) => void) {
  for (const source of sources) {
    visit(source);
    source.variants?.forEach((variant) => walk([variant.route], visit));
    walk(source.children ?? [], visit);
  }
}

describe("web route table", () => {
  const ossSources = createWebRouteSources(ossTree, loaders);
  const bitSources = createWebRouteSources(bitTree, loaders);
  const oss = createWebRouteTable(ossSources);
  const bit = createWebRouteTable(bitSources);

  function leaf(url: string, routes = bit) {
    const matches = matchRoutes(routes, url);
    expect(matches).not.toBeNull();
    return matches!.at(-1)!.route;
  }

  it("matches every characterized Angular URL before the wildcard", () => {
    const unmatched: string[] = [];
    for (const baseline of ANGULAR_BASELINE_ROUTES) {
      if (baseline.hash === "#/does-not-exist") {
        continue;
      }
      const url = baseline.hash
        .slice(1)
        .replace(PLACEHOLDER_ORG_ID, "an-org")
        .replace(PLACEHOLDER_PROVIDER_ID, "a-provider");
      const route = leaf(url === "" ? "/" : url);
      if (route.path === "*") {
        unmatched.push(url);
      }
    }
    expect(unmatched).toEqual([]);
  });

  it("sends unknown URLs to the root, where the redirect guard decides", () => {
    const wildcard = leaf("/definitely/not/a/route");
    expect(wildcard.path).toBe("*");
    expect(wildcard.loader).toEqual(expect.any(Function));
    expect(leaf("/").path).toBe("");
    expect((leaf("/").handle as WebRouteHandle).guardChain).toContain("redirectGuard");
  });

  it("keeps commercial routes out of the OSS table", () => {
    expect(leaf("/sm/an-org/projects", oss).path).toBe("*");
    expect(leaf("/sm/an-org/projects").path).not.toBe("*");
  });

  it("nests pages under their Angular layouts", () => {
    const matches = matchRoutes(bit, "/login")!;
    const layoutIds = matches
      .map((match) => (match.route.handle as WebRouteHandle).pageId)
      .filter((id) => id?.startsWith("layout:"));
    expect(layoutIds).toEqual(["layout:AnonLayoutWrapperComponent"]);

    const org = matchRoutes(bit, "/organizations/an-org/members")!;
    expect(
      org
        .map((match) => (match.route.handle as WebRouteHandle).pageId)
        .filter((id) => id?.startsWith("layout:")),
    ).toEqual(["layout:OrganizationLayoutComponent"]);
  });

  it("records guards and resolvers from the Angular routes, in parent-before-child order", () => {
    const policies = leaf("/organizations/an-org/settings/policies").handle as WebRouteHandle;
    expect(policies.guardChain).toEqual(
      expect.arrayContaining([
        "deepLinkGuard",
        "authGuard",
        "organizationPermissionsGuard:o.canManagePolicies",
      ]),
    );
    expect(policies.guardChain.indexOf("authGuard")).toBeLessThan(
      policies.guardChain.indexOf("organizationPermissionsGuard:o.canManagePolicies"),
    );
    expect(policies.deactivators).toEqual(["PoliciesDeactivateGuard"]);
  });

  it("exposes named outlets as slots on the route that declares them", () => {
    const login = matchRoutes(oss, "/login")!.find(
      (match) => (match.route.handle as WebRouteHandle).slots != null,
    );
    expect(login).toBeDefined();
    const signup = matchRoutes(oss, "/signup")!.find(
      (match) => (match.route.handle as WebRouteHandle).outlets?.["secondary"] != null,
    );
    expect(signup).toBeDefined();
  });

  it("turns Angular canMatch siblings into match groups", () => {
    let groups = 0;
    walk(ossSources, (source) => {
      if (source.pageId === MATCH_GROUP_PAGE_ID) {
        groups++;
      }
    });
    expect(groups).toBe(11 - countVariantsOnlyInGroups(ossSources));
    expect(groups).toBeGreaterThan(0);
  });

  it("registers a page or layout for every route and no anonymous guard ids", () => {
    const known = new Set([...Object.keys(WEB_PAGE_LOADERS), ...Object.keys(WEB_LAYOUT_LOADERS)]);
    const bitKnown = new Set([
      ...known,
      ...[...bitRegistry.matchAll(/^ {2}(\w+): \(\) =>/gm)].map((match) => match[1]),
      ...[...bitLayouts.matchAll(/layoutPageId\("(\w+)"\)/g)].map((match) => `layout:${match[1]}`),
    ]);
    for (const [sources, registered] of [
      [ossSources, known],
      [bitSources, bitKnown],
    ] as const) {
      walk(sources, (source) => {
        const ids = [...(source.guards ?? []), ...(source.deactivators ?? [])];
        expect(ids.filter((id) => id.startsWith("anonymous-"))).toEqual([]);
        const pageId = source.pageId;
        if (pageId == null || pageId === MATCH_GROUP_PAGE_ID) {
          return;
        }
        const wrapped = /^organizationReport\((\w+),/.exec(pageId);
        expect(registered.has(wrapped?.[1] ?? pageId)).toBe(true);
      });
    }
  });
});

function countVariantsOnlyInGroups(sources: readonly WebRouteSource[]): number {
  let extra = 0;
  walk(sources, (source) => {
    if (source.variants != null) {
      extra += source.variants.length - 1;
    }
  });
  return extra;
}
