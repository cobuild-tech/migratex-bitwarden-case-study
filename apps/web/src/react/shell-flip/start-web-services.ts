import { DeferredServiceLocator, ServiceContainer } from "@bitwarden/react-core";

import { bootstrap } from "./bootstrap";
import { CreateWebServicesOptions, createWebServices } from "./create-web-services";
import { createHeadlessAngularHost, HeadlessAngularHost } from "./headless-angular-host";

export interface StartedWebServices {
  /** The one service graph. Hand it to `ServicesProvider`. */
  services: ServiceContainer;
  host: HeadlessAngularHost;
}

/**
 * Build the container, bring up the headless Angular host that backs it (option A), then run the
 * start-up steps. `main.tsx` (package h) awaits this before the first render. Pass the commercial
 * layer through `options.layers`, e.g. via `createBitWebServices`' provider list.
 */
export async function startWebServices(
  options: Omit<CreateWebServicesOptions, "host"> = {},
): Promise<StartedWebServices> {
  const hostRef = new DeferredServiceLocator();
  const services = createWebServices({ ...options, host: hostRef });
  const host = await createHeadlessAngularHost(services);
  hostRef.set(host.locator);
  services.setInjectionContext((create) => host.runInContext(create));
  await bootstrap(services);
  return { services, host };
}
