// FIXME: Update this file to be type safe and remove this and next line
// @ts-strict-ignore
import { firstValueFrom } from "rxjs";

import { Utils } from "@bitwarden/common/platform/misc/utils";
import { AppRouter } from "@bitwarden/common/platform/navigation";
import {
  KeyDefinition,
  ROUTER_DISK,
  StateProvider,
  GlobalState,
} from "@bitwarden/common/platform/state";

/**
 * Data properties acceptable for use in route objects (see usage in oss-routing.module.ts for example)
 */
export interface RouteDataProperties {
  /**
   * Title of the current HTML document (shows in browser tab)
   */
  titleId?: string;
  /**
   * doNotSaveUrl - choose to not keep track of the previous URL in memory in the RouterService
   */
  doNotSaveUrl?: boolean;
}

const DEEP_LINK_REDIRECT_URL = new KeyDefinition(ROUTER_DISK, "deepLinkRedirectUrl", {
  deserializer: (value: string) => value,
});

/**
 * Deep-link redirect state and previous-url tracking for the web vault. Tab titles are set by the
 * React shell (`useDocumentTitle`).
 *
 * TODO PM-44175: Clean it up:
 * 1. Move the deep-link redirect state and its methods into `DeepLinkRedirectService`
 *    (`WebDeepLinkRedirectService` on web).
 * 2. Remove `previousUrl` tracking and `RouteDataProperties.doNotSaveUrl`. Nothing reads this
 *    service's `previousUrl`, so on web `doNotSaveUrl` has no effect. Callers of
 *    `setPreviousUrl` must move to the deep-link redirect or be deleted first. Browser's
 *    `doNotSaveUrl` is a separate route-data property with its own readers.
 */
export class RouterService {
  /**
   * The string value of the URL the user tried to navigate to while unauthenticated.
   *
   * Developed to allow users to deep link even when the navigation gets interrupted
   * by the authentication process.
   */
  private deepLinkRedirectUrlState: GlobalState<string>;

  private previousUrl: string = undefined;

  constructor(
    router: AppRouter,
    private stateProvider: StateProvider,
  ) {
    this.deepLinkRedirectUrlState = this.stateProvider.getGlobal(DEEP_LINK_REDIRECT_URL);

    // Remember every landed url as the previous url.
    router.navigationEnd$.subscribe((url) => this.setPreviousUrl(url));
  }

  getPreviousUrl(): string | undefined {
    return this.previousUrl;
  }

  setPreviousUrl(url: string): void {
    this.previousUrl = url;
  }

  /**
   * Save URL to Global State. This service is used during the login process
   * @param url URL being saved to the Global State
   */
  async persistLoginRedirectUrl(url: string): Promise<void> {
    await this.deepLinkRedirectUrlState.update(() => url);
  }

  /**
   * Fetch and clear persisted LoginRedirectUrl if present in state
   */
  async getAndClearLoginRedirectUrl(): Promise<string | undefined> {
    const persistedPreLoginUrl = await firstValueFrom(this.deepLinkRedirectUrlState.state$);

    if (!Utils.isNullOrEmpty(persistedPreLoginUrl)) {
      await this.persistLoginRedirectUrl(null);
      return persistedPreLoginUrl;
    }

    return;
  }
}
