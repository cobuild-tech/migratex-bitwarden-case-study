import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { ToastService } from "@bitwarden/react-components";

import {
  ORGANIZATION_POLICY_COMPLIANCE,
  organizationPolicyGuard,
  organizationPolicyGuardTable,
  SEND_CONTROLS_POLICY_GUARD_ID,
} from "./organization-policy-guards";
import { guardContext, locatorOf } from "./route-security-test-helpers";

const userId = "user-id" as UserId;

function setup() {
  const policyService = mock<PolicyService>();
  const configService = mock<ConfigService>();
  const syncService = mock<SyncService>();
  syncService.lastSync$.mockReturnValue(of(new Date()));
  const toastService = mock<ToastService>();
  const i18nService = mock<I18nService>();
  i18nService.t.mockImplementation((key) => key);
  const locator = locatorOf([
    [AccountService, mockAccountServiceWith(userId)],
    [PolicyService, policyService],
    [ConfigService, configService],
    [SyncService, syncService],
    [ToastService, toastService],
    [I18nService, i18nService],
  ]);
  return { locator, policyService, configService, syncService, toastService };
}

describe("organizationPolicyGuard", () => {
  it("allows a compliant user", async () => {
    const { locator } = setup();
    expect(await organizationPolicyGuard(locator, () => of(true))(guardContext())).toBe(true);
  });

  it("toasts and redirects home when non-compliant", async () => {
    const { locator, toastService } = setup();
    expect(await organizationPolicyGuard(locator, () => of(false))(guardContext())).toBe("/");
    expect(toastService.showToast).toHaveBeenCalledWith({
      variant: "error",
      message: "noPageAccess",
    });
  });

  it("syncs first when nothing has synced", async () => {
    const { locator, syncService } = setup();
    syncService.lastSync$.mockReturnValue(of(null));
    await organizationPolicyGuard(locator, () => of(true))(guardContext());
    expect(syncService.fullSync).toHaveBeenCalledWith(false);
  });

  it("rejects a callback that does not return a boolean", async () => {
    const { locator } = setup();
    await expect(
      organizationPolicyGuard(locator, () => of("yes" as never))(guardContext()),
    ).rejects.toThrow("Feature callback must return a boolean.");
  });

  it("registers the emergency access and send controls ids", () => {
    expect(Object.keys(organizationPolicyGuardTable(setup().locator))).toEqual([
      "organizationPolicyGuard:canAccessEmergencyAccess",
      SEND_CONTROLS_POLICY_GUARD_ID,
    ]);
  });
});

describe("policy callbacks", () => {
  it("emergency access is blocked while Auto Confirm applies", async () => {
    const { policyService } = setup();
    policyService.policyAppliesToUser$.mockReturnValue(of(true));
    const compliant = await new Promise((resolve) =>
      ORGANIZATION_POLICY_COMPLIANCE.canAccessEmergencyAccess(
        userId,
        policyService,
        mock<ConfigService>(),
      ).subscribe(resolve),
    );
    expect(compliant).toBe(false);
    expect(policyService.policyAppliesToUser$).toHaveBeenCalledWith(
      PolicyType.AutomaticUserConfirmation,
      userId,
    );
  });

  describe("send controls (anon-1ka962p)", () => {
    const run = async (flag: boolean, setupPolicies: (p: ReturnType<typeof setup>) => void) => {
      const ctx = setup();
      ctx.configService.getFeatureFlag$.mockReturnValue(of(flag) as never);
      setupPolicies(ctx);
      return await new Promise((resolve) =>
        ORGANIZATION_POLICY_COMPLIANCE["anon-1ka962p"](
          userId,
          ctx.policyService,
          ctx.configService,
        ).subscribe(resolve),
      );
    };

    it("with the flag on, only a Send Controls policy disabling Send blocks", async () => {
      expect(
        await run(true, ({ policyService }) =>
          policyService.policiesByType$.mockReturnValue(
            of([{ data: { disableSend: true } }] as never),
          ),
        ),
      ).toBe(false);
      expect(
        await run(true, ({ policyService }) =>
          policyService.policiesByType$.mockReturnValue(
            of([{ data: { disableSend: false } }] as never),
          ),
        ),
      ).toBe(true);
    });

    it("with the flag off, the legacy Disable Send policy blocks", async () => {
      expect(
        await run(false, ({ policyService }) =>
          policyService.policyAppliesToUser$.mockReturnValue(of(true)),
        ),
      ).toBe(false);
      expect(FeatureFlag.SendControls).toBeDefined();
    });
  });
});
