/**
 * Test-only. Angular guard factories return anonymous closures, so the route tree cannot tell
 * `organizationPermissionsGuard((o) => o.isOwner)` from `isPaidOrgGuard()`. Importing this file
 * before any routing module tags every factory result with its family and arguments; the route
 * tree dump (`web-route-tree-dump.ts`) reads the tag.
 */

export type GuardTag = { family: string; args?: unknown[] };

export function describeArgument(value: unknown): unknown {
  if (typeof value === "function") {
    return value.toString().replace(/\s+/g, " ");
  }
  if (Array.isArray(value)) {
    return value.map(describeArgument);
  }
  if (value != null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, describeArgument(entry)]),
    );
  }
  return value;
}

/** Wraps the named factories of a module so their results carry a {@link GuardTag}. */
export function tagGuardFactories(
  actual: Record<string, unknown>,
  names: readonly string[],
): Record<string, unknown> {
  const tagged: Record<string, unknown> = { ...actual };
  for (const name of names) {
    const factory = actual[name] as (...args: unknown[]) => unknown;
    tagged[name] = (...args: unknown[]) => {
      const guard = factory(...args);
      return typeof guard === "function"
        ? Object.assign(guard, { __guard: { family: name, args: args.map(describeArgument) } })
        : guard;
    };
  }
  return tagged;
}

const mockFactories = (path: string, names: string[]) =>
  jest.mock(path, () => tagGuardFactories(jest.requireActual(path), names));

mockFactories("./auth/guards/deep-link/deep-link.guard", ["deepLinkGuard"]);
mockFactories("./admin-console/organizations/guards/is-enterprise-org.guard", [
  "isEnterpriseOrgGuard",
]);
mockFactories("./admin-console/organizations/guards/org-permissions.guard", [
  "organizationPermissionsGuard",
]);
mockFactories("./admin-console/organizations/guards/is-paid-org.guard", ["isPaidOrgGuard"]);
mockFactories("./admin-console/organizations/guards/org-redirect.guard", [
  "organizationRedirectGuard",
]);
mockFactories("./billing/guards/has-premium.guard", ["hasPremiumGuard"]);
mockFactories("../../../../libs/importer/src/components/import-controls/import-type-route", [
  "canActivateImportType",
]);
mockFactories("../../../../libs/angular/src/auth/guards/tde-decryption-required.guard", [
  "tdeDecryptionRequiredGuard",
]);
mockFactories("../../../../libs/angular/src/auth/guards/lock.guard", ["lockGuard"]);
mockFactories("../../../../libs/angular/src/auth/guards/unauth.guard", ["unauthGuardFn"]);
mockFactories("../../../../libs/angular/src/auth/guards/active-auth.guard", ["activeAuthGuard"]);
mockFactories("../../../../libs/angular/src/auth/guards/redirect/redirect.guard", [
  "redirectGuard",
]);
mockFactories("../../../../libs/angular/src/platform/guard/feature-flag.guard", [
  "canAccessFeature",
]);
mockFactories("../../../../libs/angular/src/admin-console/guards/org-policy.guard", [
  "organizationPolicyGuard",
]);
