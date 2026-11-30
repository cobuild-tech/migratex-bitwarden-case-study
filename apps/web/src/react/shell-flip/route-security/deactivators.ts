import { firstValueFrom } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { CanDeactivate, ServiceLocator } from "@bitwarden/react-core";
import { SendFormService } from "@bitwarden/send-ui/send-form/abstractions/send-form.service";

import { policiesDeactivateHandler } from "../../../app/admin-console/organizations/policies/policies-deactivate-handler";
import { unsavedSendEditsHandler } from "../../../app/tools/guards/unsaved-send-edits-handler";

/**
 * Port of `unsavedSendEditsGuard`. The Sends page registers its handler for as long as it is
 * mounted; without one the shared form service asks (the Angular guard's fallback).
 */
export function unsavedSendEditsGuard(locator: ServiceLocator): CanDeactivate {
  return async () => {
    const handler = unsavedSendEditsHandler();
    if (handler) {
      return handler();
    }
    return locator.get(SendFormService).promptForUnsavedEdits();
  };
}

/**
 * Port of `PoliciesDeactivateGuard`. A locked or logged-out user always leaves (no discard dialog
 * mid lock/logout flow); otherwise the Policies page's registered handler decides.
 */
export function policiesDeactivateGuard(locator: ServiceLocator): CanDeactivate {
  return async () => {
    const accountService = locator.get(AccountService);
    const authService = locator.get(AuthService);

    // `switchAccount(null)` during logout leaves no active account.
    const account = await firstValueFrom(accountService.activeAccount$);
    if (account?.id == null) {
      return true;
    }
    const status = await firstValueFrom(authService.authStatusFor$(account.id));
    if (status !== AuthenticationStatus.Unlocked) {
      return true;
    }
    const handler = policiesDeactivateHandler();
    return handler ? handler() : true;
  };
}

export type DeactivatorFactory = (locator: ServiceLocator) => CanDeactivate;

/**
 * Route-tree deactivator ids to factories, for pages to attach with `useCanDeactivate`:
 * `useCanDeactivate(useMemo(() => webRouteDeactivators.PoliciesDeactivateGuard(locator), [locator]))`.
 */
export const webRouteDeactivators: Readonly<Record<string, DeactivatorFactory>> = {
  unsavedSendEditsGuard,
  PoliciesDeactivateGuard: policiesDeactivateGuard,
};
