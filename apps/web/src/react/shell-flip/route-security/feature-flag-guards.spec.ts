import { mock } from "jest-mock-extended";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ToastService } from "@bitwarden/react-components";

import {
  canAccessFeature,
  canAccessFeatureFromId,
  featureFlagGuardTable,
  OSS_FEATURE_FLAG_GUARD_IDS,
  vfo1ConditionalRedirect,
} from "./feature-flag-guards";
import { guardContext, locatorOf } from "./route-security-test-helpers";

describe("canAccessFeature", () => {
  const setup = () => {
    const configService = mock<ConfigService>();
    const toastService = mock<ToastService>();
    const i18nService = mock<I18nService>();
    i18nService.t.mockImplementation((key) => key);
    const logService = mock<LogService>();
    const locator = locatorOf([
      [ConfigService, configService],
      [ToastService, toastService],
      [I18nService, i18nService],
      [LogService, logService],
    ]);
    return { configService, toastService, logService, locator };
  };

  it("allows navigation when the flag is enabled, without a toast", async () => {
    const { configService, toastService, locator } = setup();
    configService.getFeatureFlag.mockResolvedValue(true);
    expect(await canAccessFeature(locator, FeatureFlag.VFO1Foundation)(guardContext())).toBe(true);
    expect(toastService.showToast).not.toHaveBeenCalled();
  });

  it("allows navigation when the flag value matches the required value", async () => {
    const { configService, locator } = setup();
    configService.getFeatureFlag.mockResolvedValue("sixty" as never);
    expect(
      await canAccessFeature(locator, FeatureFlag.VFO1Foundation, "sixty")(guardContext()),
    ).toBe(true);
  });

  it("rejects and shows the access denied toast when the flag is off", async () => {
    const { configService, toastService, locator } = setup();
    configService.getFeatureFlag.mockResolvedValue(false);
    expect(await canAccessFeature(locator, FeatureFlag.VFO1Foundation)(guardContext())).toBe(false);
    expect(toastService.showToast).toHaveBeenCalledWith({
      variant: "error",
      message: "accessDenied",
    });
  });

  it("redirects to the given URL and can suppress the toast", async () => {
    const { configService, toastService, locator } = setup();
    configService.getFeatureFlag.mockResolvedValue(false);
    const guard = canAccessFeature(locator, FeatureFlag.VFO1Foundation, true, "/vault", false);
    expect(await guard(guardContext())).toBe("/vault");
    expect(toastService.showToast).not.toHaveBeenCalled();
  });

  it("rejects and logs when the config service throws", async () => {
    const { configService, logService, locator } = setup();
    configService.getFeatureFlag.mockRejectedValue(new Error("boom"));
    expect(await canAccessFeature(locator, FeatureFlag.VFO1Foundation)(guardContext())).toBe(false);
    expect(logService.error).toHaveBeenCalled();
  });

  describe("ids", () => {
    it("parses flag, value, redirect and toast from the id", async () => {
      const { configService, toastService, locator } = setup();
      configService.getFeatureFlag.mockResolvedValue(false);
      const guard = canAccessFeatureFromId(
        locator,
        "canAccessFeature:inno-passkey-directory-report:true:../reports:false",
      );
      expect(await guard(guardContext())).toBe("/reports");
      expect(toastService.showToast).not.toHaveBeenCalled();
    });

    it("keeps the default toast and no redirect for a bare flag id", async () => {
      const { configService, toastService, locator } = setup();
      configService.getFeatureFlag.mockResolvedValue(false);
      const guard = canAccessFeatureFromId(locator, "canAccessFeature:vfo1-foundation");
      expect(await guard(guardContext())).toBe(false);
      expect(toastService.showToast).toHaveBeenCalled();
    });

    it("rejects unknown flags at registration", () => {
      expect(() => canAccessFeatureFromId(setup().locator, "canAccessFeature:nope")).toThrow(
        "Unknown feature flag",
      );
    });

    it("registers every OSS id", () => {
      expect(
        Object.keys(featureFlagGuardTable(setup().locator, OSS_FEATURE_FLAG_GUARD_IDS)),
      ).toEqual(OSS_FEATURE_FLAG_GUARD_IDS);
    });
  });
});

describe("vfo1ConditionalRedirect", () => {
  it.each([
    [true, "/settings/export"],
    [false, true],
  ])("with the flag %s returns %s", async (enabled, expected) => {
    const configService = mock<ConfigService>();
    configService.getFeatureFlag.mockResolvedValue(enabled);
    const guard = vfo1ConditionalRedirect(locatorOf([[ConfigService, configService]]));
    expect(await guard(guardContext())).toBe(expected);
  });
});
