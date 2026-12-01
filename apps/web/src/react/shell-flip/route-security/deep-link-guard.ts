import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { ServiceLocator, WebGuard } from "@bitwarden/react-core";

// Deep path: the `app/core` barrel also exports the Angular `CoreModule`.
// eslint-disable-next-line no-restricted-imports
import { RouterService } from "../../../app/core/router.service";

import { routerPath } from "./route-request";

/**
 * Port of `deepLinkGuard()`. Attach it only to routes a user can deep link to.
 *
 * The URL it persists is the app path plus query (`/vault?x=1`, never the hash router's `#`),
 * taken from `context.request.url` as Angular's `routerState.url` was. When the user is unlocked
 * and a deep link was stored, the stored URL is returned as a redirect; Angular called
 * `router.navigateByUrl` and let that navigation supersede this one.
 */
export function deepLinkGuard(locator: ServiceLocator): WebGuard {
  return async ({ request }) => {
    const authService = locator.get(AuthService);
    const routerService = locator.get(RouterService);

    const currentUrl = routerPath(request);
    const authStatus = await authService.getAuthStatus();

    if (authStatus === AuthenticationStatus.Unlocked) {
      const persistedPreLoginUrl: string | undefined =
        await routerService.getAndClearLoginRedirectUrl();
      if (persistedPreLoginUrl === undefined) {
        return true;
      }
      if (!Utils.isNullOrEmpty(persistedPreLoginUrl)) {
        return persistedPreLoginUrl.startsWith("/")
          ? persistedPreLoginUrl
          : `/${persistedPreLoginUrl}`;
      }
      return true;
    }

    // Locked or logged out: remember where the user was going.
    await routerService.persistLoginRedirectUrl(currentUrl);
    return true;
  };
}
