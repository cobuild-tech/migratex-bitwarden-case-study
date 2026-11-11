# u06-cl-forms

Status: done (2026-10-26)

## What changed

- Added the React form contract on `react-hook-form`: `useBitForm`, `BitForm`, `useBitField`, Angular-style validators and `ControlState`.
- Preserved touched/dirty/disabled/error timing, `markAllAsTouched`, required/requiredTrue detection, the CL error messages, and dirty-form registration.
- Ported form field, input, autofocus, checkbox, radio, switch, search, toggle group, form controls/groups/cards, color-password, file upload, and file dropzone.
- Kept the Angular `bit-*` host elements, attributes, Tailwind classes, labels, descriptions, keyboard shortcuts, focus targets, and accessibility structure.
- Added React stories corresponding to the Angular stories and added the u06 story ids and interactions to the visual parity harness.
- Made the validation story obey the Rules of Hooks by using fixed, explicit `useBitField` calls.
- Completed the cross-unit search integration: the clear button now uses the u08 tooltip with `clearSearchTooltip`, while retaining `resetSearch` as its accessible label.
- Added autofocus parity coverage for delegated focus targets, pre-document-focus retries, focus settling, disabled state, and mobile suppression.

## Validation

| Check                                                           | Result                                                                                                                                               |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nx test react-components`                                      | Pass: 15 suites, 273 tests (includes u08 and prior CL units)                                                                                         |
| `nx lint react-components`                                      | Pass, no warnings                                                                                                                                    |
| `tsc -p libs/react-components/tsconfig.lib.json --noEmit`       | Pass                                                                                                                                                 |
| `tsc -p libs/react-components/tsconfig.storybook.json --noEmit` | Pass                                                                                                                                                 |
| React Storybook static build                                    | Pass                                                                                                                                                 |
| Angular Storybook static build                                  | Pass after excluding React-only stories from the Angular compiler program                                                                            |
| `apps/web: npm run build:bit:dev`                               | Pass; only the six pre-existing unused-compilation warnings                                                                                          |
| Parity review                                                   | No high finding. Search tooltip and autofocus coverage findings fixed                                                                                |
| Pixel/interaction diff                                          | Not runnable in the managed sandbox: loopback listen and Chromium launch both fail with `EPERM`; commands and checklist remain in the shared harness |

## Parity and quirks

- `useAutofocus` runs after a React commit instead of waiting for `NgZone.onStable`; it retries on later renders until both the target and document own focus, matching the observable Angular behavior.
- `BitForm` deliberately preserves the existing `bitSubmit` status-change behavior and the quirks already recorded in u05.
- React tests sometimes combine several assertions that were separate Angular `it` blocks. The corresponding behavior remains covered; no Angular scenario was intentionally dropped.
- Native file-picker/drop behavior and the toggle group's resize-driven dropdown switch still need a real-browser check.

## Rollback

No production route consumes the React forms yet. Remove the u06 exports and files from `libs/react-components`; Angular form components remain unchanged.

## Next

u07 can now port select and multi-select. u11 and u18 also have their u06 dependency satisfied once their other prerequisites land.
