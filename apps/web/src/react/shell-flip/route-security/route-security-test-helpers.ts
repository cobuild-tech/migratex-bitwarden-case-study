import * as fs from "fs";

import { MockProxy } from "jest-mock-extended";

import {
  RouteTreeNode,
  routeTreeToSources,
  ServiceLocator,
  ServiceToken,
  WebGuardContext,
  WebRouteSource,
} from "@bitwarden/react-core";

/** A `ServiceLocator` over `[token, instance]` pairs; unknown tokens throw like the container. */
export function locatorOf(
  pairs: readonly (readonly [ServiceToken<any>, unknown])[],
): ServiceLocator {
  const map = new Map<unknown, unknown>(pairs);
  return {
    get: <T>(token: ServiceToken<T>): T => {
      if (!map.has(token)) {
        throw new Error(`No provider for ${token.name}`);
      }
      return map.get(token) as T;
    },
    getOptional: <T>(token: ServiceToken<T>): T | null => (map.get(token) as T | undefined) ?? null,
  };
}

/** The guards only read `request.url`; jsdom has no `Request`. */
export function requestFor(url: string): Request {
  return { url: new URL(url, "https://vault.example").toString() } as Request;
}

/** A guard context for an app path (`/vault?x=1`), as React Router's hash router builds it. */
export function guardContext(
  path = "/",
  options: {
    params?: Record<string, string>;
    data?: Record<string, unknown>;
    routeId?: string;
  } = {},
): WebGuardContext {
  return {
    request: requestFor(path),
    params: options.params ?? {},
    context: undefined,
    routeId: options.routeId ?? "test-route",
    data: options.data ?? {},
  } as unknown as WebGuardContext;
}

export type Mocked<T> = MockProxy<T>;

export type RouteIds = {
  guards: Set<string>;
  matchers: Set<string>;
  resolvers: Set<string>;
  deactivators: Set<string>;
};

/** Every guard, matcher, resolver and deactivator id a route tree JSON file uses. */
export function collectRouteIds(treeFile: string): RouteIds {
  const tree = JSON.parse(fs.readFileSync(treeFile, "utf8")) as RouteTreeNode[];
  const sources = routeTreeToSources(tree, { loadPage: async () => ({ Component: () => null }) });
  const ids: RouteIds = {
    guards: new Set(),
    matchers: new Set(),
    resolvers: new Set(),
    deactivators: new Set(),
  };
  const walk = (routes: readonly WebRouteSource[]): void =>
    routes.forEach((route) => {
      route.guards?.forEach((id) => ids.guards.add(id));
      Object.values(route.resolvers ?? {}).forEach((id) => ids.resolvers.add(id));
      route.deactivators?.forEach((id) => ids.deactivators.add(id));
      route.variants?.forEach((variant) => {
        variant.matchers.forEach((id) => ids.matchers.add(id));
        walk([variant.route]);
      });
      if (route.children) {
        walk(route.children);
      }
    });
  walk(sources);
  return ids;
}
