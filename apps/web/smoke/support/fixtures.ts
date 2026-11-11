import { expect, Page, test as base } from "@playwright/test";

/**
 * The web vault calls its server on its own origin (apps/web/config/base.json has no `urls`).
 * There is no server in the smoke suite, so these paths are stubbed.
 */
const SERVER_PATHS = /^\/(api|identity|events|notifications|icons)(\/|$)/;

/**
 * The smallest `/api/config` the vault accepts; missing sections parse as empty. Every server
 * feature flag is off (empty `FeatureStates`), so the baseline is the vault with default flags.
 */
function serverConfig(origin: string) {
  return {
    Version: "2026.10.0",
    GitHash: "smoke",
    Environment: {
      Vault: origin,
      Api: `${origin}/api`,
      Identity: `${origin}/identity`,
      Notifications: `${origin}/notifications`,
      Sso: "",
    },
    FeatureStates: {},
    Settings: {},
  };
}

/**
 * Errors every page logs with a stubbed server. Anything else fails the test.
 * Keep this list short: each entry hides a class of real failure.
 */
const EXPECTED_ERRORS: RegExp[] = [
  // Unstubbed server calls answer 404 (see `stubServer`).
  /Failed to load resource: the server responded with a status of 404/,
];

export type Observation = {
  /** Server calls the page made, as "METHOD /path", in order and without duplicates. */
  serverCalls: string[];
  errors: string[];
};

/** Stubs the server and records what the page asks it for. */
async function stubServer(page: Page, observation: Observation) {
  await page.route(
    (url) => SERVER_PATHS.test(url.pathname),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const call = `${request.method()} ${url.pathname}`;
      if (!observation.serverCalls.includes(call)) {
        observation.serverCalls.push(call);
      }
      if (request.method() === "GET" && url.pathname === "/api/config") {
        await route.fulfill({ json: serverConfig(url.origin) });
        return;
      }
      await route.fulfill({ status: 404, json: { message: "Not stubbed in the smoke suite." } });
    },
  );
}

function collectErrors(page: Page, observation: Observation) {
  page.on("pageerror", (error) => observation.errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") {
      observation.errors.push(`console: ${message.text().split("\n")[0]}`);
    }
  });
}

export function unexpectedErrors(observation: Observation): string[] {
  return observation.errors.filter((error) => !EXPECTED_ERRORS.some((re) => re.test(error)));
}

const URL_STABLE_MS = 1_000;
const NETWORK_IDLE_MS = 15_000;

/**
 * Waits for the network to go idle, but no longer than NETWORK_IDLE_MS. Some logged-in pages
 * keep polling, so they never go idle; the URL check below still decides when they've settled.
 */
async function settleNetwork(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: NETWORK_IDLE_MS }).catch(() => {});
}

/**
 * Opens a hash route and waits until the vault has settled: the network is idle (SDK wasm,
 * config, lazy chunks) and the URL has stopped changing (guards and redirects are done).
 * Doesn't wait for the router outlet: some routes never render one (see `booted`).
 */
export async function openRoute(page: Page, hash: string) {
  await page.goto(`/${hash}`);
  await settleNetwork(page);
  let url = page.url();
  for (;;) {
    await page.waitForTimeout(URL_STABLE_MS);
    if (page.url() === url) {
      return;
    }
    url = page.url();
    await settleNetwork(page);
  }
}

/** Whether the app rendered its router outlet, or is still on the boot spinner. */
export async function booted(page: Page): Promise<boolean> {
  return (await page.locator("app-root router-outlet").count()) > 0;
}

const DEEP_LINK_KEY = "global_router_deepLinkRedirectUrl";

/**
 * The URL deepLinkGuard saved to return to after login (web keeps it in sessionStorage), or
 * null. It tells a guarded route apart from a missing one: both land on the login page.
 */
export async function savedDeepLink(page: Page): Promise<string | null> {
  const stored = await page.evaluate((key) => sessionStorage.getItem(key), DEEP_LINK_KEY);
  return stored == null ? null : (JSON.parse(stored) as string | null);
}

/** The visible `h1` texts. The anon layout renders a second, hidden title for small screens. */
export async function headings(page: Page): Promise<string[]> {
  const texts = await page.locator("h1:visible").allInnerTexts();
  return texts.map((text) => text.trim()).filter(Boolean);
}

/** The hash route the page is on, e.g. "#/login". Query strings are dropped. */
export function currentRoute(page: Page): string {
  return new URL(page.url()).hash.split("?")[0];
}

/**
 * With SMOKE_BASE_URL set, the suite drives a deployed vault and its real server instead of a
 * local build with stubs. See README.md.
 */
export const REAL_SERVER = !!process.env.SMOKE_BASE_URL;

export const test = base.extend<{ observation: Observation }>({
  observation: async ({ page }, use) => {
    const observation: Observation = { serverCalls: [], errors: [] };
    collectErrors(page, observation);
    if (!REAL_SERVER) {
      await stubServer(page, observation);
    }
    await use(observation);
  },
});

export { expect };
