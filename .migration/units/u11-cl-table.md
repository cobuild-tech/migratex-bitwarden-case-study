# u11-cl-table

Status: done (2026-10-30)

## What changed

- Ported the V1 table surface, framework-neutral data source, sorting headers, and fixed-row virtual scrolling.
- Ported Table V2 with sorting, filtering, selection, pagination, grouped list presentation, virtualized rows, loading/empty states, synchronized horizontal scrolling, and manual composition mode.
- Added rich V2 cell slots, item-card list presentation, column definitions, row groups, and per-user hidden-column preferences backed by the shared `StateProvider` key.
- Ported table toolbars with measured responsive collapse, a single live filter presenter across desktop/dialog layouts, active-filter chips, and column customization.
- Ported filter menus/toggles with table self-registration, URL restoration, clean query serialization, nested subtree selection, search, section styling, mixed state, tree ARIA, and keyboard navigation.
- Ported the paginator and bulk-actions bar, including overflow, platform-aware Cmd/Ctrl+B focus movement, roving tab stops, and focus repair.
- Added Unit 11 stories, public exports, custom host element declarations, and regression coverage for the parity issues found during review.

## Validation

| Check                                           | Result                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nx test react-components --runInBand --silent` | Pass: 21 suites, 340 tests (2026-10-30)                                                                                                                                                                                                                                                                                                                                               |
| `nx lint react-components`                      | Pass, no warnings                                                                                                                                                                                                                                                                                                                                                                     |
| React library targeted TypeScript check         | Pass for Unit 11 files                                                                                                                                                                                                                                                                                                                                                                |
| React Storybook static build                    | Pass (existing Sass, browser-external, and chunk-size warnings only)                                                                                                                                                                                                                                                                                                                  |
| Commercial web build                            | Pass (existing unused-entry warnings only)                                                                                                                                                                                                                                                                                                                                            |
| Source parity review                            | PASS: targeted reviewer found no remaining high source-parity blockers                                                                                                                                                                                                                                                                                                                |
| Browser interaction / side-by-side visual check | Pass (2026-10-30): `visual-diff.mjs --only table` against fresh Angular and React Storybook builds, 14 story snapshots (Default, List, Compact, Loading, Empty, GroupedVirtualized, ManyColumns × light/dark) + keyboard-focus and horizontal-scroll checks, 0 differ / 0 missing / 0 page errors (the one not-ported entry is the checkbox `in-table-row` story, excluded by design) |

### Visual QA attempt (2026-10-30)

The Unit 11-only visual-diff matrix is already wired for the Angular and React `Default`,
`List`, `Compact`, `Loading`, `Empty`, `GroupedVirtualized`, and `ManyColumns` stories in light
and dark themes, plus keyboard focus and synchronized horizontal scrolling. The checked-in static
Storybook builds were available, but this managed workspace blocked both ways of running the
comparison: the normal runner could not bind its loopback static server, and a `file:` fallback
could not launch Chromium because macOS IPC registration was denied. No pixel result was produced,
so the visual item remains open.

Static inspection found that the paired stories use the same data and state matrix, the React
preview imports the Angular component library's global CSS, and the table/list chrome, compact
wrapper, loading skeletons, empty lockup, grouped spacing, and light/dark design-token classes are
otherwise aligned. It also found two discrepancies, both fixed on 2026-10-30:

- The Angular preview registers `withThemeByClassName` for `theme_light` and `theme_dark`; the React
  preview only added `theme_light`. **Fixed:** the React Storybook now registers
  `@storybook/addon-themes` and the same `withThemeByClassName` light/dark decorator.
- Angular grouped collapse buttons use `focus-visible:tw-outline-none` and
  `focus-visible:tw-ring-inset`; the React buttons omit both, so their grouped-state keyboard focus
  chrome was not source-equivalent. **Fixed:** `table-v2.tsx` group buttons now carry both classes.

After the fixes, tests (339), lint, and the React Storybook static build pass, and the visual-diff
run above passes. Note: the checked-in `dist/storybook-angular` build was stale (no `Compact` story),
so both Storybooks were rebuilt before comparing.

## Parity and quirks

- Selection remains intact when selected rows leave the current filter/page scope, matching Angular behavior.
- Multi-select parent options select or clear their entire subtree and keep the menu open; single-select choices close the menu.
- URL writes preserve late/unregistered filter parameters, omit inactive controls, and store string values without JSON quotes.
- Column preferences use the same active-user disk definition as Angular. Without a `StateProvider`, preferences intentionally remain session-only.
- Manual child composition renders once; data-driven columns use the React table renderer.

## Manual QA required

- ~~Compare table/list chrome, focus rings, compact spacing, light/dark themes, loading, empty, and grouped states with Angular Storybook.~~ Done 2026-10-30 (visual-diff pass).
- ~~Exercise wide horizontal tables and V1/V2 virtual scrolling at the middle and end of long lists.~~ Done 2026-10-30 (scroll-check pass, see below).
- ~~Verify responsive filter-dialog focus restoration, nested tree Left/Right and Up/Down navigation, search, mixed states, and section presentation with a screen reader.~~ Done 2026-10-30 (accessibility-tree parity walk, see below). A spoken VoiceOver/NVDA listen-through is still recommended before release.
- ~~Verify bulk-action overflow, focus repair, and Cmd/Ctrl+B on macOS and Windows.~~ Done 2026-10-30 (bulk-check pass, see below). A check on real Mac and Windows keyboards is still recommended before release.
- ~~Verify per-user column persistence and reset across account changes.~~ Done 2026-10-30 (column-prefs pass, see below). A check with two real accounts in the web vault is still recommended before release.

### Column-preferences QA (2026-10-30): pass

A throwaway Jest harness rendered React `TableV2` with `stateKey="vaultItems"` and the customize
toolbar against the production state stack (`DefaultStateProvider`, `DefaultActiveUserStateProvider`,
`DefaultSingleUserStateProvider`) over in-memory disk storage, switching accounts with
`FakeActiveUserAccessor`. Unlike the existing spec, nothing about storage or the account stream is
hand-mocked.

- Hiding a column writes `user_<id>_tableColumnPreferences_hiddenColumns` = `{"vault-items": [...]}`,
  the same key as the Angular `TABLE_COLUMN_PREFERENCES` definition, and survives a remount.
- Switching accounts while the table stays mounted shows the new user's columns (defaults for a new
  user) with no carry-over; switching back restores the first user's choice.
- Logout (no active user) and logging back in keeps the preference (`clearOn: []`, as in Angular).
- Reset to default clears only the active user's entry; the other user's record is untouched.
- Switching accounts with the customize dialog open and toggling straight away does not copy the
  previous user's hidden columns into the new user's record.
- No errors were logged.

### Bulk-actions QA (2026-10-30): pass

`node libs/react-components/scripts/bulk-check.mjs` runs the `Bulk Actions Bar` stories in both
Storybooks in Chromium, once as macOS (Mac user agent and `navigator.platform`, Cmd) and once as
Windows (Ctrl), and compares Angular with React.

Reading the code first showed the React bar was a simplified port, not a faithful one. Fixed in
`bulk-actions-bar.tsx`:

- Compact mode used a fixed 720px bar width. It now follows Angular: compact when the wrapper is
  narrower than the full-label bar width plus 48px.
- The overflow list measured its own row, which shrinks as items hide. It now gets the wrapper
  width minus the count and Clear section, as in Angular.
- Focus repair only covered an action packed into the menu. It now covers a hidden trigger and a
  disabled button too, and picks the first usable button.
- Arrow keys, Home/End and Cmd/Ctrl+B now use the roving order (Clear, actions, trigger) and skip
  hidden or disabled buttons.
- Clear and the second Cmd/Ctrl+B now restore focus the way Angular does, falling back to the page
  body.
- The announcement said "⌘B" on Mac. It now says "Command+B" / "Ctrl+B" from `useModifierKey`, as
  in Angular.
- Compact buttons now have Angular's padding, larger icon, aria-label, title and tooltip. The count
  and Clear button now have the divider.
- Added `bulk-actions-bar.stories.tsx` (Default, WithAdditionalActions, Compact, WithOverflow),
  matching the Angular stories. WithTableSelection is not ported.

Results on both platforms:

- Overflow at 180, 260, 340, 480 and 900px: same visible actions, same compact switch (between 480
  and 900px), same menu contents, including the divider before additional actions.
- Roving: one tab stop. ArrowRight/ArrowLeft wrap, and Home/End work, the same as Angular.
- Cmd+B (Mac) and Ctrl+B (Windows) move focus to Clear, and a second press returns focus. The other
  platform's key also works, as in Angular. Cmd+Ctrl+B does nothing. The announcement names the
  right key.
- Focus repair: narrowing from 900px to 260px while "Lock" has focus leaves one tab stop.

Known differences, both treated as intentional:

1. At 180px the trigger spills out of the bar on both sides. The count, Clear and trigger together
   are wider than the container.
2. When the focused action moves into the menu, Angular loses focus to the page body. Its repair
   effect runs after Chromium has already dropped focus. React moves focus to Clear, which is what
   the Angular code intends.

Not covered: real Mac and Windows hardware. The OS is emulated in Chromium, so OS-level shortcuts
that might take Cmd+B or Ctrl+B first were not tested. jsdom has no layout, so the overflow and
repair behavior is covered by this script, not by unit tests.

Regression after the change: 340/340 tests, lint and the type check pass.

### Screen-reader QA (2026-10-30): pass on accessibility-tree parity

`node libs/react-components/scripts/a11y-walk.mjs` drives the four-step procedure on both
Storybooks (`Table V2 (Beta) / List`, 600px viewport). After each keystroke it records what a
screen reader reads from Chromium's accessibility tree: the focused node's role, name and states
(checked/mixed, expanded, level, disabled), the dialog's tree, and live-region text. It then diffs
the Angular and React transcripts.

The first run found that React had never ported `bit-filter-dialog`. It reused the desktop chips
and popup menus inside a dialog named "Filters", where Angular has a list page with a row per
filter that drills into that filter's options page, plus Back, a "N selected" footer and Clear.
Fixed:

- `table-toolbar.tsx`: a new `FilterDialog` ports the list page, drill-in, Back (focus returns to
  the row), toggle rows that flip in place, the "N selected" footer with Clear / Clear all (focus
  moves to Done), title focus on open, and Escape / Close / Done returning focus to **Filters**.
- `filter-menu.tsx`: the chip's options panel is portaled into the drill-in page (Angular's
  `optionsTemplate`), via the new `filter-dialog-context.ts`. The in-panel search is now
  `bit-search`. The result count excludes section headers. Sections show their selected-descendant
  count. A multi-select row click selects without expanding (its chevron, or Right, expands). Up
  and Down stop at the ends instead of wrapping. During search, counts, checked/mixed state and
  `aria-expanded` use the full subtree.
- `table-v2.tsx`: the table context exposes Angular's faceted `optionCount`, so options read
  "Engineering 5" as in Angular.
- Story i18n mock: added the dialog strings, which also fixes the toolbar search being announced
  as "search".

The final diff has four lines, all intentional:

1. After drilling in, Angular drops focus to the page body. React focuses the page heading.
2. With no search matches, React wraps Angular's heading and button in `role="status"` so the
   empty result is announced. Angular announces nothing.
3. Angular's dialog body is a keyboard-focusable scroller at this viewport, which adds one extra
   Tab stop. React's body doesn't overflow here.
4. The "Clear search" name in Angular carries a leading icon-glyph space.

Not covered: actual spoken output. The tree a screen reader consumes matches, but no one has
listened to VoiceOver or NVDA yet. Unrelated to this unit: React `Layout` doesn't wrap the skip
link in a navigation landmark.

Regression after the change: 340/340 tests, lint and type check pass. The table visual-diff still
shows 0 differences across 14 snapshots, and the scroll check still reports 0 problems.

### Scroll QA (2026-10-30): pass

`node libs/react-components/scripts/scroll-check.mjs` runs both Storybooks in Chromium. For each
virtual list it scrolls from the top to the exact end in half-viewport steps, checking every step
for blank frames, duplicate rows, unfilled gaps, jumps (no overlap with the previous step), sticky
header drift, and the expected first and last rows. On the wide table it scrolls to 0, the middle
and the far edge, checks that header and body columns line up, and checks that the last column is
not clipped. Angular and React results are compared side by side.

- V1 `Table/Scrollable` (new React story mirroring Angular's; 100 rows): rows 0 → 48 → 99, no
  gaps or duplicates. The first run found a real bug: `VirtualTable` put its `height` on the
  `<bit-table-scroll>` custom element, which is `display: inline`, so the height was ignored. The
  page scrolled instead of the viewport, and every frame past the first window was blank. Fixed by
  making the host `tw-block`, with a regression test added to `table.spec.tsx`.
- V2 `GroupedVirtualized` (90 items, 3 groups): identical on both sides, from `Logins 30` through
  `Item 47` to `Item 90`. Both show the same 8–9px list-item gutter.
- V2 `ManyColumns`: the vertical walk is identical on both sides. Horizontally, header and body stay
  aligned at 0, the middle and the far edge, and the last column is fully visible.
- No page errors. Result: 0 problems.

Known difference, not a regression: Angular v1 scrolls with the page through `bitScrollLayout`, and
its header moves with the CDK viewport. React v1 uses a fixed-height inner viewport with a sticky
header. There is still no migrated app consumer of v1.

## Rollback

Angular table, filter, paginator, and bulk-action components remain unchanged. Remove the Unit 11 React exports and files to return to the previous React surface.

## Next

Visual, scroll, screen-reader and bulk-actions parity QA passed 2026-10-30. All Unit 11 manual QA items passed 2026-10-30 (column-preferences included). Unit 11 signed off 2026-10-30. Pre-release hands-on checks (spoken screen-reader pass, real Mac/Windows keyboards, two real accounts in the web vault) remain recommended but do not block the unit.
