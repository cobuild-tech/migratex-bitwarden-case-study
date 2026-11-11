# u04-cl-primitives

Status: done (2026-10-23)

## What changed

React ports in `libs/react-components/src`, exported from `@bitwarden/react-components`:

| Angular                                                               | React                                                              |
| --------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `[bitTypography]`                                                     | `Typography` (`as`, `variant`, `noMargin`) + `typographyClasses()` |
| `bit-icon`, `bit-svg`                                                 | `Icon`, `Svg`                                                      |
| `span[bitBadge]`/`bit-badge`, `bit-badge-list`                        | `Badge` (`as`), `BadgeList`                                        |
| `bit-berry`                                                           | `Berry`                                                            |
| `bit-avatar`/`button[bit-avatar]`, avatar-color                       | `Avatar` (`as`), `getAvatarDefaultColor`                           |
| `bit-spinner`                                                         | `Spinner`                                                          |
| `bit-skeleton`, `-text`, `-group`                                     | `Skeleton`, `SkeletonText`, `SkeletonGroup`                        |
| `bit-kbd`, `injectModifierKey/Glyph`                                  | `Kbd`, `useModifierKey`, `useModifierGlyph`                        |
| `bit-hint` (form-control; needed by progress bar)                     | `Hint`                                                             |
| `bit-progress-bar`, `bit-progress-bar-lockup`                         | `ProgressBar`, `ProgressBarLockup`                                 |
| `bit-status-lockup`                                                   | `StatusLockup`                                                     |
| `bit-icon-tile`, decorative colors                                    | `IconTile`, `iconTileColors`, `decorativeColors`                   |
| `bit-base-card`, `bit-card`, `bit-card-content`, `bit-card-segmented` | `BaseCard`, `Card`, `CardContent`, `SegmentedCard`                 |
| `bit-section`, `bit-section-header`, `bit-container`                  | `Section`, `SectionHeader`, `Container`                            |
| `bit-item`, `-content`, `-action`, `-group`                           | `Item`, `ItemContent` (`as`), `ItemAction`, `ItemGroup`            |
| `AriaDisableDirective` + `AriaDisabledClickCaptureService`            | `useAriaDisabledClickCapture`                                      |

Conventions that later CL units follow:

- **Same host tags.** Each port renders the Angular host element (`<bit-card>`, `<bit-item>`, ...) with the host classes on it. CL and app CSS selects on those tags (`has-[+_bit-card]`, `[&_bit-svg]`, `bit-compact:`). Typings live in `shared/host-elements.ts`. Every component spreads extra attributes (`HostAttributes`) onto the host.
- **Slots become props.** `<ng-content select="[slot=end]">` → `end`, and likewise `start`, `secondary`, `defaultTrailing`, `title`, `description`, `graphic`, `button`, `illustration`, `label`.
- **Attribute selectors kept.** `bitbadge`, `bittypography`, `bit-item-content`, `bit-avatar`, `bit-aria-disable`, `data-fvw-target` and `data-bit-item-end-slot` are rendered as attributes.
- **String attributes on custom elements.** React writes a boolean `aria-hidden` on a custom element as `aria-hidden=""`, so the ports pass `"true"`/`"false"`. The svg and icon-tile specs caught this.
- `BitwardenIcon` is imported type-only from the generated `libs/components/src/shared/icon.ts` (`shared/icon.ts`). Importing it from `@bitwarden/components` pulls the whole Angular CL into the React type-check.
- Global CSS (`item.component.css`) is already loaded through `tw-theme.css`, so nothing was added.

`ScaffoldSmoke` was meant to be removed here. Deleting the files was blocked by the permission check, so it stays exported and `apps/web-react` still renders it. Remove `libs/react-components/src/scaffold/` and point `apps/web-react/src/main.tsx` at real content.

## Moved out of this unit

- **Callout and banner → u05.** Both render a `bitIconButton` dismiss button, and the icon button is u05. Banner also reads the VFO1 feature flag.
- **Badge tooltip → u08.** The Angular badge hosts `TooltipDirective` and shows its full text when truncated. The React `Badge` has no tooltip until u08. Its six Angular spec cases move there.
- `resolveIconTileVariant`/`resolveIconTileColor` (`icon-tile.ts`) → u07/u08, with select and menu, their only users.

## Validation

| Check                           | Result                                                                                                                                                                                                                                                                                                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ported specs                    | svg (2 cases), icon-tile (9 of 10; "creates" dropped), modifier-key (16 cases, through the hooks)                                                                                                                                                                                                                                  |
| Characterization specs          | badge, badge-list, berry, avatar, spinner, skeleton, typography, hint, progress bar and lockup, status lockup, cards/section/container, item end-slot padding and focus ring, host attribute pass-through                                                                                                                          |
| `jest -c libs/react-components` | 8 suites, 75 tests, all pass                                                                                                                                                                                                                                                                                                       |
| `tsc --noEmit` (lib and spec)   | 0 errors                                                                                                                                                                                                                                                                                                                           |
| `eslint libs/react-components`  | clean                                                                                                                                                                                                                                                                                                                              |
| `nx build web-react`            | builds                                                                                                                                                                                                                                                                                                                             |
| Browser render                  | A temporary showcase in `apps/web-react` (reverted) rendered every primitive in headless Chromium with no console errors. Computed styles checked: badge radius 9999px, card padding 24px, item border 1px and margin 6px, empty end slots hidden, section-header padding 4px next to items, spinner `md` 24px, `bwi-font` applied |
| Parity review                   | No high. Two medium, both fixed: host attributes were dropped (now spread on every host), and Hint accepted a consumer `id` (it now always uses the generated id, like Angular). Low items below                                                                                                                                   |
| Web build                       | Not affected: nothing in `apps/web` imports these components yet                                                                                                                                                                                                                                                                   |

### Visual parity: Angular vs React Storybook (closes the earlier manual-QA list)

The local screenshot diff replaces Chromatic (see decisions.md).

- **React Storybook:** `libs/react-components/.storybook` (react-vite). It uses the same Tailwind config, global CSS, bwi font, Inter font, wrapper decorator and light theme as the Angular preview.
- **React stories:** `src/**/*.stories.tsx`. Titles, export names and args match the Angular stories, so story ids pair 1:1.
- **Stand-ins for unported pieces:** `.storybook/angular-dom.{tsx,json}`. Pieces not ported yet (`bitButton`, `bitIconButton`, `bit-chip-action`, `bitLink`, `bit-label`, `bit-table`) are rebuilt from the DOM the Angular story renders, with no wrapper element. Replace each when its unit lands: u05 for buttons, links and chips, u06 for the label, u11 for the table. The typography table rebuilds every `bitTypography` cell with the React `Typography`.
- **Diff script:** `scripts/visual-diff.mjs`. It covers every u04 story in light and dark: 83 stories, so 166 snapshots. The 1280×800 viewport uses DPR 1 and reduced motion, with animations and transitions off and fonts loaded. The pixelmatch threshold is 0.01, which absorbs ±1 channel anti-aliasing noise but still catches hover tints.
- **Interaction checks (25):**
  - StatusLockup at viewports 760/806/807/808/809/840 (container 720–800px, so it crosses 768) for Default and Responsive.
  - Avatar real hover and keyboard focus, enabled and disabled.
  - Item keyboard focus, mouse focus and hover for Default, CompactMode and ContentTypes.
  - Each interaction must visibly change the render on both sides, so an interaction that silently does nothing fails. The disabled avatar is the exception, since it has no hover style.

| Check                                               | Result                                                                                                                                                                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Story snapshots (light + dark)                      | **166 / 166 identical**                                                                                                                                                                                 |
| Interaction checks                                  | **25 / 25 identical**, none inert                                                                                                                                                                       |
| Missing on the React side                           | 0                                                                                                                                                                                                       |
| Not ported on purpose                               | Badge `CustomTooltip` (tooltip → u08), Item `VirtualScrolling` (CDK virtual scroll → u11)                                                                                                               |
| Page errors                                         | 0 on either side                                                                                                                                                                                        |
| Stability                                           | Three full clean runs. The third ran on 2026-10-24 on an idle machine, after the final type-only and lint-only story edits: 166 snapshots and 25 interaction checks, 0 differ, 0 missing, 0 page errors |
| Negative control                                    | Changing `Card` padding from p-6 to p-5 made 4 card snapshots fail (reverted)                                                                                                                           |
| `tsc` lib / spec / storybook                        | 0 errors                                                                                                                                                                                                |
| `eslint libs/react-components` (incl. `.storybook`) | clean                                                                                                                                                                                                   |
| `jest -c libs/react-components`                     | 8 suites, 75 tests pass                                                                                                                                                                                 |

Spinner and skeleton animations are frozen for the snapshots. Both frameworks render the same animation classes (`tw-animate-spin`/`tw-animate-pulse`) on identical DOM.

Three story-level artifacts were fixed in the React stories, not in the components:

- Angular drops whitespace-only text between elements (Icon `CompareWithLegacy`).
- Angular interpolation produces one text node (Skeleton `BoxEdgeShape`); two nodes kerned "=b" differently.
- The Container story's unclosed `<p>` yields an extra empty paragraph.

No component changes were needed, so there was no new parity review.

#### Rerun

```sh
npm run build-storybook -- --output-dir dist/storybook-angular   # or move storybook-static there
npx nx run react-components:capture-angular-dom   # only when the Angular stand-in markup changes
npx nx run react-components:build-storybook
npx nx run react-components:visual-diff           # exit 1 on any diff; images + report.json in dist/visual-diff/
```

## Deviations and accepted differences

- **ProgressBar label margin.** Angular picks `!tw-mb-1` with `has-[[slot='label']]`. The React port picks it from whether `label` is set. The result looks the same.
- **Ids under StrictMode** (low, dev only). `Hint` and `ProgressBar` take ids from a module counter in a `useState` initializer. StrictMode can call that twice, so dev ids can skip numbers, and with them the "Progress bar N" screen-reader name. Production numbering matches Angular.
- **Explicit `undefined`.** `<Spinner title={undefined}>` gets the default "Loading" text, where Angular binding `undefined` shows none. This follows React convention.
- **ProgressBarLockup** requires `progressBar` through its type only. Angular throws at runtime when it's missing.
- **Click capture.** React removes the document capture listener when the last aria-disable element unmounts. Angular's root service keeps it for the app's lifetime.
- **BadgeList** keys by index plus item, so duplicate strings render without Angular's duplicate-track warning.

## Quirks kept for parity

- Avatar: a trailing space in the text (`"A "`) throws in `getFirstLetters` (`undefined.match`), as in Angular.
- Berry: `maxDigits={0}` counts as unset and shows the full value.
- Badge: `startIcon={null}` hides the icon and `undefined` uses the variant default; an empty string also falls back to the default.

## Rollback

Nothing outside `libs/react-components` uses these components, and no Angular code changed. To roll back, revert the `libs/react-components/src` additions.
