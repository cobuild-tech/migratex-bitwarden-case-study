import { mock, MockProxy } from "jest-mock-extended";
import { firstValueFrom, of } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AutotypeFeatureFlagState } from "@bitwarden/common/desktop-native/enums/autotype-feature-flag-state.enum";
import { autotypeFeatureFlagState$ } from "@bitwarden/common/desktop-native/services/autotype-feature-flags";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";

import { WebPolicyDefinition } from "./policy-definition";
import { ossPolicyEditRegister } from "./policy-register";

jest.mock("@bitwarden/common/desktop-native/services/autotype-feature-flags", () => ({
  autotypeFeatureFlagState$: jest.fn(),
}));

// The SDK `PolicyType` enum is not loaded under Jest, so definitions are found by `name`.
function definition(name: string): WebPolicyDefinition {
  const found = ossPolicyEditRegister.find((p) => p.name === name);
  if (found == null) {
    throw new Error(`No policy named ${name}`);
  }
  return found;
}

describe("OSS policy definitions", () => {
  it.each([
    [
      "organizationUserNotificationPolicyTitle",
      {
        description: "organizationUserNotificationPolicyDesc",
        prerequisiteKey: "singleOrgPrerequisite",
        prerequisiteKeyVfo1: "singleOrgPrerequisiteVfo1",
      },
    ],
    [
      "centralizeDataOwnership",
      {
        description: "centralizeDataOwnershipDesc",
        // The editor renders its own description.
        showDescription: false,
      },
    ],
    [
      "requireSsoPolicyTitle",
      { description: "requireSsoPolicyDescV2", prerequisiteKey: "requireSsoPolicyReqV2" },
    ],
    ["desktopAutotypePolicyTitleV2", { description: "desktopAutotypePolicyDescV2" }],
    [
      "twoStepLoginPolicyTitle",
      { description: "twoStepLoginPolicyDescV2", warningKey: "twoStepLoginPolicyWarningV2" },
    ],
    [
      "singleOrg",
      {
        description: "singleOrgPolicyDescV2",
        warningKey: "singleOrgPolicyMemberWarning",
        hideWarningVfo1: true,
      },
    ],
    [
      "removeUnlockWithPinPolicyTitle",
      {
        nameVfo1: "removeUnlockWithPinPolicyTitleVfo1",
        description: "removeUnlockWithPinPolicyDescV2",
      },
    ],
  ])("%s has the Angular definition's attributes", (name, attributes) => {
    expect(definition(name)).toMatchObject(attributes);
  });

  describe("display$", () => {
    let configService: MockProxy<ConfigService>;

    beforeEach(() => {
      configService = mock<ConfigService>();
      jest.mocked(autotypeFeatureFlagState$).mockReset();
    });

    it.each([true, false])("require SSO displays when useSso is %s", async (useSso) => {
      const display$ = definition("requireSsoPolicyTitle").display$(
        { useSso } as Organization,
        configService,
      );
      expect(await firstValueFrom(display$)).toBe(useSso);
    });

    it.each([
      [AutotypeFeatureFlagState.Mvp, true],
      [AutotypeFeatureFlagState.Ga, false],
      [AutotypeFeatureFlagState.Off, false],
    ])("autotype with flag state %s displays: %s", async (state, expected) => {
      jest.mocked(autotypeFeatureFlagState$).mockReturnValue(of(state));
      const display$ = definition("desktopAutotypePolicyTitleV2").display$(
        {} as Organization,
        configService,
      );
      expect(await firstValueFrom(display$)).toBe(expected);
      expect(autotypeFeatureFlagState$).toHaveBeenCalledWith(configService);
    });

    it("two-step login always displays", async () => {
      const display$ = definition("twoStepLoginPolicyTitle").display$(
        {} as Organization,
        configService,
      );
      expect(await firstValueFrom(display$)).toBe(true);
    });
  });
});
