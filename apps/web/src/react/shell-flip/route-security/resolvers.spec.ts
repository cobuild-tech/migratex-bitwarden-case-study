import { mock } from "jest-mock-extended";

import { ProductType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";

import { freeTrialTextResolver, sponsoredFamiliesTitleResolver } from "./resolvers";
import { guardContext, locatorOf } from "./route-security-test-helpers";

describe("freeTrialTextResolver", () => {
  const resolve = (query: string) => freeTrialTextResolver()(guardContext(`/trial${query}`));

  it("names the password manager trial", () => {
    expect(resolve(`?product=${ProductType.PasswordManager}`)).toEqual({
      key: "continueSettingUpFreeTrialPasswordManager",
    });
    expect(resolve(`?product=${ProductType.PasswordManager}&trialLength=0`)).toEqual({
      key: "continueSettingUpPasswordManager",
    });
  });

  it("names the secrets manager trial", () => {
    expect(resolve(`?product=${ProductType.SecretsManager}`)).toEqual({
      key: "continueSettingUpFreeTrialSecretsManager",
    });
    expect(resolve(`?product=${ProductType.SecretsManager}&trialLength=0`)).toEqual({
      key: "continueSettingUpSecretsManager",
    });
  });

  it("falls back to the generic text", () => {
    expect(resolve("")).toEqual({ key: "continueSettingUpFreeTrial" });
    expect(
      resolve(
        `?product=${ProductType.PasswordManager},${ProductType.SecretsManager}&trialLength=0`,
      ),
    ).toEqual({ key: "continueSettingUp" });
  });
});

describe("sponsoredFamiliesTitleResolver", () => {
  const run = (enabled: boolean) => {
    const configService = mock<ConfigService>();
    configService.getFeatureFlag.mockResolvedValue(enabled);
    const i18nService = mock<I18nService>();
    i18nService.t.mockReturnValue("Accept sponsored plan");
    return sponsoredFamiliesTitleResolver(
      locatorOf([
        [ConfigService, configService],
        [I18nService, i18nService],
      ]),
    )(guardContext());
  };

  it("is VFO1 gated", async () => {
    expect(await run(true)).toBe("Accept sponsored plan");
    expect(await run(false)).toBeNull();
    expect(FeatureFlag.VFO1Foundation).toBeDefined();
  });
});
