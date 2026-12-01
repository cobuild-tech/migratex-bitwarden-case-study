import {
  SETUP_EXTENSION_DISMISSED_DISK,
  UserKeyDefinition,
} from "@bitwarden/common/platform/state";

/**
 * Whether the user dismissed the "set up the browser extension" page. Read by
 * `setupExtensionRedirectGuard` (route security) and written by the setup-extension page.
 */
export const SETUP_EXTENSION_DISMISSED = new UserKeyDefinition<boolean>(
  SETUP_EXTENSION_DISMISSED_DISK,
  "setupExtensionDismissed",
  {
    deserializer: (dismissed) => dismissed,
    clearOn: [],
  },
);
