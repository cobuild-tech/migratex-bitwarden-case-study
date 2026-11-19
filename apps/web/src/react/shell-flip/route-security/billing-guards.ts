import { firstValueFrom, map } from "rxjs";

import { PremiumInterestStateService } from "@bitwarden/angular/billing/services/premium-interest/premium-interest-state.service.abstraction";
import { VaultProfileService } from "@bitwarden/angular/vault/services/vault-profile.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import {
  SETUP_EXTENSION_DISMISSED_DISK,
  StateProvider,
  UserKeyDefinition,
} from "@bitwarden/common/platform/state";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { ServiceLocator, WebGuard } from "@bitwarden/react-core";

import { buildPath, requestQueryParams } from "./route-request";

/**
 * Same definition as `SETUP_EXTENSION_DISMISSED` in `setup-extension-redirect.guard.ts` (that file
 * imports Angular), so both read the same stored value.
 */
const SETUP_EXTENSION_DISMISSED = new UserKeyDefinition<boolean>(
  SETUP_EXTENSION_DISMISSED_DISK,
  "setupExtensionDismissed",
  { deserializer: (dismissed) => dismissed, clearOn: [] },
);

/**
 * Port of `hasPremiumGuard()`. Without premium the upgrade prompt opens and navigation is
 * rejected. (Angular's trailing `tap` that "redirects" off `/login` returned a tree into the void,
 * so it never redirected; the result is the plain boolean.)
 */
export function hasPremiumGuard(locator: ServiceLocator): WebGuard {
  return async () => {
    const premiumUpgradePromptService = locator.get(PremiumUpgradePromptService);
    const billingAccountProfileStateService = locator.get(BillingAccountProfileStateService);
    const accountService = locator.get(AccountService);

    const account = await firstValueFrom(accountService.activeAccount$);
    const userHasPremium = account
      ? await firstValueFrom(billingAccountProfileStateService.hasPremiumFromAnySource$(account.id))
      : false;

    if (!userHasPremium) {
      await premiumUpgradePromptService.promptForPremium();
    }
    return userHasPremium;
  };
}

/** Port of `hasPremiumPersonallyGuard`. */
export function hasPremiumPersonallyGuard(locator: ServiceLocator): WebGuard {
  return async () => {
    const accountService = locator.get(AccountService);
    const billingAccountProfileStateService = locator.get(BillingAccountProfileStateService);

    const account = await firstValueFrom(accountService.activeAccount$);
    const hasPremium = account
      ? await firstValueFrom(billingAccountProfileStateService.hasPremiumPersonally$(account.id))
      : false;
    return hasPremium || "/settings/subscription/premium";
  };
}

/** Port of `premiumInterestRedirectGuard`. Fails open, like the original. */
export function premiumInterestRedirectGuard(locator: ServiceLocator): WebGuard {
  return async () => {
    const accountService = locator.get(AccountService);
    const premiumInterestStateService = locator.get(PremiumInterestStateService);
    const logService = locator.get(LogService);

    try {
      const currentAcct = await firstValueFrom(accountService.activeAccount$);
      if (!currentAcct) {
        return "/login";
      }

      const intendsToSetupPremium = await premiumInterestStateService.getPremiumInterest(
        currentAcct.id,
      );
      if (intendsToSetupPremium) {
        return buildPath(["/settings/subscription/premium"], {
          queryParams: { callToAction: "upgradeToPremium" },
        });
      }
      return true;
    } catch (error) {
      logService.error("Error in premiumInterestRedirectGuard", error);
      return true;
    }
  };
}

/**
 * Port of `addPlanRedirectGuard`: with VFO1 on, `/create-organization` becomes
 * `/settings/add-plan` with every query param (and the fragment, when the URL has one) kept.
 */
export function addPlanRedirectGuard(locator: ServiceLocator): WebGuard {
  return async ({ request }) => {
    const configService = locator.get(ConfigService);
    const logService = locator.get(LogService);

    try {
      if (!(await configService.getFeatureFlag(FeatureFlag.VFO1Foundation))) {
        return true;
      }

      const hash = new URL(request.url).hash;
      return buildPath(["/settings/add-plan"], {
        queryParams: requestQueryParams(request),
        fragment: hash.startsWith("#/") ? undefined : hash.slice(1),
      });
    } catch (error) {
      logService.error("Error in addPlanRedirectGuard", error);
      // Fail open to the legacy create-organization page.
      return true;
    }
  };
}

function isMoreThan30DaysAgo(date?: string | Date): boolean {
  if (!date) {
    return false;
  }
  const differenceInMS = new Date().getTime() - new Date(date).getTime();
  const msInADay = 1000 * 60 * 60 * 24;
  return Math.round(differenceInMS / msInADay) > 30;
}

/** Port of `setupExtensionRedirectGuard`. */
export function setupExtensionRedirectGuard(locator: ServiceLocator): WebGuard {
  return async () => {
    const accountService = locator.get(AccountService);
    const configService = locator.get(ConfigService);
    const vaultProfileService = locator.get(VaultProfileService);
    const stateProvider = locator.get(StateProvider);

    // The extension page isn't applicable to mobile users.
    if (Utils.isMobileBrowser) {
      return true;
    }

    const serverSettings = await firstValueFrom(configService.serverSettings$);
    if (serverSettings?.suppressOnboardingInterstitials) {
      return true;
    }

    const currentAcct = await firstValueFrom(accountService.activeAccount$);
    if (!currentAcct) {
      return "/login";
    }

    const dismissedExtensionPage = await firstValueFrom(
      stateProvider
        .getUser(currentAcct.id, SETUP_EXTENSION_DISMISSED)
        .state$.pipe(map((dismissed) => dismissed ?? false)),
    );

    const isProfileOlderThan30Days = await vaultProfileService
      .getProfileCreationDate(currentAcct.id)
      .then(isMoreThan30DaysAgo)
      // If the profile call fails for any reason, do not block the user.
      .catch(() => true);

    if (dismissedExtensionPage || isProfileOlderThan30Days) {
      return true;
    }

    return "/setup-extension";
  };
}
