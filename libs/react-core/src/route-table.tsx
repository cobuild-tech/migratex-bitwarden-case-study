import { ComponentType, createElement, lazy, LazyExoticComponent, Suspense, useMemo } from "react";
import {
  createHashRouter,
  DataStrategyFunction,
  DataStrategyResult,
  LazyRouteFunction,
  LoaderFunctionArgs,
  NonIndexRouteObject,
  replace,
  RouteObject,
  useMatches,
} from "react-router-dom";

import { createGuardedRouteLoader, useCanDeactivate, withHandledRejection } from "./route-loaders";
import { useServiceLocator } from "./services";
import type { WebRouteRuntime } from "./route-loaders";

/** The only Angular named outlet used by the web vault. */
export const ENVIRONMENT_SELECTOR_OUTLET = "environment-selector";

export type RouteData = Readonly<Record<string, unknown>>;

export type RoutePageModule = {
  Component: ComponentType;
};

/**
 * Framework-neutral form of an Angular web-vault route. The u31 route inventory is expressed in
 * this shape so the React build never needs to import `@angular/router`.
 */
export type WebRouteSource = {
  id: string;
  /** Stable page registry key. Redirect and pathless layout routes omit it. */
  pageId?: string;
  path?: string;
  index?: boolean;
  pathMatch?: "prefix" | "full";
  redirectTo?: string;
  outlet?: string;
  data?: RouteData;
  guards?: readonly string[];
  resolvers?: Readonly<Record<string, string>>;
  /** Names of React useCanDeactivate adapters used by this page. */
  deactivators?: readonly string[];
  lazy?: () => Promise<RoutePageModule>;
  children?: readonly WebRouteSource[];
  /**
   * Same-path alternatives, tried in order: the first whose `matchers` all pass is served (Angular
   * `canMatch`). An empty `matchers` list always matches.
   */
  variants?: readonly { matchers: readonly string[]; route: WebRouteSource }[];
};

export type EnvironmentSelectorSlot = {
  id: string;
  path?: string;
  data: RouteData;
  lazy?: () => Promise<RoutePageModule>;
};

/** Route metadata consumed by layouts, navigation adapters and package-c loaders. */
/** One alternative of a match group, as route handles and the match-group page see it. */
export type WebRouteVariant = {
  id: string;
  pageId?: string;
  matchers: readonly string[];
  guardChain: readonly string[];
  resolvers: Readonly<Record<string, string>>;
  data: RouteData;
  lazy?: () => Promise<RoutePageModule>;
};

export type WebRouteHandle = {
  id: string;
  pageId?: string;
  /** Position in the Angular sibling array. Kept for parity tests and ambiguous-route diagnostics. */
  angularOrder: number;
  pathMatch: "prefix" | "full";
  data: RouteData;
  guardChain: readonly string[];
  resolvers: Readonly<Record<string, string>>;
  deactivators: readonly string[];
  /** Angular `redirectTo`, applied by `webRouteDataStrategy` before any guard runs. */
  redirectTo?: string;
  /** A prefix redirect keeps the segments past its path; a `**` wildcard consumes them. */
  redirectKeepsRest?: boolean;
  slots?: {
    environmentSelector: readonly EnvironmentSelectorSlot[];
  };
  /** Every named outlet other than the environment selector (for example `secondary`). */
  outlets?: Readonly<Record<string, readonly EnvironmentSelectorSlot[]>>;
  variants?: readonly WebRouteVariant[];
};

/** Key under which a match group's loader reports the variant it picked. */
export const MATCH_VARIANT_KEY = "__matchVariant";

export type WebRouteObject = RouteObject & { handle: WebRouteHandle };

const EMPTY_DATA: RouteData = Object.freeze({});
const EMPTY_GUARDS: readonly string[] = Object.freeze([]);
const EMPTY_RESOLVERS: Readonly<Record<string, string>> = Object.freeze({});
const EMPTY_DEACTIVATORS: readonly string[] = Object.freeze([]);

function primaryPath(route: WebRouteSource): { path?: string; index?: boolean } {
  if (route.index) {
    return { index: true };
  }

  if (route.path === "**") {
    return { path: "*" };
  }

  // An Angular prefix redirect consumes descendants as well. React Router paths are exact unless
  // they end in a splat, so preserve that distinction explicitly.
  if (
    route.redirectTo != null &&
    route.pathMatch !== "full" &&
    route.path != null &&
    route.path !== "" &&
    !route.path.endsWith("*")
  ) {
    return { path: `${route.path}/*` };
  }

  return route.path == null ? {} : { path: route.path };
}

/**
 * Resolves an Angular `redirectTo` the way Angular does: an absolute target replaces the URL; a
 * relative one replaces this route's segments under the parent's URL. A prefix redirect keeps the
 * segments it consumed past its own path.
 */
export function resolveRedirectTarget(
  target: string,
  params: Record<string, string | undefined>,
  parentPathname = "/",
  keepRest = false,
): string {
  const interpolated = target.replace(/:([A-Za-z0-9_]+)/g, (segment, name: string) => {
    const value = params[name];
    return value == null ? segment : encodeURIComponent(value);
  });
  const rest = keepRest ? (params["*"] ?? "") : "";
  const base = interpolated.startsWith("/")
    ? interpolated
    : `${parentPathname.replace(/\/+$/, "")}/${interpolated}`;
  const joined = rest === "" ? base : `${base.replace(/\/+$/, "")}/${rest}`;
  const normalized = joined.replace(/\/{2,}/g, "/").replace(/(.)\/+$/, "$1");
  return normalized === "" ? "/" : normalized;
}

function redirectLoader(target: string) {
  return ({ params }: { params: Record<string, string | undefined> }) =>
    replace(resolveRedirectTarget(target, params));
}

/**
 * Angular applies every redirect before it runs any guard, then guards see the final URL. React
 * Router would run the parents' guard loaders alongside the redirect, so the guards (and the deep
 * link they save) would see the pre-redirect URL. When a matched route is a redirect, only that
 * redirect runs, resolved against its parent's URL.
 */
export const webRouteDataStrategy: DataStrategyFunction = async ({ matches }) => {
  const index = matches.findIndex(
    (match) => (match.route.handle as WebRouteHandle | undefined)?.redirectTo != null,
  );
  if (index >= 0) {
    const match = matches[index];
    const target = (match.route.handle as WebRouteHandle).redirectTo!;
    const parentPathname = index === 0 ? "/" : matches[index - 1].pathnameBase;
    const result: DataStrategyResult = {
      type: "data",
      // Angular's `redirectTo` rewrites the URL without a history entry of its own.
      result: replace(
        resolveRedirectTarget(
          target,
          match.params,
          parentPathname,
          (match.route.handle as WebRouteHandle).redirectKeepsRest,
        ),
      ),
    };
    return { [match.route.id]: result };
  }
  const loading = matches.filter((match) => match.shouldLoad);
  const results = await Promise.all(loading.map((match) => match.resolve()));
  return Object.fromEntries(loading.map((match, i) => [match.route.id, results[i]]));
};

function environmentSlots(children: readonly WebRouteSource[]): EnvironmentSelectorSlot[] {
  return children
    .filter((child) => child.outlet === ENVIRONMENT_SELECTOR_OUTLET)
    .map((child) => ({
      id: child.id,
      path: child.path,
      data: child.data ?? EMPTY_DATA,
      lazy: child.lazy,
    }));
}

function otherOutlets(
  children: readonly WebRouteSource[],
): Record<string, EnvironmentSelectorSlot[]> {
  const outlets: Record<string, EnvironmentSelectorSlot[]> = {};
  for (const child of children) {
    if (child.outlet == null || child.outlet === ENVIRONMENT_SELECTOR_OUTLET) {
      continue;
    }
    (outlets[child.outlet] ??= []).push({
      id: child.id,
      path: child.path,
      data: child.data ?? EMPTY_DATA,
      lazy: child.lazy,
    });
  }
  return outlets;
}

const lazyVariantComponents = new WeakMap<WebRouteVariant, LazyExoticComponent<ComponentType>>();

function variantComponent(variant: WebRouteVariant): LazyExoticComponent<ComponentType> {
  let component = lazyVariantComponents.get(variant);
  if (component == null) {
    const empty: ComponentType = () => null;
    component = lazy(async () => ({
      default: variant.lazy == null ? empty : (await variant.lazy()).Component,
    }));
    lazyVariantComponents.set(variant, component);
  }
  return component;
}

/** Renders the variant the match group's loader picked. */
export function MatchGroupRoute() {
  const matches = useMatches();
  const match = [...matches]
    .reverse()
    .find((candidate) => (candidate.handle as WebRouteHandle | undefined)?.variants != null);
  const variants = (match?.handle as WebRouteHandle | undefined)?.variants ?? [];
  const picked = (match?.data as { [MATCH_VARIANT_KEY]?: number } | undefined)?.[MATCH_VARIANT_KEY];
  const variant = picked == null ? undefined : variants[picked];
  if (variant == null) {
    return null;
  }
  return createElement(Suspense, { fallback: null }, createElement(variantComponent(variant)));
}

function convertMatchGroup(
  route: WebRouteSource,
  angularOrder: number,
  parentGuards: readonly string[],
  runtime?: WebRouteRuntime,
): WebRouteObject {
  const variants: WebRouteVariant[] = (route.variants ?? []).map(
    ({ matchers, route: variant }) => ({
      id: variant.id,
      ...(variant.pageId == null ? {} : { pageId: variant.pageId }),
      matchers,
      guardChain: Object.freeze([...parentGuards, ...(variant.guards ?? EMPTY_GUARDS)]),
      resolvers: variant.resolvers ?? EMPTY_RESOLVERS,
      data: variant.data ?? EMPTY_DATA,
      ...(variant.lazy == null ? {} : { lazy: variant.lazy }),
    }),
  );

  const handle: WebRouteHandle = Object.freeze({
    id: route.id,
    pageId: route.pageId,
    angularOrder,
    pathMatch: route.pathMatch ?? "prefix",
    data: variants[0]?.data ?? EMPTY_DATA,
    guardChain: parentGuards,
    resolvers: EMPTY_RESOLVERS,
    deactivators: EMPTY_DEACTIVATORS,
    variants: Object.freeze(variants),
  });

  const loader = withHandledRejection(async (args: LoaderFunctionArgs) => {
    for (const [index, variant] of variants.entries()) {
      let matched = true;
      for (const matcherName of variant.matchers) {
        const matcher = runtime?.matchers?.[matcherName];
        if (matcher == null) {
          throw new Error(`No React Router matcher registered for "${matcherName}"`);
        }
        if (!(await matcher({ ...args, routeId: route.id, data: variant.data }))) {
          matched = false;
          break;
        }
      }
      if (!matched) {
        continue;
      }
      const result =
        runtime == null
          ? undefined
          : await createGuardedRouteLoader(
              variant.id,
              variant.data,
              variant.guardChain,
              variant.resolvers,
              runtime,
            )(args);
      if (typeof Response !== "undefined" && result instanceof Response) {
        return result;
      }
      return { [MATCH_VARIANT_KEY]: index, value: result };
    }
    throw new Response("Not Found", { status: 404 });
  });

  return {
    id: route.id,
    ...primaryPath(route),
    handle,
    loader,
    Component: MatchGroupRoute,
  } as WebRouteObject;
}

const deactivatingComponents = new WeakMap<ComponentType, Map<string, ComponentType>>();

/**
 * Holds navigation away from a routed page while any of its `canDeactivate` checks says no, as the
 * Angular router did. The checks read handlers the page registers itself.
 */
function withDeactivators(
  Page: ComponentType,
  ids: readonly string[],
  runtime: WebRouteRuntime,
): ComponentType {
  const key = ids.join("|");
  const cached = deactivatingComponents.get(Page)?.get(key);
  if (cached != null) {
    return cached;
  }
  const Deactivating: ComponentType = () => {
    const locator = useServiceLocator();
    const check = useMemo(() => {
      const checks = ids.map((id) => {
        const factory = runtime.deactivators?.[id];
        if (factory == null) {
          throw new Error(`No React Router deactivator registered for "${id}"`);
        }
        return factory(locator);
      });
      return async () => {
        for (const run of checks) {
          if (!(await run())) {
            return false;
          }
        }
        return true;
      };
    }, [locator]);
    useCanDeactivate(check);
    return createElement(Page);
  };
  Deactivating.displayName = `Deactivating(${Page.displayName ?? Page.name})`;
  const perPage = deactivatingComponents.get(Page) ?? new Map<string, ComponentType>();
  perPage.set(key, Deactivating);
  deactivatingComponents.set(Page, perPage);
  return Deactivating;
}

function lazyWithDeactivators(
  route: WebRouteSource,
  runtime: WebRouteRuntime | undefined,
): WebRouteSource["lazy"] {
  const ids = route.deactivators ?? EMPTY_DEACTIVATORS;
  const load = route.lazy;
  if (load == null || runtime == null || ids.length === 0) {
    return load;
  }
  return async () => {
    const module = await load();
    return { Component: withDeactivators(module.Component, ids, runtime) };
  };
}

function convertRoute(
  route: WebRouteSource,
  angularOrder: number,
  parentGuards: readonly string[],
  runtime?: WebRouteRuntime,
): WebRouteObject {
  if (route.variants != null) {
    return convertMatchGroup(route, angularOrder, parentGuards, runtime);
  }
  const guardChain = Object.freeze([...parentGuards, ...(route.guards ?? EMPTY_GUARDS)]);
  const sourceChildren = route.children ?? [];
  const slots = environmentSlots(sourceChildren);
  const outlets = otherOutlets(sourceChildren);
  const children = sourceChildren.filter((child) => child.outlet == null);

  const handle: WebRouteHandle = Object.freeze({
    id: route.id,
    ...(route.pageId == null ? {} : { pageId: route.pageId }),
    angularOrder,
    pathMatch: route.pathMatch ?? "prefix",
    data: route.data ?? EMPTY_DATA,
    guardChain,
    resolvers: route.resolvers ?? EMPTY_RESOLVERS,
    deactivators: route.deactivators ?? EMPTY_DEACTIVATORS,
    ...(route.redirectTo == null
      ? {}
      : {
          redirectTo: route.redirectTo,
          redirectKeepsRest: primaryPath(route).path?.endsWith("/*") === true,
        }),
    ...(slots.length > 0 ? { slots: { environmentSelector: Object.freeze(slots) } } : {}),
    ...(Object.keys(outlets).length > 0 ? { outlets: Object.freeze(outlets) } : {}),
  });

  const redirectHandler = route.redirectTo == null ? undefined : redirectLoader(route.redirectTo);
  // A redirect runs no guards: Angular applies it before guards (see `webRouteDataStrategy`).
  const guardedLoader =
    runtime == null ||
    redirectHandler != null ||
    (guardChain.length === 0 && Object.keys(route.resolvers ?? EMPTY_RESOLVERS).length === 0)
      ? redirectHandler
      : createGuardedRouteLoader(
          route.id,
          handle.data,
          guardChain,
          handle.resolvers,
          runtime,
          redirectHandler,
        );

  return {
    id: route.id,
    ...primaryPath(route),
    handle,
    ...(guardedLoader == null ? {} : { loader: guardedLoader }),
    ...(route.lazy == null
      ? {}
      : {
          lazy: lazyWithDeactivators(route, runtime) as LazyRouteFunction<NonIndexRouteObject>,
        }),
    ...(children.length === 0
      ? {}
      : {
          children: children.map((child, index) => convertRoute(child, index, guardChain, runtime)),
        }),
  } as WebRouteObject;
}

/**
 * Converts the canonical web route inventory to React Router objects. Parent guards are recorded
 * before child guards, matching Angular's route-level evaluation priority. Package c replaces the
 * recorded names with loaders without changing this table.
 */
export function createWebRouteTable(
  routes: readonly WebRouteSource[],
  runtime?: WebRouteRuntime,
): WebRouteObject[] {
  return routes
    .filter((route) => route.outlet == null)
    .map((route, index) => convertRoute(route, index, EMPTY_GUARDS, runtime));
}

/** Creates the hash router only at bootstrap, keeping route-table tests DOM independent. */
export function createWebHashRouter(routes: readonly WebRouteSource[], runtime?: WebRouteRuntime) {
  return createHashRouter(createWebRouteTable(routes, runtime), {
    dataStrategy: webRouteDataStrategy,
  });
}
