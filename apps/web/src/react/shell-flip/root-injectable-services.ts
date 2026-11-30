import {
  OrganizationUserApiService,
  OrganizationUserService,
} from "@bitwarden/admin-console/common";
import { SearchPipe } from "@bitwarden/angular/pipes/search.pipe";
import { UserNamePipe } from "@bitwarden/angular/pipes/user-name.pipe";
import {
  NudgesService,
  PremiumUpsellService,
  Vfo1OnboardingNudgeService,
} from "@bitwarden/angular/vault";
import {
  AccountSecurityNudgeService,
  EmptyVaultNudgeService,
  HasItemsNudgeService,
  NewAccountNudgeService,
  NewItemNudgeService,
  NoOpNudgeService,
  VaultSettingsImportNudgeService,
} from "@bitwarden/angular/vault/services/custom-nudges-services";
import { DefaultSingleNudgeService } from "@bitwarden/angular/vault/services/default-single-nudge.service";
import { VaultProfileService } from "@bitwarden/angular/vault/services/vault-profile.service";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SyncService } from "@bitwarden/common/platform/sync/sync.service";
import { DialogService } from "@bitwarden/components/dialog/dialog.contract";
import { SideNavWidthService } from "@bitwarden/components/navigation/side-nav-width.service";
import { SideNavService } from "@bitwarden/components/navigation/side-nav.service";
import { ContainerProviderInput } from "@bitwarden/react-core";
import { SendPolicyService } from "@bitwarden/send-ui/services/send-policy.service";
import { StateProvider } from "@bitwarden/state";
import { BulkDeleteService } from "@bitwarden/vault/services/bulk-delete.service";
import { NewExperienceDialogService } from "@bitwarden/vault/services/new-experience-dialog.service";
import { Vfo1TerminologyService } from "@bitwarden/vault/services/vfo1-terminology.service";
import { Vfo1TourCalloutService } from "@bitwarden/vault/services/vfo1-tour-callout.service";
import {
  GroupApiService,
  InternalGroupApiService,
} from "@bitwarden/web-vault/app/admin-console/organizations/core/services/group/group-api.service";
import { UserAdminService } from "@bitwarden/web-vault/app/admin-console/organizations/core/services/user-admin.service";
import { DeleteManagedMemberWarningService } from "@bitwarden/web-vault/app/admin-console/organizations/members/services/delete-managed-member/delete-managed-member-warning.service";
import { MemberActionsService } from "@bitwarden/web-vault/app/admin-console/organizations/members/services/member-actions/member-actions.service";
import { OrganizationMembersService } from "@bitwarden/web-vault/app/admin-console/organizations/members/services/organization-members-service/organization-members.service";
import { OrganizationBillingClient } from "@bitwarden/web-vault/app/billing/clients/organization-billing.client";
import { UnifiedUpgradePromptService } from "@bitwarden/web-vault/app/billing/individual/upgrade/services/unified-upgrade-prompt.service";
import { WebVaultExtensionPromptService } from "@bitwarden/web-vault/app/vault/services/web-vault-extension-prompt.service";
import { WelcomeDialogService } from "@bitwarden/web-vault/app/vault/services/welcome-dialog.service";

import { containerScope } from "./route-scopes/container-scope";

/**
 * `@Injectable({ providedIn: "root" })` classes that the container did not list, because Angular's
 * root injector used to create them on first `inject()`. Without the Angular compiler they have no
 * `ɵprov` factory, so the container builds them (in an injection context, for `inject()` fields).
 * Add a class here when a scoped or root service injects one that is missing.
 */
export const ROOT_INJECTABLE_SERVICE_PROVIDERS: ContainerProviderInput[] = containerScope(
  "RootInjectableServices",
  [
    { provide: Vfo1TerminologyService, useClass: Vfo1TerminologyService },
    { provide: BulkDeleteService, useClass: BulkDeleteService },
    { provide: SideNavWidthService, useClass: SideNavWidthService },
    { provide: SideNavService, useClass: SideNavService },
    { provide: PremiumUpsellService, useClass: PremiumUpsellService },
    { provide: SendPolicyService, useClass: SendPolicyService },
    { provide: OrganizationBillingClient, useClass: OrganizationBillingClient, deps: [ApiService] },
    { provide: SearchPipe, useClass: SearchPipe },
    { provide: UserNamePipe, useClass: UserNamePipe },
    {
      provide: DeleteManagedMemberWarningService,
      useClass: DeleteManagedMemberWarningService,
      deps: [StateProvider, DialogService],
    },
    { provide: GroupApiService, useClass: GroupApiService, deps: [ApiService, ConfigService] },
    {
      provide: InternalGroupApiService,
      useClass: InternalGroupApiService,
      deps: [ApiService, ConfigService],
    },
    { provide: OrganizationMembersService, useClass: OrganizationMembersService },
    // The members pages (organization and provider) and the member dialogs.
    { provide: MemberActionsService, useClass: MemberActionsService },
    {
      provide: UserAdminService,
      useClass: UserAdminService,
      deps: [OrganizationUserApiService, OrganizationUserService],
    },
    // The web vault's prompt chain (`WebVaultPromptService`) and the nudges behind it.
    { provide: WebVaultExtensionPromptService, useClass: WebVaultExtensionPromptService },
    { provide: WelcomeDialogService, useClass: WelcomeDialogService },
    { provide: NewExperienceDialogService, useClass: NewExperienceDialogService },
    { provide: Vfo1TourCalloutService, useClass: Vfo1TourCalloutService },
    { provide: VaultProfileService, useClass: VaultProfileService },
    { provide: NudgesService, useClass: NudgesService },
    {
      provide: DefaultSingleNudgeService,
      useClass: DefaultSingleNudgeService,
      deps: [StateProvider],
    },
    { provide: NoOpNudgeService, useClass: NoOpNudgeService },
    { provide: NewItemNudgeService, useClass: NewItemNudgeService },
    { provide: HasItemsNudgeService, useClass: HasItemsNudgeService },
    { provide: EmptyVaultNudgeService, useClass: EmptyVaultNudgeService },
    { provide: VaultSettingsImportNudgeService, useClass: VaultSettingsImportNudgeService },
    { provide: AccountSecurityNudgeService, useClass: AccountSecurityNudgeService },
    {
      provide: NewAccountNudgeService,
      useClass: NewAccountNudgeService,
      deps: [StateProvider, VaultProfileService, LogService],
    },
    {
      provide: Vfo1OnboardingNudgeService,
      useClass: Vfo1OnboardingNudgeService,
      deps: [StateProvider, VaultProfileService, LogService],
    },
    {
      provide: UnifiedUpgradePromptService,
      useClass: UnifiedUpgradePromptService,
      deps: [
        AccountService,
        SyncService,
        DialogService,
        OrganizationService,
        PlatformUtilsService,
        StateProvider,
        LogService,
        PremiumUpsellService,
        ConfigService,
      ],
    },
  ],
);
