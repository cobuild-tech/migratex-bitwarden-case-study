/**
 * Every web vault route group from the migration's route map (.migration/plan.md), tagged with
 * the unit that ports it, and what the web vault does there when logged out. The expectations were
 * recorded from the Angular build with `SMOKE_DISCOVER=1` (.migration/units/u03-characterization-e2e.md);
 * since u32 the React build is the only baseline, and the intended u31 differences are folded in.
 *
 * Ids in paths are placeholders. Logged out, no guard reads them. Logged in, they are replaced
 * with SMOKE_ORG_ID and SMOKE_PROVIDER_ID (see `resolveHash`).
 */
export type Access = "anonymous" | "guarded";

export type SmokeRoute = {
  hash: string;
  unit: string;
  access: Access;
  /** Where the router settles, logged out. */
  landsOn: string;
  /** The visible `h1`, logged out. */
  heading?: string;
  /** The document title, logged out, when the route sets one. */
  title?: string;
  /**
   * The URL deepLinkGuard saves to return to after login, or null. A guarded route saves its
   * own path, or the child it redirects to; a route without deepLinkGuard saves nothing.
   */
  deepLink: string | null;
  /** Errors the Angular page itself logs, logged out. Kept for parity. */
  knownErrors?: RegExp[];
  /** False when the app never renders past its boot spinner. */
  boots?: boolean;
};

export const PLACEHOLDER_ORG_ID = "00000000-0000-4000-8000-000000000001";
export const PLACEHOLDER_PROVIDER_ID = "00000000-0000-4000-8000-000000000002";

const ORG = `#/organizations/${PLACEHOLDER_ORG_ID}`;
const PROVIDER = `#/providers/${PLACEHOLDER_PROVIDER_ID}`;
const SM_ORG = `#/sm/${PLACEHOLDER_ORG_ID}`;

const LOGIN = "#/login";
const LOGIN_HEADING = "Log in to Bitwarden";

/** A hash, or a hash and the deep link it saves when that isn't its own path. */
type GuardedHash = string | [hash: string, deepLink: string | null];

/** The hash's path, which deepLinkGuard saves: "#/vault" saves "/vault". */
function pathOf(hash: string): string {
  return hash.slice(1);
}

/** Routes behind authGuard: logged out, each lands on the login page. */
function guarded(unit: string, hashes: GuardedHash[]): SmokeRoute[] {
  return hashes.map((entry) => {
    const [hash, deepLink] = typeof entry === "string" ? [entry, pathOf(entry)] : entry;
    return { hash, unit, access: "guarded", landsOn: LOGIN, heading: LOGIN_HEADING, deepLink };
  });
}

/** An anonymous route that renders its own page. */
function page(
  unit: string,
  hash: string,
  expected: Omit<SmokeRoute, "hash" | "unit" | "access" | "landsOn" | "deepLink"> & {
    landsOn?: string;
  },
): SmokeRoute {
  return { hash, unit, access: "anonymous", landsOn: hash, deepLink: null, ...expected };
}

/**
 * An anonymous route that, logged out and without the query params its emails and links carry
 * (tokens, ids, email), redirects to the login page.
 */
function bouncesToLogin(
  unit: string,
  hashes: string[],
  options: { deepLinkGuard?: boolean; knownErrors?: RegExp[] } = {},
): SmokeRoute[] {
  return hashes.map((hash) => ({
    hash,
    unit,
    access: "anonymous",
    landsOn: LOGIN,
    heading: LOGIN_HEADING,
    // deepLinkGuard saves the link so the invite or setup flow resumes after login.
    deepLink: options.deepLinkGuard ? pathOf(hash) : null,
    ...(options.knownErrors ? { knownErrors: options.knownErrors } : {}),
  }));
}

export const ROUTES: SmokeRoute[] = [
  // u12: static pages
  page("u12-static-pages", "#/browser-extension-prompt", {
    // Shows its error state: no extension answers the page's message.
    heading: "Something went wrong...",
  }),
  page("u12-static-pages", "#/setup-extension", {
    heading: "Autofill your passwords securely with one click",
  }),
  page("u12-static-pages", "#/premium/checkout/success", {
    heading: "Payment successful",
    title: "Payment successful | Bitwarden Web vault",
  }),
  ...guarded("u12-static-pages", [
    "#/settings/appearance",
    "#/settings/domain-rules",
    "#/sm-landing",
    "#/request-sm-access",
  ]),

  // u13: tools
  page("u13-tools-generator-send", "#/send/AAAAAAAAAAAAAAAAAAAAAA/BBBBBBBBBBBBBBBBBBBBBB", {
    heading: "View Send",
  }),
  ...guarded("u13-tools-generator-send", [
    ["#/tools", "/tools/generator"],
    "#/tools/generator",
    "#/sends",
    "#/tools/export",
    "#/settings/export",
  ]),

  // u14: importer
  ...guarded("u14-importer", ["#/tools/import"]),

  // u15: reports
  ...guarded("u15-reports", [
    "#/reports",
    "#/reports/breach-report",
    "#/reports/reused-passwords-report",
    "#/reports/unsecured-websites-report",
    "#/reports/weak-passwords-report",
    "#/reports/exposed-passwords-report",
    "#/reports/inactive-two-factor-report",
    "#/reports/passkey-report",
    `${ORG}/reporting`,
    `${ORG}/reporting/reports`,
    `${ORG}/reporting/events`,
  ]),

  // u16: personal settings
  ...guarded("u16-personal-settings", [
    ["#/settings", "/settings/account"],
    "#/settings/account",
    ["#/settings/security", "/settings/security/session-timeout"],
    "#/settings/security/session-timeout",
    "#/settings/security/password",
    "#/settings/security/two-factor",
    "#/settings/security/security-keys",
    "#/settings/security/device-management",
    "#/settings/emergency-access",
    "#/settings/emergency-access/00000000-0000-4000-8000-000000000003",
    "#/settings/sponsored-families",
    "#/settings/data-recovery",
    "#/setup/families-for-enterprise",
  ]),

  // u17: individual billing
  ...guarded("u17-individual-billing", [
    ["#/settings/subscription", "/settings/subscription/user-subscription"],
    "#/settings/subscription/user-subscription",
    "#/settings/subscription/premium",
    "#/settings/subscription/payment-details",
    "#/settings/subscription/billing-history",
    "#/settings/add-plan",
  ]),

  // u18: registration and invites
  page("u18-auth-registration", "#/register", {
    landsOn: "#/signup",
    heading: "Create account",
    title: "Create account | Bitwarden Web vault",
  }),
  page("u18-auth-registration", "#/trial", {
    landsOn: "#/signup",
    heading: "Create account",
    title: "Create account | Bitwarden Web vault",
  }),
  page("u18-auth-registration", "#/signup", {
    heading: "Create account",
    title: "Create account | Bitwarden Web vault",
  }),
  page("u18-auth-registration", "#/finish-signup", {
    heading: "Set a strong password",
    title: "Set a strong password | Bitwarden Web vault",
  }),
  page("u18-auth-registration", "#/signup-link-expired", { heading: "Expired link" }),
  page("u18-auth-registration", "#/hint", { heading: "Request password hint" }),
  page("u18-auth-registration", "#/recover-2fa", { heading: "Recover account two-step login" }),
  page("u18-auth-registration", "#/recover-delete", { heading: "Delete account" }),
  page("u18-auth-registration", "#/organization-invite-link-invalid", {
    heading: "Unable to join",
  }),
  // `recover` redirects to "recover-2fa". The React router resolves the relative redirect
  // against the parent URL, so it reaches that page (u31; Angular fell through to the login page).
  ...bouncesToLogin("u18-auth-registration", ["#/recover"]).map((route) => ({
    ...route,
    landsOn: "#/recover-2fa",
    heading: "Recover account two-step login",
  })),
  ...bouncesToLogin("u18-auth-registration", [
    "#/verify-recover-delete",
    "#/verify-recover-delete-org",
    "#/verify-email",
  ]),
  ...bouncesToLogin(
    "u18-auth-registration",
    [
      "#/accept-organization",
      "#/accept-families-for-enterprise",
      "#/accept-emergency",
      `#/join/${PLACEHOLDER_ORG_ID}/invite-code`,
    ],
    { deepLinkGuard: true },
  ),

  // u19: login
  page("u19-auth-login", "#/login", { heading: LOGIN_HEADING }),
  page("u19-auth-login", "#/login-with-passkey", { heading: "Log in with passkey" }),
  page("u19-auth-login", "#/sso", { heading: "Single sign-on" }),
  page("u19-auth-login", "#/authentication-timeout", { heading: "Authentication timeout" }),
  page("u19-auth-login", "#/admin-approval-requested", {
    heading: "Admin approval requested",
    title: "Admin approval requested | Bitwarden Web vault",
    knownErrors: [/Not able to get a user id from the account service active account observable/],
  }),
  ...bouncesToLogin("u19-auth-login", ["#/login-with-device", "#/sso-login-failed", "#/2fa"]),
  ...bouncesToLogin("u19-auth-login", ["#/device-verification"], {
    knownErrors: [/No active login session found/],
  }),

  // u20: lock and keys
  // Quirk: the route has no guard. Logged out, the page throws on the missing account; the shell
  // has already rendered, so the app still boots (u31; Angular hung on its boot spinner).
  page("u20-lock-and-keys", "#/confirm-key-connector-domain", {
    knownErrors: [/Error: Null or undefined account/],
  }),
  ...bouncesToLogin("u20-lock-and-keys", ["#/login-initiated"]),
  // In the anon layout, outside deepLinkGuard: no link is saved.
  ...guarded("u20-lock-and-keys", [
    ["#/lock", null],
    ["#/set-initial-password", null],
    ["#/change-password", null],
    ["#/remove-password", null],
  ]),

  // u21: organization billing
  page("u21-org-billing", "#/trial-initiation", {
    heading: "Continue setting up your free trial of Bitwarden",
  }),
  page("u21-org-billing", "#/secrets-manager-trial-initiation", {
    heading: "Continue setting up your free trial of Bitwarden",
  }),
  ...guarded("u21-org-billing", [
    "#/create-organization",
    [`${ORG}/billing`, `/${ORG.slice(2)}/billing/subscription`],
    `${ORG}/billing/subscription`,
    `${ORG}/billing/payment-details`,
    `${ORG}/billing/history`,
  ]),

  // u22–u24: admin console
  ...guarded("u22-admin-groups-policies-settings", [
    `${ORG}/groups`,
    `${ORG}/settings`,
    `${ORG}/settings/account`,
    `${ORG}/settings/two-factor`,
    `${ORG}/settings/policies`,
    `${ORG}/settings/tools/import`,
    `${ORG}/settings/tools/export`,
  ]),
  ...guarded("u23-admin-members", [`${ORG}/members`]),
  ...guarded("u24-org-vault-collections", [ORG, `${ORG}/vault`]),

  // u25–u28: bit-web
  ...guarded("u25-bit-leaves", [
    `${ORG}/settings/domain-verification`,
    `${ORG}/settings/sso`,
    `${ORG}/settings/scim`,
    `${ORG}/settings/device-approvals`,
    `${ORG}/reporting/reports/member-access-report`,
    [`${ORG}/integrations`, `/${ORG.slice(2)}/integrations/single-sign-on`],
    [`${ORG}/pam`, `/${ORG.slice(2)}/pam/access-rules`],
    `${ORG}/pam/access-rules`,
  ]),
  ...guarded("u26-bit-secrets-manager", [
    "#/sm",
    SM_ORG,
    `${SM_ORG}/secrets`,
    `${SM_ORG}/projects`,
    `${SM_ORG}/machine-accounts`,
    [`${SM_ORG}/integrations`, `/${SM_ORG.slice(2)}/integrations/integrations`],
    `${SM_ORG}/trash`,
    `${SM_ORG}/settings/import`,
    `${SM_ORG}/settings/export`,
  ]),
  // The providers tree sits behind deepLinkGuard, so its anonymous pages save their link too.
  ...bouncesToLogin(
    "u27-bit-providers",
    [
      "#/providers/setup-provider",
      "#/providers/setup-business-unit",
      "#/providers/accept-provider",
    ],
    { deepLinkGuard: true },
  ),
  ...bouncesToLogin("u27-bit-providers", ["#/verify-recover-delete-provider"]),
  ...guarded("u27-bit-providers", [
    "#/providers",
    "#/providers/setup",
    [PROVIDER, `/${PROVIDER.slice(2)}/clients`],
    `${PROVIDER}/clients`,
    `${PROVIDER}/manage/members`,
    `${PROVIDER}/manage/events`,
    [`${PROVIDER}/billing`, `/${PROVIDER.slice(2)}/billing/subscription`],
    `${PROVIDER}/settings/account`,
  ]),
  ...guarded("u28-bit-access-intelligence", [
    `${ORG}/access-intelligence`,
    // Quirk: the old risk-insights path redirects back to the access-intelligence root.
    [`${ORG}/access-intelligence/risk-insights`, `/${ORG.slice(2)}/access-intelligence`],
  ]),

  // u29–u30: vault
  ...guarded("u30-individual-vault", [
    "#/vault",
    // VFO1 scope routes. Logged out, authGuard runs before the VFO1 and scope guards, so each
    // saves its own path.
    `#/vault/${PLACEHOLDER_ORG_ID}`,
    `#/vault/${PLACEHOLDER_ORG_ID}/my-items`,
    `#/vault/${PLACEHOLDER_ORG_ID}/shared-folders`,
    "#/folders",
  ]),

  // u31: shell. The root redirect guard and the wildcard both end on the login page.
  ...bouncesToLogin("u31-shell-flip", ["#/", "#/does-not-exist"]),
];

export const DISCOVERY_ROUTES = ROUTES.map((route) => route.hash);

/** Replaces the placeholder ids with real ones, for runs against a server. */
export function resolveHash(hash: string, ids: { orgId?: string; providerId?: string }): string {
  return hash
    .replace(PLACEHOLDER_ORG_ID, ids.orgId ?? PLACEHOLDER_ORG_ID)
    .replace(PLACEHOLDER_PROVIDER_ID, ids.providerId ?? PLACEHOLDER_PROVIDER_ID);
}
