# Web vault route smoke suite

Characterization tests for the web-vault migration (`.migration/plan.md`, unit
`u03-characterization-e2e`). They record the route-level expectations shared by the
React web-vault builds.

The suite runs against a **built** vault served over HTTPS, not the dev server. There is
no Bitwarden server: `support/fixtures.ts`
stubs `/api/config` (every server feature flag off) and answers every other server call
with 404.

## Run

```
npx nx build web -c commercial-dev   # once per change; the suite serves dist/apps/web/commercial-dev
npm run test:smoke --workspace @bitwarden/web-vault
```

Use the pinned Playwright CLI (the script does). A bare `npx playwright` can resolve a
newer, transitive `playwright` that has no matching browser and doesn't find this config.

| Variable                            | Effect                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------- |
| `SMOKE_BUILD`                       | Build under `dist/apps/web` to serve. Default `commercial-dev`; `oss-dev` for the OSS build |
| `SMOKE_PORT`                        | Local HTTPS port. Default 8091                                                              |
| `SMOKE_STATIC_ROUTING=1`            | Serve the build through Playwright routing (for runners that cannot bind a local port)      |
| `SMOKE_DISCOVER=1`                  | Also record every route's behavior to `observed/<build>.json` (see below)                   |
| `SMOKE_BASE_URL`                    | Drive a deployed vault and its real server instead; no local server, no stubs               |
| `SMOKE_EMAIL`, `SMOKE_PASSWORD`     | With `SMOKE_BASE_URL`, run the logged-in suite. Test accounts only                          |
| `SMOKE_ORG_ID`, `SMOKE_PROVIDER_ID` | With the above, run the organization and provider routes too                                |
| `SMOKE_INSECURE_TLS=1`              | Accept a self-signed certificate on `SMOKE_BASE_URL` (a local test server)                  |
| `SMOKE_SERVER=vaultwarden`          | Allow the errors Vaultwarden causes on routes whose API it lacks (see `logged-in.smoke.ts`) |

## Logged-in run against Vaultwarden

No Bitwarden server is needed. `vaultwarden.sh` serves the built vault from Vaultwarden 1.37.4 in
Docker (data in `.debug/vw-data`, gitignored):

```
npm run build:bit:selfhost:dev --workspace @bitwarden/web-vault
SMOKE_VW_SIGNUPS=true apps/web/smoke/vaultwarden.sh   # signups only while creating the account
```

One-time setup: register a test account at `https://localhost:8443/#/signup`, then rerun the script
without `SMOKE_VW_SIGNUPS`. A self-hosted build asks for a license to create an organization, so
create the test organization once from Vaultwarden's bundled vault: run a second container on the
same data directory without `WEB_VAULT_FOLDER` (on another port) and use its Create organization
page. Then:

```
SMOKE_SERVER=vaultwarden SMOKE_INSECURE_TLS=1 SMOKE_BASE_URL=https://localhost:8443 \
SMOKE_EMAIL=... SMOKE_PASSWORD=... SMOKE_ORG_ID=... \
npm run test:smoke --workspace @bitwarden/web-vault -- logged-in
```

Vaultwarden has no providers, so the 6 provider routes stay skipped. Run on an idle machine: under
heavy load, pages miss the 60 s test timeout.

## What it checks

`support/route-manifest.ts` lists every route group from the migration's route map,
tagged with the unit that ports it.

- **Logged out** (`tests/logged-out.smoke.ts`, runs by default): each route lands where
  the manifest says, saves the expected deep link (which tells a guarded route apart from a
  missing one, since both end on the login page), boots, shows the expected heading and
  title, and logs no errors beyond the known ones. The expectations started as the Angular
  baseline; the intended React differences (u31) are folded in, and the React build is
  the only baseline since u32.
- **Logged in** (`tests/logged-in.smoke.ts`, skipped without a server): each guarded
  route renders for a logged-in user instead of bouncing to the login or lock page.

## Discovery

`SMOKE_DISCOVER=1` records, per route: where it lands, whether it boots, the deep link,
the visible headings and title, the test ids it renders, the server calls it makes, and
its errors. Record two builds (for example before and after a change) and diff them to
see every behavior change:

```
SMOKE_DISCOVER=1 npm run test:smoke --workspace @bitwarden/web-vault -- discover
```

When a port changes behavior on purpose, update the manifest and record why in the
unit's file under `.migration/units/`.
