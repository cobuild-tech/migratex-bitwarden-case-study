import { DestroyRef, inject } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { mock } from "jest-mock-extended";
import { firstValueFrom, of, take, toArray } from "rxjs";

import { ServiceContainer } from "@bitwarden/react-core";
import {
  RoutedVaultFilterBridgeService,
  RoutedVaultFilterService,
  VaultFilterServiceAbstraction,
  Vfo1TerminologyService,
} from "@bitwarden/vault";

import { BindableRouter, WebRouterRef } from "../router-seams/web-router-ref";

import {
  activatedRouteFromRef,
  buildNavigationUrl,
  containerProviders,
  containerScope,
  routerFromRef,
} from "./container-scope";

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

describe("activatedRouteFromRef", () => {
  it("emits params and query params from the ref, and only when they change", async () => {
    const { ref, go } = boundRef("/organizations/o1/vault?type=login", { organizationId: "o1" });
    const route = activatedRouteFromRef(ref);
    const seen: (string | null)[] = [];
    route.queryParamMap.subscribe((m) => seen.push(m.get("type")));

    go("/organizations/o1/vault?type=login", { organizationId: "o1" });
    go("/organizations/o1/vault?type=card", { organizationId: "o1" });

    expect(seen).toEqual(["login", "card"]);
    expect((await firstValueFrom(route.paramMap)).get("organizationId")).toBe("o1");
    expect(route.snapshot.queryParams).toEqual({ type: "card" });
  });
});

describe("routerFromRef", () => {
  it("navigates through the ref with the merged url", async () => {
    const { ref, navigate } = boundRef("/vault?type=login");
    const router = routerFromRef(ref);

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

  it("emits NavigationEnd for completed navigations", async () => {
    const { ref, go } = boundRef("/a");
    const router = routerFromRef(ref);
    const ended = firstValueFrom(router.events.pipe(take(1), toArray()));

    go("/b", {});

    expect((await ended)[0]).toMatchObject({ url: "/b" });
  });
});

/** An `inject()`-style class with no Angular compiler output (no `ɵfac`), like the real ones. */
class RouteAwareService {
  readonly route = inject(ActivatedRoute);
  readonly router = inject(Router);
  readonly destroyed: string[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.destroyed.push("destroyRef"));
  }

  ngOnDestroy() {
    this.destroyed.push("ngOnDestroy");
  }
}

class Dependency {}

/** A constructor-injected class: its `deps` come from the container, `Router` from the scope. */
class ConstructorService {
  constructor(
    readonly dependency: Dependency,
    readonly router: Router,
  ) {}
}

function createRoot(ref: WebRouterRef) {
  return new ServiceContainer([
    { provide: WebRouterRef, useValue: ref },
    { provide: Dependency, useValue: new Dependency() },
  ]);
}

describe("containerScope", () => {
  it("builds inject() classes on the router views, one instance per scope mount", () => {
    const { ref } = boundRef("/x");
    const root = createRoot(ref);
    const providers = containerScope("test", [
      { provide: RouteAwareService, useClass: RouteAwareService },
    ]);

    const first = new ServiceContainer(providers, root);
    const second = new ServiceContainer(providers, root);

    const a = first.get(RouteAwareService);
    expect(first.get(RouteAwareService)).toBe(a);
    expect(second.get(RouteAwareService)).not.toBe(a);
    expect(a.router.url).toBe("/x");
    expect(a.route.snapshot).toBeDefined();
  });

  it("passes constructor deps, substituting the scope's Router", () => {
    const { ref } = boundRef("/y");
    const root = createRoot(ref);
    const scope = new ServiceContainer(
      containerScope("test", [
        { provide: ConstructorService, useClass: ConstructorService, deps: [Dependency, Router] },
      ]),
      root,
    );

    const service = scope.get(ConstructorService);

    expect(service.dependency).toBe(root.get(Dependency));
    expect(service.router.url).toBe("/y");
  });

  it("keeps the scope's Router private to the scope's classes", () => {
    const { ref } = boundRef("/x");
    const scope = new ServiceContainer(
      containerScope("test", [{ provide: RouteAwareService, useClass: RouteAwareService }]),
      createRoot(ref),
    );

    expect(scope.provides(Router)).toBe(false);
  });

  it("runs ngOnDestroy, then the scope's DestroyRef callbacks, on dispose", () => {
    const { ref } = boundRef("/x");
    const scope = new ServiceContainer(
      containerScope("test", [{ provide: RouteAwareService, useClass: RouteAwareService }]),
      createRoot(ref),
    );
    const service = scope.get(RouteAwareService);

    scope.dispose();

    expect(service.destroyed).toEqual(["ngOnDestroy", "destroyRef"]);
  });

  it("names the missing token when nothing provides an inject() dependency", () => {
    class NeedsMissing {
      readonly missing = inject(Dependency);
    }
    const { ref } = boundRef("/x");
    const scope = new ServiceContainer(
      containerScope("test", [{ provide: NeedsMissing, useClass: NeedsMissing }]),
      new ServiceContainer([{ provide: WebRouterRef, useValue: ref }]),
    );

    expect(() => scope.get(NeedsMissing)).toThrow("No provider for Dependency");
  });
});

describe("containerProviders", () => {
  it("builds constructor and useClass providers in an injection context", () => {
    class UsesInject {
      readonly dependency = inject(Dependency);
    }
    const { ref } = boundRef("/x");
    const scope = new ServiceContainer(
      containerProviders([
        { provide: ConstructorService, deps: [Dependency, Router] },
        { provide: UsesInject, useClass: UsesInject, deps: [] },
      ]),
      createRoot(ref),
    );

    expect(scope.get(ConstructorService).router.url).toBe("/x");
    expect(scope.get(UsesInject).dependency).toBeInstanceOf(Dependency);
  });

  it("passes factory and value providers through unchanged", () => {
    const value = { provide: "v", useValue: 1 };
    const factory = { provide: "f", useFactory: () => 2, deps: [] as unknown[] };

    const providers = containerProviders([value, factory]);

    expect(providers).toContain(value);
    expect(providers).toContain(factory);
  });

  it("rejects a class provider without deps", () => {
    class Svc {}

    expect(() => containerProviders([{ provide: Svc, useClass: Svc }])).toThrow("explicit deps");
  });
});

describe("RoutedVaultFilterService and bridge on WebRouterRef", () => {
  const terminology = {
    enabled: () => false,
    collectionQueryParams: (id?: string | null) => ({
      collectionId: id ?? null,
      sharedFolderId: null as string | null,
    }),
  };

  function setup(url: string, params: Record<string, string>) {
    const harness = boundRef(url, params);
    const legacy = mock<VaultFilterServiceAbstraction>();
    legacy.collectionTree$ = of(null as never);
    legacy.organizationTree$ = of(null as never);
    legacy.cipherTypeTree$ = of(null as never);
    legacy.folderTree$ = of(null as never);
    const root = new ServiceContainer([
      { provide: WebRouterRef, useValue: harness.ref },
      { provide: Vfo1TerminologyService, useValue: terminology },
      { provide: VaultFilterServiceAbstraction, useValue: legacy },
    ]);
    const scope = new ServiceContainer(
      containerScope("vault-filter", [
        {
          provide: RoutedVaultFilterService,
          useClass: RoutedVaultFilterService,
          deps: [ActivatedRoute],
        },
        {
          provide: RoutedVaultFilterBridgeService,
          useClass: RoutedVaultFilterBridgeService,
          deps: [Router, RoutedVaultFilterService, VaultFilterServiceAbstraction],
        },
      ]),
      root,
    );
    return { ...harness, scope };
  }

  it("reads the organization from route params and filters from the query", async () => {
    const { scope } = setup("/organizations/o1/vault?type=login&folderId=f1", {
      organizationId: "o1",
    });

    const filter = await firstValueFrom(scope.get(RoutedVaultFilterService).filter$);

    expect(filter).toMatchObject({
      organizationId: "o1",
      organizationIdParamType: "path",
      folderId: "f1",
      type: "login",
    });
  });

  it("emits a new filter when the query changes", async () => {
    const { scope, go } = setup("/vault?type=login", {});
    const filters: unknown[] = [];
    scope.get(RoutedVaultFilterService).filter$.subscribe((f) => filters.push(f));

    go("/vault?type=card", {});

    expect(filters).toHaveLength(2);
    expect(filters[1]).toMatchObject({ type: "card" });
  });

  it("navigates the bridge through the ref, merging the filter into the query", () => {
    const { scope, navigate } = setup("/vault?cipherId=1", {});

    scope.get(RoutedVaultFilterBridgeService).navigate({ folderId: "f2" });

    expect(navigate).toHaveBeenCalledWith(
      expect.stringMatching(
        /^\/vault\?cipherId=1&collectionId=.*|^\/vault\?cipherId=1&folderId=f2/,
      ),
      expect.anything(),
    );
    const url = navigate.mock.calls[0][0] as string;
    expect(url).toContain("folderId=f2");
    expect(url).toContain("cipherId=1");
  });
});
