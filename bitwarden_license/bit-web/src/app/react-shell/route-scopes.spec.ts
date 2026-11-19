import * as fs from "fs";
import * as path from "path";

import { RouteTreeNode, wrappedPageId } from "@bitwarden/react-core";
import { WEB_ROUTE_SCOPES } from "@bitwarden/web-vault/react/shell-flip/route-scopes";

import { BIT_ROUTE_SCOPES } from "./route-scopes";

// date-fns is not installed in every checkout.
jest.mock("chartjs-adapter-date-fns", () => ({}));

const root = path.resolve(__dirname, "../../../../..");

describe("BIT_ROUTE_SCOPES completeness", () => {
  const tree = JSON.parse(
    fs.readFileSync(
      path.join(root, "bitwarden_license/bit-web/src/app/web-route-tree.bit.json"),
      "utf8",
    ),
  ) as RouteTreeNode[];

  function pagesWithProviders(): string[] {
    const ids = new Set<string>();
    const walk = (nodes: readonly RouteTreeNode[]) => {
      for (const node of nodes) {
        const has =
          (node.providers ?? 0) > 0 ||
          (node.data != null && "reactComponentProviders" in (node.data as object));
        if (has && (node.page != null || node.wraps != null)) {
          ids.add(node.wraps != null ? wrappedPageId(node.wraps) : (node.page as string));
        }
        walk(node.children ?? []);
      }
    };
    walk(tree);
    return [...ids];
  }

  it("has a scope (OSS or licensed) for every page whose bit route had providers", () => {
    const all = { ...WEB_ROUTE_SCOPES, ...BIT_ROUTE_SCOPES };

    expect(pagesWithProviders().filter((id) => all[id] == null)).toEqual([]);
  });

  it("covers the licensed pages", () => {
    expect(Object.keys(BIT_ROUTE_SCOPES).sort()).toEqual([
      "AccessIntelligencePage",
      "AccessRulesPage",
      "AdminConsoleIntegrationsPage",
      "DeviceApprovalsPage",
      "RiskInsightsPage",
    ]);
  });
});
