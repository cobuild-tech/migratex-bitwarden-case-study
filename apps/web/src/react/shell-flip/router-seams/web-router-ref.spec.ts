import { firstValueFrom } from "rxjs";

import { BindableRouter, commandsToUrl, urlFromWindowHash, WebRouterRef } from "./web-router-ref";

type State = BindableRouter["state"];

type FakeRouter = BindableRouter & { navigate: jest.Mock };

function fakeRouter(initial: Partial<State["location"]> = {}) {
  let listener: (s: State) => void = () => undefined;
  const router: FakeRouter = {
    state: {
      location: { pathname: "/", search: "", hash: "", key: "default", ...initial },
      matches: [],
      navigation: { state: "idle" },
    } as State,
    subscribe: jest.fn((fn: (s: State) => void): (() => void) => {
      listener = fn;
      return () => undefined;
    }),
    navigate: jest.fn(async (): Promise<void> => undefined),
  };
  const emit = (state: Partial<State>) => {
    router.state = { ...router.state, ...state } as State;
    listener(router.state);
  };
  return { router, emit };
}

describe("WebRouterRef", () => {
  const win = (hash: string) => ({ location: { hash } }) as unknown as Window;

  it("reports the window hash url before bind", () => {
    expect(new WebRouterRef(win("#/vault?x=1")).url).toBe("/vault?x=1");
    expect(new WebRouterRef(win("")).url).toBe("/");
  });

  it("queues navigations before bind and flushes them on bind", async () => {
    const ref = new WebRouterRef(win("#/a"));
    await ref.navigate(["/sso"], { queryParams: { identifier: "org" } });
    const { router } = fakeRouter();
    expect(router.navigate).not.toHaveBeenCalled();
    ref.bind(router as unknown as BindableRouter);
    expect(router.navigate).toHaveBeenCalledWith("/sso?identifier=org", {
      replace: false,
      state: undefined,
    });
  });

  it("takes its url from the router location (path + search + hash)", async () => {
    const ref = new WebRouterRef(win("#/a"));
    const { router, emit } = fakeRouter({ pathname: "/vault", search: "?x=1", hash: "#f" });
    ref.bind(router as unknown as BindableRouter);
    expect(ref.url).toBe("/vault?x=1#f");

    const urls: string[] = [];
    ref.url$.subscribe((u) => urls.push(u));
    emit({ location: { pathname: "/send", search: "", hash: "", key: "k2" } });
    expect(urls).toEqual(["/vault?x=1#f", "/send"]);
    expect(await firstValueFrom(ref.url$)).toBe("/send");
  });

  it("emits navigationEnd$ only for completed navigations to a new location", () => {
    const ref = new WebRouterRef(win("#/a"));
    const { router, emit } = fakeRouter();
    ref.bind(router as unknown as BindableRouter);
    const ends: string[] = [];
    ref.navigationEnd$.subscribe((e) => ends.push(e.url));

    emit({ navigation: { state: "loading" } });
    expect(ends).toEqual([]);
    emit({
      location: { pathname: "/send", search: "", hash: "", key: "k2" },
      navigation: { state: "idle" },
    });
    expect(ends).toEqual(["/send"]);
    emit({ navigation: { state: "idle" } });
    expect(ends).toEqual(["/send"]);
  });

  it("merges params of matched routes", async () => {
    const ref = new WebRouterRef(win(""));
    const { router, emit } = fakeRouter();
    ref.bind(router as unknown as BindableRouter);
    emit({ matches: [{ params: { organizationId: "o1" } }, { params: { x: undefined } }] });
    expect(await firstValueFrom(ref.params$)).toEqual({ organizationId: "o1" });
  });

  it("navigates through the bound router and resolves true", async () => {
    const ref = new WebRouterRef(win(""));
    const { router } = fakeRouter();
    ref.bind(router as unknown as BindableRouter);
    await expect(ref.navigate(["settings/subscription/premium"])).resolves.toBe(true);
    expect(router.navigate).toHaveBeenCalledWith("/settings/subscription/premium", {
      replace: false,
      state: undefined,
    });
    await ref.navigateByUrl("/vault?x=1", { replaceUrl: true });
    expect(router.navigate).toHaveBeenLastCalledWith("/vault?x=1", {
      replace: true,
      state: undefined,
    });
  });

  it("refuses a second bind", () => {
    const ref = new WebRouterRef(win(""));
    const { router } = fakeRouter();
    ref.bind(router as unknown as BindableRouter);
    expect(() => ref.bind(router as unknown as BindableRouter)).toThrow();
  });
});

describe("commandsToUrl", () => {
  it("joins commands under the root", () => {
    expect(commandsToUrl(["organizations", "o1", "billing", "subscription"])).toBe(
      "/organizations/o1/billing/subscription",
    );
    expect(commandsToUrl(["/sso"])).toBe("/sso");
  });

  it("adds query params, skipping null and undefined, and repeats arrays", () => {
    expect(
      commandsToUrl(["/a"], { queryParams: { a: 1, b: null, c: undefined, d: ["x", "y"] } }),
    ).toBe("/a?a=1&d=x&d=y");
  });

  it("supports fragment, merge and preserve handling", () => {
    expect(commandsToUrl(["/a"], { fragment: "f" })).toBe("/a#f");
    expect(
      commandsToUrl(["/a"], { queryParamsHandling: "merge", queryParams: { b: "2" } }, "/x?a=1"),
    ).toBe("/a?a=1&b=2");
    expect(commandsToUrl(["/a"], { queryParamsHandling: "preserve" }, "/x?a=1#h")).toBe("/a?a=1#h");
  });
});

describe("urlFromWindowHash", () => {
  it("adds a leading slash", () => {
    expect(urlFromWindowHash("#vault")).toBe("/vault");
  });
});
