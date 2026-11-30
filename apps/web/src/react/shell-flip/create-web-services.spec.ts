import { jslibSafeProviders } from "@bitwarden/angular/services/jslib-providers";
import { LazyServiceResolver } from "@bitwarden/angular/services/lazy-service-resolver";
import {
  DialogService,
  ReactDialogService,
  ReactToastService,
  ToastService,
} from "@bitwarden/react-components";
import { ContainerProvider, ServiceContainer } from "@bitwarden/react-core";
import { webSafeProviders } from "@bitwarden/web-vault/app/core";

import { BOOTSTRAP_TOKENS } from "./bootstrap";
import { createWebServices } from "./create-web-services";
import { reactContainerProviders } from "./react-container-providers";
import { ROOT_INJECTABLE_SERVICE_PROVIDERS } from "./root-injectable-services";
import { ROUTER_BOUND_ROOT_SERVICE_PROVIDERS } from "./router-seams/router-bound-root-services";
import { webRouterSeamProviders } from "./router-seams/web-router-seams";

const tokenName = (token: unknown) =>
  String((token as { name?: string; _desc?: string }).name ?? (token as { _desc?: string })._desc);

type Def = ContainerProvider & { provide: unknown };

describe("createWebServices", () => {
  const container = createWebServices();
  const lists = [
    jslibSafeProviders,
    webSafeProviders,
    reactContainerProviders,
    webRouterSeamProviders,
    ROOT_INJECTABLE_SERVICE_PROVIDERS,
    ROUTER_BOUND_ROOT_SERVICE_PROVIDERS,
  ] as unknown as Def[][];

  it("resolves every declared dependency from the container", () => {
    const missing = new Set<string>();
    for (const def of lists.flat()) {
      for (const dep of def.deps ?? []) {
        if (!container.provides(dep)) {
          missing.add(`${tokenName(def.provide)} -> ${tokenName(dep)}`);
        }
      }
    }
    expect([...missing]).toEqual([]);
  });

  it("owns every token React's start-up needs and has one definition per token", () => {
    const missing = BOOTSTRAP_TOKENS.filter((t) => !container.has(t)).map(tokenName);
    expect(missing).toEqual([]);
    expect(new Set(container.tokens()).size).toBe(container.tokens().length);
  });

  it("only repeats a token inside one list where it already did (last one wins, as in Angular)", () => {
    const repeated = new Set<string>();
    for (const list of lists) {
      const seen = new Set<unknown>();
      for (const def of list.filter((d) => !d.multi)) {
        if (seen.has(def.provide)) {
          repeated.add(tokenName(def.provide));
        }
        seen.add(def.provide);
      }
    }
    expect([...repeated]).toEqual([]);
  });

  it("applies web overrides over the shared list, and layers over both", () => {
    const override = {
      provide: webSafeProviders.length ? (webSafeProviders[0] as Def).provide : 0,
      useValue: "layer",
    };
    const layered = createWebServices({ layers: [[override]] });
    expect(layered.get(override.provide as never) as unknown).toBe("layer");
  });

  it("gives the shared list's lazy look-ups the container itself", () => {
    expect(container.get(LazyServiceResolver)).toBe(container);
  });

  it("owns the React dialog and toast services", () => {
    expect(container.get(DialogService)).toBeInstanceOf(ReactDialogService);
    expect(container.get(ToastService)).toBeInstanceOf(ReactToastService);
  });

  it("is a ServiceContainer with the bit layer composing on top", () => {
    expect(container).toBeInstanceOf(ServiceContainer);
  });
});
