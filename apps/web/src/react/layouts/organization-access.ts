import {
  canAccessAccessIntelligence,
  canAccessBillingTab,
  canAccessGroupsTab,
  canAccessMembersTab,
  canAccessReportingTab,
  canAccessSettingsTab,
  canAccessVaultTab,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";

import { OrganizationLayoutAccess } from "./layout-models";

export type OrganizationAccessContext = {
  /** `FreeFamiliesPolicyService.showSponsoredFamiliesDropdown$`. */
  sponsoredFamilies: boolean;
  /** `PlatformUtilsService.isSelfHost()`. */
  selfHost: boolean;
  /** `!org.hasProvider || !provider || provider.providerStatus !== Billable`. */
  unmanaged: boolean;
  /** `Vfo1TerminologyService.enabled()` and its `iconClass('bwi-collection-shared')`. */
  vaultTerminology: { label: string; icon: OrganizationLayoutAccess["vaultIcon"] };
};

/** Evaluates every `organization-layout.component` gate once, for `organizationNavigation`. */
export function organizationLayoutAccess(
  org: Organization,
  context: OrganizationAccessContext,
): OrganizationLayoutAccess {
  return {
    accessIntelligence: canAccessAccessIntelligence(org),
    vault: canAccessVaultTab(org),
    vaultIcon: context.vaultTerminology.icon,
    vaultLabel: context.vaultTerminology.label,
    members: canAccessMembersTab(org),
    sponsoredFamilies: context.sponsoredFamilies,
    groups: canAccessGroupsTab(org),
    reporting: canAccessReportingTab(org),
    useEvents: org.useEvents,
    eventLogs: org.canAccessEventLogs || org.isOwner,
    reports: org.canAccessReports,
    billing: canAccessBillingTab(org),
    paymentAndHistory:
      !context.selfHost &&
      org.canViewBillingHistory &&
      org.canEditPaymentMethods &&
      context.unmanaged,
    integrations: org.canAccessIntegrations,
    settings: canAccessSettingsTab(org),
    owner: org.isOwner,
    policies: org.canManagePolicies,
    twoFactor: org.use2fa && org.isOwner,
    import: org.canAccessImport,
    export: org.canAccessExport,
    claimedDomains: org.canManageDomainVerification,
    sso: org.canManageSso,
    deviceApprovals: org.canManageDeviceApprovals,
    scim: org.canManageScim,
  };
}
