import { ServiceLocator, WebRouteRuntime } from "@bitwarden/react-core";

import {
  activeAuthGuard,
  authGuard,
  lockGuard,
  redirectGuard,
  tdeDecryptionRequiredGuard,
  twoFactorAuthGuard,
  unauthGuardFn,
} from "./auth-guards";
import {
  addPlanRedirectGuard,
  hasPremiumGuard,
  hasPremiumPersonallyGuard,
  premiumInterestRedirectGuard,
  setupExtensionRedirectGuard,
} from "./billing-guards";
import { deepLinkGuard } from "./deep-link-guard";
import {
  featureFlagGuardTable,
  OSS_FEATURE_FLAG_GUARD_IDS,
  vfo1ConditionalRedirect,
} from "./feature-flag-guards";
import { importGuardTable } from "./import-guards";
import { createWebMatchers } from "./matchers";
import {
  organizationPermissionGuardTable,
  OSS_ORGANIZATION_PERMISSIONS,
  organizationRedirectGuardTable,
} from "./organization-permission-guards";
import { organizationPolicyGuardTable } from "./organization-policy-guards";
import { isPaidOrgGuard, organizationIsUnmanaged } from "./organization-tier-guards";
import { freeTrialTextResolver, sponsoredFamiliesTitleResolver } from "./resolvers";
import { GuardTable } from "./route-helpers";
import {
  organizationVaultGuard,
  vaultFilterLegacyRedirectGuard,
  vaultFilterRestoreGuard,
  vaultScopeGuard,
} from "./vault-guards";

export { webRouteDeactivators } from "./deactivators";
export type { DeactivatorFactory } from "./deactivators";
export { SEND_CONTROLS_POLICY_GUARD_ID } from "./organization-policy-guards";
export { featureFlagGuardTable } from "./feature-flag-guards";
export { createWebMatchers } from "./matchers";
export { isEnterpriseOrgGuard } from "./organization-tier-guards";
export {
  organizationPermissionGuardTable,
  OSS_ORGANIZATION_PERMISSIONS,
} from "./organization-permission-guards";
export type { OrganizationPermission } from "./organization-permission-guards";
export { buildPath } from "./route-request";
export type { GuardTable } from "./route-helpers";

/** Every guard id of the OSS route tree. The commercial runtime layers its own on top. */
export function createWebGuards(locator: ServiceLocator): GuardTable {
  return {
    TwoFactorAuthGuard: twoFactorAuthGuard(locator),
    activeAuthGuard: activeAuthGuard(locator),
    addPlanRedirectGuard: addPlanRedirectGuard(locator),
    authGuard: authGuard(locator),
    ...featureFlagGuardTable(locator, OSS_FEATURE_FLAG_GUARD_IDS),
    ...importGuardTable(locator),
    deepLinkGuard: deepLinkGuard(locator),
    hasPremiumGuard: hasPremiumGuard(locator),
    hasPremiumPersonallyGuard: hasPremiumPersonallyGuard(locator),
    isPaidOrgGuard: isPaidOrgGuard(locator),
    lockGuard: lockGuard(locator),
    organizationIsUnmanaged: organizationIsUnmanaged(locator),
    ...organizationPermissionGuardTable(locator, OSS_ORGANIZATION_PERMISSIONS),
    ...organizationPolicyGuardTable(locator),
    ...organizationRedirectGuardTable(locator),
    organizationVaultGuard: organizationVaultGuard(),
    premiumInterestRedirectGuard: premiumInterestRedirectGuard(locator),
    redirectGuard: redirectGuard(locator),
    setupExtensionRedirectGuard: setupExtensionRedirectGuard(locator),
    tdeDecryptionRequiredGuard: tdeDecryptionRequiredGuard(locator),
    unauthGuardFn: unauthGuardFn(locator),
    vaultFilterLegacyRedirectGuard: vaultFilterLegacyRedirectGuard(locator),
    vaultFilterRestoreGuard: vaultFilterRestoreGuard(locator),
    vaultScopeGuard: vaultScopeGuard(locator),
    vfo1ConditionalRedirect: vfo1ConditionalRedirect(locator),
  };
}

export function createWebResolvers(locator: ServiceLocator): WebRouteRuntime["resolvers"] {
  return {
    freeTrialTextResolver: freeTrialTextResolver(),
    sponsoredFamiliesTitleResolver: sponsoredFamiliesTitleResolver(locator),
  };
}

/** The route security runtime for the OSS route tree: guards, resolvers and `canMatch` matchers. */
export function createWebRouteRuntime(locator: ServiceLocator): WebRouteRuntime {
  return {
    guards: createWebGuards(locator),
    resolvers: createWebResolvers(locator),
    matchers: createWebMatchers(locator),
  };
}
