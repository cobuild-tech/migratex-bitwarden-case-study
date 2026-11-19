import { ComponentType } from "react";

import * as svg from "@bitwarden/assets/svg";
import {
  ContainerProviderInput,
  MATCH_GROUP_PAGE_ID,
  MatchGroupRoute,
  RouteScope,
  RoutePageModule,
  RouteTreeNode,
  routeTreeToSources,
  WebRouteSource,
} from "@bitwarden/react-core";
import { organizationReport } from "@bitwarden/web-vault/react/reports/organization-report-scope";

/** Angular components with no React port, mounted as islands (page id `island:<name>`). */
export const WEB_ISLANDS: ReadonlySet<string> = new Set(["DeviceManagementComponent"]);

export type PageLoaders = Readonly<Record<string, () => Promise<RoutePageModule>>>;

/** Page id to the services scoped to that page's mount (Angular `reactProviders`). */
export type PageScopes = Readonly<Record<string, readonly ContainerProviderInput[]>>;

function scoped(
  pageId: string,
  module: RoutePageModule,
  scopes: PageScopes | undefined,
): RoutePageModule {
  const providers = scopes?.[pageId];
  if (providers == null) {
    return module;
  }
  const { Component } = module;
  const Scoped: ComponentType = () => (
    <RouteScope providers={providers}>
      <Component />
    </RouteScope>
  );
  Scoped.displayName = `Scoped(${pageId})`;
  return { Component: Scoped };
}

const ORGANIZATION_REPORT = /^organizationReport\((\w+),(.+)\)$/;

/**
 * Resolves a route page id to its lazy module: a page or layout from the registries, the match
 * group host, or an `organizationReport(Page, tag)` wrapper built from its registered base page.
 */
export function createPageLoader(loaders: PageLoaders, scopes?: PageScopes) {
  const scopedModules = new Map<string, Promise<RoutePageModule>>();
  return (pageId: string): Promise<RoutePageModule> => {
    // One module per page id, so a page's scoped component keeps a stable identity.
    let module = scopedModules.get(pageId);
    if (module == null) {
      module = load(pageId).then((loaded) => scoped(pageId, loaded, scopes));
      scopedModules.set(pageId, module);
    }
    return module;
  };

  async function load(pageId: string): Promise<RoutePageModule> {
    if (pageId === MATCH_GROUP_PAGE_ID) {
      return { Component: MatchGroupRoute };
    }
    const wrapped = ORGANIZATION_REPORT.exec(pageId);
    if (wrapped != null) {
      const base = loaders[wrapped[1]];
      if (base == null) {
        throw new Error(`No React page registered for "${wrapped[1]}"`);
      }
      const { Component } = await base();
      return {
        Component: organizationReport(
          Component as Parameters<typeof organizationReport>[0],
          wrapped[2],
        ) as ComponentType,
      };
    }
    const loader = loaders[pageId];
    if (loader == null) {
      throw new Error(`No React page registered for "${pageId}"`);
    }
    return loader();
  }
}

const ICONS = svg as Record<string, unknown>;

/**
 * The dump stores icons as `{ $icon: name }` and Angular provider classes as `{ $ref: name }`.
 * Icons come back as the real SVG objects layouts expect. Provider refs belong to the page's own
 * scope (see route-scope), not to its data, so they are dropped.
 */
export function reviveRouteData(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(reviveRouteData);
  }
  if (value != null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record["$icon"] === "string") {
      const icon = ICONS[record["$icon"]];
      if (icon == null) {
        throw new Error(`Unknown route icon "${record["$icon"]}"`);
      }
      return icon;
    }
    return Object.fromEntries(
      Object.entries(record)
        .filter(([key, entry]) => key !== "reactComponentProviders" && !isRef(entry))
        .map(([key, entry]) => [key, reviveRouteData(entry)]),
    );
  }
  return value;
}

function isRef(value: unknown): boolean {
  return value != null && typeof value === "object" && "$ref" in (value as object);
}

function revive(node: RouteTreeNode): RouteTreeNode {
  return {
    ...node,
    ...(node.data == null ? {} : { data: reviveRouteData(node.data) as RouteTreeNode["data"] }),
    ...(node.children == null ? {} : { children: node.children.map(revive) }),
  };
}

/** The framework-neutral route inventory for one flavor's route-tree dump. */
export function createWebRouteSources(
  tree: readonly RouteTreeNode[],
  loaders: PageLoaders,
  scopes?: PageScopes,
): WebRouteSource[] {
  return routeTreeToSources(tree.map(revive), {
    loadPage: createPageLoader(loaders, scopes),
    islands: WEB_ISLANDS,
  });
}
