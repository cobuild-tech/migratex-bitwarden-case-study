import { ActivatedRoute, Router } from "@angular/router";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { DialogService } from "@bitwarden/components/dialog/dialog.contract";
import { ContainerProviderInput } from "@bitwarden/react-core";
import { BitReactShell } from "@bitwarden/web-react/start";
import { routerBoundRootServiceProviders } from "@bitwarden/web-vault/react/shell-flip/router-seams/router-bound-root-services";

import { ProviderWarningsService } from "../billing/providers/warnings/services/provider-warnings.service";
import { bitSafeProviders } from "../bit-providers";

import { BIT_LAYOUT_LOADERS } from "./bit-layouts";
import { BIT_PAGE_LOADERS } from "./bit-page-registry";
import { BIT_INTEGRATIONS_LAYER_PROVIDERS, BIT_ROUTE_SCOPES } from "./route-scopes";
import { bitRouteDeactivators, createBitRouteRuntime } from "./route-security";
import { WEB_ROUTES_BIT } from "./web-routes.bit";

/** Everything the commercial React build adds to the OSS shell. */
export const bitReactShell: BitReactShell = {
  tree: WEB_ROUTES_BIT,
  loaders: { ...BIT_PAGE_LOADERS, ...BIT_LAYOUT_LOADERS },
  serviceLayers: [
    bitSafeProviders as unknown as ContainerProviderInput[],
    // Module-level providers shared by the integrations page and its children.
    BIT_INTEGRATIONS_LAYER_PROVIDERS as unknown as ContainerProviderInput[],
    // Commercial root services that inject Angular's `Router` (see `ROUTER_BOUND_ROOT_SERVICES`).
    routerBoundRootServiceProviders("BitRouterBoundRootServices", [
      {
        provide: ProviderWarningsService,
        useClass: ProviderWarningsService,
        deps: [ActivatedRoute, ApiService, DialogService, I18nService, Router, SyncService],
      },
    ]),
  ],
  scopes: BIT_ROUTE_SCOPES,
  createRuntime: createBitRouteRuntime,
  deactivators: bitRouteDeactivators,
};
