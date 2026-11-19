import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ServiceLocator, WebGuardContext } from "@bitwarden/react-core";

export type WebMatcher = (context: WebGuardContext) => boolean | Promise<boolean>;

const flagIsOn = async (locator: ServiceLocator, flag: FeatureFlag): Promise<boolean> =>
  (await locator.get(ConfigService).getFeatureFlag(flag)) === true;

/**
 * Angular `canMatch` functions, by the id the route tree gives them.
 *
 * `canMatch$` is a local arrow in two places that the dump cannot tell apart, so it reads the match
 * group's route id: the commercial Access Intelligence route (`access-intelligence-v2`) is gated
 * on its architecture flag, every other use is `featureFlaggedRoute(VFO1Foundation)` (the VFO1
 * vault).
 */
export function createWebMatchers(locator: ServiceLocator): Record<string, WebMatcher> {
  return {
    canMatch$: ({ routeId }) =>
      flagIsOn(
        locator,
        routeId.includes("/access-intelligence")
          ? FeatureFlag.AccessIntelligenceNewArchitecture
          : FeatureFlag.VFO1Foundation,
      ),
    isSelfHosted: () => locator.get(PlatformUtilsService).isSelfHost(),
    importUpgrade: () => flagIsOn(locator, FeatureFlag.ImportUpgrade),
  };
}
