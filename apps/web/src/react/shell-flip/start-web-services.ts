import { ServiceContainer } from "@bitwarden/react-core";

import { bootstrap } from "./bootstrap";
import { CreateWebServicesOptions, createWebServices } from "./create-web-services";

export interface StartedWebServices {
  /** The one service graph. Hand it to `ServicesProvider`. */
  services: ServiceContainer;
}

/**
 * Build the framework-free container, then run the start-up steps. `main.tsx` awaits this before
 * the first render. Pass the commercial
 * layer through `options.layers`, e.g. via `createBitWebServices`' provider list.
 */
export async function startWebServices(
  options: CreateWebServicesOptions = {},
): Promise<StartedWebServices> {
  const services = createWebServices(options);
  await bootstrap(services);
  return { services };
}
