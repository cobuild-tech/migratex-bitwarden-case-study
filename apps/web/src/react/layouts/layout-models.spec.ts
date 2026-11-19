import {
  NavEntry,
  OrganizationLayoutAccess,
  organizationNavigation,
  providerNavigation,
  secretsManagerNavigation,
  userNavigation,
  UserLayoutState,
} from "./layout-models";

const ids = (entries: NavEntry[]): string[] =>
  entries.map((entry) => (entry.kind === "slot" ? `slot:${entry.id}` : entry.id));
const find = (entries: NavEntry[], id: string): NavEntry | undefined =>
  entries.find((entry) => entry.kind !== "slot" && entry.id === id);
const childIds = (entry: NavEntry | undefined): string[] =>
  entry != null && "children" in entry ? ids(entry.children) : [];

describe("userNavigation", () => {
  const base: UserLayoutState = {
    vfo1: false,
    sendEnabled: true,
    subscriptionRoute: "/settings/subscription/premium",
    singleOrgPolicyApplies: true,
    showEmergencyAccess: true,
    activeCoachmarkStep: null,
  };

  it("builds the legacy nav in the Angular order", () => {
    expect(ids(userNavigation(base))).toEqual([
      "vault",
      "send",
      "slot:pam-user",
      "tools",
      "reports",
      "settings",
    ]);
  });

  it("hides Send when the policy disables it", () => {
    expect(ids(userNavigation({ ...base, sendEnabled: false }))).not.toContain("send");
    expect(ids(userNavigation({ ...base, sendEnabled: false, vfo1: true }))).toEqual([
      "slot:vault-nav",
      "tools",
      "manage",
    ]);
  });

  it("opens the legacy Tools group only while the import step is active", () => {
    const tools = (state: Partial<UserLayoutState>) =>
      find(userNavigation({ ...base, ...state }), "tools");
    expect(tools({})).toMatchObject({ open: false });
    expect(tools({ activeCoachmarkStep: "importData" })).toMatchObject({ open: true });
    expect(tools({ activeCoachmarkStep: "monitorSecurity" })).toMatchObject({ open: false });
  });

  it("anchors the import coachmark on the group when collapsed and on the item when open", () => {
    const tools = find(userNavigation(base), "tools");
    expect(tools).toMatchObject({ coachmark: { step: "importData", when: "closed" } });
    const importItem = tools?.kind === "group" ? find(tools.children, "import") : undefined;
    expect(importItem).toMatchObject({ coachmark: { step: "importData", when: "open" } });
  });

  it("anchors the monitorSecurity coachmark on Reports in both layouts", () => {
    for (const vfo1 of [false, true]) {
      const nav = userNavigation({ ...base, vfo1 });
      const reports = vfo1
        ? find((find(nav, "tools") as { children: NavEntry[] }).children, "reports")
        : find(nav, "reports");
      expect(reports).toMatchObject({ coachmark: { step: "monitorSecurity" } });
    }
  });

  it("shows Add plan only under VFO1 and only when a single-org policy does not apply", () => {
    const settings = (state: Partial<UserLayoutState>) => {
      const manage = find(userNavigation({ ...base, ...state }), "manage");
      return childIds(manage?.kind === "section" ? find(manage.children, "settings") : undefined);
    };
    // The legacy Settings group never has Add plan.
    expect(
      childIds(find(userNavigation({ ...base, singleOrgPolicyApplies: false }), "settings")),
    ).not.toContain("add-plan");
    expect(settings({ vfo1: true, singleOrgPolicyApplies: true })).not.toContain("add-plan");
    expect(settings({ vfo1: true, singleOrgPolicyApplies: false })).toContain("add-plan");
  });

  it("drops the subscription and emergency access items when unavailable", () => {
    const nav = userNavigation({ ...base, subscriptionRoute: null, showEmergencyAccess: false });
    expect(childIds(find(nav, "settings"))).toEqual([
      "account",
      "security",
      "appearance",
      "domain-rules",
      "slot:free-families",
    ]);
  });

  it("keeps Export out of the legacy Settings group and under VFO1 Settings", () => {
    expect(childIds(find(userNavigation(base), "settings"))).not.toContain("export");
    const manage = find(userNavigation({ ...base, vfo1: true }), "manage");
    const settings = manage?.kind === "section" ? find(manage.children, "settings") : undefined;
    expect(childIds(settings).at(-1)).toBe("export");
    expect(settings).toMatchObject({ route: "" });
  });
});

describe("organizationNavigation", () => {
  const none: OrganizationLayoutAccess = {
    accessIntelligence: false,
    vault: false,
    vaultIcon: "bwi-collection-shared",
    vaultLabel: "collections",
    members: false,
    sponsoredFamilies: false,
    groups: false,
    reporting: false,
    useEvents: false,
    eventLogs: false,
    reports: false,
    billing: false,
    paymentAndHistory: false,
    integrations: false,
    settings: false,
    owner: false,
    policies: false,
    twoFactor: false,
    import: false,
    export: false,
    claimedDomains: false,
    sso: false,
    deviceApprovals: false,
    scim: false,
  };
  const all: OrganizationLayoutAccess = Object.fromEntries(
    Object.entries(none).map(([key, value]) => [key, typeof value === "boolean" ? true : value]),
  ) as OrganizationLayoutAccess;

  it("renders only the PAM slot when nothing is accessible", () => {
    expect(ids(organizationNavigation("o1", none))).toEqual(["slot:pam-org"]);
  });

  it("renders every entry in order for a full-access owner", () => {
    expect(ids(organizationNavigation("o1", all))).toEqual([
      "access-intelligence",
      "slot:pam-org",
      "vault",
      "members",
      "groups",
      "reporting",
      "billing",
      "integrations",
      "settings",
    ]);
  });

  it("uses absolute organization routes", () => {
    const nav = organizationNavigation("o1", all);
    expect(find(nav, "vault")).toMatchObject({ route: "/organizations/o1/vault" });
    expect(childIds(find(nav, "settings"))).toEqual([
      "account",
      "policies",
      "two-factor",
      "import",
      "export",
      "domains",
      "sso",
      "device-approvals",
      "scim",
    ]);
  });

  it("swaps the vault label and icon for the vfo1 terminology", () => {
    expect(
      find(
        organizationNavigation("o1", {
          ...none,
          vault: true,
          vaultLabel: "sharedFolders",
          vaultIcon: "bwi-shared-folder",
        }),
        "vault",
      ),
    ).toMatchObject({ label: "sharedFolders", icon: "bwi-shared-folder" });
  });

  it("makes Members a group only for the sponsored families dropdown, exact on the list item", () => {
    expect(find(organizationNavigation("o1", { ...none, members: true }), "members")).toMatchObject(
      { kind: "item", icon: "bwi-user" },
    );
    const members = find(
      organizationNavigation("o1", { ...none, members: true, sponsoredFamilies: true }),
      "members",
    );
    expect(members).toMatchObject({ kind: "group" });
    expect(members?.kind === "group" ? members.children : []).toEqual([
      expect.objectContaining({ id: "members-list", exact: true }),
      expect.objectContaining({
        id: "sponsored-families",
        route: "/organizations/o1/members/sponsored-families",
      }),
    ]);
  });

  it("labels the reporting group by useEvents and gates its children independently", () => {
    const reporting = (patch: Partial<OrganizationLayoutAccess>) =>
      find(organizationNavigation("o1", { ...none, reporting: true, ...patch }), "reporting");
    expect(reporting({})).toMatchObject({ label: "reports" });
    expect(reporting({ useEvents: true })).toMatchObject({ label: "reporting" });
    expect(childIds(reporting({ eventLogs: true }))).toEqual(["events"]);
    expect(childIds(reporting({ reports: true }))).toEqual(["reports"]);
    expect(childIds(reporting({ eventLogs: true, reports: true }))).toEqual(["events", "reports"]);
  });

  it("always lists Subscription in Billing and gates payment and history together", () => {
    const billing = (paymentAndHistory: boolean) =>
      childIds(
        find(
          organizationNavigation("o1", { ...none, billing: true, paymentAndHistory }),
          "billing",
        ),
      );
    expect(billing(false)).toEqual(["subscription"]);
    expect(billing(true)).toEqual(["subscription", "payment-details", "history"]);
  });

  it("shows Integrations independently of the other tabs", () => {
    expect(ids(organizationNavigation("o1", { ...none, integrations: true }))).toEqual([
      "slot:pam-org",
      "integrations",
    ]);
  });
});

describe("providerNavigation", () => {
  const full = { businessUnit: false, enabled: true, manage: true, useEvents: true, admin: true };

  it("renders the full provider nav", () => {
    expect(ids(providerNavigation("p1", full))).toEqual([
      "clients",
      "manage",
      "billing",
      "settings",
    ]);
  });

  it("labels clients as business units for a business unit provider", () => {
    expect(
      find(providerNavigation("p1", { ...full, businessUnit: true }), "clients"),
    ).toMatchObject({ label: "businessUnits" });
    expect(find(providerNavigation("p1", full), "clients")).toMatchObject({ label: "clients" });
  });

  it("keeps the clients link live and adds a warning icon for a disabled provider", () => {
    const clients = find(providerNavigation("p1", { ...full, enabled: false }), "clients");
    expect(clients).toMatchObject({ kind: "item", endWarning: "providerIsDisabled" });
    expect(clients).not.toHaveProperty("disabled");
    expect(find(providerNavigation("p1", full), "clients")).toMatchObject({
      endWarning: undefined,
    });
  });

  it("gates Manage on the tab flag, Members always, Event logs on useEvents", () => {
    expect(ids(providerNavigation("p1", { ...full, manage: false }))).not.toContain("manage");
    const manage = (useEvents: boolean) =>
      childIds(find(providerNavigation("p1", { ...full, useEvents }), "manage"));
    expect(manage(true)).toEqual(["members", "events"]);
    expect(manage(false)).toEqual(["members"]);
  });

  it("hides Billing and Settings together for non-admins", () => {
    expect(ids(providerNavigation("p1", { ...full, admin: false }))).toEqual(["clients", "manage"]);
    expect(childIds(find(providerNavigation("p1", full), "billing"))).toEqual([
      "subscription",
      "payment-details",
      "history",
    ]);
  });
});

describe("secretsManagerNavigation", () => {
  const state = {
    organizationId: "o1",
    enabled: true,
    admin: true,
    counts: { projects: 3, secrets: 12, serviceAccounts: 0 },
  };

  it("shows counts for an enabled org, including a zero count", () => {
    const nav = secretsManagerNavigation(state);
    expect(find(nav, "projects")).toMatchObject({ end: "3" });
    expect(find(nav, "secrets")).toMatchObject({ end: "12" });
    expect(find(nav, "machine-accounts")).toMatchObject({ end: "0" });
  });

  it("renders an empty end slot before counts load", () => {
    expect(
      find(secretsManagerNavigation({ ...state, counts: undefined }), "projects"),
    ).toMatchObject({ end: "" });
  });

  it("hides the end slot for a disabled org even when stale counts are held", () => {
    const nav = secretsManagerNavigation({ ...state, enabled: false });
    for (const id of ["projects", "secrets", "machine-accounts"]) {
      expect(find(nav, id)).toMatchObject({ end: undefined });
    }
  });

  it("shows Trash and Settings for admins only", () => {
    expect(ids(secretsManagerNavigation(state))).toEqual([
      "projects",
      "secrets",
      "machine-accounts",
      "integrations",
      "trash",
      "settings",
    ]);
    expect(ids(secretsManagerNavigation({ ...state, admin: false }))).toEqual([
      "projects",
      "secrets",
      "machine-accounts",
      "integrations",
    ]);
    expect(find(secretsManagerNavigation(state), "settings")).toMatchObject({
      route: "/sm/o1/settings/import",
    });
  });
});
