import { inject } from "@angular/core";
import { mock } from "jest-mock-extended";
import { firstValueFrom } from "rxjs";

import { AcceptFlowService } from "@bitwarden/angular/auth/accept-flow";
import { EncryptedMigrationsSchedulerService } from "@bitwarden/angular/key-management/encrypted-migration/encrypted-migrations-scheduler.service.abstraction";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { AppRouter } from "@bitwarden/common/platform/navigation";
import { ToastService } from "@bitwarden/components";
import { ServiceContainer } from "@bitwarden/react-core";

import {
  ROUTER_BOUND_ROOT_SERVICES,
  routerBoundRootServiceProviders,
} from "./router-bound-root-services";
import { WebAppRouter } from "./web-app-router";
import { BindableRouter, WebRouterRef } from "./web-router-ref";

type State = BindableRouter["state"];

/** An `inject()`-style class with no Angular compiler output (no `ɵfac`), like the real ones here. */
class InjectsRouter {
  readonly router = inject(AppRouter);
}

/** A ref bound to a fake React Router, plus a way to finish a navigation on it. */
function boundRef(url: string) {
  const listeners: ((s: State) => void)[] = [];
  const state: State = {
    location: { pathname: url, search: "", hash: "", key: "k0" },
    matches: [{ params: {} }],
    navigation: { state: "idle" },
  };
  const navigate = jest.fn(async (): Promise<void> => undefined);
  const ref = new WebRouterRef({ location: { hash: "#" + url } } as unknown as Window);
  ref.bind({ state, subscribe: (l) => (listeners.push(l), () => undefined), navigate });
  const finish = (to: string) =>
    listeners.forEach((l) =>
      l({
        location: { pathname: to, search: "", hash: "", key: to },
        matches: [{ params: {} }],
        navigation: { state: "idle" },
      }),
    );
  return { ref, navigate, finish };
}

function container(ref: WebRouterRef, hostProviders: { provide: unknown; useValue: unknown }[]) {
  return new ServiceContainer([
    { provide: WebRouterRef, useValue: ref },
    { provide: AppRouter, useClass: WebAppRouter, deps: [WebRouterRef] },
    ...hostProviders,
    ...routerBoundRootServiceProviders("Test", [
      { provide: InjectsRouter, useClass: InjectsRouter },
      ...ROUTER_BOUND_ROOT_SERVICES.filter((service) => service.provide === AcceptFlowService),
    ]),
  ]);
}

describe("routerBoundRootServiceProviders", () => {
  const acceptFlowDeps = [
    { provide: AuthService, useValue: mock<AuthService>() },
    { provide: I18nService, useValue: mock<I18nService>() },
    { provide: ToastService, useValue: mock<ToastService>() },
  ];

  it("gives root services the React Router-backed AppRouter", async () => {
    const { ref, navigate, finish } = boundRef("/accept-organization");
    const services = container(ref, acceptFlowDeps);
    const router = services.get(InjectsRouter).router;

    expect(router.url).toBe("/accept-organization");
    const ended = firstValueFrom(router.navigationEnd$);
    finish("/vault");
    await expect(ended).resolves.toBe("/vault");

    await router.navigate(["/"]);
    expect(navigate).toHaveBeenCalled();
  });

  it("builds constructor-injected services such as AcceptFlowService on that AppRouter", () => {
    const { ref } = boundRef("/accept-organization");
    const services = container(ref, acceptFlowDeps);

    const flow = services.get(AcceptFlowService) as unknown as { router: AppRouter };
    expect(flow.router.url).toBe("/accept-organization");
    expect(services.get(AcceptFlowService)).toBe(flow);
  });

  it("covers the encrypted-migrations scheduler, which waits for a vault navigation", () => {
    const tokens = ROUTER_BOUND_ROOT_SERVICES.map((service) => service.provide);
    expect(tokens).toContain(EncryptedMigrationsSchedulerService);
  });
});
