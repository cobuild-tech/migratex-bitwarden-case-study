import { mock } from "jest-mock-extended";
import { BehaviorSubject, of } from "rxjs";

import { LoginStrategyServiceAbstraction } from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { DeviceTrustServiceAbstraction } from "@bitwarden/common/key-management/device-trust/abstractions/device-trust.service.abstraction";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { MasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { VaultTimeoutSettingsService } from "@bitwarden/common/key-management/vault-timeout";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { KeyService } from "@bitwarden/key-management";

import {
  activeAuthGuard,
  authGuard,
  lockGuard,
  redirectGuard,
  tdeDecryptionRequiredGuard,
  twoFactorAuthGuard,
  unauthGuardFn,
} from "./auth-guards";
import { guardContext, locatorOf } from "./route-security-test-helpers";

const userId = "user-id" as UserId;

describe("authGuard", () => {
  function setup(status: AuthenticationStatus, reason: ForceSetPasswordReason, convert = false) {
    const authService = mock<AuthService>();
    authService.getAuthStatus.mockResolvedValue(status);
    const messagingService = mock<MessagingService>();
    const keyConnectorService = mock<KeyConnectorService>();
    keyConnectorService.convertAccountRequired$ = of(convert);
    const masterPasswordService = mock<MasterPasswordServiceAbstraction>();
    masterPasswordService.forceSetPasswordReason$.mockReturnValue(of(reason));
    const guard = authGuard(
      locatorOf([
        [AuthService, authService],
        [MessagingService, messagingService],
        [KeyConnectorService, keyConnectorService],
        [AccountService, mockAccountServiceWith(userId)],
        [MasterPasswordServiceAbstraction, masterPasswordService],
      ]),
    );
    return { guard, messagingService };
  }

  it("allows an unlocked user", async () => {
    const { guard } = setup(AuthenticationStatus.Unlocked, ForceSetPasswordReason.None);
    expect(await guard(guardContext("/vault"))).toBe(true);
  });

  it("rejects a logged out user and reports the blocked URL", async () => {
    const { guard, messagingService } = setup(
      AuthenticationStatus.LoggedOut,
      ForceSetPasswordReason.None,
    );
    expect(await guard(guardContext("/vault?x=1"))).toBe(false);
    expect(messagingService.send).toHaveBeenCalledWith("authBlocked", { url: "/vault?x=1" });
  });

  it("sends a locked user to the lock screen with biometric prompting", async () => {
    const { guard, messagingService } = setup(
      AuthenticationStatus.Locked,
      ForceSetPasswordReason.None,
    );
    expect(await guard(guardContext("/vault"))).toBe("/lock?promptBiometric=true");
    expect(messagingService.send).toHaveBeenCalledWith("lockedUrl", { url: "/vault" });
  });

  it("sends a locked TDE offboarding user to /set-initial-password, and lets them stay there", async () => {
    const { guard } = setup(
      AuthenticationStatus.Locked,
      ForceSetPasswordReason.TdeOffboardingUntrustedDevice,
    );
    expect(await guard(guardContext("/vault"))).toBe("/set-initial-password");
    expect(await guard(guardContext("/set-initial-password"))).toBe(true);
  });

  it.each([
    ForceSetPasswordReason.TdeUserWithoutPasswordHasPasswordResetPermission,
    ForceSetPasswordReason.TdeOffboarding,
  ])("requires an initial password for reason %s when unlocked", async (reason) => {
    const { guard } = setup(AuthenticationStatus.Unlocked, reason);
    expect(await guard(guardContext("/vault"))).toBe("/set-initial-password");
    expect(await guard(guardContext("/set-initial-password"))).toBe(true);
  });

  it.each([
    ForceSetPasswordReason.AdminForcePasswordReset,
    ForceSetPasswordReason.WeakMasterPassword,
  ])("requires a password change for reason %s", async (reason) => {
    const { guard } = setup(AuthenticationStatus.Unlocked, reason);
    expect(await guard(guardContext("/vault"))).toBe("/change-password");
    expect(await guard(guardContext("/change-password"))).toBe(true);
  });

  it("sends a locked JIT provisioned user to /set-initial-password", async () => {
    const { guard } = setup(
      AuthenticationStatus.Locked,
      ForceSetPasswordReason.SsoNewJitProvisionedUser,
    );
    expect(await guard(guardContext("/vault"))).toBe("/set-initial-password");
  });

  it("sends a Key Connector conversion user to /remove-password", async () => {
    const { guard } = setup(AuthenticationStatus.Unlocked, ForceSetPasswordReason.None, true);
    expect(await guard(guardContext("/vault"))).toBe("/remove-password");
    expect(await guard(guardContext("/remove-password"))).toBe(true);
  });
});

describe("activeAuthGuard", () => {
  const run = (authType: unknown) => {
    const loginStrategyService = mock<LoginStrategyServiceAbstraction>();
    loginStrategyService.currentAuthType$ = new BehaviorSubject(authType) as never;
    const logService = mock<LogService>();
    return activeAuthGuard(
      locatorOf([
        [LoginStrategyServiceAbstraction, loginStrategyService],
        [LogService, logService],
      ]),
    )(guardContext("/device-verification"));
  };

  it("allows an active login session", async () => {
    expect(await run("password")).toBe(true);
  });

  it("redirects to /login without a session", async () => {
    expect(await run(null)).toBe("/login");
  });
});

describe("twoFactorAuthGuard", () => {
  const run = (authType: unknown, providers: unknown) => {
    const loginStrategyService = mock<LoginStrategyServiceAbstraction>();
    loginStrategyService.currentAuthType$ = of(authType) as never;
    const twoFactorService = mock<TwoFactorService>();
    twoFactorService.getProviders.mockResolvedValue(providers as never);
    return twoFactorAuthGuard(
      locatorOf([
        [LoginStrategyServiceAbstraction, loginStrategyService],
        [TwoFactorService, twoFactorService],
      ]),
    )(guardContext("/2fa"));
  };

  it("allows an authenticating user with providers", async () => {
    expect(await run("password", new Map())).toBe(true);
  });

  it("redirects to /login without a session or providers", async () => {
    expect(await run(null, new Map())).toBe("/login");
    expect(await run("password", null)).toBe("/login");
  });
});

describe("lockGuard", () => {
  function setup(options: {
    account?: boolean;
    status?: AuthenticationStatus;
    canLock?: boolean;
    tde?: boolean;
    everHadUserKey?: boolean;
    hasMasterPassword?: boolean;
    domainConfirmation?: unknown;
  }) {
    const authService = mock<AuthService>();
    authService.authStatusFor$.mockReturnValue(of(options.status ?? AuthenticationStatus.Locked));
    const keyService = mock<KeyService>();
    keyService.everHadUserKey$.mockReturnValue(of(options.everHadUserKey ?? true));
    const deviceTrustService = mock<DeviceTrustServiceAbstraction>();
    deviceTrustService.supportsDeviceTrust$ = of(options.tde ?? false);
    const userVerificationService = mock<UserVerificationService>();
    userVerificationService.hasMasterPassword.mockResolvedValue(options.hasMasterPassword ?? true);
    const vaultTimeoutSettingsService = mock<VaultTimeoutSettingsService>();
    vaultTimeoutSettingsService.canLock.mockResolvedValue(options.canLock ?? true);
    const keyConnectorService = mock<KeyConnectorService>();
    keyConnectorService.requiresDomainConfirmation$.mockReturnValue(
      of((options.domainConfirmation ?? null) as never),
    );
    const accountService =
      options.account === false ? mock<AccountService>() : mockAccountServiceWith(userId);
    if (options.account === false) {
      accountService.activeAccount$ = of(null);
    }
    return lockGuard(
      locatorOf([
        [AuthService, authService],
        [KeyService, keyService],
        [DeviceTrustServiceAbstraction, deviceTrustService],
        [UserVerificationService, userVerificationService],
        [VaultTimeoutSettingsService, vaultTimeoutSettingsService],
        [AccountService, accountService],
        [KeyConnectorService, keyConnectorService],
      ]),
    );
  }

  it("redirects to root without an active user", async () => {
    expect(await setup({ account: false })(guardContext("/lock"))).toBe("/");
  });

  it.each([AuthenticationStatus.Unlocked, AuthenticationStatus.LoggedOut])(
    "redirects to root when the user is %s",
    async (status) => {
      expect(await setup({ status })(guardContext("/lock"))).toBe("/");
    },
  );

  it("allows a locked user who can lock", async () => {
    expect(await setup({})(guardContext("/lock"))).toBe(true);
  });

  it("rejects when the user can't lock", async () => {
    expect(await setup({ canLock: false })(guardContext("/lock"))).toBe(false);
  });

  it("redirects to confirm-key-connector-domain when confirmation is required", async () => {
    expect(await setup({ domainConfirmation: { x: 1 } })(guardContext("/lock"))).toBe(
      "/confirm-key-connector-domain",
    );
  });

  it("allows the login-initiated exception for a TDE user with a master password", async () => {
    const guard = setup({ tde: true, everHadUserKey: false, hasMasterPassword: true });
    expect(await guard(guardContext("/lock?from=login-initiated"))).toBe(true);
  });

  it("rejects a TDE user who never had a user key", async () => {
    expect(await setup({ tde: true, everHadUserKey: false })(guardContext("/lock"))).toBe(false);
  });

  it("rejects the exception when the user has no master password", async () => {
    const guard = setup({ tde: true, everHadUserKey: false, hasMasterPassword: false });
    expect(await guard(guardContext("/lock?from=login-initiated"))).toBe(false);
  });
});

describe("tdeDecryptionRequiredGuard", () => {
  function setup(options: {
    account?: boolean;
    status?: AuthenticationStatus;
    tde?: boolean;
    key?: boolean;
  }) {
    const authService = mock<AuthService>();
    authService.getAuthStatus.mockResolvedValue(options.status ?? AuthenticationStatus.Locked);
    const keyService = mock<KeyService>();
    keyService.everHadUserKey$.mockReturnValue(of(options.key ?? false));
    const deviceTrustService = mock<DeviceTrustServiceAbstraction>();
    deviceTrustService.supportsDeviceTrust$ = of(options.tde ?? true);
    const accountService = mock<AccountService>();
    accountService.activeAccount$ = of(
      options.account === false ? null : ({ id: userId } as never),
    );
    return tdeDecryptionRequiredGuard(
      locatorOf([
        [AuthService, authService],
        [KeyService, keyService],
        [DeviceTrustServiceAbstraction, deviceTrustService],
        [AccountService, accountService],
        [LogService, mock<LogService>()],
      ]),
    )(guardContext("/login-initiated"));
  }

  it("redirects to root without an active account", async () => {
    expect(await setup({ account: false })).toBe("/");
  });

  it("redirects to root when TDE is off or a user key exists", async () => {
    expect(await setup({ tde: false })).toBe("/");
    expect(await setup({ key: true })).toBe("/");
    expect(await setup({ status: AuthenticationStatus.Unlocked })).toBe("/");
  });

  it("allows a locked TDE user who has never decrypted", async () => {
    expect(await setup({})).toBe(true);
  });
});

describe("unauthGuardFn", () => {
  function setup(
    status: AuthenticationStatus | null,
    options: { account?: boolean; tde?: boolean; key?: boolean } = {},
    overrides = {},
  ) {
    const authService = mock<AuthService>();
    authService.authStatusFor$.mockReturnValue(of(status as AuthenticationStatus));
    const keyService = mock<KeyService>();
    keyService.everHadUserKey$.mockReturnValue(of(options.key ?? true));
    const deviceTrustService = mock<DeviceTrustServiceAbstraction>();
    deviceTrustService.supportsDeviceTrustByUserId$.mockReturnValue(of(options.tde ?? false));
    const accountService = mock<AccountService>();
    accountService.activeAccount$ = of(
      options.account === false ? null : ({ id: userId } as never),
    );
    return unauthGuardFn(
      locatorOf([
        [AccountService, accountService],
        [AuthService, authService],
        [KeyService, keyService],
        [DeviceTrustServiceAbstraction, deviceTrustService],
        [LogService, mock<LogService>()],
      ]),
      overrides,
    )(guardContext("/login"));
  }

  it("allows an anonymous visitor", async () => {
    expect(await setup(null, { account: false })).toBe(true);
    expect(await setup(AuthenticationStatus.LoggedOut)).toBe(true);
  });

  it("sends an unlocked user to /vault, or the override", async () => {
    expect(await setup(AuthenticationStatus.Unlocked)).toBe("/vault");
    expect(
      await setup(AuthenticationStatus.Unlocked, {}, { homepage: () => "/testhomepage" }),
    ).toBe("/testhomepage");
  });

  it("sends a locked user to /lock, or the override", async () => {
    expect(await setup(AuthenticationStatus.Locked)).toBe("/lock");
    expect(await setup(AuthenticationStatus.Locked, {}, { locked: "/testlocked" })).toBe(
      "/testlocked",
    );
  });

  it("sends a locked TDE user who has not decrypted to /login-initiated", async () => {
    expect(await setup(AuthenticationStatus.Locked, { tde: true, key: false })).toBe(
      "/login-initiated",
    );
  });
});

describe("redirectGuard", () => {
  function setup(status: AuthenticationStatus, options: { tde?: boolean; key?: boolean } = {}) {
    const authService = mock<AuthService>();
    authService.getAuthStatus.mockResolvedValue(status);
    const keyService = mock<KeyService>();
    keyService.everHadUserKey$.mockReturnValue(of(options.key ?? true));
    const deviceTrustService = mock<DeviceTrustServiceAbstraction>();
    deviceTrustService.supportsDeviceTrust$ = of(options.tde ?? false);
    return redirectGuard(
      locatorOf([
        [AuthService, authService],
        [KeyService, keyService],
        [DeviceTrustServiceAbstraction, deviceTrustService],
        [AccountService, mockAccountServiceWith(userId)],
        [LogService, mock<LogService>()],
      ]),
    )(guardContext("/?foo=bar"));
  }

  it("routes by status, keeping the query", async () => {
    expect(await setup(AuthenticationStatus.LoggedOut)).toBe("/login?foo=bar");
    expect(await setup(AuthenticationStatus.Unlocked)).toBe("/vault?foo=bar");
    expect(await setup(AuthenticationStatus.Locked)).toBe("/lock?foo=bar");
    expect(await setup(AuthenticationStatus.Locked, { tde: true, key: false })).toBe(
      "/login-initiated?foo=bar",
    );
  });
});
