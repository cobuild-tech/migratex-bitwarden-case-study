# u07-cl-select

Status: done (2026-10-26)

## What changed

- Ported the CL single select, declarative options, and multi-select to React.
- Preserved controlled and uncontrolled values, dynamic option mapping, disabled options, placeholder text, search, grouping, loading and empty states, icon/icon-tile precedence, metadata, and selected chips.
- Preserved ng-select keyboard and timing behavior used by the wrappers: Enter/Space/arrow navigation, multi-select's closed-Enter suppression, Backspace removal, Tab close, unmodified Escape isolation, and outside `mousedown` close.
- Preserved multi-select's confirmation-on-close and `removeSelectedItems` semantics, including the existing Escape quirk that clears the visible draft without notifying the form control.
- Extended the React form-field contract so its label targets a composite control's internal search input and its hint/error id reaches that input.
- Ported the Select, Multi Select, advanced form-field select, hidden-label select, and full-form Storybook examples; added their ids to the parity harness.
- Added 12 select/multi-select characterization tests and public exports.

## Validation

| Check                                   | Result                                                                                                                                                                                  |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nx test react-components --runInBand`  | Pass: 16 suites, 285 tests                                                                                                                                                              |
| `nx lint react-components`              | Pass, no warnings                                                                                                                                                                       |
| Library and Storybook TypeScript checks | Pass                                                                                                                                                                                    |
| React Storybook static build            | Pass                                                                                                                                                                                    |
| Commercial web build                    | Pass; only the six pre-existing unused-compilation warnings                                                                                                                             |
| Source parity review                    | PARITY: no high-severity gap after closing click target, outside-mousedown, keyboard, Backspace, clear-all, filtering, and disabled-icon findings                                       |
| Angular Storybook / pixel diff          | Not runnable in the current install: the legacy `build-storybook` binary is absent and Storybook 10 requires an Angular builder target; real-browser/pixel comparison remains manual QA |
| `nx build react-components`             | Existing project-level failure: its `rootDir` excludes path-mapped common/key-management sources; the direct library `tsc --noEmit` check passes                                        |

## Parity and quirks

- Multi-select Escape deliberately clears only its visible internal selection and does not call `onChange`, matching the Angular wrapper.
- `onItemsConfirmed` fires only when the dropdown closes with a non-empty selection. With `removeSelectedItems`, confirmed ids are removed and the visible selection resets without a second form change notification.
- Single-select filtering follows ng-select's default label-only matching; descriptions and metadata are display-only.
- The implementation uses the shared React connected overlay rather than the planned `react-select` dependency because that package cannot be retrieved in this network-restricted workspace. The public component contract is independent of this internal choice.
- Exact viewport-edge placement, scroll behavior with very long option lists, RTL pixels, and real focus transitions remain manual browser QA.

## Rollback

No production route consumes the React selects yet. Remove the u07 exports/files and the composite-label registration from `FormField`; the Angular select and multi-select remain unchanged.

## Next

u09 can now port dialog and drawer. u11 also has both of its prerequisites (`u06` and `u08`); u07 is required later by the final shell cutover.
