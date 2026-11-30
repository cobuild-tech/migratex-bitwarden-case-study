import { ReactElement } from "react";
import { LoaderFunction, matchRoutes, createMemoryRouter } from "react-router-dom";

import {
  createWebRouteTable,
  ENVIRONMENT_SELECTOR_OUTLET,
  resolveRedirectTarget,
  webRouteDataStrategy,
  WebRouteHandle,
  WebRouteSource,
} from "./route-table";

const Page = (): ReactElement | null => null;

describe("createWebRouteTable", () => {
  const routes: WebRouteSource[] = [
    {
      id: "frontend",
      path: "",
      guards: ["deepLinkGuard"],
      data: { title: "frontend" },
      children: [
        {
          id: "login",
          path: "login",
          pathMatch: "full",
          guards: ["unauthGuardFn"],
          data: { title: "login", doNotSaveUrl: true },
          lazy: async () => ({ Component: Page }),
        },
        {
          id: "environment-selector",
          path: "environment-selector",
          outlet: ENVIRONMENT_SELECTOR_OUTLET,
          lazy: async () => ({ Component: Page }),
        },
      ],
    },
    { id: "old", path: "old", redirectTo: "/login", pathMatch: "full" },
    { id: "prefix", path: "legacy", redirectTo: "/login" },
    { id: "wildcard", path: "**", redirectTo: "/login" },
  ];

  const table = createWebRouteTable(routes);

  it("preserves sibling order, data, pathMatch, lazy pages and parent-before-child guards", () => {
    expect(table.map((route) => route.id)).toEqual(["frontend", "old", "prefix", "wildcard"]);

    const matches = matchRoutes(table, "/login");
    expect(matches).not.toBeNull();
    const login = matches!.at(-1)!.route;
    const handle = login.handle as WebRouteHandle;

    expect(login.lazy).toEqual(expect.any(Function));
    expect(handle).toMatchObject({
      id: "login",
      angularOrder: 0,
      pathMatch: "full",
      data: { title: "login", doNotSaveUrl: true },
      guardChain: ["deepLinkGuard", "unauthGuardFn"],
    });
  });

  it("maps the environment-selector named outlet to a layout slot, not a primary route", () => {
    const frontend = table[0];
    const handle = frontend.handle as WebRouteHandle;

    expect(frontend.children?.map((route) => route.id)).toEqual(["login"]);
    expect(handle.slots?.environmentSelector).toEqual([
      expect.objectContaining({ id: "environment-selector", path: "environment-selector" }),
    ]);
  });

  it("maps Angular full, prefix and wildcard matching semantics", () => {
    expect(matchRoutes(table, "/old")?.at(-1)?.route.id).toBe("old");
    expect(matchRoutes(table, "/old/child")?.at(-1)?.route.id).toBe("wildcard");
    expect(matchRoutes(table, "/legacy/child")?.at(-1)?.route.id).toBe("prefix");
    expect(matchRoutes(table, "/anything/else")?.at(-1)?.route.id).toBe("wildcard");
  });

  it("keeps resolver names on the handle for package-c loader wiring", () => {
    const [route] = createWebRouteTable([
      {
        id: "sponsored-families",
        path: "settings/sponsored-families",
        resolvers: { title: "sponsoredFamiliesTitleResolver" },
      },
    ]);

    expect((route.handle as WebRouteHandle).resolvers).toEqual({
      title: "sponsoredFamiliesTitleResolver",
    });
  });

  it("wires the flattened guard chain and resolvers into a loader runtime", async () => {
    const calls: string[] = [];
    const [route] = createWebRouteTable(
      [
        {
          id: "parent",
          path: "",
          guards: ["parent"],
          children: [
            {
              id: "child",
              path: "child",
              guards: ["child"],
              resolvers: { title: "title" },
            },
          ],
        },
      ],
      {
        guards: {
          parent: () => void calls.push("parent"),
          child: () => void calls.push("child"),
        },
        resolvers: {
          title: () => {
            calls.push("title");
            return "Child";
          },
        },
      },
    );
    const child = route.children?.[0];
    const loader = child?.loader as LoaderFunction;

    await expect(
      loader({
        request: {} as Request,
        params: {},
        context: {},
        url: new URL("https://vault.test/child"),
        pattern: "/child",
      }),
    ).resolves.toEqual({ title: "Child" });
    expect(calls).toEqual(["parent", "child", "title"]);
  });

  describe("redirects", () => {
    it("resolves targets the way Angular does", () => {
      expect(resolveRedirectTarget("/login", {}, "/a/b")).toBe("/login");
      expect(resolveRedirectTarget("generator", {}, "/tools")).toBe("/tools/generator");
      expect(resolveRedirectTarget("", {}, "/orgs/1/access-intelligence")).toBe(
        "/orgs/1/access-intelligence",
      );
      expect(resolveRedirectTarget("signup", {}, "/")).toBe("/signup");
      expect(resolveRedirectTarget("/sm/:id", { id: "a b" }, "/")).toBe("/sm/a%20b");
      expect(resolveRedirectTarget("/login", { "*": "x/y" }, "/", true)).toBe("/login/x/y");
      expect(resolveRedirectTarget("/login", { "*": "x/y" }, "/", false)).toBe("/login");
    });

    it("applies a matched redirect before any parent guard runs", async () => {
      const guard = jest.fn(() => true);
      const router = createMemoryRouter(
        createWebRouteTable(
          [
            {
              id: "tools",
              path: "tools",
              guards: ["authGuard"],
              children: [
                { id: "tools-index", path: "", pathMatch: "full", redirectTo: "generator" },
                { id: "generator", path: "generator", lazy: async () => ({ Component: Page }) },
              ],
            },
          ],
          { guards: { authGuard: guard } },
        ),
        { initialEntries: ["/tools"], dataStrategy: webRouteDataStrategy },
      );

      await router.navigate("/tools");
      await new Promise((resolve) => setTimeout(resolve, 0));

      // The redirect replaced the history entry, as Angular's does.
      expect(router.state.location.pathname).toBe("/tools/generator");
      expect(router.state.historyAction).toBe("REPLACE");
      // The redirect ran first; the guard then saw only the final URL.
      expect(guard).toHaveBeenCalled();
      for (const [context] of guard.mock.calls as unknown as [{ request: Request }][]) {
        expect(new URL(context.request.url).pathname).toBe("/tools/generator");
      }
    });
  });

  it("marks a guard rejection inside a match group as handled", async () => {
    const unhandled = jest.fn();
    process.on("unhandledRejection", unhandled);
    const [route] = createWebRouteTable(
      [
        {
          id: "group",
          path: "group",
          variants: [{ matchers: ["always"], route: { id: "v1", guards: ["deny"] } }],
        } as WebRouteSource,
      ],
      { guards: { deny: () => false }, matchers: { always: () => true } },
    );

    const pending = (route.loader as LoaderFunction)({
      request: new Request("https://vault.test/group"),
      params: {},
      context: {},
    } as never) as Promise<unknown>;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(unhandled).not.toHaveBeenCalled();
    await expect(pending).rejects.toMatchObject({ guardName: "deny" });
    process.off("unhandledRejection", unhandled);
  });
});
