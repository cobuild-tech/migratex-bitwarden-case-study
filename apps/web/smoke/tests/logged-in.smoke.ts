import { Page } from "@playwright/test";

import {
  booted,
  currentRoute,
  expect,
  openRoute,
  REAL_SERVER,
  test,
  unexpectedErrors,
} from "../support/fixtures";
import {
  PLACEHOLDER_ORG_ID,
  PLACEHOLDER_PROVIDER_ID,
  resolveHash,
  ROUTES,
} from "../support/route-manifest";

/**
 * The logged-in baseline: every guarded route renders for a logged-in user instead of bouncing
 * to the login or lock page, and logs no errors. Needs a deployed vault and a test account;
 * skipped otherwise (see README.md). Use test accounts only: the password is sent to the server.
 */
const EMAIL = process.env.SMOKE_EMAIL;
const PASSWORD = process.env.SMOKE_PASSWORD;
const ORG_ID = process.env.SMOKE_ORG_ID;
const PROVIDER_ID = process.env.SMOKE_PROVIDER_ID;

/**
 * Errors caused by the test server, not the vault. Vaultwarden (`SMOKE_SERVER=vaultwarden`) has
 * no billing, subscription or organization two-factor API (404), and rejects the placeholder
 * emergency-access id (400). Those routes must still land and boot; only these errors are allowed.
 */
const NOT_FOUND = /^console: Failed to load resource: .*status of 404/;
const UNHANDLED = /^console: Unhandled error in angular /;
const SERVER_GAPS: Record<string, { route: RegExp; errors: RegExp[] }[]> = {
  vaultwarden: [
    { route: /^#\/settings\/subscription/, errors: [UNHANDLED, NOT_FOUND] },
    { route: /^#\/organizations\/[^/]+\/billing/, errors: [UNHANDLED, NOT_FOUND] },
    // The org layout loads the subscription to decide which report links to show.
    { route: /^#\/organizations\/[^/]+\/reporting\/events$/, errors: [UNHANDLED, NOT_FOUND] },
    { route: /^#\/organizations\/[^/]+\/settings\/two-factor$/, errors: [UNHANDLED, NOT_FOUND] },
    {
      route: /^#\/settings\/emergency-access\/[0-9a-f-]+$/,
      errors: [
        /^console: Failed to load resource: .*status of 400/,
        /^console: Unhandled error in angular EmergencyAccessViewError: .*Emergency access not valid/,
      ],
    },
  ],
};
const serverGaps = SERVER_GAPS[process.env.SMOKE_SERVER ?? ""] ?? [];

const POST_LOGIN_URL = /#\/(vault|setup-extension)/;
const POST_LOGIN_TIMEOUT_MS = 60_000;

async function logIn(page: Page) {
  await page.goto("/#/login");
  await page.getByTestId("login-email-input").fill(EMAIL!);
  await page.getByTestId("login-continue-button").click();
  await page.getByTestId("login-master-password-input").fill(PASSWORD!);
  await page.getByTestId("login-submit-button").click();
  await page.waitForURL(POST_LOGIN_URL, { timeout: POST_LOGIN_TIMEOUT_MS });
}

test.describe("logged in", () => {
  test.skip(
    !REAL_SERVER || !EMAIL || !PASSWORD,
    "Needs SMOKE_BASE_URL, SMOKE_EMAIL and SMOKE_PASSWORD (u03: no server yet).",
  );

  for (const route of ROUTES.filter((r) => r.access === "guarded")) {
    test(`${route.unit} ${route.hash}`, async ({ page, observation }) => {
      test.skip(route.hash.includes(PLACEHOLDER_ORG_ID) && !ORG_ID, "Needs SMOKE_ORG_ID.");
      test.skip(
        route.hash.includes(PLACEHOLDER_PROVIDER_ID) && !PROVIDER_ID,
        "Needs SMOKE_PROVIDER_ID.",
      );
      // The vault keeps its keys in memory, so every test logs in on its own.
      await logIn(page);

      await openRoute(page, resolveHash(route.hash, { orgId: ORG_ID, providerId: PROVIDER_ID }));

      expect(currentRoute(page)).not.toMatch(/^#\/(login|lock)$/);
      expect(await booted(page)).toBe(true);
      const gaps = serverGaps
        .filter((gap) => gap.route.test(route.hash))
        .flatMap((gap) => gap.errors);
      expect(
        unexpectedErrors(observation).filter((error) => !gaps.some((gap) => gap.test(error))),
      ).toEqual([]);
    });
  }
});
