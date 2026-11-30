# web-react

The React shell of the Bitwarden web vault: the entry points, router and page registry shared by
the OSS (`apps/web`) and commercial (`bitwarden_license/bit-web`) builds. Architecture and how-to
guide: [docs/web-vault-react.md](../../docs/web-vault-react.md). The Vite commands below only serve
the scaffold; the shipped build is the webpack one.

```
npx nx serve web-react   # http://localhost:8090
npx nx build web-react   # dist/apps/web-react
```

## Shipped build (webpack, OSS and commercial)

The shipped React build reuses the existing web webpack setup (`apps/web/webpack.base.js`: WASM/SDK,
env config, locales, connectors, CSP dev headers, assets), not Vite. Vite above is only the scaffold.
Entry points: `apps/web-react/src/main.tsx` (OSS) and `bitwarden_license/bit-web/src/main.tsx`
(commercial); both call `startWebReact({ flavor })` from `src/start.tsx`.

```
# build (outputs dist/apps/web/<configuration>)
npx nx build web --configuration=oss-dev   # also: commercial-dev, oss-selfhost-dev, commercial-selfhost-dev
npx nx build web --configuration=oss       # production (also: commercial, oss-selfhost, commercial-selfhost)
# serve (https://localhost:8080, with the dev proxies and CSP headers)
npx nx serve web -c oss-dev                # or commercial-dev
# or without Nx, from apps/web (CI uses these): npm run build:oss / build:bit[:qa|:cloud|...]
```

Use `--configuration=<name>` (or `web:build:<name>` only where no npm script of that name exists):
`nx run web:build:oss` resolves to the `build:oss` npm script instead. Production builds need
`NODE_OPTIONS=--max-old-space-size=8192`. Environments without an Nx configuration (`cloud`, `qa`,
`euprd`, ...) are built through the `apps/web/package.json` `build:bit:*` scripts, which set `ENV`.

There is no Angular build any more (u32). Roll back by reverting to the `pre-u32-cutover` tag.

Notes

- Config: `webpack/react-build.js` (shared), `apps/web/webpack.config.js` (OSS) and
  `bitwarden_license/bit-web/webpack.config.js` (commercial), on top of `apps/web/webpack.base.js`.
  TypeScript is compiled by `ts-loader` (type-checked) with tsconfig `paths`; there is no Angular
  compiler, AOT or zone.js. Shared Angular libraries that React still reaches run on Angular's runtime
  only: their partially compiled npm bundles go through the Babel Angular linker, and our own
  `@Injectable` classes are built by the service container (`containerScope`), never by Angular DI.
- Routes come from `apps/web/src/react/routes/web-routes.oss.ts` and
  `bitwarden_license/bit-web/src/app/react-shell/web-routes.bit.ts`.
- `apps/web/src/index.html` is the template (`<div id="root">` + the same loading shell). It lives beside
  `apps/web/src/images` so html-loader resolves the icon/manifest URLs.
- `src/styles.css` (Vite-only) is swapped for an empty file under webpack; the shared `styles` entry already
  provides the global CSS. PostCSS/Tailwind use `webpack/postcss.config.js` (adds `apps/web-react/src`).
- Connectors (`duo-redirect`, `sso`, `webauthn*`, `redirect`, `proxy-cookie-redirect`), `404.html`, manifest, locales and
  `version.json` are emitted exactly as in the Angular build (same names and bytes). They do not depend on the Angular app.
- The React router is the only owner of migrated web routes; there is no per-route Angular rollback flag.
- There is no service worker in the web vault; `manifest.json` is copied as before.
