import { OrganizationUserApiService } from "@bitwarden/admin-console/common";
import { OrganizationAuthRequestApiService } from "@bitwarden/bit-common/admin-console/auth-requests/organization-auth-request-api.service";
import { OrganizationAuthRequestService } from "@bitwarden/bit-common/admin-console/auth-requests/organization-auth-request.service";
import { AccessReportEncryptionService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/access-report-encryption.service";
import {
  ApplicationVersioningService,
  DefaultAccessReportEncryptionService,
  ReportVersioningService,
  SummaryVersioningService,
} from "@bitwarden/bit-common/dirt/access-intelligence/services";
import { OrganizationIntegrationApiService } from "@bitwarden/bit-common/dirt/organization-integrations/services/organization-integration-api.service";
import { OrganizationIntegrationConfigurationApiService } from "@bitwarden/bit-common/dirt/organization-integrations/services/organization-integration-configuration-api.service";
import { OrganizationIntegrationService } from "@bitwarden/bit-common/dirt/organization-integrations/services/organization-integration-service";
import { IntegrationStateService } from "@bitwarden/bit-common/dirt/organization-integrations/shared/integration-state.service";
import {
  RiskInsightsApiService,
  SecurityTasksApiService,
} from "@bitwarden/bit-common/dirt/reports/risk-insights/services";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { KeyService } from "@bitwarden/key-management";
// eslint-disable-next-line no-restricted-imports
import {
  EncryptService,
  KeyGenerationService,
  LegacyCompatKeyService,
} from "@bitwarden/legacy-crypto";
import { LogService } from "@bitwarden/logging";
import { ContainerProviderInput } from "@bitwarden/react-core";
import {
  containerProviders,
  containerScope,
} from "@bitwarden/web-vault/react/shell-flip/route-scopes/container-scope";

import {
  accessIntelligenceV1Providers,
  accessIntelligenceV2Providers,
} from "../dirt/access-intelligence/access-intelligence-providers";
import { AccessIntelligenceCoachmarkService } from "../dirt/access-intelligence/onboarding/access-intelligence-coachmark.service";
import { OnboardingService } from "../dirt/access-intelligence/onboarding/services/onboarding.service";
import { OrganizationIntegrationsResolver } from "../dirt/organization-integrations/organization-integrations.resolver";
import { OrganizationIntegrationsState } from "../dirt/organization-integrations/organization-integrations.state";
import { AccessRulesService } from "../pam/services/access-rules.service";
import { DefaultAdminTaskService } from "../vault/services/default-admin-task.service";

/**
 * `AccessIntelligenceModule`'s providers, which both access-intelligence pages (v1 and v2) used
 * alongside their route providers. Built per page mount, as the lazy module's injector was per
 * route load.
 */
const accessIntelligenceModuleProviders = (): ContainerProviderInput[] => [
  ...containerProviders([
    { provide: RiskInsightsApiService, deps: [ApiService] },
    { provide: SecurityTasksApiService, deps: [ApiService] },
    { provide: DefaultAdminTaskService, deps: [ApiService] },
    { provide: ReportVersioningService, deps: [LogService] },
    { provide: ApplicationVersioningService, deps: [LogService] },
    { provide: SummaryVersioningService, deps: [LogService] },
    {
      provide: AccessReportEncryptionService,
      useClass: DefaultAccessReportEncryptionService,
      deps: [
        KeyService,
        EncryptService,
        KeyGenerationService,
        ReportVersioningService,
        ApplicationVersioningService,
        SummaryVersioningService,
        LogService,
      ],
    },
  ]),
  ...containerScope("access-intelligence", [
    { provide: OnboardingService, useClass: OnboardingService },
    { provide: AccessIntelligenceCoachmarkService, useClass: AccessIntelligenceCoachmarkService },
  ]),
];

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
  AccessRulesPage: containerScope("pam-access-rules", [
    { provide: AccessRulesService, useClass: AccessRulesService },
  ]),

  // access-intelligence-routing: organizations/:organizationId/access-intelligence, flag on
  // (route `providers: v2Providers`).
  AccessIntelligencePage: [
    ...accessIntelligenceModuleProviders(),
    ...containerProviders(accessIntelligenceV2Providers),
  ],
  // access-intelligence-routing: same url, flag off (route `providers: v1Providers`).
  RiskInsightsPage: [
    ...accessIntelligenceModuleProviders(),
    ...containerProviders(accessIntelligenceV1Providers),
  ],

  // organization-integrations-routing: organizations/:organizationId/integrations (route
  // `providers: [OrganizationIntegrationsResolver]`). The resolver is built here; the four
  // module-level services it needs are `BIT_INTEGRATIONS_LAYER_PROVIDERS`, which must live in the
  // container layer because the child integration pages share them.
  AdminConsoleIntegrationsPage: containerScope("organization-integrations", [
    {
      provide: OrganizationIntegrationsResolver,
      useClass: OrganizationIntegrationsResolver,
      deps: [
        OrganizationService,
        AccountService,
        ConfigService,
        OrganizationIntegrationService,
        IntegrationStateService,
      ],
    },
  ]),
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
