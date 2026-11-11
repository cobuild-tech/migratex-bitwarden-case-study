# u03-characterization-e2e

Status: done (2026-10-24). The logged-out baseline (stubbed server) and the logged-in suite (Vaultwarden 1.37.4 serving this build) both pass.

## What changed

A new Playwright suite in `apps/web/smoke/`. It is kept out of `e2e/`, whose README reserves it for the key-management team.

| File                                       | Contents                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `playwright.config.ts`                     | Serves a **built** vault (`dist/apps/web/$SMOKE_BUILD`, default `commercial-dev`), because `reactRoutes` is fixed at build time. `SMOKE_BASE_URL` targets a deployed vault instead                                                                                                                                                                                                           |
| `serve-dist.mjs`                           | A zero-dependency HTTPS static server with a throwaway self-signed certificate (`.cert/`, gitignored). HTTPS is required because `ApiService` refuses `http://` outside a development `NODE_ENV`                                                                                                                                                                                             |
| `support/fixtures.ts`                      | Stubs the server on the vault's own origin: `/api/config` gets a minimal config with every server feature flag off, and every other `/api`, `/identity`, `/events`, `/notifications` and `/icons` call gets a 404. Also records server calls and errors, and provides `openRoute` (waits for network idle, then a stable URL), `booted`, `headings` (visible `h1`s only) and `savedDeepLink` |
| `support/route-manifest.ts`                | 128 routes covering every group in the plan's route map. Each is tagged with its owning unit, and records the Angular logged-out behavior: `landsOn`, `deepLink`, `heading`, `title`, `boots` and `knownErrors`                                                                                                                                                                              |
| `tests/logged-out.smoke.ts`                | The baseline. Runs by default, one test per route                                                                                                                                                                                                                                                                                                                                            |
| `tests/logged-in.smoke.ts`                 | Each guarded route renders logged in, without bouncing to login or lock. Needs `SMOKE_BASE_URL`, `SMOKE_EMAIL` and `SMOKE_PASSWORD`, plus `SMOKE_ORG_ID` and `SMOKE_PROVIDER_ID` for the org and provider routes. Skipped otherwise                                                                                                                                                          |
| `tests/discover.smoke.ts`                  | Opt-in (`SMOKE_DISCOVER=1`). Writes `observed/<build>.json` with each route's final URL, boot state, deep link, headings, title, visible test ids, server calls and errors. Run it on the flag-off and flag-on builds and diff the files                                                                                                                                                     |
| `vaultwarden.sh`                           | Starts Vaultwarden 1.37.4 in Docker serving `apps/web/build` over self-signed TLS, with login and unauthenticated rate limits raised. Data in `.debug/vw-data` (gitignored)                                                                                                                                                                                                                  |
| `README.md`, `tsconfig.json`, `.gitignore` | Docs, type check, ignores                                                                                                                                                                                                                                                                                                                                                                    |
| `apps/web/package.json`                    | `test:smoke` script, using the pinned `@playwright/test` 1.59.1 CLI                                                                                                                                                                                                                                                                                                                          |

## Coverage

| Unit                         | Routes | Kinds                                                                     |
| ---------------------------- | ------ | ------------------------------------------------------------------------- |
| u12 static pages             | 7      | 3 render (extension prompt, setup extension, checkout success), 4 guarded |
| u13 tools                    | 6      | send access renders, 5 guarded                                            |
| u14 importer                 | 1      | guarded                                                                   |
| u15 reports                  | 11     | guarded (personal and org reporting)                                      |
| u16 personal settings        | 13     | guarded                                                                   |
| u17 individual billing       | 6      | guarded                                                                   |
| u18 registration and invites | 19     | 9 render, 10 bounce to login without their link params                    |
| u19 login                    | 10     | 5 render, 5 bounce                                                        |
| u20 lock and keys            | 6      | 1 never boots (see quirks), 1 bounces, 4 guarded                          |
| u21 org billing              | 7      | 2 render (trial initiation), 5 guarded                                    |
| u22–u24 admin console        | 10     | guarded                                                                   |
| u25–u28 bit-web              | 32     | 28 guarded, 4 bounce                                                      |
| u30 vault                    | 2      | guarded                                                                   |
| u31 shell                    | 2      | the root redirect and the wildcard both end on login                      |

Guarded routes are checked by their **deep link**, not just by landing on `#/login`. Logged out, a missing route also ends on `#/login` (wildcard, then `""`, then the redirect guard), but it saves no `global_router_deepLinkRedirectUrl`. The deep link also records the logged-out redirect tree. For example, `#/tools` saves `/tools/generator`, and `#/organizations/:id/billing` saves `…/billing/subscription`.

## Validation

| Check                                                                     | Result                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Logged-out suite on `commercial-dev` (Angular)                            | 128/128 pass in about 1.6 minutes on 4 workers. Passed on both full runs after the manifest was final                                                                                                                                                                                                                                |
| Discovery on `commercial-dev`                                             | 128/128 recorded, twice (before and after adding deep links), with the same results                                                                                                                                                                                                                                                  |
| **Negative control**: the suite on `oss-dev`, which has no bit-web routes | 30 failures, every one a bit-web route (u25: 8, u26: 9, u27: 11, u28: 2). All OSS routes pass. The suite detects missing routes                                                                                                                                                                                                      |
| ESLint, Prettier, `tsc -p apps/web/smoke`                                 | Clean                                                                                                                                                                                                                                                                                                                                |
| Flake check                                                               | No dedicated `--repeat-each` run. The two intermittent logged-in timeouts (`member-access-report`, `domain-verification`) came from pages that never go network-idle; `openRoute` now caps that wait at 15 s and still requires a stable URL. Since then: logged-out 128/128 and logged-in 82 passed / 6 skipped, on an idle machine |
| Logged-in suite (2026-10-24)                                              | **82 passed, 0 failed, 6 skipped** in 3.5 min against Vaultwarden 1.37.4 with a test account and a test organization (`SMOKE_SERVER=vaultwarden`). The 6 skipped are the provider routes: Vaultwarden has no providers                                                                                                               |
| Logged-out suite after the harness changes                                | 128/128 in 1.6 min                                                                                                                                                                                                                                                                                                                   |
| Parity review                                                             | Not applicable: no Angular code was ported                                                                                                                                                                                                                                                                                           |

## Quirks found in the Angular baseline (kept as expectations)

- **`#/recover` never reaches recover-2fa.** Its relative `redirectTo` resolves inside the frontend layout's children, where `recover-2fa` doesn't exist. It falls through to the wildcard and lands on `#/login`.
- **`#/confirm-key-connector-domain` has no guard.** Logged out, the component throws "Null or undefined account" and the app stays on its boot spinner forever.
- **`#/admin-approval-requested`** renders, but logs "Not able to get a user id from the account service active account observable."
- **`#/device-verification`** logs "No active login session found." before it bounces to login.
- **`#/organizations/:id/access-intelligence/risk-insights`** redirects to the access-intelligence root.
- **The lock and password routes save no deep link.** `#/lock`, `#/set-initial-password`, `#/change-password` and `#/remove-password` sit outside `deepLinkGuard`, so after login the vault won't return to them.
- **`#/browser-extension-prompt` shows its error state** ("Something went wrong...") when no extension answers.
- **The anon layout renders the page title twice**, the second one hidden for small screens. Assertions use visible headings only.

## Vaultwarden gaps (allowed only with `SMOKE_SERVER=vaultwarden`)

These routes land and boot logged in, but log errors because Vaultwarden lacks the API. Only these errors are allowed, only on these routes:

- `#/settings/subscription/*` and `#/organizations/:id/billing/*`: no billing or subscription endpoints (404).
- `#/organizations/:id/reporting/events`: the org layout loads `/organizations/:id/subscription` (404).
- `#/organizations/:id/settings/two-factor`: no `/organizations/:id/two-factor` (404).
- `#/settings/emergency-access/:id`: the placeholder id is rejected (400, "Emergency access not valid").

Against a real Bitwarden server these routes run with no allowance.

## Limits

- **Provider routes are untested logged in.** Vaultwarden has no providers. They need a Bitwarden server and `SMOKE_PROVIDER_ID`.
- **Billing pages are checked for landing and boot only** on Vaultwarden, not for error-free rendering.

- **Logged-out reach is shallow.** Behind login, the suite only proves each route exists and is guarded. Page content needs the logged-in suite and a server.
- **Unguarded bounces can't be told from a missing route.** `#/verify-recover-delete-provider`, `#/verify-email`, `#/login-with-device`, `#/2fa`, `#/sso-login-failed`, `#/login-initiated` and the verify-recover-delete pages bounce without saving a deep link, exactly as a missing route would. They need their link params (tokens, ids) to render. u18–u20 should add parameterized cases with server stubs for those endpoints.
- **Server feature flags are all off.** Flag-gated variants, such as the ImportUpgrade importer shell and the VFO1 folders and export routes, are covered only in their default state.
- **Heading checks are English only.** Playwright's default locale is en-US.

## How later units use this

1. Before the port, run `npm run test:smoke --workspace @bitwarden/web-vault` on the flag-off build. It must be green.
2. Add the unit's route ids to `devFlags.reactRoutes`, rebuild, and run it again. It must still be green.
3. Run discovery on both builds and diff `observed/*.json`. Every difference either gets fixed or is recorded as intentional in the unit file, with the manifest updated.

## Rollback

Delete `apps/web/smoke/` and the `test:smoke` script. No app code changed.
