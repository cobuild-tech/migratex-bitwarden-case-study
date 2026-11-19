# web-react

The React shell for the Bitwarden web vault, and the end state of the Angular → React
migration (see `.migration/plan.md`). Until unit u31 it renders an empty page; migrated
screens run inside the Angular web app through the coexistence bridge.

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
npx nx build web -c oss-react-dev          # also: commercial-react-dev, oss-selfhost-react-dev, commercial-selfhost-react-dev
npx nx build web -c oss-react              # production (also: commercial-react, oss-selfhost-react, commercial-selfhost-react)
# serve (https://localhost:8080, same proxies and CSP as the Angular dev server)
npx nx serve web -c oss-react-dev          # or commercial-react-dev
```

Production builds need the same big heap as the Angular ones (`NODE_OPTIONS=--max-old-space-size=8192`).
Other environments (`cloud`, `qa`, ...) follow the pattern of the Angular `commercial-*` configurations in
`apps/web/project.json`; add `<name>-react` entries with `webpackConfig`/`main` swapped.

**Rollback switch.** The Angular build is untouched: `npx nx build web -c oss-dev` / `commercial` still ship
Angular. Choosing the `*-react*` configuration or the Angular one in the release pipeline is the rollback.

Notes

- Config: `webpack/react-build.js` (shared), `webpack.config.js` (OSS), `bitwarden_license/bit-web/webpack.react.config.js` (bit).
  `webpack.base.js` got an optional `react` param and an optional `entryModule`; Angular behaviour is unchanged.
- The Angular webpack plugin and `@ngtools/webpack` loader stay on until u32: Angular libs, the
  `AngularComponentHost` islands and the headless Angular host still compile. The React build has no
  `entryModule`, so `tsconfig.webpack.json` lists the Angular `app.module.ts` (bit: both app modules) as
  program-only roots so NgModule scopes resolve for components the React code imports. Remove with Angular.
- `apps/web/src/index.react.html` is the template (`<div id="root">` + the same loading shell). It lives beside
  `apps/web/src/images` so html-loader resolves the icon/manifest URLs.
- `src/styles.css` (Vite-only) is swapped for an empty file under webpack; the shared `styles` entry already
  provides the global CSS. PostCSS/Tailwind use `webpack/postcss.config.js` (adds `apps/web-react/src`).
- Connectors (`duo-redirect`, `sso`, `webauthn*`, `redirect`, `proxy-cookie-redirect`), `404.html`, manifest, locales and
  `version.json` are emitted exactly as in the Angular build (same names and bytes). They do not depend on the Angular app.
- The `devFlags.reactRoutes` list in `apps/web/config/development.json` is not read by the React router or
  the React entry. It only switches Angular routes (`reactRoute()`) and the Angular import dialog opener
  (`ImportDialogComponent.open`); leave it as is, it is dead weight for the React build and goes in u32.
- There is no service worker in the web vault; `manifest.json` is copied as before.
