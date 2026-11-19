import { createNgModule, EnvironmentInjector, Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ROUTES, Route } from "@angular/router";

import * as svg from "@bitwarden/assets/svg";

import { describeArgument } from "./web-route-tree-guards";

const iconNames = new Map<unknown, string>(
  Object.entries(svg as Record<string, unknown>).map(([name, value]) => [value, name]),
);

type Serialized = unknown;

function serialize(value: unknown, trail: string): Serialized {
  if (value == null || typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value;
  }
  if (iconNames.has(value)) {
    return { $icon: iconNames.get(value) };
  }
  if (Array.isArray(value)) {
    return value.map((entry, index) => serialize(entry, `${trail}[${index}]`));
  }
  if (typeof value === "function") {
    return { $ref: value.name || "anonymous", trail };
  }
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => key !== "reactPage" && key !== "__reactId")
        .map(([key, entry]) => [key, serialize(entry, `${trail}.${key}`)]),
    );
  }
  return { $unserializable: typeof value };
}

export type Node = {
  path?: string;
  pathMatch?: string;
  redirectTo?: string;
  outlet?: string;
  layout?: string;
  reactId?: string;
  page?: string;
  wraps?: { page: string; logTag: string };
  data?: Serialized;
  canActivate?: GuardDescription[];
  canMatch?: GuardDescription[];
  canDeactivate?: GuardDescription[];
  resolve?: Record<string, GuardDescription>;
  providers?: number;
  lazy?: boolean;
  children?: Node[];
};

export type GuardDescription = { family: string; args?: unknown[]; source?: string };

/**
 * A tagged factory result names itself; a plain guard function is named by its export. Anything
 * anonymous keeps its source so a reviewer can see it in the diff.
 */
function describeGuard(guard: unknown): GuardDescription {
  const tag = (guard as { __guard?: { family: string; args?: unknown[] } }).__guard;
  if (tag != null) {
    return tag.args?.length ? tag : { family: tag.family };
  }
  const fn = guard as { name?: string; toString(): string };
  return fn.name
    ? { family: fn.name }
    : { family: "anonymous", source: describeArgument(fn) as string };
}

function wrapped(page: unknown): Pick<Node, "wraps"> {
  const { wraps, logTag } = (page ?? {}) as { wraps?: string; logTag?: string };
  return wraps == null || logTag == null ? {} : { wraps: { page: wraps, logTag } };
}

async function resolveChildren(loaded: unknown): Promise<Route[]> {
  if (Array.isArray(loaded)) {
    return loaded as Route[];
  }
  if (typeof loaded === "function") {
    const injector = createNgModule(
      loaded as Type<unknown>,
      TestBed.inject(EnvironmentInjector),
    ).injector;
    return (injector.get(ROUTES, []) as Route[][]).flat();
  }
  const withDefault = loaded as { default?: unknown; routes?: Route[] };
  return withDefault.routes ?? (await resolveChildren(withDefault.default ?? []));
}

/** Serializes a router config, resolving lazy children. Needs an active TestBed. */
export async function dumpRouteTree(routes: Route[], trail = ""): Promise<Node[]> {
  const nodes: Node[] = [];
  for (const route of routes) {
    const here = `${trail}/${route.path ?? ""}`;
    const data = route.data as Record<string, unknown> | undefined;
    const component = route.component;
    const isReactHost = component?.name === "ReactRouteHostComponent";
    const node: Node = {
      ...(route.path == null ? {} : { path: route.path }),
      ...(route.pathMatch == null ? {} : { pathMatch: route.pathMatch }),
      ...(route.redirectTo == null ? {} : { redirectTo: String(route.redirectTo) }),
      ...(route.outlet == null ? {} : { outlet: route.outlet }),
      ...(component != null && !isReactHost ? { layout: component.name } : {}),
      ...(isReactHost
        ? {
            reactId: data?.["__reactId"] as string,
            page: (data?.["reactPage"] as { name?: string } | undefined)?.name,
            ...wrapped(data?.["reactPage"]),
          }
        : {}),
      ...(data == null ? {} : { data: serialize(data, here) }),
      ...(route.canActivate?.length ? { canActivate: route.canActivate.map(describeGuard) } : {}),
      ...(route.canMatch?.length ? { canMatch: route.canMatch.map(describeGuard) } : {}),
      ...(route.canDeactivate?.length
        ? { canDeactivate: route.canDeactivate.map(describeGuard) }
        : {}),
      ...(route.resolve == null
        ? {}
        : {
            resolve: Object.fromEntries(
              Object.entries(route.resolve).map(([key, fn]) => [key, describeGuard(fn)]),
            ),
          }),
      ...(route.providers?.length ? { providers: route.providers.length } : {}),
    };
    let children = route.children;
    if (route.loadChildren != null) {
      node.lazy = true;
      children = await resolveChildren(await route.loadChildren());
    }
    if (children != null && children.length > 0) {
      node.children = await dumpRouteTree(children, here);
    }
    nodes.push(node);
  }
  return nodes;
}
