# u01-scaffold

Status: done (2026-10-23)

## What changed

**New projects** (created with `nx g @bitwarden/nx-plugin:basic-lib`, then adapted for TSX):

| Project                 | Contents                                                                                                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `libs/react-core`       | The `ServiceLocator` / `ServiceToken` contract (`src/service-locator.ts`). u02 implements it                                                                                  |
| `libs/react-components` | `ScaffoldSmoke` (`src/scaffold/scaffold-smoke.tsx`), a throwaway component that proves the pipeline. Remove it in u04                                                         |
| `apps/web-react`        | Vite app with one page, run through `nx:run-commands`. Port 8090. Uses the same Tailwind preset, `tw-theme-preflight.css`, bwicons, and the web vault's global `body` styling |

Both libs use Jest with jsdom, a ts-jest transform for `[tj]sx?`, `@testing-library/jest-dom`, and the tsconfig paths mapper. Their lint patterns cover `.tsx`.

The generator also registered both libs in `tsconfig.base.json` paths, root `jest.config.js` projects, and `.github/CODEOWNERS` (owner ui-foundation).

**Root configuration:**

| File                                        | Change                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                              | Added `react` and `react-dom` 19.3.0 (dependencies). Added `@types/react` and `@types/react-dom` 19.3.0, `@testing-library/react` 16.3.3, `@vitejs/plugin-react` 5.2.0, `@storybook/react-vite` 10.6.0 and `eslint-plugin-react-hooks` 7.1.1 (devDependencies). Moved the `overrides` pins for react, react-dom and @types/react from 18.3.1 / 18.3.27 to 19.3.0; every Storybook addon that needs React accepts ^19 |
| `tsconfig.base.json`                        | `jsx` changed from `react` to `react-jsx`                                                                                                                                                                                                                                                                                                                                                                            |
| `tsconfig.json`, `.storybook/tsconfig.json` | Exclude `libs/**/*.spec.tsx`, as they already did for `*.spec.ts`                                                                                                                                                                                                                                                                                                                                                    |
| `eslint.config.mjs`                         | New `**/*.tsx` block: TS parser, the same base rule sets, and a ban on `.subscribe(` in components (use `useObservable`). The pre-existing `.storybook/**` and `libs/storybook/**` TSX files stay unlinted, as before. `react-hooks` recommended-latest rules apply to `libs/react-*`, `apps/web-react` and `**/src/react/**`. The jest block now covers `*.spec.tsx`                                                |
| `libs/components/tailwind.config.base.js`   | Content globs now include `libs/react-components/src/**/*.{ts,tsx,mdx}` and `libs/**/src/react/**/*.{ts,tsx}`                                                                                                                                                                                                                                                                                                        |
| `apps/web/webpack.base.js`                  | `resolve.extensions` now includes `.tsx`. Without it, the Angular build couldn't import TSX at all                                                                                                                                                                                                                                                                                                                   |

## Validation

| Check                                           | Result                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nx test react-core react-components`           | Pass (RTL render test for `ScaffoldSmoke`)                                                                                                                                                                                                                                                  |
| `nx lint react-core react-components web-react` | Pass                                                                                                                                                                                                                                                                                        |
| Lint probe                                      | A conditional hook raises `react-hooks/rules-of-hooks`; a raw `.subscribe()` in TSX raises `no-restricted-syntax`                                                                                                                                                                           |
| `tsc --noEmit` on all new tsconfigs             | 0 errors                                                                                                                                                                                                                                                                                    |
| `nx build web-react`                            | Builds. The CSS has the `tw-` classes, and the Inter and bwi fonts are emitted                                                                                                                                                                                                              |
| Headless Chromium on `vite preview`             | Renders "React 19.3.0" with `tw-p-4` (16px) applied and no console errors                                                                                                                                                                                                                   |
| **Coexistence proof**                           | A temporary `apps/web/src/react-scaffold-check.tsx`, imported from `main.ts`, was compiled by `@ngtools/webpack` (`nx build web -c oss-dev`). It rendered inside the Angular bundle while Angular booted and routed to `#/login`, with no page errors. Both temporary changes were reverted |
| Regression                                      | `nx test storybook` passes (14 tests). ESLint passes on `libs/guid`, `apps/web/src/app/core` and `libs/storybook/src`. `.storybook` tsc shows only the pre-existing missing `documentation.json` (gitignored Compodoc output)                                                               |
| Parity review                                   | Not applicable: no Angular code was ported in this unit                                                                                                                                                                                                                                     |

## Notes and quirks

- `apps/web-react/vite.config.mts` aliases `~@bitwarden/(components|angular)/` to `libs/$1/`. The shared CSS uses webpack-style tilde URLs, which Vite does not resolve on its own.
- Vite inlines `@import` itself, so `apps/web-react` imports CSS by relative path and has no `postcss-import`. `apps/web` uses `postcss-import` with a `libs` search path.
- The web build still prints its existing warnings: 4 unused connector specs and 2 DefinePlugin `NODE_ENV` conflicts. Neither comes from this unit.
- Playwright: the e2e suite pins `@playwright/test` 1.59.1, and its Chromium is installed. Root `node_modules/playwright` is 1.63.0, pulled in transitively, and has no matching browser. Scripts should load `@playwright/test`.
- Local Node is 24.13.1, below the repo's `engines` of 24.17 or later. That only warns, because there's no `engine-strict`.
- The Storybook react-vite **configuration** waits for u04, when the first real CL stories exist. Only the dependency was added here.

## Rollback

Revert this unit's commit. Nothing in `apps/web` behaves differently: the only web change is an extra resolvable extension.
