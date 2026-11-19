import { mock } from "jest-mock-extended";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";

import { createWebMatchers } from "./matchers";
import { guardContext, locatorOf } from "./route-security-test-helpers";

describe("web matchers", () => {
  function setup(flags: Partial<Record<FeatureFlag, unknown>>, selfHosted = false) {
    const configService = mock<ConfigService>();
    configService.getFeatureFlag.mockImplementation(
      async (flag: FeatureFlag) => flags[flag] as never,
    );
    const platformUtilsService = mock<PlatformUtilsService>();
    platformUtilsService.isSelfHost.mockReturnValue(selfHosted);
    return createWebMatchers(
      locatorOf([
        [ConfigService, configService],
        [PlatformUtilsService, platformUtilsService],
      ]),
    );
  }

  it("canMatch$ on the vault match group follows VFO1", async () => {
    const vaultGroup = guardContext("/vault", { routeId: "//vault/#0~match" });
    expect(await setup({ [FeatureFlag.VFO1Foundation]: true }).canMatch$(vaultGroup)).toBe(true);
    expect(await setup({ [FeatureFlag.VFO1Foundation]: false }).canMatch$(vaultGroup)).toBe(false);
  });

  it("canMatch$ on the Access Intelligence match group follows its architecture flag", async () => {
    const group = guardContext("/", {
      routeId: "/organizations/:organizationId/access-intelligence/#0~match",
    });
    const flags = {
      [FeatureFlag.AccessIntelligenceNewArchitecture]: true,
      [FeatureFlag.VFO1Foundation]: false,
    };
    expect(await setup(flags).canMatch$(group)).toBe(true);
  });

  it("only a literal true matches", async () => {
    const group = guardContext("/vault", { routeId: "//vault/#0~match" });
    expect(await setup({ [FeatureFlag.VFO1Foundation]: "yes" }).canMatch$(group)).toBe(false);
  });

  it("importUpgrade follows the ImportUpgrade flag", async () => {
    expect(await setup({ [FeatureFlag.ImportUpgrade]: true }).importUpgrade(guardContext())).toBe(
      true,
    );
    expect(await setup({}).importUpgrade(guardContext())).toBe(false);
  });

  it("isSelfHosted follows the platform", async () => {
    expect(await setup({}, true).isSelfHosted(guardContext())).toBe(true);
    expect(await setup({}, false).isSelfHosted(guardContext())).toBe(false);
  });
});
