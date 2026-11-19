import { NgZone } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { mock } from "jest-mock-extended";
import { firstValueFrom, of, Subject } from "rxjs";

import { AngularNavigation } from "./angular-navigation";

describe("AngularNavigation", () => {
  function setup() {
    const router = mock<Router>();
    router.navigate.mockResolvedValue(true);
    const route = mock<ActivatedRoute>({ params: of({}), queryParams: of({}) });
    const zone = { run: (fn: () => unknown) => fn() } as unknown as NgZone;
    return { router, route, navigation: new AngularNavigation(router, route, zone) };
  }

  it("passes no router state when focusAfterNav is omitted (focus manager focuses <main>)", async () => {
    const { router, navigation } = setup();
    await navigation.navigate(["a"]);
    expect(router.navigate.mock.calls[0][1]?.state).toBeUndefined();
  });

  it.each([false, "#cipher-btn-1"])("passes focusAfterNav %p as router state", async (value) => {
    const { router, route, navigation } = setup();
    await navigation.navigate([], {
      relative: true,
      queryParams: { type: "card" },
      queryParamsHandling: "merge",
      focusAfterNav: value,
    });
    expect(router.navigate).toHaveBeenCalledWith([], {
      queryParams: { type: "card" },
      queryParamsHandling: "merge",
      replaceUrl: undefined,
      relativeTo: route,
      state: { focusAfterNav: value },
    });
  });

  it.each([
    [{}, "subset"],
    [{ exact: true }, "exact"],
  ] as const)("matches %p with paths %s, ignoring everything else", async (options, paths) => {
    const { router, navigation } = setup();
    (router as unknown as { events: Subject<unknown> }).events = new Subject();
    router.createUrlTree.mockReturnValue("tree" as never);
    router.isActive.mockReturnValue(true);

    await expect(firstValueFrom(navigation.isActive$(["/vault"], options))).resolves.toBe(true);
    expect(router.isActive).toHaveBeenCalledWith("tree", {
      paths,
      queryParams: "ignored",
      matrixParams: "ignored",
      fragment: "ignored",
    });
  });

  it("builds hash hrefs with Angular query-param handling", () => {
    const { router, navigation } = setup();
    router.createUrlTree.mockReturnValue("tree" as never);
    router.serializeUrl.mockReturnValue("/vault?search=one");

    expect(navigation.createHref(["/vault"], { queryParamsHandling: "preserve" })).toBe(
      "#/vault?search=one",
    );
    expect(router.createUrlTree).toHaveBeenCalledWith(["/vault"], {
      queryParamsHandling: "preserve",
    });
  });
});
