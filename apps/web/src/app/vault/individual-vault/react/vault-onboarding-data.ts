import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";

import { VaultOnboardingTasks } from "../vault-onboarding/services/vault-onboarding.service";

/** Accounts created after this date see the checklist (`onboardingReleaseDate`). */
export const ONBOARDING_RELEASE_DATE = new Date("2024-04-02");

/** `setInstallExtLink`: the store page for the current browser. */
export function extensionUrlFor(
  platform: Pick<
    PlatformUtilsService,
    "isChrome" | "isFirefox" | "isSafari" | "isOpera" | "isEdge"
  >,
): string {
  if (platform.isChrome()) {
    return "https://chromewebstore.google.com/detail/bitwarden-password-manager/nngceckbapebfimnlniiiahkandclblb";
  }
  if (platform.isFirefox()) {
    return "https://addons.mozilla.org/en-US/firefox/addon/bitwarden-password-manager/";
  }
  if (platform.isSafari()) {
    return "https://apps.apple.com/us/app/bitwarden/id1352778147?mt=12";
  }
  if (platform.isOpera()) {
    return "https://addons.opera.com/extensions/details/bitwarden-free-password-manager/";
  }
  if (platform.isEdge()) {
    return "https://microsoftedge.microsoft.com/addons/detail/jbkfoedolllekgbhcbcoahefnbanhhlh";
  }
  return "https://bitwarden.com/download/#downloads-web-browser";
}

/** `showOnboarding`: any task still open. */
export function hasPendingTasks(tasks: VaultOnboardingTasks | null | undefined): boolean {
  return tasks != null && Object.values(tasks).includes(false);
}

/** `checkCreationDate`: profile created after the release date. */
export function isNewAccount(creationDate: string | Date): boolean {
  return ONBOARDING_RELEASE_DATE < new Date(creationDate);
}

/** `OnboardingComponent.ngAfterContentInit`: open while at most one task is complete. */
export function onboardingInitiallyOpen(completed: readonly boolean[]): boolean {
  return completed.filter(Boolean).length <= 1;
}

export const ALL_TASKS_DONE: VaultOnboardingTasks = {
  createAccount: true,
  importData: true,
  installExtension: true,
};
