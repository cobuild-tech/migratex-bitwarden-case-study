import type { BitwardenIcon } from "@bitwarden/components";

/**
 * Pure side-nav models for the React layouts. Each function mirrors the `*ngIf` / `@if` gates of
 * the Angular layout template it replaces, so the gates can be tested without rendering. Labels
 * are i18n keys; routes are absolute hash paths.
 */

export type CoachmarkStep = "importData" | "monitorSecurity" | "switchProducts";

/** Components the layouts still host from Angular (no React port yet). */
export type NavSlot = "vault-nav" | "vault-manage-nav" | "pam-user" | "pam-org" | "free-families";

export type NavEntry =
  | {
      kind: "item";
      id: string;
      label: string;
      route: string;
      icon?: BitwardenIcon;
      /** `routerLinkActiveOptions: { exact: true }`. */
      exact?: boolean;
      /** Count text for the end slot. */
      end?: string;
      /** i18n key of the warning icon shown in the end slot (the disabled provider/org marker). */
      endWarning?: string;
      coachmark?: { step: CoachmarkStep; when?: "open" | "closed" };
    }
  | {
      kind: "group";
      id: string;
      label: string;
      route: string;
      icon?: BitwardenIcon;
      /** Forces the group open while set (the coachmark tour), like Angular's `[open]` input. */
      open?: boolean;
      children: NavEntry[];
      coachmark?: { step: CoachmarkStep; when?: "open" | "closed" };
    }
  | { kind: "section"; id: string; label: string; children: NavEntry[] }
  | { kind: "slot"; id: NavSlot };

type Item = Extract<NavEntry, { kind: "item" }>;
type Group = Extract<NavEntry, { kind: "group" }>;

const item = (entry: Omit<Item, "kind">): Item => ({ kind: "item", ...entry });
const group = (entry: Omit<Group, "kind">): Group => ({ kind: "group", ...entry });
const when = <T>(condition: boolean, ...entries: T[]): T[] => (condition ? entries : []);

// ---------------------------------------------------------------------------------------------
// Password Manager (user layout)
// ---------------------------------------------------------------------------------------------

export type UserLayoutState = {
  /** `FeatureFlag.VFO1Foundation`. */
  vfo1: boolean;
  /** `!SendPolicyService.disableSend$`. */
  sendEnabled: boolean;
  /** `PremiumSubscriptionRoutingService.getSubscriptionRoute$()`; null hides the item. */
  subscriptionRoute: string | null;
  /** `singleOrganizationPolicyApplies$`; defaults to true until loaded, which hides "Add plan". */
  singleOrgPolicyApplies: boolean;
  showEmergencyAccess: boolean;
  /** `CoachmarkService.activeStepId()`. */
  activeCoachmarkStep: string | null;
};

export function userNavigation(state: UserLayoutState): NavEntry[] {
  const send = when(
    state.sendEnabled,
    item({ id: "send", label: "send", route: "/sends", icon: "bwi-send" }),
  );
  const generator = (route: string, icon?: BitwardenIcon) =>
    item({ id: "generator", label: "generator", route, icon });

  const reports = (icon: BitwardenIcon) =>
    item({
      id: "reports",
      label: "reports",
      route: "/reports",
      icon,
      coachmark: { step: "monitorSecurity" },
    });

  if (state.vfo1) {
    return [
      { kind: "slot", id: "vault-nav" },
      {
        kind: "section",
        id: "tools",
        label: "tools",
        children: [
          reports("bwi-file-text"),
          ...send,
          generator("/tools/generator", "bwi-generate"),
        ],
      },
      {
        kind: "section",
        id: "manage",
        label: "manage",
        children: [
          { kind: "slot", id: "vault-manage-nav" },
          { kind: "slot", id: "pam-user" },
          group({
            id: "settings",
            label: "settings",
            route: "",
            icon: "bwi-cog",
            children: [
              item({ id: "account", label: "myAccount", route: "/settings/account" }),
              item({ id: "security", label: "security", route: "/settings/security" }),
              item({ id: "appearance", label: "appearance", route: "/settings/appearance" }),
              ...when(
                state.subscriptionRoute != null,
                item({
                  id: "subscription",
                  label: "subscription",
                  route: state.subscriptionRoute as string,
                }),
              ),
              ...when(
                !state.singleOrgPolicyApplies,
                item({ id: "add-plan", label: "addPlan", route: "/settings/add-plan" }),
              ),
              item({ id: "domain-rules", label: "domainRules", route: "/settings/domain-rules" }),
              ...when(
                state.showEmergencyAccess,
                item({
                  id: "emergency-access",
                  label: "emergencyAccess",
                  route: "/settings/emergency-access",
                }),
              ),
              { kind: "slot", id: "free-families" },
              // Under VFO1 the export page moved to Settings; the nav still links the tools URL.
              item({ id: "export", label: "exportNoun", route: "/tools/export" }),
            ],
          }),
        ],
      },
    ];
  }

  const importStepActive = state.activeCoachmarkStep === "importData";
  return [
    item({ id: "vault", label: "vaults", route: "/vault", icon: "bwi-vault" }),
    ...send,
    { kind: "slot", id: "pam-user" },
    group({
      id: "tools",
      label: "tools",
      route: "/tools",
      icon: "bwi-wrench",
      open: importStepActive,
      coachmark: { step: "importData", when: "closed" },
      children: [
        generator("/tools/generator"),
        item({
          id: "import",
          label: "importNoun",
          route: "/tools/import",
          coachmark: { step: "importData", when: "open" },
        }),
        item({ id: "export", label: "exportNoun", route: "/tools/export" }),
      ],
    }),
    reports("bwi-sliders"),
    group({
      id: "settings",
      label: "settings",
      route: "/settings",
      icon: "bwi-cog",
      children: [
        item({ id: "account", label: "myAccount", route: "/settings/account" }),
        item({ id: "security", label: "security", route: "/settings/security" }),
        item({ id: "appearance", label: "appearance", route: "/settings/appearance" }),
        ...when(
          state.subscriptionRoute != null,
          item({
            id: "subscription",
            label: "subscription",
            route: state.subscriptionRoute as string,
          }),
        ),
        item({ id: "domain-rules", label: "domainRules", route: "/settings/domain-rules" }),
        ...when(
          state.showEmergencyAccess,
          item({
            id: "emergency-access",
            label: "emergencyAccess",
            route: "/settings/emergency-access",
          }),
        ),
        { kind: "slot", id: "free-families" },
      ],
    }),
  ];
}

// ---------------------------------------------------------------------------------------------
// Admin Console (organization layout)
// ---------------------------------------------------------------------------------------------

/** One boolean per `*ngIf` in `organization-layout.component.html`. */
export type OrganizationLayoutAccess = {
  /** `canAccessAccessIntelligence(org)`. */
  accessIntelligence: boolean;
  /** `canAccessVaultTab(org)`. */
  vault: boolean;
  /** `'bwi-collection-shared' | vfo1Icon`. */
  vaultIcon: BitwardenIcon;
  /** `'collections' | vfo1I18n: 'sharedFolders'`. */
  vaultLabel: string;
  /** `canAccessMembersTab(org)`. */
  members: boolean;
  /** `FreeFamiliesPolicyService.showSponsoredFamiliesDropdown$`. */
  sponsoredFamilies: boolean;
  /** `canAccessGroupsTab(org)`. */
  groups: boolean;
  /** `canAccessReportingTab(org)`. */
  reporting: boolean;
  /** `org.useEvents` picks the "reporting" label over "reports". */
  useEvents: boolean;
  /** `org.canAccessEventLogs || org.isOwner`. */
  eventLogs: boolean;
  /** `org.canAccessReports`. */
  reports: boolean;
  /** `canAccessBillingTab(org)`. */
  billing: boolean;
  /** `!isSelfHost && canViewBillingHistory && canEditPaymentMethods`, and the org is unmanaged. */
  paymentAndHistory: boolean;
  /** `org.canAccessIntegrations`. */
  integrations: boolean;
  /** `canAccessSettingsTab(org)`. */
  settings: boolean;
  /** `org.isOwner`. */
  owner: boolean;
  /** `org.canManagePolicies`. */
  policies: boolean;
  /** `org.use2fa && org.isOwner`. */
  twoFactor: boolean;
  /** `org.canAccessImport`. */
  import: boolean;
  /** `org.canAccessExport`. */
  export: boolean;
  /** `org.canManageDomainVerification`. */
  claimedDomains: boolean;
  /** `org.canManageSso`. */
  sso: boolean;
  /** `org.canManageDeviceApprovals`. */
  deviceApprovals: boolean;
  /** `org.canManageScim`. */
  scim: boolean;
};

export function organizationNavigation(
  organizationId: string,
  access: OrganizationLayoutAccess,
): NavEntry[] {
  const root = `/organizations/${organizationId}`;
  const link = (id: string, label: string, path: string, extra: Partial<Item> = {}) =>
    item({ id, label, route: `${root}/${path}`, ...extra });

  return [
    ...when(
      access.accessIntelligence,
      link("access-intelligence", "accessIntelligence", "access-intelligence", {
        icon: "bwi-dashboard",
      }),
    ),
    { kind: "slot", id: "pam-org" },
    ...when(access.vault, link("vault", access.vaultLabel, "vault", { icon: access.vaultIcon })),
    ...when(
      access.members,
      access.sponsoredFamilies
        ? group({
            id: "members",
            label: "members",
            route: `${root}/members`,
            icon: "bwi-user",
            children: [
              link("members-list", "members", "members", { exact: true }),
              link("sponsored-families", "sponsoredFamilies", "members/sponsored-families"),
            ],
          })
        : link("members", "members", "members", { icon: "bwi-user" }),
    ),
    ...when(access.groups, link("groups", "groups", "groups", { icon: "bwi-users" })),
    ...when(
      access.reporting,
      group({
        id: "reporting",
        label: access.useEvents ? "reporting" : "reports",
        route: `${root}/reporting`,
        icon: "bwi-sliders",
        children: [
          ...when(access.eventLogs, link("events", "eventLogs", "reporting/events")),
          ...when(access.reports, link("reports", "reports", "reporting/reports")),
        ],
      }),
    ),
    ...when(
      access.billing,
      group({
        id: "billing",
        label: "billing",
        route: `${root}/billing`,
        icon: "bwi-billing",
        children: [
          link("subscription", "subscription", "billing/subscription"),
          ...when(
            access.paymentAndHistory,
            link("payment-details", "paymentDetails", "billing/payment-details"),
            link("history", "billingHistory", "billing/history"),
          ),
        ],
      }),
    ),
    ...when(
      access.integrations,
      link("integrations", "integrations", "integrations", { icon: "bwi-msp" }),
    ),
    ...when(
      access.settings,
      group({
        id: "settings",
        label: "settings",
        route: `${root}/settings`,
        icon: "bwi-cog",
        children: [
          ...when(access.owner, link("account", "organizationInfo", "settings/account")),
          ...when(access.policies, link("policies", "policies", "settings/policies")),
          ...when(access.twoFactor, link("two-factor", "twoStepLogin", "settings/two-factor")),
          ...when(access.import, link("import", "importNoun", "settings/tools/import")),
          ...when(access.export, link("export", "exportNoun", "settings/tools/export")),
          ...when(
            access.claimedDomains,
            link("domains", "claimedDomains", "settings/domain-verification"),
          ),
          ...when(access.sso, link("sso", "singleSignOn", "settings/sso")),
          ...when(
            access.deviceApprovals,
            link("device-approvals", "deviceApprovals", "settings/device-approvals"),
          ),
          ...when(access.scim, link("scim", "scim", "settings/scim")),
        ],
      }),
    ),
  ];
}

// ---------------------------------------------------------------------------------------------
// Provider Portal (providers layout, u27 handoff)
// ---------------------------------------------------------------------------------------------

export type ProviderLayoutAccess = {
  /** `provider.providerType === ProviderType.BusinessUnit`: swaps the logo and clients label. */
  businessUnit: boolean;
  /** `provider.enabled`: a disabled provider keeps the link and gets a warning icon. */
  enabled: boolean;
  /** `provider.canManageUsers || provider.canAccessEventLogs` (`showManageTab`). */
  manage: boolean;
  /** `provider.useEvents`. */
  useEvents: boolean;
  /** `provider.isProviderAdmin`: gates both Billing and Settings. */
  admin: boolean;
};

export function providerNavigation(providerId: string, access: ProviderLayoutAccess): NavEntry[] {
  const root = `/providers/${providerId}`;
  const link = (id: string, label: string, path: string, extra: Partial<Item> = {}) =>
    item({ id, label, route: `${root}/${path}`, ...extra });

  return [
    link("clients", access.businessUnit ? "businessUnits" : "clients", "clients", {
      icon: "bwi-provider",
      endWarning: access.enabled ? undefined : "providerIsDisabled",
    }),
    ...when(
      access.manage,
      group({
        id: "manage",
        label: "manage",
        route: `${root}/manage`,
        icon: "bwi-sliders",
        children: [
          // Members is not gated separately: the group itself needs manageUsers or eventLogs.
          link("members", "members", "manage/members"),
          ...when(access.useEvents, link("events", "eventLogs", "manage/events")),
        ],
      }),
    ),
    ...when(
      access.admin,
      group({
        id: "billing",
        label: "billing",
        route: `${root}/billing`,
        icon: "bwi-billing",
        children: [
          link("subscription", "subscription", "billing/subscription"),
          link("payment-details", "paymentDetails", "billing/payment-details"),
          link("history", "billingHistory", "billing/history"),
        ],
      }),
    ),
    ...when(access.admin, link("settings", "settings", "settings", { icon: "bwi-cog" })),
  ];
}

// ---------------------------------------------------------------------------------------------
// Secrets Manager (sm-navigation, u26 handoff)
// ---------------------------------------------------------------------------------------------

export type SmNavigationState = {
  organizationId: string;
  /** `org.enabled`. */
  enabled: boolean;
  /** `org.isAdmin`. */
  admin: boolean;
  /**
   * The last counts received. Counts are only fetched while the org is enabled, so selecting a
   * disabled org keeps the previous org's counts in memory (the stale-counts quirk); the end slot
   * itself is hidden for disabled orgs, so they are never shown there.
   */
  counts?: { projects?: number; secrets?: number; serviceAccounts?: number };
};

export function secretsManagerNavigation(state: SmNavigationState): NavEntry[] {
  const root = `/sm/${state.organizationId}`;
  const count = (value: number | undefined) =>
    state.enabled ? (value == null ? "" : String(value)) : undefined;
  const link = (id: string, label: string, path: string, extra: Partial<Item> = {}) =>
    item({ id, label, route: `${root}/${path}`, ...extra });

  return [
    link("projects", "projects", "projects", {
      icon: "bwi-collection",
      end: count(state.counts?.projects),
    }),
    link("secrets", "secrets", "secrets", { icon: "bwi-key", end: count(state.counts?.secrets) }),
    link("machine-accounts", "machineAccounts", "machine-accounts", {
      icon: "bwi-wrench",
      end: count(state.counts?.serviceAccounts),
    }),
    link("integrations", "integrations", "integrations", { icon: "bwi-msp" }),
    ...when(state.admin, link("trash", "trash", "trash", { icon: "bwi-trash" })),
    ...when(
      state.admin,
      group({
        id: "settings",
        label: "settings",
        route: `${root}/settings/import`,
        icon: "bwi-cog",
        children: [
          link("import", "importNoun", "settings/import"),
          link("export", "exportNoun", "settings/export"),
        ],
      }),
    ),
  ];
}
