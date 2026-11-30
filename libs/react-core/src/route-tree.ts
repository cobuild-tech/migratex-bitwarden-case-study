import type { RouteData, RoutePageModule, WebRouteSource } from "./route-table";

/** One guard, `canMatch`, `canDeactivate` or resolver as the route-tree dump recorded it. */
export type GuardDescription = { family: string; args?: unknown[]; source?: string };

/**
 * One node of the web route inventory (`web-routes.oss.ts` in apps/web, `web-routes.bit.ts` in
 * bit-web). The inventory is the single source of truth for web routes; it began as a dump of the
 * former Angular router config, so layout and page ids keep their Angular-era names.
 */
export type RouteTreeNode = {
  path?: string;
  pathMatch?: "prefix" | "full";
  redirectTo?: string;
  outlet?: string;
  /** An Angular component: a layout, or a page that has no React port (shadowed or fallback). */
  layout?: string;
  reactId?: string;
  page?: string;
  /** `organizationReport(Page, logTag)`: the page the factory wraps. */
  wraps?: { page: string; logTag: string };
  data?: RouteData;
  canActivate?: GuardDescription[];
  canMatch?: GuardDescription[];
  canDeactivate?: GuardDescription[];
  resolve?: Record<string, GuardDescription>;
  providers?: number;
  lazy?: boolean;
  children?: RouteTreeNode[];
};

/** Angular layout components that become React layout route elements. */
export const WEB_LAYOUTS: ReadonlySet<string> = new Set([
  "FrontendLayoutComponent",
  "AnonLayoutWrapperComponent",
  "UserLayoutComponent",
  "OrganizationLayoutComponent",
  "ProvidersLayoutComponent",
  "ReportsLayoutComponent",
  "LayoutComponent",
  "NavigationComponent",
]);

export const MATCH_GROUP_PAGE_ID = "match-group";

export function layoutPageId(layout: string): string {
  return `layout:${layout}`;
}

export function wrappedPageId(wraps: { page: string; logTag: string }): string {
  return `organizationReport(${wraps.page},${wraps.logTag})`;
}

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

const ARROW = /^\(?\s*(\w+)\s*(?::[^)=]+)?\)?\s*=>\s*([\s\S]+)$/;
const NAMED_FUNCTION = /^function\s+(\w+)\s*\(/;

/** Turns one recorded guard argument into a stable id segment. */
export function guardArgumentId(value: unknown): string {
  if (typeof value === "string") {
    const named = NAMED_FUNCTION.exec(value);
    if (named != null) {
      return named[1];
    }
    const arrow = ARROW.exec(value);
    if (arrow != null && value.includes("=>")) {
      const body = arrow[2].replace(new RegExp(`\\b${arrow[1]}\\.`, "g"), "o.").trim();
      return value.startsWith("(") &&
        value.indexOf(",") > 0 &&
        value.indexOf(",") < value.indexOf("=>")
        ? `anon-${hash(value)}`
        : body.length > 90
          ? `anon-${hash(value)}`
          : body;
    }
    if (value.startsWith("function") || value.includes("=>")) {
      return `anon-${hash(value)}`;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(guardArgumentId).join(",");
  }
  if (value != null && typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

const ANONYMOUS_ALIASES: readonly [RegExp, string][] = [[/ImportUpgrade/, "importUpgrade"]];

/** `family`, or `family:variant:...` when the guard factory was given arguments. */
export function routeGuardId(guard: GuardDescription): string {
  if (guard.family === "anonymous") {
    const source = guard.source ?? "";
    const alias = ANONYMOUS_ALIASES.find(([pattern]) => pattern.test(source));
    return alias?.[1] ?? `anonymous-${hash(source)}`;
  }
  return guard.args == null || guard.args.length === 0
    ? guard.family
    : `${guard.family}:${guard.args.map(guardArgumentId).join(":")}`;
}

export type RouteTreeOptions = {
  loadPage: (pageId: string) => Promise<RoutePageModule>;
  /**
   * Angular components that still have no React port and are mounted as islands: their page id is
   * `island:<Component>`. Every other Angular-only component is a shadowed duplicate and dropped.
   */
  islands?: ReadonlySet<string>;
};

export function islandPageId(component: string): string {
  return `island:${component}`;
}

function withoutPath(source: WebRouteSource): WebRouteSource {
  const copy: { -readonly [K in keyof WebRouteSource]: WebRouteSource[K] } = { ...source };
  delete copy.path;
  return copy;
}

type Converted = { source: WebRouteSource; matchers: string[]; leaf: boolean };

function convertNodes(
  nodes: readonly RouteTreeNode[],
  parentId: string,
  options: RouteTreeOptions,
): Converted[] {
  const converted: Converted[] = [];
  nodes.forEach((node, index) => {
    if (node.outlet != null) {
      return;
    }
    const id = `${parentId}/${node.path ?? ""}#${index}`;
    const children = convertAndGroup(node.children ?? [], id, options);
    const isLayout = node.layout != null && WEB_LAYOUTS.has(node.layout);
    const isIsland = node.layout != null && options.islands?.has(node.layout) === true;
    const pageId = isLayout
      ? layoutPageId(node.layout!)
      : isIsland
        ? islandPageId(node.layout!)
        : node.wraps != null
          ? wrappedPageId(node.wraps)
          : node.page;

    // An Angular component with no React port is a shadowed duplicate or a fallback: Angular's
    // first-match order hid it, React Router's specificity order would not.
    const angularOnly = node.layout != null && !isLayout && !isIsland && node.page == null;
    if (angularOnly && children.length === 0) {
      return;
    }
    if (isLayout && children.length === 0) {
      return;
    }
    // A route with no component whose guards redirect (the empty root and the wildcard) stays.
    const guardOnly = node.layout == null && (node.canActivate?.length ?? 0) > 0;
    if (pageId == null && node.redirectTo == null && children.length === 0 && !guardOnly) {
      return;
    }

    const slots = (node.children ?? []).filter((child) => child.outlet != null);
    const outletSources = slots.flatMap((slot, slotIndex) =>
      convertNodes([{ ...slot, outlet: undefined }], `${id}@${slot.outlet}`, options).map(
        ({ source }) => ({
          ...source,
          outlet: slot.outlet,
          id: `${id}@${slot.outlet}#${slotIndex}`,
        }),
      ),
    );

    const guards = (node.canActivate ?? []).map(routeGuardId);
    const source: WebRouteSource = {
      id,
      ...(node.path == null ? {} : { path: node.path }),
      ...(node.pathMatch == null ? {} : { pathMatch: node.pathMatch }),
      ...(node.redirectTo == null ? {} : { redirectTo: node.redirectTo }),
      ...(pageId == null || node.redirectTo != null
        ? {}
        : { pageId, lazy: () => options.loadPage(pageId) }),
      ...(node.data == null ? {} : { data: node.data }),
      ...(guards.length === 0 ? {} : { guards }),
      ...(node.resolve == null
        ? {}
        : {
            resolvers: Object.fromEntries(
              Object.entries(node.resolve).map(([key, guard]) => [key, routeGuardId(guard)]),
            ),
          }),
      ...(node.canDeactivate?.length ? { deactivators: node.canDeactivate.map(routeGuardId) } : {}),
      ...(children.length + outletSources.length === 0
        ? {}
        : { children: [...children, ...outletSources] }),
    };
    converted.push({
      source,
      matchers: (node.canMatch ?? []).map(routeGuardId),
      leaf: children.length === 0 && outletSources.length === 0 && pageId != null,
    });
  });
  return converted;
}

/**
 * Same-path leaf siblings are one Angular decision: the first whose `canMatch` passes wins, and an
 * unconditional sibling ends the list. React Router ranks by specificity instead, so the group
 * becomes one route that picks its variant in the loader (a "match group"). Unreachable variants
 * and shadowed duplicates are dropped.
 */
function convertAndGroup(
  nodes: readonly RouteTreeNode[],
  parentId: string,
  options: RouteTreeOptions,
): WebRouteSource[] {
  const converted = convertNodes(nodes, parentId, options);
  const out: WebRouteSource[] = [];
  const grouped = new Map<string, Converted[]>();
  for (const entry of converted) {
    if (!entry.leaf || entry.source.path == null || entry.source.redirectTo != null) {
      out.push(entry.source);
      continue;
    }
    const key = entry.source.path;
    const group = grouped.get(key);
    if (group == null) {
      grouped.set(key, [entry]);
      out.push(entry.source);
    } else if (!group.some((variant) => variant.matchers.length === 0)) {
      group.push(entry);
    }
  }
  return out.map((source) => {
    const group = source.path == null ? undefined : grouped.get(source.path);
    if (group == null || group[0].source !== source) {
      return source;
    }
    if (group.length === 1 && group[0].matchers.length === 0) {
      return source;
    }
    return {
      id: `${source.id}~match`,
      path: source.path,
      ...(source.pathMatch == null ? {} : { pathMatch: source.pathMatch }),
      pageId: MATCH_GROUP_PAGE_ID,
      data: source.data,
      variants: group.map((variant) => ({
        matchers: variant.matchers,
        route: withoutPath(variant.source),
      })),
    } satisfies WebRouteSource;
  });
}

/** Converts a route-tree dump into the framework-neutral {@link WebRouteSource} inventory. */
export function routeTreeToSources(
  tree: readonly RouteTreeNode[],
  options: RouteTreeOptions,
): WebRouteSource[] {
  return convertAndGroup(tree, "", options);
}
