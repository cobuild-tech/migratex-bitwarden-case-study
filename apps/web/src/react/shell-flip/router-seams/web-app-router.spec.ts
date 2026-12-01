import { firstValueFrom, take, toArray } from "rxjs";

import { buildNavigationUrl, WebAppActivatedRoute, WebAppRouter } from "./web-app-router";
import { BindableRouter, WebRouterRef } from "./web-router-ref";

type State = BindableRouter["state"];

/** A bound ref over a fake router whose url and params the test drives. */
function boundRef(url: string, params: Record<string, string> = {}) {
  const listeners: ((s: State) => void)[] = [];
  const [pathAndQuery] = url.split("#");
  const [pathname, search] = pathAndQuery.split("?");
  const state: State = {
    location: { pathname, search: search ? "?" + search : "", hash: "", key: "k0" },
    matches: [{ params }],
    navigation: { state: "idle" },
  };
  const navigate = jest.fn(async (to: string) => {
    const [p, q] = to.split("?");
    const next: State = {
      ...state,
      location: { pathname: p, search: q ? "?" + q : "", hash: "", key: to },
    };
    listeners.forEach((l) => l(next));
  });
  const ref = new WebRouterRef({ location: { hash: "#" + url } } as unknown as Window);
  ref.bind({ state, subscribe: (l) => (listeners.push(l), () => undefined), navigate });
  return {
    ref,
    navigate,
    go(next: string, nextParams: Record<string, string>) {
      const [p, q] = next.split("?");
      listeners.forEach((l) =>
        l({
          location: { pathname: p, search: q ? "?" + q : "", hash: "", key: next },
          matches: [{ params: nextParams }],
          navigation: { state: "idle" },
        }),
      );
    },
  };
}

describe("buildNavigationUrl", () => {
  it("keeps the current path for empty commands and merges query params, null removes", () => {
    const url = buildNavigationUrl("/vault?type=login&cipherId=1", [], {
      queryParams: { cipherId: null, folderId: "f1" },
      queryParamsHandling: "merge",
    });

    expect(url).toBe("/vault?type=login&folderId=f1");
  });

  it("replaces the query without handling and builds absolute paths from commands", () => {
    expect(buildNavigationUrl("/a?x=1", ["vault", "org 1"], { queryParams: { y: "2" } })).toBe(
      "/vault/org%201?y=2",
    );
  });

  it("preserves the current query with preserve", () => {
    expect(
      buildNavigationUrl("/a?x=1", ["b"], {
        queryParams: { y: "2" },
        queryParamsHandling: "preserve",
      }),
    ).toBe("/b?x=1");
  });
});

describe("WebAppActivatedRoute", () => {
  it("emits params and query params from the ref, and only when they change", async () => {
    const { ref, go } = boundRef("/organizations/o1/vault?type=login", { organizationId: "o1" });
    const route = new WebAppActivatedRoute(ref);
    const seen: (string | null)[] = [];
    route.queryParamMap.subscribe((m) => seen.push(m.get("type")));

    go("/organizations/o1/vault?type=login", { organizationId: "o1" });
    go("/organizations/o1/vault?type=card", { organizationId: "o1" });

    expect(seen).toEqual(["login", "card"]);
    expect((await firstValueFrom(route.paramMap)).get("organizationId")).toBe("o1");
    expect(route.snapshot.queryParams).toEqual({ type: "card" });
  });
});

describe("WebAppRouter", () => {
  it("navigates through the ref with the merged url", async () => {
    const { ref, navigate } = boundRef("/vault?type=login");
    const router = new WebAppRouter(ref);

    await router.navigate([], {
      queryParams: { itemId: "i1" },
      queryParamsHandling: "merge",
      replaceUrl: true,
    });

    expect(navigate).toHaveBeenCalledWith("/vault?type=login&itemId=i1", {
      replace: true,
      state: undefined,
    });
    expect(router.url).toBe("/vault?type=login&itemId=i1");
  });

  it("emits the url of completed navigations", async () => {
    const { ref, go } = boundRef("/a");
    const router = new WebAppRouter(ref);
    const ended = firstValueFrom(router.navigationEnd$.pipe(take(1), toArray()));

    go("/b", {});

    expect(await ended).toEqual(["/b"]);
  });

  it("navigates by url without rebuilding it", async () => {
    const { ref, navigate } = boundRef("/a");
    const router = new WebAppRouter(ref);

    await router.navigateByUrl("/b?x=1", { replaceUrl: true });

    expect(navigate).toHaveBeenCalledWith("/b?x=1", { replace: true, state: undefined });
  });
});
