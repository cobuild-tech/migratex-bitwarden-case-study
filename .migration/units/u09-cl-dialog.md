# u09-cl-dialog

Status: done (2026-10-26)

## What changed

- Ported the component-library dialog surface: responsive dialog shell, simple dialog, configurable confirmation dialog, loading state, header/footer slots, scroll borders, sizes, backgrounds, animations, and focus fallback.
- Added framework-neutral `DialogRef`, `DialogConfig`, `DialogService`, `ReactDialogService`, imperative `openDialog`, and `DialogHost` APIs.
- Preserved async close predicates, `disableClose`, result observables, delayed focus restoration, body scroll blocking, backdrop/Escape closure, explicit dimensions/ARIA, and force-close semantics.
- Ported drawer replacement and LIFO stacking, including buried-ref protection, back-vs-close behavior, predicate/disableClose blocking, query-insensitive `closeOnNavigation`, and force-close top-down.
- Added lock-driven force closure through the React host's shell-owned `unlocked$` input. Angular-hosted React dialogs retain the existing Angular `DialogService` lock handling.
- Added `ReactDialogHostComponent` and injectable `ReactDialogBridge`. React resolves the bridge through `AngularInjectorLocator`, while Angular callers can inject the bridge to open React content. Both paths reuse the live Angular injector and CDK overlay/drawer stack.
- Added React stories matching default, non-dismissable, simple, small/default/large drawer, and stacked drawer scenarios.

## Validation

| Check                                                          | Result                                                                                                                                                          |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nx test react-components --runInBand`                         | Pass: 17 suites, 294 tests                                                                                                                                      |
| `nx lint react-components`                                     | Pass, no warnings                                                                                                                                               |
| `nx lint @bitwarden/angular`                                   | Pass, no warnings                                                                                                                                               |
| React library, Storybook, and Angular bridge TypeScript checks | Pass                                                                                                                                                            |
| React Storybook static build                                   | Pass                                                                                                                                                            |
| Angular Storybook static build                                 | Pass (existing Sass, unused-file, and bundle-size warnings only)                                                                                                |
| Commercial web build                                           | Pass (existing unused-entry warnings only)                                                                                                                      |
| Standalone `nx build react-components`                         | Not a valid signal in this workspace: the target's `rootDir` excludes every path-aliased sibling source library; supported TypeScript/Storybook/web builds pass |
| Parity review                                                  | PARITY: no remaining code-pointed high/medium behavior gap                                                                                                      |
| Pixel/interaction diff                                         | Not runnable in the managed sandbox (`listen EPERM`; Chromium Mach service denied), as recorded for u08                                                         |

## Parity and quirks

- Drawer close order remains top-down; a rejecting predicate or `disableClose` leaves that entry and everything below it open.
- Escape pops only the top drawer; the X button attempts to close the entire drawer stack.
- Force closure on lock/logout bypasses predicates and `disableClose`, matching Angular.
- Predicate exceptions do not veto closure. Angular logs them through `LogService`; the framework-neutral React ref has no logging dependency, so shell code may provide its own error reporting around predicates.
- Text in configurable simple dialogs is resolved once at construction/mount, matching the Angular constructor rather than reacting to later locale changes.
- During coexistence, drawers use Angular layout push mode. The framework-neutral host renders an overlay drawer until the React layout is ported in u10.

## Manual QA

- Exact mobile bottom-sheet/desktop-center geometry, drawer push/overlay resize transitions, focus-trap tab order, reduced-motion behavior, animation pixels, and light/dark visual parity require a real browser.
- Locking the live vault while both an Angular dialog and a React-hosted dialog are open should be exercised against a running account.

## Rollback

The Angular dialog components and services remain unchanged. Remove the React dialog exports and bridge files, and remove the `DrawerService` barrel export; no production route currently depends on the React dialog surface.

## Next

u10-cl-layout-nav: tabs, breadcrumbs, stepper, accordion, side-nav, layouts, and header.
