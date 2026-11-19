import { filter, firstValueFrom, timeout } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { EventUploadService } from "@bitwarden/common/dirt/event-logs";
import { ProcessReloadServiceAbstraction } from "@bitwarden/common/key-management/process-reload";
import { StateService } from "@bitwarden/common/platform/abstractions/state.service";
import { StateEventRunnerService } from "@bitwarden/common/platform/state";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { InternalFolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { BiometricStateService, KeyService } from "@bitwarden/key-management";
import { NavigationCommands } from "@bitwarden/react-core";

export const LOGOUT_COMPLETE_TIMEOUT_MS = 5_000;

export interface LogOutDeps {
  /** Shows the loading state and puts `layout_frontend` on `<body>` before anything else runs. */
  showLoading: () => void;
  navigate: (commands: NavigationCommands) => Promise<boolean>;
  eventUploadService: EventUploadService;
  accountService: AccountService;
  authService: AuthService;
  keyService: KeyService;
  cipherService: CipherService;
  folderService: InternalFolderService;
  biometricStateService: BiometricStateService;
  stateEventRunnerService: StateEventRunnerService;
  stateService: StateService;
  tokenService: TokenService;
  processReloadService: ProcessReloadServiceAbstraction;
}

/**
 * `AppComponent.logOut`, in the same order: loading state, upload events, start waiting for the
 * logged-out status (so the wait cannot miss it), clear keys/ciphers/folders/biometrics, run the
 * `logout` state events, then `authService.logOut`, whose callback cleans state, tokens and
 * accounts, waits for the status, redirects, and reloads the process.
 */
export async function logOut(deps: LogOutDeps, redirect = true): Promise<void> {
  // Applied first to avoid a flash of the login screen before the process reload fires.
  deps.showLoading();

  // No logout-reason toast: the process reload prevents it from being read.
  await deps.eventUploadService.uploadEvents();
  const userId = await firstValueFrom(getUserId(deps.accountService.activeAccount$));

  const logoutPromise = firstValueFrom(
    deps.authService.authStatusFor$(userId).pipe(
      filter((authenticationStatus) => authenticationStatus === AuthenticationStatus.LoggedOut),
      timeout({
        first: LOGOUT_COMPLETE_TIMEOUT_MS,
        with: () => {
          throw new Error("The logout process did not complete in a reasonable amount of time.");
        },
      }),
    ),
  );

  await Promise.all([
    deps.keyService.clearKeys(userId),
    deps.cipherService.clear(userId),
    deps.folderService.clear(userId),
    deps.biometricStateService.logout(userId),
  ]);

  await deps.stateEventRunnerService.handleEvent("logout", userId);

  deps.authService.logOut(async () => {
    await deps.stateService.clean({ userId });
    await deps.tokenService.clearTokens(userId);
    await deps.accountService.clean(userId);
    await deps.accountService.switchAccount(null);

    await logoutPromise;

    if (redirect) {
      await deps.navigate(["/"]);
    }

    // Wipe the process to clear secrets in memory. The loading state and `layout_frontend` are
    // deliberately not reset: the reload replaces the whole app.
    await deps.processReloadService.reloadProcess();
  }, userId);
}
