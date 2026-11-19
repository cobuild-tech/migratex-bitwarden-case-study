import { firstValueFrom, map } from "rxjs";

import { LoginStrategyServiceAbstraction } from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { DeviceTrustServiceAbstraction } from "@bitwarden/common/key-management/device-trust/abstractions/device-trust.service.abstraction";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { MasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { VaultTimeoutSettingsService } from "@bitwarden/common/key-management/vault-timeout";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { KeyService } from "@bitwarden/key-management";
import { ServiceLocator, WebGuard } from "@bitwarden/react-core";

import { buildPath, requestQueryParam, requestQueryParams, routerPath } from "./route-request";

/** Port of `authGuard`. */
export function authGuard(locator: ServiceLocator): WebGuard {
  return async ({ request }) => {
    const authService = locator.get(AuthService);
    const messagingService = locator.get(MessagingService);
    const keyConnectorService = locator.get(KeyConnectorService);
    const accountService = locator.get(AccountService);
    const masterPasswordService = locator.get(MasterPasswordServiceAbstraction);
    const url = routerPath(request);

    const authStatus = await authService.getAuthStatus();

    if (authStatus === AuthenticationStatus.LoggedOut) {
      messagingService.send("authBlocked", { url });
      return false;
    }

    const userId = (await firstValueFrom(accountService.activeAccount$))!.id;
    const forceSetPasswordReason = await firstValueFrom(
      masterPasswordService.forceSetPasswordReason$(userId),
    );

    // User JIT provisioned into a master-password-encryption org
    if (
      authStatus === AuthenticationStatus.Locked &&
      forceSetPasswordReason === ForceSetPasswordReason.SsoNewJitProvisionedUser &&
      !url.includes("set-initial-password")
    ) {
      return "/set-initial-password";
    }

    // TDE Offboarding on untrusted device
    if (
      authStatus === AuthenticationStatus.Locked &&
      forceSetPasswordReason === ForceSetPasswordReason.TdeOffboardingUntrustedDevice &&
      !url.includes("set-initial-password")
    ) {
      return "/set-initial-password";
    }

    // Exemptions for the two scenarios above: the "set-initial-password" route is guarded by authGuard.
    if (
      authStatus === AuthenticationStatus.Locked &&
      forceSetPasswordReason !== ForceSetPasswordReason.SsoNewJitProvisionedUser &&
      forceSetPasswordReason !== ForceSetPasswordReason.TdeOffboardingUntrustedDevice
    ) {
      messagingService.send("lockedUrl", { url });
      return buildPath(["lock"], { queryParams: { promptBiometric: true } });
    }

    // A user who needs to set a password they don't have yet: TDE account recovery permission, or
    // TDE offboarding on a trusted device.
    if (
      (forceSetPasswordReason ===
        ForceSetPasswordReason.TdeUserWithoutPasswordHasPasswordResetPermission ||
        forceSetPasswordReason === ForceSetPasswordReason.TdeOffboarding) &&
      !url.includes("set-initial-password")
    ) {
      return "/set-initial-password";
    }

    // A user who has a password but must set a new one: account recovery, weak password on login.
    if (
      (forceSetPasswordReason === ForceSetPasswordReason.AdminForcePasswordReset ||
        forceSetPasswordReason === ForceSetPasswordReason.WeakMasterPassword) &&
      !url.includes("change-password")
    ) {
      return "/change-password";
    }

    // Remove password when Key Connector is enabled
    if (
      forceSetPasswordReason == ForceSetPasswordReason.None &&
      !url.includes("remove-password") &&
      (await firstValueFrom(keyConnectorService.convertAccountRequired$))
    ) {
      return "/remove-password";
    }

    return true;
  };
}

/** Port of `activeAuthGuard()`: needs a login in progress, else `/login`. */
export function activeAuthGuard(locator: ServiceLocator): WebGuard {
  return async () => {
    const loginStrategyService = locator.get(LoginStrategyServiceAbstraction);
    const logService = locator.get(LogService);

    const authType = await firstValueFrom(loginStrategyService.currentAuthType$);
    if (authType === null) {
      logService.error("No active login session found.");
      return "/login";
    }

    return true;
  };
}

/** Port of `TwoFactorAuthGuard`. */
export function twoFactorAuthGuard(locator: ServiceLocator): WebGuard {
  return async () => {
    const loginStrategyService = locator.get(LoginStrategyServiceAbstraction);
    const twoFactorService = locator.get(TwoFactorService);

    const currentAuthType = await firstValueFrom(loginStrategyService.currentAuthType$);
    const userIsAuthenticating = currentAuthType !== null;

    const twoFactorProviders = await twoFactorService.getProviders();

    if (!userIsAuthenticating || twoFactorProviders == null) {
      return "/login";
    }

    return true;
  };
}

/** Port of `lockGuard()`: only the lock screen's own state may reach it. */
export function lockGuard(locator: ServiceLocator): WebGuard {
  return async ({ request }) => {
    const authService = locator.get(AuthService);
    const keyService = locator.get(KeyService);
    const deviceTrustService = locator.get(DeviceTrustServiceAbstraction);
    const userVerificationService = locator.get(UserVerificationService);
    const vaultTimeoutSettingsService = locator.get(VaultTimeoutSettingsService);
    const accountService = locator.get(AccountService);
    const keyConnectorService = locator.get(KeyConnectorService);

    const activeUser = await firstValueFrom(accountService.activeAccount$);

    // No active user (the user logged out on the lock screen): redirect to root.
    if (!activeUser) {
      return "/";
    }

    const authStatus = await firstValueFrom(authService.authStatusFor$(activeUser.id));
    if (authStatus !== AuthenticationStatus.Locked) {
      return "/";
    }

    if (
      (await firstValueFrom(keyConnectorService.requiresDomainConfirmation$(activeUser.id))) != null
    ) {
      return "/confirm-key-connector-domain";
    }

    // A user who can't lock can't reach the lock screen.
    const canLock = await vaultTimeoutSettingsService.canLock(activeUser.id);
    if (!canLock) {
      return false;
    }

    const tdeEnabled = await firstValueFrom(deviceTrustService.supportsDeviceTrust$);

    // Exception for the login-initiated page's "approve with master password" flow. The MP check
    // stops direct manual navigation from other locked pages for users without a MP.
    if (
      requestQueryParam(request, "from") === "login-initiated" &&
      tdeEnabled &&
      (await userVerificationService.hasMasterPassword())
    ) {
      return true;
    }

    // A TDE user who navigates straight to lock without ever having had a user key is rejected.
    const everHadUserKey = await firstValueFrom(keyService.everHadUserKey$(activeUser.id));
    if (tdeEnabled && !everHadUserKey) {
      return false;
    }

    return true;
  };
}

/** Port of `tdeDecryptionRequiredGuard()`. */
export function tdeDecryptionRequiredGuard(locator: ServiceLocator): WebGuard {
  return async () => {
    const authService = locator.get(AuthService);
    const keyService = locator.get(KeyService);
    const deviceTrustService = locator.get(DeviceTrustServiceAbstraction);
    const accountService = locator.get(AccountService);
    const logService = locator.get(LogService);

    const userId = await firstValueFrom(accountService.activeAccount$.pipe(map((a) => a?.id)));
    if (userId == null) {
      return "/";
    }

    const authStatus = await authService.getAuthStatus();
    const tdeEnabled = await firstValueFrom(deviceTrustService.supportsDeviceTrust$);
    const everHadUserKey = await firstValueFrom(keyService.everHadUserKey$(userId));

    // Only a locked, TDE-enabled user who has never had a user key belongs on decryption options.
    if (authStatus !== AuthenticationStatus.Locked || !tdeEnabled || everHadUserKey) {
      return "/";
    }

    logService.info(
      "Sending user to TDE decryption options. AuthStatus is %s. TDE support is %s. Ever had user key is %s.",
      AuthenticationStatus[authStatus],
      tdeEnabled,
      everHadUserKey,
    );

    return true;
  };
}

type UnauthRoutes = { homepage: () => string; locked: string };

const defaultUnauthRoutes: UnauthRoutes = { homepage: () => "/vault", locked: "/lock" };

/** Port of `unauthGuardFn(overrides)`: anonymous-only routes. */
export function unauthGuardFn(
  locator: ServiceLocator,
  overrides: Partial<UnauthRoutes> = {},
): WebGuard {
  const routes = { ...defaultUnauthRoutes, ...overrides };
  return async () => {
    const accountService = locator.get(AccountService);
    const authService = locator.get(AuthService);
    const keyService = locator.get(KeyService);
    const deviceTrustService = locator.get(DeviceTrustServiceAbstraction);
    const logService = locator.get(LogService);

    const activeUser = await firstValueFrom(accountService.activeAccount$);

    if (!activeUser) {
      return true;
    }

    const authStatus = await firstValueFrom(authService.authStatusFor$(activeUser.id));

    if (authStatus == null || authStatus === AuthenticationStatus.LoggedOut) {
      return true;
    }

    if (authStatus === AuthenticationStatus.Unlocked) {
      return routes.homepage();
    }

    const tdeEnabled = await firstValueFrom(
      deviceTrustService.supportsDeviceTrustByUserId$(activeUser.id),
    );
    const everHadUserKey = await firstValueFrom(keyService.everHadUserKey$(activeUser.id));

    // Locked, TDE enabled and not yet decrypted: login decryption options.
    if (authStatus === AuthenticationStatus.Locked && tdeEnabled && !everHadUserKey) {
      logService.info(
        "Sending user to TDE decryption options. AuthStatus is %s. TDE support is %s. Ever had user key is %s.",
        AuthenticationStatus[authStatus],
        tdeEnabled,
        everHadUserKey,
      );
      return "/login-initiated";
    }

    return routes.locked;
  };
}

type RedirectRoutes = { loggedIn: string; loggedOut: string; locked: string; notDecrypted: string };

const defaultRedirectRoutes: RedirectRoutes = {
  loggedIn: "/vault",
  loggedOut: "/login",
  locked: "/lock",
  notDecrypted: "/login-initiated",
};

/** Port of `redirectGuard(overrides)`: sends the root route by auth status, keeping the query. */
export function redirectGuard(
  locator: ServiceLocator,
  overrides: Partial<RedirectRoutes> = {},
): WebGuard {
  const routes = { ...defaultRedirectRoutes, ...overrides };
  return async ({ request }) => {
    const authService = locator.get(AuthService);
    const keyService = locator.get(KeyService);
    const deviceTrustService = locator.get(DeviceTrustServiceAbstraction);
    const accountService = locator.get(AccountService);
    const logService = locator.get(LogService);
    const queryParams = requestQueryParams(request);

    const authStatus = await authService.getAuthStatus();

    if (authStatus === AuthenticationStatus.LoggedOut) {
      return buildPath([routes.loggedOut], { queryParams });
    }

    if (authStatus === AuthenticationStatus.Unlocked) {
      return buildPath([routes.loggedIn], { queryParams });
    }

    // Locked: TDE locked state (TDE enabled and the user has never had a user key).
    const tdeEnabled = await firstValueFrom(deviceTrustService.supportsDeviceTrust$);
    const userId = await firstValueFrom(accountService.activeAccount$.pipe(getUserId));
    const everHadUserKey = await firstValueFrom(keyService.everHadUserKey$(userId));
    if (authStatus === AuthenticationStatus.Locked && tdeEnabled && !everHadUserKey) {
      logService.info(
        "Sending user to TDE decryption options. AuthStatus is %s. TDE support is %s. Ever had user key is %s.",
        AuthenticationStatus[authStatus],
        tdeEnabled,
        everHadUserKey,
      );
      return buildPath([routes.notDecrypted], { queryParams });
    }

    if (authStatus === AuthenticationStatus.Locked) {
      return buildPath([routes.locked], { queryParams });
    }

    return "/";
  };
}
