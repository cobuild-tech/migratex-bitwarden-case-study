import { DestroyRef, inject } from "@angular/core";
import { mock } from "jest-mock-extended";
import { firstValueFrom, of } from "rxjs";

import { AppActivatedRoute, AppRouter } from "@bitwarden/common/platform/navigation";
import { ServiceContainer } from "@bitwarden/react-core";
import {
  RoutedVaultFilterBridgeService,
  RoutedVaultFilterService,
  VaultFilterServiceAbstraction,
  Vfo1TerminologyService,
} from "@bitwarden/vault";

import { WebAppActivatedRoute, WebAppRouter } from "../router-seams/web-app-router";
import { BindableRouter, WebRouterRef } from "../router-seams/web-router-ref";

import { containerProviders, containerScope } from "./container-scope";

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

/** An `inject()`-style class with no Angular compiler output (no `ɵfac`), like the real ones. */
class RouteAwareService {
  readonly route = inject(AppActivatedRoute);
  readonly router = inject(AppRouter);
  readonly destroyed: string[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.destroyed.push("destroyRef"));
  }

  ngOnDestroy() {
    this.destroyed.push("ngOnDestroy");
  }
}

class Dependency {}

/** A constructor-injected class: its `deps` come from the container. */
class ConstructorService {
  constructor(
    readonly dependency: Dependency,
    readonly router: AppRouter,
  ) {}
}

/** The router providers of `webRouterSeamProviders`, over `ref`. */
function routerProviders(ref: WebRouterRef) {
  return [
    { provide: WebRouterRef, useValue: ref },
    { provide: AppRouter, useClass: WebAppRouter, deps: [WebRouterRef] },
    { provide: AppActivatedRoute, useClass: WebAppActivatedRoute, deps: [WebRouterRef] },
  ];
}

function createRoot(ref: WebRouterRef) {
  return new ServiceContainer([
    ...routerProviders(ref),
    { provide: Dependency, useValue: new Dependency() },
  ]);
}

describe("containerScope", () => {
  it("builds inject() classes on the container's router, one instance per scope mount", () => {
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

  it("passes constructor deps from the container", () => {
    const { ref } = boundRef("/y");
    const root = createRoot(ref);
    const scope = new ServiceContainer(
      containerScope("test", [
        {
          provide: ConstructorService,
          useClass: ConstructorService,
          deps: [Dependency, AppRouter],
        },
      ]),
      root,
    );

    const service = scope.get(ConstructorService);

    expect(service.dependency).toBe(root.get(Dependency));
    expect(service.router.url).toBe("/y");
  });

  it("keeps the scope's DestroyRef private to the scope's classes", () => {
    const { ref } = boundRef("/x");
    const scope = new ServiceContainer(
      containerScope("test", [{ provide: RouteAwareService, useClass: RouteAwareService }]),
      createRoot(ref),
    );

    expect(scope.provides(DestroyRef)).toBe(false);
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
        { provide: ConstructorService, deps: [Dependency, AppRouter] },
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
      ...routerProviders(harness.ref),
      { provide: Vfo1TerminologyService, useValue: terminology },
      { provide: VaultFilterServiceAbstraction, useValue: legacy },
    ]);
    const scope = new ServiceContainer(
      containerScope("vault-filter", [
        {
          provide: RoutedVaultFilterService,
          useClass: RoutedVaultFilterService,
          deps: [AppActivatedRoute],
        },
        {
          provide: RoutedVaultFilterBridgeService,
          useClass: RoutedVaultFilterBridgeService,
          deps: [AppRouter, RoutedVaultFilterService, VaultFilterServiceAbstraction],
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
