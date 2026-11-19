import { ProductType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ServiceLocator, WebResolver } from "@bitwarden/react-core";
import { DEFAULT_TRIAL_LENGTH_DAYS } from "@bitwarden/web-vault/app/billing/constants";

import { requestQueryParam } from "./route-request";

/** Port of `freeTrialTextResolver`: the complete-trial page's subtitle key from `?product`/`?trialLength`. */
export function freeTrialTextResolver(): WebResolver {
  return ({ request }) => {
    const product = requestQueryParam(request, "product");
    const trialLengthParam = requestQueryParam(request, "trialLength");
    const products: ProductType[] = (product ?? "").split(",").map((p: string) => parseInt(p));

    const trialLength = trialLengthParam ? parseInt(trialLengthParam) : DEFAULT_TRIAL_LENGTH_DAYS;

    const onlyPasswordManager =
      products.length === 1 && products[0] === ProductType.PasswordManager;
    const onlySecretsManager = products.length === 1 && products[0] === ProductType.SecretsManager;

    if (onlyPasswordManager) {
      return {
        key:
          trialLength > 0
            ? "continueSettingUpFreeTrialPasswordManager"
            : "continueSettingUpPasswordManager",
      };
    }
    if (onlySecretsManager) {
      return {
        key:
          trialLength > 0
            ? "continueSettingUpFreeTrialSecretsManager"
            : "continueSettingUpSecretsManager",
      };
    }
    return { key: trialLength > 0 ? "continueSettingUpFreeTrial" : "continueSettingUp" };
  };
}

/** Port of `sponsoredFamiliesTitleResolver`: the tab title is VFO1-gated. */
export function sponsoredFamiliesTitleResolver(locator: ServiceLocator): WebResolver {
  return async () => {
    const enabled = await locator.get(ConfigService).getFeatureFlag(FeatureFlag.VFO1Foundation);
    return enabled ? locator.get(I18nService).t("acceptSponsoredFamiliesPlan") : null;
  };
}
