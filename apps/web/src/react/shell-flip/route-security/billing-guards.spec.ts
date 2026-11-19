import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { PremiumInterestStateService } from "@bitwarden/angular/billing/services/premium-interest/premium-interest-state.service.abstraction";
import { VaultProfileService } from "@bitwarden/angular/vault/services/vault-profile.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { StateProvider } from "@bitwarden/common/platform/state";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";

import {
  addPlanRedirectGuard,
  hasPremiumGuard,
  hasPremiumPersonallyGuard,
  premiumInterestRedirectGuard,
  setupExtensionRedirectGuard,
} from "./billing-guards";
import { guardContext, locatorOf } from "./route-security-test-helpers";

const userId = "user-id" as UserId;

describe("hasPremiumGuard", () => {
  const setup = (premium: boolean) => {
    const billing = mock<BillingAccountProfileStateService>();
    billing.hasPremiumFromAnySource$.mockReturnValue(of(premium));
    const prompt = mock<PremiumUpgradePromptService>();
    const guard = hasPremiumGuard(
      locatorOf([
        [BillingAccountProfileStateService, billing],
        [PremiumUpgradePromptService, prompt],
        [AccountService, mockAccountServiceWith(userId)],
      ]),
    );
    return { guard, prompt };
  };

  it("allows a premium user without prompting", async () => {
    const { guard, prompt } = setup(true);
    expect(await guard(guardContext())).toBe(true);
    expect(prompt.promptForPremium).not.toHaveBeenCalled();
  });

  it("prompts for premium and rejects otherwise", async () => {
    const { guard, prompt } = setup(false);
    expect(await guard(guardContext())).toBe(false);
    expect(prompt.promptForPremium).toHaveBeenCalled();
  });
});

describe("hasPremiumPersonallyGuard", () => {
  it.each([
    [true, true],
    [false, "/settings/subscription/premium"],
  ])("personal premium %s gives %s", async (premium, expected) => {
    const billing = mock<BillingAccountProfileStateService>();
    billing.hasPremiumPersonally$.mockReturnValue(of(premium));
    const guard = hasPremiumPersonallyGuard(
      locatorOf([
        [BillingAccountProfileStateService, billing],
        [AccountService, mockAccountServiceWith(userId)],
      ]),
    );
    expect(await guard(guardContext())).toBe(expected);
  });
});

describe("premiumInterestRedirectGuard", () => {
  const setup = (interest: boolean | Error, account = true) => {
    const state = mock<PremiumInterestStateService>();
    if (interest instanceof Error) {
      state.getPremiumInterest.mockRejectedValue(interest);
    } else {
      state.getPremiumInterest.mockResolvedValue(interest);
    }
    const accountService = account ? mockAccountServiceWith(userId) : mock<AccountService>();
    if (!account) {
      accountService.activeAccount$ = of(null);
    }
    const logService = mock<LogService>();
    const guard = premiumInterestRedirectGuard(
      locatorOf([
        [AccountService, accountService],
        [PremiumInterestStateService, state],
        [LogService, logService],
      ]),
    );
    return { guard, logService };
  };

  it("allows a user with no premium interest", async () => {
    expect(await setup(false).guard(guardContext())).toBe(true);
  });

  it("redirects to premium with the call to action", async () => {
    expect(await setup(true).guard(guardContext())).toBe(
      "/settings/subscription/premium?callToAction=upgradeToPremium",
    );
  });

  it("redirects to login without an account", async () => {
    expect(await setup(false, false).guard(guardContext())).toBe("/login");
  });

  it("fails open and logs", async () => {
    const { guard, logService } = setup(new Error("x"));
    expect(await guard(guardContext())).toBe(true);
    expect(logService.error).toHaveBeenCalled();
  });
});

describe("addPlanRedirectGuard", () => {
  const setup = (flag: boolean | Error) => {
    const configService = mock<ConfigService>();
    if (flag instanceof Error) {
      configService.getFeatureFlag.mockRejectedValue(flag);
    } else {
      configService.getFeatureFlag.mockResolvedValue(flag);
    }
    return addPlanRedirectGuard(
      locatorOf([
        [ConfigService, configService],
        [LogService, mock<LogService>()],
      ]),
    );
  };

  it("passes through with the flag off", async () => {
    expect(await setup(false)(guardContext("/create-organization"))).toBe(true);
  });

  it("redirects to add-plan keeping every query param", async () => {
    expect(
      await setup(true)(guardContext("/create-organization?plan=teams&product=0,1&trialLength=14")),
    ).toBe("/settings/add-plan?plan=teams&product=0%2C1&trialLength=14");
  });

  it("fails open", async () => {
    expect(await setup(new Error("x"))(guardContext("/create-organization"))).toBe(true);
  });
});

describe("setupExtensionRedirectGuard", () => {
  const setup = (
    options: {
      dismissed?: boolean;
      created?: Date | Error;
      suppress?: boolean;
      account?: boolean;
    } = {},
  ) => {
    const accountService =
      options.account === false ? mock<AccountService>() : mockAccountServiceWith(userId);
    if (options.account === false) {
      accountService.activeAccount$ = of(null);
    }
    const configService = mock<ConfigService>();
    configService.serverSettings$ = of({
      suppressOnboardingInterstitials: options.suppress,
    } as never);
    const profile = mock<VaultProfileService>();
    if (options.created instanceof Error) {
      profile.getProfileCreationDate.mockRejectedValue(options.created);
    } else {
      profile.getProfileCreationDate.mockResolvedValue(options.created ?? new Date());
    }
    const stateProvider = mock<StateProvider>();
    stateProvider.getUser.mockReturnValue({ state$: of(options.dismissed ?? false) } as never);
    return setupExtensionRedirectGuard(
      locatorOf([
        [AccountService, accountService],
        [ConfigService, configService],
        [VaultProfileService, profile],
        [StateProvider, stateProvider],
      ]),
    );
  };

  beforeEach(() => {
    Utils.isMobileBrowser = false;
  });

  it("redirects a new, undismissed profile to /setup-extension", async () => {
    expect(await setup()(guardContext())).toBe("/setup-extension");
  });

  it("allows a profile older than 30 days", async () => {
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    expect(await setup({ created: old })(guardContext())).toBe(true);
  });

  it("allows when the profile check fails", async () => {
    expect(await setup({ created: new Error("x") })(guardContext())).toBe(true);
  });

  it("allows a dismissed page, suppressed interstitials and mobile browsers", async () => {
    expect(await setup({ dismissed: true })(guardContext())).toBe(true);
    expect(await setup({ suppress: true })(guardContext())).toBe(true);
    Utils.isMobileBrowser = true;
    expect(await setup()(guardContext())).toBe(true);
  });

  it("redirects to login without an account", async () => {
    expect(await setup({ account: false })(guardContext())).toBe("/login");
  });
});
