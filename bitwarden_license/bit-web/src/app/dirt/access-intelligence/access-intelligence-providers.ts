import { OrganizationUserApiService } from "@bitwarden/admin-console/common";
import { safeProvider } from "@bitwarden/angular/platform/utils/safe-provider";
import { AccessIntelligenceApiService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/access-intelligence-api.service";
import {
  AccessIntelligenceDataService,
  DefaultAccessIntelligenceDataService,
  DefaultReportGenerationService,
  DefaultReportPersistenceService,
  DrawerStateService,
  LegacyRiskInsightsEncryptionService,
  ReportPersistenceFeatureFlagService,
} from "@bitwarden/bit-common/dirt/access-intelligence/services";
import { AccessReportEncryptionService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/access-report-encryption.service";
import { CipherHealthService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/cipher-health.service";
import { DefaultAccessIntelligenceApiService } from "@bitwarden/bit-common/dirt/access-intelligence/services/implementations/api/default-access-intelligence-api.service";
import { DefaultCipherHealthService } from "@bitwarden/bit-common/dirt/access-intelligence/services/implementations/domain/default-cipher-health.service";
import { DefaultDrawerStateService } from "@bitwarden/bit-common/dirt/access-intelligence/services/implementations/view/default-drawer-state.service";
import { DefaultMemberCipherMappingService } from "@bitwarden/bit-common/dirt/access-intelligence/services/implementations/domain/default-member-cipher-mapping.service";
import { FileReportPersistenceService } from "@bitwarden/bit-common/dirt/access-intelligence/services/implementations/persistence/file-report-persistence.service";
import { MemberCipherMappingService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/member-cipher-mapping.service";
import { ReportGenerationService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/report-generation.service";
import { ReportPersistenceService } from "@bitwarden/bit-common/dirt/access-intelligence/services/abstractions/report-persistence.service";
import { CriticalAppsService } from "@bitwarden/bit-common/dirt/reports/risk-insights";
import {
  AllActivitiesService,
  CriticalAppsApiService,
  MemberCipherDetailsApiService,
  PasswordHealthService,
  RiskInsightsReportService,
  SecurityTasksApiService,
} from "@bitwarden/bit-common/dirt/reports/risk-insights/services";
import { RiskInsightsApiService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/api/risk-insights-api.service";
import { RiskInsightsDataService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/view/risk-insights-data.service";
import { RiskInsightsOrchestratorService } from "@bitwarden/bit-common/dirt/reports/risk-insights/services/domain/risk-insights-orchestrator.service";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService as AccountServiceAbstraction } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileUploadService } from "@bitwarden/common/platform/abstractions/file-upload/file-upload.service";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength/password-strength.service.abstraction";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { KeyService } from "@bitwarden/key-management";
// eslint-disable-next-line no-restricted-imports
import { EncryptService, KeyGenerationService } from "@bitwarden/legacy-crypto";
import { LogService } from "@bitwarden/logging";

import { AdminTaskService } from "../../vault/services/abstractions/admin-task.abstraction";
import { DefaultAdminTaskService } from "../../vault/services/default-admin-task.service";

import { DefaultRiskOverTimeService } from "./services/default-risk-over-time.service";
import { RiskOverTimeService } from "./services/risk-over-time.service";
import { AccessIntelligenceSecurityTasksService } from "./shared/security-tasks.service";
import { AccessSecurityTasksService } from "./v2/services/abstractions/access-security-tasks.service";
import { DefaultAccessSecurityTasksService } from "./v2/services/implementations/default-access-security-tasks.service";

export const accessIntelligenceV1Providers = [
  safeProvider({
    provide: CriticalAppsApiService,
    useClass: CriticalAppsApiService,
    deps: [ApiService],
  }),
  safeProvider({
    provide: MemberCipherDetailsApiService,
    useClass: MemberCipherDetailsApiService,
    deps: [ApiService],
  }),
  safeProvider({
    provide: PasswordHealthService,
    useClass: PasswordHealthService,
    deps: [AuditService, PasswordStrengthServiceAbstraction],
  }),
  safeProvider({
    provide: LegacyRiskInsightsEncryptionService,
    deps: [KeyService, EncryptService, KeyGenerationService, LogService],
  }),
  safeProvider({
    provide: RiskInsightsReportService,
    useClass: RiskInsightsReportService,
    deps: [RiskInsightsApiService, LegacyRiskInsightsEncryptionService],
  }),
  safeProvider({
    provide: CriticalAppsService,
    useClass: CriticalAppsService,
    deps: [KeyService, EncryptService, CriticalAppsApiService],
  }),
  safeProvider({
    provide: RiskInsightsOrchestratorService,
    deps: [
      AccountServiceAbstraction,
      CipherService,
      CriticalAppsService,
      LogService,
      MemberCipherDetailsApiService,
      OrganizationService,
      PasswordHealthService,
      RiskInsightsApiService,
      RiskInsightsReportService,
      LegacyRiskInsightsEncryptionService,
    ],
  }),
  safeProvider({
    provide: RiskInsightsDataService,
    deps: [RiskInsightsOrchestratorService],
  }),
  safeProvider({
    provide: AllActivitiesService,
    useClass: AllActivitiesService,
    deps: [RiskInsightsDataService],
  }),
  safeProvider({
    provide: AccessIntelligenceSecurityTasksService,
    useClass: AccessIntelligenceSecurityTasksService,
    deps: [DefaultAdminTaskService, SecurityTasksApiService, RiskInsightsDataService],
  }),
  safeProvider({
    provide: RiskOverTimeService,
    useClass: DefaultRiskOverTimeService,
    deps: [
      RiskInsightsApiService,
      AccessReportEncryptionService,
      AccountServiceAbstraction,
      LogService,
    ],
  }),
];

export const accessIntelligenceV2Providers = [
  safeProvider({
    provide: AdminTaskService,
    useExisting: DefaultAdminTaskService,
  }),
  safeProvider({
    provide: CipherHealthService,
    useClass: DefaultCipherHealthService,
    deps: [AuditService, PasswordStrengthServiceAbstraction, ConfigService, LogService],
  }),
  safeProvider({
    provide: MemberCipherMappingService,
    useClass: DefaultMemberCipherMappingService,
    deps: [LogService],
  }),
  safeProvider({
    provide: ReportGenerationService,
    useClass: DefaultReportGenerationService,
    deps: [CipherHealthService, MemberCipherMappingService, LogService],
  }),
  safeProvider({
    provide: AccessIntelligenceApiService,
    useClass: DefaultAccessIntelligenceApiService,
    deps: [ApiService],
  }),
  safeProvider({
    provide: DefaultReportPersistenceService,
    deps: [
      RiskInsightsApiService,
      AccessReportEncryptionService,
      AccountServiceAbstraction,
      LogService,
    ],
  }),
  safeProvider({
    provide: FileReportPersistenceService,
    deps: [
      AccessIntelligenceApiService,
      AccessReportEncryptionService,
      AccountServiceAbstraction,
      LogService,
      FileUploadService,
    ],
  }),
  safeProvider({
    provide: ReportPersistenceService,
    useClass: ReportPersistenceFeatureFlagService,
    deps: [FileReportPersistenceService, DefaultReportPersistenceService, ConfigService],
  }),
  safeProvider({
    provide: AccessIntelligenceDataService,
    useClass: DefaultAccessIntelligenceDataService,
    deps: [
      ApiService,
      CipherService,
      OrganizationUserApiService,
      ReportGenerationService,
      ReportPersistenceService,
      LogService,
      ConfigService,
    ],
  }),
  safeProvider({
    provide: DrawerStateService,
    useClass: DefaultDrawerStateService,
    deps: [],
  }),
  safeProvider({
    provide: AccessSecurityTasksService,
    useClass: DefaultAccessSecurityTasksService,
    deps: [AdminTaskService, SecurityTasksApiService, AccessIntelligenceDataService],
  }),
  safeProvider({
    provide: RiskOverTimeService,
    useClass: DefaultRiskOverTimeService,
    deps: [
      RiskInsightsApiService,
      AccessReportEncryptionService,
      AccountServiceAbstraction,
      LogService,
    ],
  }),
];
