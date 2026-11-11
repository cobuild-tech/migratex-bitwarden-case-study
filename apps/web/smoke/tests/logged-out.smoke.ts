import {
  booted,
  currentRoute,
  expect,
  headings,
  openRoute,
  REAL_SERVER,
  savedDeepLink,
  test,
  unexpectedErrors,
} from "../support/fixtures";
import { ROUTES } from "../support/route-manifest";

/**
 * The logged-out baseline: every route lands where the Angular vault sends it, saves the same
 * deep link, renders the same heading and title, and logs no errors beyond the ones Angular
 * already logs.
 */
test.describe("logged out", () => {
  test.skip(REAL_SERVER, "The logged-out baseline was recorded against the stubbed server.");

  for (const route of ROUTES) {
    test(`${route.unit} ${route.hash}`, async ({ page, observation }) => {
      await openRoute(page, route.hash);

      expect(currentRoute(page)).toBe(route.landsOn);
      // Tells a guarded route apart from a missing one, which also ends on the login page.
      expect(await savedDeepLink(page)).toBe(route.deepLink);
      expect(await booted(page)).toBe(route.boots ?? true);
      if (route.heading != null) {
        expect(await headings(page)).toEqual([route.heading]);
      }
      if (route.title != null) {
        await expect(page).toHaveTitle(route.title);
      }
      const errors = unexpectedErrors(observation).filter(
        (error) => !route.knownErrors?.some((known) => known.test(error)),
      );
      expect(errors).toEqual([]);
      // Each known error must still occur. If a port stops logging one, update the manifest.
      for (const known of route.knownErrors ?? []) {
        expect(observation.errors.some((error) => known.test(error))).toBe(true);
      }
    });
  }
});
