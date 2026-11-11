# u08-cl-overlays

Status: done (2026-10-26)

## What changed

- Added the shared connected-overlay positioning layer and focus trap used by React overlays.
- Ported tooltip behavior, including delayed hover, focus-visible activation, suppression while a menu is open, disabled icon buttons, badge truncation, and `aria-describedby` support.
- Ported menus with click/right-click triggers, preferred-position fallbacks, disabled items, keyboard wrapping, Escape/Tab behavior, backdrop close, and focus restoration.
- Ported popovers, panels, headers/footers, controlled and uncontrolled triggers, backdrop/Escape close, spotlight mode, and detached/late anchors.
- Ported spotlight geometry, target redirection, movement tracking, delayed hide, single-active-popover behavior, and cleanup.
- Ported toast rendering and the imperative `ToastService` adapter, including timeout calculation, progress, maximum-open handling, and exit timing.
- Finished the u05 deferrals: copy-click/toast integration, chip-filter, chip-group, badge-group, overflow packing, and icon-button tooltips.
- Added React stories and extended the visual parity harness with tooltip, menu, popover, toast, copy-click, and overflow interactions.

## Validation

| Check                                     | Result                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `nx test react-components`                | Pass: 15 suites, 273 tests (8 new parity tests added while closing u06/u08)                                        |
| `nx lint react-components`                | Pass, no warnings                                                                                                  |
| Library and Storybook TypeScript checks   | Pass                                                                                                               |
| React and Angular Storybook static builds | Pass                                                                                                               |
| Commercial web build                      | Pass                                                                                                               |
| Parity review                             | No high finding. Delayed/detached popover, close count, owner cleanup, and spotlight cleanup/target findings fixed |
| Pixel/interaction diff                    | Harness prepared but not runnable in this managed sandbox (`listen EPERM`; Chromium Mach service denied)           |

## Parity and quirks

- Menu item clicks emit the closed callback twice because the Angular menu does; the React characterization test deliberately preserves it.
- A popover whose anchor temporarily becomes `null` hides without changing its controlled open state and reattaches when the anchor returns.
- Tooltip content is not automatically added to `aria-describedby` unless requested, matching the Angular directive's option.
- Toasts retain the Angular five-toast limit, newest-first order, minimum duration, and word-count extension.
- Exact viewport-edge placement, real focus-trap tab order, overlay animations, and light/dark pixel parity remain manual QA in this sandbox.

## Rollback

No production route consumes these React overlays yet. Remove the u08 overlay exports and implementation files; the Angular overlay services and components remain intact.

## Next

u07 is the next planned unit. u09, u10, and u11 now have all of their recorded dependencies satisfied.
