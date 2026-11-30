import { LoaderFunctionArgs } from "react-router-dom";

import { createGuardedRouteLoader, GuardRejectedError, WebRouteRuntime } from "./route-loaders";

function args(url = "https://vault.test/vault"): LoaderFunctionArgs {
  return {
    request: new Request(url),
    params: { organizationId: "org" },
    context: {},
    url: new URL(url),
    pattern: "/vault",
  };
}

describe("createGuardedRouteLoader", () => {
  it("awaits guards in parent-before-child order and then resolves data", async () => {
    const calls: string[] = [];
    const runtime: WebRouteRuntime = {
      guards: {
        parent: async () => {
          await Promise.resolve();
          calls.push("parent");
          return true;
        },
        child: () => {
          calls.push("child");
        },
      },
      resolvers: {
        title: () => {
          calls.push("resolver");
          return "Vault";
        },
      },
    };

    const loader = createGuardedRouteLoader(
      "vault",
      { titleId: "vaults" },
      ["parent", "child"],
      { title: "title" },
      runtime,
    );

    await expect(loader(args())).resolves.toEqual({ title: "Vault" });
    expect(calls).toEqual(["parent", "child", "resolver"]);
  });

  it("converts a framework-neutral path into a React Router redirect", async () => {
    const loader = createGuardedRouteLoader(
      "vault",
      {},
      ["auth"],
      {},
      {
        guards: { auth: () => "/login" },
      },
    );

    const result = await loader(args());
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(302);
    expect((result as Response).headers.get("Location")).toBe("/login");
  });

  it("stops the chain when a guard rejects navigation", async () => {
    const after = jest.fn();
    const loader = createGuardedRouteLoader(
      "vault",
      {},
      ["first", "after"],
      {},
      {
        guards: { first: () => false, after },
      },
    );

    await expect(loader(args())).rejects.toEqual(new GuardRejectedError("first"));
    expect(after).not.toHaveBeenCalled();
  });

  it("marks a guard rejection as handled so it is not reported before React Router awaits it", async () => {
    const unhandled = jest.fn();
    process.on("unhandledRejection", unhandled);
    const loader = createGuardedRouteLoader(
      "vault",
      {},
      ["first"],
      {},
      {
        guards: { first: () => false },
      },
    );

    const pending = loader(args()) as Promise<unknown>;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(unhandled).not.toHaveBeenCalled();
    await expect(pending).rejects.toEqual(new GuardRejectedError("first"));
    process.off("unhandledRejection", unhandled);
  });

  it("fails closed for an unregistered guard or resolver", async () => {
    const missingGuard = createGuardedRouteLoader(
      "vault",
      {},
      ["missing"],
      {},
      {
        guards: {},
      },
    );
    await expect(missingGuard(args())).rejects.toThrow(
      'No React Router guard registered for "missing"',
    );

    const missingResolver = createGuardedRouteLoader(
      "vault",
      {},
      [],
      { title: "missing" },
      { guards: {} },
    );
    await expect(missingResolver(args())).rejects.toThrow(
      'No React Router resolver registered for "missing"',
    );
  });
});
