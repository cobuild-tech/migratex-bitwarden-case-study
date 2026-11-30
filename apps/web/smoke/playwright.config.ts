import { resolve } from "node:path";

import { defineConfig } from "@playwright/test";

/**
 * Route smoke suite for the Angular → React migration (.migration/units/u03-characterization-e2e.md).
 * Runs against a built vault, not the dev server, so the flag-off (Angular) and flag-on (React)
 * builds can be compared. Build first: `npx nx build web -c commercial-dev`.
 *
 * SMOKE_BUILD picks the build under dist/apps/web (default `commercial-dev`). SMOKE_BASE_URL
 * points the suite at a deployed vault instead, with no local server (see README.md).
 */
const BUILD = process.env.SMOKE_BUILD ?? "commercial-dev";
const PORT = Number(process.env.SMOKE_PORT ?? 8091);
const DIST_DIR = resolve(__dirname, "../../../dist/apps/web", BUILD);
const BASE_URL = process.env.SMOKE_BASE_URL;
const STATIC_ROUTING = process.env.SMOKE_STATIC_ROUTING === "1";
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.smoke.ts",
  outputDir: "test-results",
  // Every test opens a fresh, logged-out context, so tests are independent.
  fullyParallel: true,
  workers: CI ? 2 : 4,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: STATIC_ROUTING ? "https://web-vault.test" : (BASE_URL ?? `https://localhost:${PORT}`),
    // The local server's certificate is self-signed, and so is a local test server's
    // (SMOKE_INSECURE_TLS=1). A deployed vault keeps TLS checks.
    ignoreHTTPSErrors: STATIC_ROUTING || !BASE_URL || process.env.SMOKE_INSECURE_TLS === "1",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer:
    BASE_URL || STATIC_ROUTING
      ? undefined
      : {
          command: `node serve-dist.mjs "${DIST_DIR}" ${PORT}`,
          cwd: __dirname,
          url: `https://localhost:${PORT}`,
          ignoreHTTPSErrors: true,
          reuseExistingServer: !CI,
          stdout: "ignore",
          stderr: "pipe",
        },
});
