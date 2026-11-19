import * as path from "path";

import { collectRouteIds, locatorOf } from "./route-security-test-helpers";

import { createWebRouteRuntime, webRouteDeactivators } from "./index";

describe("OSS route security completeness", () => {
  const ids = collectRouteIds(path.join(__dirname, "../../../app/web-route-tree.oss.json"));
  const runtime = createWebRouteRuntime(locatorOf([]));

  it("finds ids in the tree (the walk itself works)", () => {
    expect(ids.guards.size).toBeGreaterThan(40);
    expect(ids.matchers.size).toBeGreaterThan(0);
    expect(ids.resolvers.size).toBeGreaterThan(0);
    expect(ids.deactivators.size).toBeGreaterThan(0);
  });

  it("registers every guard id", () => {
    expect([...ids.guards].filter((id) => runtime.guards[id] == null)).toEqual([]);
  });

  it("registers every matcher id", () => {
    expect([...ids.matchers].filter((id) => runtime.matchers?.[id] == null)).toEqual([]);
  });

  it("registers every resolver id", () => {
    expect([...ids.resolvers].filter((id) => runtime.resolvers?.[id] == null)).toEqual([]);
  });

  it("registers every deactivator id", () => {
    expect([...ids.deactivators].filter((id) => webRouteDeactivators[id] == null)).toEqual([]);
  });

  it("has no unnamed anonymous guard left in the tree", () => {
    expect([...ids.guards, ...ids.matchers].filter((id) => id.startsWith("anonymous-"))).toEqual(
      [],
    );
  });
});
