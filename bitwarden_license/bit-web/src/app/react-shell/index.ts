import { ContainerProviderInput } from "@bitwarden/react-core";
import { BitReactShell } from "@bitwarden/web-react/start";

import { bitSafeProviders } from "../bit-providers";
import bitTree from "../web-route-tree.bit.json";

import { BIT_LAYOUT_LOADERS } from "./bit-layouts";
import { BIT_PAGE_LOADERS } from "./bit-page-registry";
import { BIT_INTEGRATIONS_LAYER_PROVIDERS, BIT_ROUTE_SCOPES } from "./route-scopes";
import { bitRouteDeactivators, createBitRouteRuntime } from "./route-security";

/** Everything the commercial React build adds to the OSS shell. */
export const bitReactShell: BitReactShell = {
  tree: bitTree as BitReactShell["tree"],
  loaders: { ...BIT_PAGE_LOADERS, ...BIT_LAYOUT_LOADERS },
  serviceLayers: [
    bitSafeProviders as unknown as ContainerProviderInput[],
    // Module-level providers shared by the integrations page and its children.
    BIT_INTEGRATIONS_LAYER_PROVIDERS as unknown as ContainerProviderInput[],
  ],
  scopes: BIT_ROUTE_SCOPES,
  createRuntime: createBitRouteRuntime,
  deactivators: bitRouteDeactivators,
};
