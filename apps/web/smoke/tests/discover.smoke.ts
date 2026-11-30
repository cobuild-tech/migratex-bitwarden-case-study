import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  booted,
  currentRoute,
  headings,
  openRoute,
  savedDeepLink,
  test,
  unexpectedErrors,
} from "../support/fixtures";
import { DISCOVERY_ROUTES } from "../support/route-manifest";

/**
 * Records what each route does logged out: where it lands, whether the app boots, the deep link it saves, its heading
 * and title, the test ids it renders, the server calls it makes, and its errors. Off by
 * default; run with SMOKE_DISCOVER=1 to write `observed/<build>.json`. Run it on the flag-off
 * and flag-on builds and diff the two files to see every behavior change a React port made.
 */
const ENABLED = !!process.env.SMOKE_DISCOVER;
const BUILD = process.env.SMOKE_BUILD ?? "commercial-dev";
const OUT_DIR = resolve(__dirname, "../observed");

const observed: Record<string, unknown> = {};

test.describe("discover", () => {
  test.skip(!ENABLED, "Set SMOKE_DISCOVER=1 to record route behavior.");
  // One worker keeps every observation in this module's `observed`.
  test.describe.configure({ mode: "serial" });

  for (const hash of DISCOVERY_ROUTES) {
    test(hash, async ({ page, observation }) => {
      let failure: string | undefined;
      try {
        await openRoute(page, hash);
      } catch (error) {
        failure = error instanceof Error ? error.message.split("\n")[0] : String(error);
      }
      observed[hash] = {
        landsOn: currentRoute(page),
        booted: await booted(page),
        deepLink: await savedDeepLink(page),
        title: await page.title(),
        h1: await headings(page),
        testIds: await page
          .locator(":is(app-root, #root) [data-testid]:visible")
          .evaluateAll((els) => [...new Set(els.map((el) => el.getAttribute("data-testid")))]),
        serverCalls: observation.serverCalls,
        unexpectedErrors: unexpectedErrors(observation),
        ...(failure ? { failure } : {}),
      };
    });
  }

  test.afterAll(() => {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(resolve(OUT_DIR, `${BUILD}.json`), JSON.stringify(observed, null, 2) + "\n");
  });
});
