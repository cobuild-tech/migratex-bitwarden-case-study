import { firstValueFrom, map, Observable, switchMap, tap } from "rxjs";

import { canAccessEmergencyAccess } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { ToastService } from "@bitwarden/react-components";
import { ServiceLocator, WebGuard } from "@bitwarden/react-core";
import { UserId } from "@bitwarden/user-core";

import { GuardTable } from "./route-helpers";

export type PolicyCompliance = (
  userId: UserId,
  policyService: PolicyService,
  configService: ConfigService,
) => Observable<boolean>;

/**
 * Registered id of the Send route's guard. The route tree records its callback as an anonymous
 * arrow, hence the hash; the table below gives it its meaning.
 */
export const SEND_CONTROLS_POLICY_GUARD_ID = "organizationPolicyGuard:anon-1ka962p";

/** Callbacks of `organizationPolicyGuard(callback)`, keyed by the variant half of the id. */
export const ORGANIZATION_POLICY_COMPLIANCE: Readonly<Record<string, PolicyCompliance>> = {
  canAccessEmergencyAccess: (userId, policyService) =>
    canAccessEmergencyAccess(userId, policyService),

  /**
   * Sends are available unless Send Controls (when its flag is on) disables them, or else the
   * legacy Disable Send policy applies. Source: the `sends` route in `oss-routing.module.ts`.
   */
  "anon-1ka962p": (userId, policyService, configService) =>
    configService
      .getFeatureFlag$(FeatureFlag.SendControls)
      .pipe(
        switchMap((sendControlsEnabled) =>
          sendControlsEnabled
            ? policyService
                .policiesByType$(PolicyType.SendControls, userId)
                .pipe(map((policies) => !policies?.some((p) => p.data?.disableSend === true)))
            : policyService
                .policyAppliesToUser$(PolicyType.DisableSend, userId)
                .pipe(map((policyApplies) => !policyApplies)),
        ),
      ),
};

/**
 * Port of `organizationPolicyGuard(callback)`: blocks routes a member's organization policies
 * forbid (Emergency Access under Auto Confirm, Send under Disable Send).
 */
export function organizationPolicyGuard(
  locator: ServiceLocator,
  featureCallback: PolicyCompliance,
): WebGuard {
  return async () => {
    const toastService = locator.get(ToastService);
    const i18nService = locator.get(I18nService);
    const accountService = locator.get(AccountService);
    const policyService = locator.get(PolicyService);
    const configService = locator.get(ConfigService);
    const syncService = locator.get(SyncService);

    const synced = await firstValueFrom(
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => syncService.lastSync$(userId)),
      ),
    );

    if (synced == null) {
      await syncService.fullSync(false);
    }

    const compliant = await firstValueFrom(
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => featureCallback(userId, policyService, configService)),
        tap((value) => {
          if (typeof value !== "boolean") {
            throw new Error("Feature callback must return a boolean.");
          }
        }),
      ),
    );

    if (!compliant) {
      toastService.showToast({ variant: "error", message: i18nService.t("noPageAccess") });
      return "/";
    }

    return compliant;
  };
}

export function organizationPolicyGuardTable(locator: ServiceLocator): GuardTable {
  return Object.fromEntries(
    Object.entries(ORGANIZATION_POLICY_COMPLIANCE).map(([variant, callback]) => [
      `organizationPolicyGuard:${variant}`,
      organizationPolicyGuard(locator, callback),
    ]),
  );
}
