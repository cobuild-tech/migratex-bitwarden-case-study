import { StaticProvider } from "@angular/core";

import { OrganizationUserApiService } from "@bitwarden/admin-console/common";
import { OrganizationAuthRequestApiService } from "@bitwarden/bit-common/admin-console/auth-requests/organization-auth-request-api.service";
import { OrganizationAuthRequestService } from "@bitwarden/bit-common/admin-console/auth-requests/organization-auth-request.service";
import { OrganizationIntegrationApiService } from "@bitwarden/bit-common/dirt/organization-integrations/services/organization-integration-api.service";
import { OrganizationIntegrationConfigurationApiService } from "@bitwarden/bit-common/dirt/organization-integrations/services/organization-integration-configuration-api.service";
import { OrganizationIntegrationService } from "@bitwarden/bit-common/dirt/organization-integrations/services/organization-integration-service";
import { IntegrationStateService } from "@bitwarden/bit-common/dirt/organization-integrations/shared/integration-state.service";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { KeyService } from "@bitwarden/key-management";
// eslint-disable-next-line no-restricted-imports
import { EncryptService, LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { ContainerProviderInput } from "@bitwarden/react-core";
import {
  angularRouteScope,
  containerProviders,
} from "@bitwarden/web-vault/react/shell-flip/route-scopes/angular-route-scope";

import {
  accessIntelligenceV1Providers,
  accessIntelligenceV2Providers,
} from "../dirt/access-intelligence/access-intelligence-providers";
import { OrganizationIntegrationsResolver } from "../dirt/organization-integrations/organization-integrations.resolver";
import { OrganizationIntegrationsState } from "../dirt/organization-integrations/organization-integrations.state";
import { AccessRulesService } from "../pam/services/access-rules.service";

/**
 * Per-page services of the licensed pages, keyed by page id (`BIT_PAGE_LOADERS` names). Merge with
 * `WEB_ROUTE_SCOPES`: `{ ...WEB_ROUTE_SCOPES, ...BIT_ROUTE_SCOPES }`.
 */
export const BIT_ROUTE_SCOPES: Record<string, ContainerProviderInput[]> = {
  // organizations-routing: organizations/:organizationId/settings/device-approvals
  // (`deviceApprovalsReactProviders`, mirrors `deviceApprovalsProviders` of the Angular component;
  // plain container providers, no router involved).
  DeviceApprovalsPage: containerProviders([
    { provide: OrganizationAuthRequestApiService, deps: [ApiService] },
    {
      provide: OrganizationAuthRequestService,
      deps: [
        OrganizationAuthRequestApiService,
        KeyService,
        LegacyCompatKeyService,
        EncryptService,
        OrganizationUserApiService,
        AccountService,
      ],
    },
  ]),

  // pam-routing: organizations/:organizationId/pam/access-rules (`accessRulesReactProviders`).
  AccessRulesPage: angularRouteScope("pam-access-rules", [
    { provide: AccessRulesService, useClass: AccessRulesService },
  ] as StaticProvider[]),

  // access-intelligence-routing: organizations/:organizationId/access-intelligence, flag on
  // (route `providers: v2Providers`).
  AccessIntelligencePage: containerProviders(accessIntelligenceV2Providers),
  // access-intelligence-routing: same url, flag off (route `providers: v1Providers`).
  RiskInsightsPage: containerProviders(accessIntelligenceV1Providers),

  // organization-integrations-routing: organizations/:organizationId/integrations (route
  // `providers: [OrganizationIntegrationsResolver]`). The resolver is built here; the four
  // module-level services it needs are `BIT_INTEGRATIONS_LAYER_PROVIDERS`, which must live in the
  // container layer because the child integration pages share them.
  AdminConsoleIntegrationsPage: angularRouteScope("organization-integrations", [
    { provide: OrganizationIntegrationsResolver, useClass: OrganizationIntegrationsResolver },
  ] as StaticProvider[]),
};

/**
 * `OrganizationIntegrationsModule`'s providers. They were module-level, shared by the integrations
 * page and its child pages (single-sign-on, user-provisioning, event-management), so they belong
 * in the bit container layer (`createWebServices({ layers })`), not in one page's scope.
 */
export const BIT_INTEGRATIONS_LAYER_PROVIDERS: ContainerProviderInput[] = containerProviders([
  { provide: OrganizationIntegrationApiService, deps: [ApiService] },
  { provide: OrganizationIntegrationConfigurationApiService, deps: [ApiService] },
  {
    provide: OrganizationIntegrationService,
    deps: [OrganizationIntegrationApiService, OrganizationIntegrationConfigurationApiService],
  },
  {
    provide: IntegrationStateService,
    useFactory: () => new OrganizationIntegrationsState(),
    deps: [],
  },
]);
