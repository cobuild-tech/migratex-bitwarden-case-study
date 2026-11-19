import { mock } from "jest-mock-extended";
import { BehaviorSubject, of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { EventUploadService } from "@bitwarden/common/dirt/event-logs";
import { ProcessReloadServiceAbstraction } from "@bitwarden/common/key-management/process-reload";
import { StateService } from "@bitwarden/common/platform/abstractions/state.service";
import { StateEventRunnerService } from "@bitwarden/common/platform/state";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { InternalFolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { BiometricStateService, KeyService } from "@bitwarden/key-management";

import { LogOutDeps, logOut } from "./app-logout";

const userId = "user-1" as UserId;

function setup() {
  const calls: string[] = [];
  const track = (name: string) => jest.fn().mockImplementation(async () => void calls.push(name));
  const status$ = new BehaviorSubject(AuthenticationStatus.Unlocked);

  const accountService = mock<AccountService>();
  (accountService as any).activeAccount$ = of({ id: userId });
  accountService.clean.mockImplementation(track("accountService.clean"));
  accountService.switchAccount.mockImplementation(track("accountService.switchAccount"));
  const authService = mock<AuthService>();
  authService.authStatusFor$.mockReturnValue(status$);
  let logOutCallback: () => Promise<void>;
  authService.logOut.mockImplementation((callback: () => Promise<void>) => {
    calls.push("authService.logOut");
    logOutCallback = callback;
  });
  const eventUploadService = mock<EventUploadService>();
  eventUploadService.uploadEvents.mockImplementation(track("uploadEvents"));
  const keyService = mock<KeyService>();
  keyService.clearKeys.mockImplementation(track("clearKeys"));
  const cipherService = mock<CipherService>();
  cipherService.clear.mockImplementation(track("cipher.clear"));
  const folderService = mock<InternalFolderService>();
  folderService.clear.mockImplementation(track("folder.clear"));
  const biometricStateService = mock<BiometricStateService>();
  biometricStateService.logout.mockImplementation(track("biometric.logout"));
  const stateEventRunnerService = mock<StateEventRunnerService>();
  stateEventRunnerService.handleEvent.mockImplementation(track("handleEvent"));
  const stateService = mock<StateService>();
  stateService.clean.mockImplementation(track("stateService.clean"));
  const tokenService = mock<TokenService>();
  tokenService.clearTokens.mockImplementation(track("clearTokens"));
  const processReloadService = mock<ProcessReloadServiceAbstraction>();
  processReloadService.reloadProcess.mockImplementation(track("reloadProcess"));

  const deps: LogOutDeps = {
    showLoading: jest.fn((): void => {
      calls.push("showLoading");
    }),
    navigate: jest.fn(async () => {
      calls.push("navigate");
      return true;
    }),
    eventUploadService,
    accountService,
    authService,
    keyService,
    cipherService,
    folderService,
    biometricStateService,
    stateEventRunnerService,
    stateService,
    tokenService,
    processReloadService,
  };
  return { deps, calls, status$, runCallback: () => logOutCallback() };
}

describe("logOut", () => {
  it("runs the cleanup in the Angular order and reloads the process last", async () => {
    const { deps, calls, status$, runCallback } = setup();
    await logOut(deps);

    expect(calls[0]).toBe("showLoading");
    expect(calls[1]).toBe("uploadEvents");
    expect(calls.slice(2, 6).sort()).toEqual(
      ["biometric.logout", "cipher.clear", "clearKeys", "folder.clear"].sort(),
    );
    expect(calls.slice(6)).toEqual(["handleEvent", "authService.logOut"]);
    expect(deps.stateEventRunnerService.handleEvent).toHaveBeenCalledWith("logout", userId);

    calls.length = 0;
    const done = runCallback();
    // The callback waits for the logged-out status before redirecting.
    await Promise.resolve();
    status$.next(AuthenticationStatus.LoggedOut);
    await done;
    expect(calls).toEqual([
      "stateService.clean",
      "clearTokens",
      "accountService.clean",
      "accountService.switchAccount",
      "navigate",
      "reloadProcess",
    ]);
    expect(deps.navigate).toHaveBeenCalledWith(["/"]);
    expect(deps.accountService.switchAccount).toHaveBeenCalledWith(null);
  });

  it("does not redirect when redirect is false, but still reloads", async () => {
    const { deps, status$, runCallback } = setup();
    await logOut(deps, false);
    status$.next(AuthenticationStatus.LoggedOut);
    await runCallback();
    expect(deps.navigate).not.toHaveBeenCalled();
    expect(deps.processReloadService.reloadProcess).toHaveBeenCalled();
  });

  it("fails and does not reload when the user never reaches logged out", async () => {
    jest.useFakeTimers();
    try {
      const { deps, runCallback } = setup();
      await logOut(deps);
      const result = runCallback();
      const assertion = expect(result).rejects.toThrow(
        "The logout process did not complete in a reasonable amount of time.",
      );
      await jest.advanceTimersByTimeAsync(5_000);
      await assertion;
      expect(deps.processReloadService.reloadProcess).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
