import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ToastService } from "@bitwarden/react-components";
import { ServiceLocator, WebGuard } from "@bitwarden/react-core";

import { GuardTable } from "./route-helpers";
import { buildPath } from "./route-request";

type FlagValue = boolean | number | string;

const FEATURE_FLAGS: ReadonlySet<string> = new Set(Object.values(FeatureFlag));

function toFeatureFlag(value: string): FeatureFlag {
  const flag = Object.values(FeatureFlag).find((candidate) => candidate === value);
  if (flag == null || !FEATURE_FLAGS.has(value)) {
    throw new Error(`Unknown feature flag in guard id: "${value}"`);
  }
  return flag;
}

function toFlagValue(value: string): FlagValue {
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  const numeric = Number(value);
  return value !== "" && !Number.isNaN(numeric) ? numeric : value;
}

/**
 * Port of `canAccessFeature(flag, requiredValue = true, redirectUrlOnDisabled?, showToast = true)`:
 * a disabled flag shows the "Access Denied!" toast, then redirects or rejects.
 */
export function canAccessFeature(
  locator: ServiceLocator,
  featureFlag: FeatureFlag,
  requiredFlagValue: FlagValue = true,
  redirectUrlOnDisabled?: string,
  showToast = true,
): WebGuard {
  return async () => {
    const configService = locator.get(ConfigService);
    const toastService = locator.get(ToastService);
    const i18nService = locator.get(I18nService);
    const logService = locator.get(LogService);

    try {
      const flagValue = await configService.getFeatureFlag(featureFlag);

      if (flagValue === requiredFlagValue) {
        return true;
      }

      if (showToast) {
        toastService.showToast({ variant: "error", message: i18nService.t("accessDenied") });
      }

      if (redirectUrlOnDisabled != null) {
        // Angular built this tree without `relativeTo`, so `../reports` resolves against the root.
        return buildPath([redirectUrlOnDisabled]);
      }
      return false;
    } catch (e) {
      logService.error(e);
      return false;
    }
  };
}

/**
 * Builds the guard for one `canAccessFeature:<flag>[:<required>[:<redirect>[:<showToast>]]]` id,
 * the encoding `routeGuardId` gives the factory's arguments. Only the ids a tree actually uses are
 * registered (see {@link ossFeatureFlagGuards}); the parser just reads their arguments.
 */
export function canAccessFeatureFromId(locator: ServiceLocator, id: string): WebGuard {
  const [family, flag, required, redirect, showToast] = id.split(":");
  if (family !== "canAccessFeature" || flag == null) {
    throw new Error(`Not a canAccessFeature id: "${id}"`);
  }
  return canAccessFeature(
    locator,
    toFeatureFlag(flag),
    required == null ? undefined : toFlagValue(required),
    redirect,
    showToast == null ? undefined : showToast !== "false",
  );
}

/** The `canAccessFeature` ids the OSS route tree uses. */
export const OSS_FEATURE_FLAG_GUARD_IDS: readonly string[] = [
  "canAccessFeature:inno-passkey-directory-report:true:../reports:false",
  "canAccessFeature:inno-passkey-directory-report:true:/reports:false",
  "canAccessFeature:vfo1-foundation",
  "canAccessFeature:vfo1-foundation:true:/vault",
  "canAccessFeature:vfo1-foundation:true:/vault:false",
];

export function featureFlagGuardTable(locator: ServiceLocator, ids: readonly string[]): GuardTable {
  return Object.fromEntries(ids.map((id) => [id, canAccessFeatureFromId(locator, id)]));
}

/**
 * Port of `vfo1ConditionalRedirect` (`oss-routing.module.ts`): with VFO1 on, the legacy export
 * route sends the user to `/settings/export`.
 */
export function vfo1ConditionalRedirect(locator: ServiceLocator): WebGuard {
  return async () => {
    const enabled = await locator.get(ConfigService).getFeatureFlag(FeatureFlag.VFO1Foundation);
    return enabled ? "/settings/export" : true;
  };
}
