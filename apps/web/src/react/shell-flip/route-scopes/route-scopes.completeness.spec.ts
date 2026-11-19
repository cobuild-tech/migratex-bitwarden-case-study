import * as fs from "fs";
import * as path from "path";

import { RouteTreeNode, wrappedPageId } from "@bitwarden/react-core";

import { WEB_ROUTE_SCOPES } from "./index";

const root = path.resolve(__dirname, "../../../../../..");

function readTree(file: string): RouteTreeNode[] {
  return JSON.parse(fs.readFileSync(path.join(root, file), "utf8")) as RouteTreeNode[];
}

/** Page ids whose route had route-level `providers` or `reactComponentProviders`. */
export function pagesNeedingScopes(tree: readonly RouteTreeNode[]): string[] {
  const ids = new Set<string>();
  const walk = (nodes: readonly RouteTreeNode[]) => {
    for (const node of nodes) {
      const hasProviders =
        (node.providers ?? 0) > 0 ||
        (node.data != null && "reactComponentProviders" in (node.data as Record<string, unknown>));
      if (hasProviders && (node.page != null || node.wraps != null)) {
        ids.add(node.wraps != null ? wrappedPageId(node.wraps) : (node.page as string));
      }
      walk(node.children ?? []);
    }
  };
  walk(tree);
  return [...ids].sort();
}

describe("WEB_ROUTE_SCOPES completeness", () => {
  const oss = readTree("apps/web/src/app/web-route-tree.oss.json");

  it("finds pages with providers in the tree", () => {
    expect(pagesNeedingScopes(oss).length).toBeGreaterThan(20);
  });

  it("has a scope for every OSS page whose route had providers", () => {
    const missing = pagesNeedingScopes(oss).filter((id) => WEB_ROUTE_SCOPES[id] == null);

    expect(missing).toEqual([]);
  });

  it("has no scope for a page that is not in the OSS tree", () => {
    const known = new Set<string>();
    const walk = (nodes: readonly RouteTreeNode[]) => {
      for (const node of nodes) {
        if (node.page != null) {
          known.add(node.page);
        }
        if (node.wraps != null) {
          known.add(wrappedPageId(node.wraps));
        }
        walk(node.children ?? []);
      }
    };
    walk(oss);

    expect(Object.keys(WEB_ROUTE_SCOPES).filter((id) => !known.has(id))).toEqual([]);
  });
});

describe("WEB_ROUTE_SCOPES content", () => {
  it("never leaves a decorator-injected provider for the container to hand to Angular's root", () => {
    for (const [id, providers] of Object.entries(WEB_ROUTE_SCOPES)) {
      for (const input of providers) {
        const provider = typeof input === "function" ? { useClass: input } : input;
        const decoratorOnly =
          provider.useClass != null && provider.deps == null && provider.useFactory == null;
        expect({ id, decoratorOnly }).toEqual({ id, decoratorOnly: false });
      }
    }
  });
});
