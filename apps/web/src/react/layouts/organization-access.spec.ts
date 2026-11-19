import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";

import { organizationLayoutAccess } from "./organization-access";

jest.mock(
  "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction",
  () => ({
    canAccessAccessIntelligence: () => true,
    canAccessVaultTab: () => true,
    canAccessMembersTab: () => true,
    canAccessGroupsTab: () => true,
    canAccessReportingTab: () => true,
    canAccessBillingTab: () => true,
    canAccessSettingsTab: () => true,
  }),
);

const context = {
  sponsoredFamilies: false,
  selfHost: false,
  unmanaged: true,
  vaultTerminology: { label: "collections", icon: "bwi-collection-shared" as const },
};
const org = (patch: Record<string, unknown>) =>
  ({
    useEvents: false,
    canAccessEventLogs: false,
    isOwner: false,
    canAccessReports: false,
    canViewBillingHistory: true,
    canEditPaymentMethods: true,
    canAccessIntegrations: false,
    canManagePolicies: false,
    use2fa: false,
    canAccessImport: false,
    canAccessExport: false,
    canManageDomainVerification: false,
    canManageSso: false,
    canManageDeviceApprovals: false,
    canManageScim: false,
    ...patch,
  }) as unknown as Organization;

describe("organizationLayoutAccess", () => {
  it("shows event logs to owners even without the event log permission", () => {
    expect(organizationLayoutAccess(org({ isOwner: true }), context).eventLogs).toBe(true);
    expect(organizationLayoutAccess(org({ canAccessEventLogs: true }), context).eventLogs).toBe(
      true,
    );
    expect(organizationLayoutAccess(org({}), context).eventLogs).toBe(false);
  });

  it("requires owner and use2fa for two-step login", () => {
    expect(organizationLayoutAccess(org({ use2fa: true }), context).twoFactor).toBe(false);
    expect(organizationLayoutAccess(org({ isOwner: true }), context).twoFactor).toBe(false);
    expect(organizationLayoutAccess(org({ isOwner: true, use2fa: true }), context).twoFactor).toBe(
      true,
    );
  });

  it("shows payment and history only off self-host, with both permissions, for an unmanaged org", () => {
    const access = (organization: Organization, ctx = context) =>
      organizationLayoutAccess(organization, ctx).paymentAndHistory;
    expect(access(org({}))).toBe(true);
    expect(access(org({}), { ...context, selfHost: true })).toBe(false);
    expect(access(org({}), { ...context, unmanaged: false })).toBe(false);
    expect(access(org({ canViewBillingHistory: false }))).toBe(false);
    expect(access(org({ canEditPaymentMethods: false }))).toBe(false);
  });

  it("carries the sponsored families flag and the terminology label and icon through", () => {
    expect(
      organizationLayoutAccess(org({}), {
        ...context,
        sponsoredFamilies: true,
        vaultTerminology: { label: "sharedFolders", icon: "bwi-shared-folder" as never },
      }),
    ).toMatchObject({
      sponsoredFamilies: true,
      vaultLabel: "sharedFolders",
      vaultIcon: "bwi-shared-folder",
    });
  });

  it("maps the permission getters one to one", () => {
    const access = organizationLayoutAccess(
      org({
        canAccessReports: true,
        canAccessIntegrations: true,
        canManagePolicies: true,
        canAccessImport: true,
        canAccessExport: true,
        canManageDomainVerification: true,
        canManageSso: true,
        canManageDeviceApprovals: true,
        canManageScim: true,
        useEvents: true,
      }),
      context,
    );
    expect(access).toMatchObject({
      reports: true,
      integrations: true,
      policies: true,
      import: true,
      export: true,
      claimedDomains: true,
      sso: true,
      deviceApprovals: true,
      scim: true,
      useEvents: true,
    });
  });
});
