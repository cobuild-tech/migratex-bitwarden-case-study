import { jslibSafeProviders } from "@bitwarden/angular/services/jslib-providers";
import { LazyServiceResolver } from "@bitwarden/angular/services/lazy-service-resolver";
import { DialogService, ToastService } from "@bitwarden/components";
import { ContainerProvider, ServiceContainer } from "@bitwarden/react-core";
import { webSafeProviders } from "@bitwarden/web-vault/app/core";

import { BOOTSTRAP_TOKENS } from "./bootstrap";
import { createWebServices } from "./create-web-services";
import { bridgeContainerProviders } from "./headless-angular-host";
import { webRouterSeamProviders } from "./router-seams/web-router-seams";

/**
 * Tokens the container deliberately leaves to the headless Angular host. Each one is an
 * Angular-runtime service (CL dialogs/toasts, `Router`, the Angular logging recorder, the key
 * management dialog module). Anything else that goes unresolved is a hole in the container.
 */
const HOST_TOKEN_NAMES = new Set([
  "DialogService",
  "ToastService",
  "FlightRecorderService",
  "FlightRecorderLogRecorderService",
  "UserCryptoDialogService",
  "UserKeyRotationService",
]);

const tokenName = (token: unknown) =>
  String((token as { name?: string; _desc?: string }).name ?? (token as { _desc?: string })._desc);

type Def = ContainerProvider & { provide: unknown };

describe("createWebServices", () => {
  const container = createWebServices();
  const lists = [
    jslibSafeProviders,
    webSafeProviders,
    webRouterSeamProviders,
  ] as unknown as Def[][];

  it("resolves every dependency from the container, except the named Angular host tokens", () => {
    const missing = new Set<string>();
    for (const def of lists.flat()) {
      for (const dep of def.deps ?? []) {
        if (!container.has(dep) && !HOST_TOKEN_NAMES.has(tokenName(dep))) {
          missing.add(`${tokenName(def.provide)} -> ${tokenName(dep)}`);
        }
      }
    }
    expect([...missing]).toEqual([]);
  });

  it("builds every token React's start-up needs, or leaves it to the host", () => {
    const missing = BOOTSTRAP_TOKENS.filter((t) => !container.has(t)).map(tokenName);
    // Both are Angular classes the headless host provides: the scheduler needs the Angular Router,
    // and VersionService is `providedIn: "root"`.
    expect(missing.sort()).toEqual(["EncryptedMigrationsSchedulerService", "VersionService"]);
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
    expect([...repeated]).toEqual(["ActionsService"]);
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

  it("keeps the Angular bridge from re-entering the container for host-owned tokens", () => {
    const hostOwned = new Set(container.hostResolvedProviders().map((d) => d.provide));
    expect(hostOwned.size).toBeGreaterThan(0);
    const providers = bridgeContainerProviders(container) as {
      provide: unknown;
      useFactory?: unknown;
    }[];
    for (const p of providers) {
      if (hostOwned.has(p.provide)) {
        expect(p.useFactory).toBeUndefined();
      }
    }
    expect(providers.filter((p) => p.useFactory).length).toBe(
      container.tokens().length - hostOwned.size,
    );
  });

  it("does not provide the Angular-only CL services itself", () => {
    expect(container.has(DialogService)).toBe(false);
    expect(container.has(ToastService)).toBe(false);
  });

  it("is a ServiceContainer with the bit layer composing on top", () => {
    expect(container).toBeInstanceOf(ServiceContainer);
  });
});
