# u10-cl-layout-nav

Status: done (2026-10-27)

## What changed

- Ported content and navigation tabs, including controlled/uncontrolled selection, disabled-item keyboard traversal, preserved panels, measured overflow, pinned active tabs, and CL-menu focus restoration.
- Ported breadcrumbs with responsive middle overflow, routed/button/current-page rendering, trailing arrows, active-crumb heading promotion, and header title-suffix coordination.
- Ported the responsive vertical/horizontal stepper, accordion groups and single-select state, and the disclosure state/trigger contract.
- Ported side navigation primitives, sections, groups, items, logos, empty states, built-in collapse control, persistent drag/keyboard resize, tension/snap arithmetic, overlay dialog semantics, focus trapping, Escape handling, and vfo1 disclosure ARIA.
- Ported `Layout` and `Page`, including skip links, nav and siderail push/overlay reconciliation, live React drawer push/shrink/overlay integration, pinned footer content, nested scroll sources, and focus-aware collapse-on-scroll regions.
- Ported page header, landing-layout primitives, and anonymous layout. Anonymous layout reads the shared environment/platform services for client type, hostname, and application version while retaining explicit props for stories and shell composition.
- Added React stories for every u10 surface and exported the new host elements and public APIs from `@bitwarden/react-components`.

## Validation

| Check                                           | Result                                                                                                                                               |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nx test react-components --runInBand --silent` | Pass: 18 suites, 303 tests                                                                                                                           |
| `nx lint react-components`                      | Pass, no warnings                                                                                                                                    |
| React library TypeScript check                  | Pass                                                                                                                                                 |
| React Storybook static build                    | Pass (existing Sass and browser-external warnings only)                                                                                              |
| Commercial web build                            | Pass (existing unused-entry warnings only)                                                                                                           |
| Angular Storybook static build                  | Not runnable: the existing `@bitwarden/components` script invokes the removed `build-storybook` binary after Compodoc succeeds (`command not found`) |
| Parity review                                   | PASS: final targeted review found no remaining high-severity gap                                                                                     |
| Pixel/interaction diff                          | Not claimed: exact Angular story-id coverage is incomplete, and the managed sandbox cannot run the local browser diff reliably                       |

## Parity and quirks

- React route consumers supply resolved `href`/active state until the u31 router flip, matching the existing framework-neutral navigation-adapter boundary.
- The side-nav width preference uses `localStorage` in the React shell. During Angular coexistence, Angular-owned layouts retain the existing `GlobalStateProvider` implementation.
- `Layout` automatically claims live drawers from its `ReactDialogService`; `DialogHost` continues to portal ordinary dialogs and falls back to overlay drawers when no React layout host is mounted.
- `CollapseOnScroll` preserves the user-visible direction, focus hold-open, reduced-motion, and seam behavior. Angular's restored-scroll flag remains shell-owned until u31.
- The u10 stories are representative rather than falsely registered as complete pixel-diff pairs; the visual-diff manifest was intentionally left unchanged.

## Manual QA

- Compare responsive tab/breadcrumb packing, nav drag tension and snap thresholds, and light/dark pixels in a real browser.
- Exercise side-nav overlay focus order and focus restoration at narrow widths.
- Open small/default/large drawers beside open and collapsed navigation and verify push, shrink, and overlay transitions.
- Exercise anonymous layouts in web, browser, and desktop clients, including hostname/version footer variants.

## Rollback

The Angular components remain unchanged. Remove the u10 React exports and files to return to the prior surface. If only drawer integration needs rollback, omit `Layout`'s `dialogService` host; `DialogHost` automatically returns drawers to overlay mode.

## Next

u11-cl-table: table v1/v2, virtual scroll, paginator, column preferences, filter menu, and bulk-actions bar.
