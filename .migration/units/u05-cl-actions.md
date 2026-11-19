# u05-cl-actions

Status: done (2026-10-25)

## What changed

React ports in `libs/react-components/src`, exported from `@bitwarden/react-components`:

| Angular                                                              | React                                                                                            |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `button[bitButton]` / `a[bitButton]` (+ `BaseButtonDirective`)       | `Button` (`as`, `buttonType`, `size`, `block`, `loading`, `disabled`, `startIcon`, `endIcon`)    |
| `button[bitIconButton]`                                              | `IconButton` (`icon`, `label`, `buttonType`, `size`, `loading`, `disabled`)                      |
| `a[bitLink]` / `button[bitLink]`                                     | `Link` (`as`, `linkType`, `startIcon`, `endIcon`, `truncate`, `disabled` for buttons)            |
| `getButtonColorStyles`, `ButtonTypes`, `focusRing`, spinner debounce | `shared/button-styles.ts` (`useShowLoadingStyle` = `showLoadingStyle`)                           |
| `[bitAction]`                                                        | `action` prop on `Button`/`IconButton`; `useAsyncAction`                                         |
| `form[formGroup][bitSubmit]`                                         | `SubmitForm` (`onSubmit`, `formDisabled`, `allowDisabledFormSubmit`), `useSubmitForm`            |
| `button[bitFormButton]`                                              | `formButton` prop on `Button`/`IconButton`                                                       |
| `functionToObservable`                                               | `functionToObservable` (copied; `Utils.isPromise` inlined)                                       |
| `[bitBaseChip]`                                                      | `baseChipClasses()` (`chips/base-chip.ts`)                                                       |
| `bit-chip`, `bit-chip-content`, `button[bit-chip-dismiss-button]`    | `Chip` (`onDismiss`); `ChipContent`, `ChipDismissButton` (internal, not exported from the index) |
| `button[bit-chip-action]` / `a[bit-chip-action]`                     | `ChipAction`                                                                                     |
| `bit-callout`                                                        | `Callout` (`onDismiss`, `titleSlot`, `end`)                                                      |
| `bit-banner`                                                         | `Banner` (`onDismiss`, `actions`; reads the VFO1 flag through an optional `ConfigService`)       |

Supporting changes:

- `react-core`: `ServiceLocator.getOptional` + `useOptionalService` (Angular `@Optional()` / `{ optional: true }`). `AngularInjectorLocator.getOptional` calls `injector.get(token, null)`.
- `libs/react-components/jest.config.js` loads `libs/shared/polyfill-node-globals.ts`: importing `LogService` pulls the SDK, which needs `TextDecoder`.
- `renderWithServices` takes a `services` map of extra mocks.

Conventions added for later units:

- `(dismiss)`-style outputs whose _binding_ changes the UI (callout, banner close button) become optional callbacks: the close button renders only when `onDismiss` is set, as Angular checks `dismiss$.observed`.
- `bitAction`/`bitFormButton` are props on the button components, not wrappers.
- `<ng-container slot="x">` / `[slot=x]` content becomes a named prop (`actions`, `end`, `titleSlot`).

## Moved out of this unit

- **copy-click → u08** (needs the toast service).
- **chip-filter → u08** (menu, `ControlValueAccessor`), **chip-group → u08** (popover, tooltip, overflow list).
- **Icon button tooltip → u08.** Angular's `TooltipDirective` host directive shows `label` (or `title`) as a tooltip; `IconButton` sets only `aria-label` until u08.
- **`DirtyFormService` registration → u06**, with react-hook-form dirty state. Its only user is desktop.
- **Async Actions / In Forms stories → u06** (they need form-field and input).

## Validation

| Check                                           | Result                                                                                                                                                                                                               |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ported specs                                    | button (4 cases), callout (5), banner (2)                                                                                                                                                                            |
| Characterization specs (`src/actions.spec.tsx`) | button attributes/sizes/spinner delay/icons; `bitAction` loading, errors, disabled; `bitSubmit` + `bitFormButton` both directions; disabled form; icon button; link; chips; callout naming/dismiss/null; banner VFO1 |
| `jest -c libs/react-components`                 | 217 tests pass (includes u06/u08 work in progress at the time); u05 suite 31/31                                                                                                                                      |
| `jest -c libs/react-core`                       | 15 pass (2 new `useOptionalService` cases)                                                                                                                                                                           |
| `tsc` lib / spec / storybook                    | 0 errors                                                                                                                                                                                                             |
| `eslint` (u05 files, react-core, react-bridge)  | clean                                                                                                                                                                                                                |
| Parity review                                   | Done inline against the Angular sources (the close-out ran as a fork, which can't start the reviewer agent). No high or medium. Low items are under deviations                                                       |

### Visual parity (`scripts/visual-diff.mjs`)

- React stories for Button, Icon Button, Link, Chip, Chip Action, Callout, Banner and Async Actions / Standalone, with Angular titles and export names.
- u04 stand-ins replaced with the real components: section icon buttons, item chips/icon buttons/links/button, status-lockup "New item" button. The label (u06) and table (u11) stand-ins remain.
- `U04_TITLES` is now `PORTED_TITLES`. `NOT_PORTED_PREFIXES` lists chip-filter, chip-group and copy-click (u08). `--out` lets concurrent runs use separate output folders.
- New interaction checks (real pointer and keyboard): hover and keyboard focus for button, icon button, link (anchor and button), chip action and chip dismiss; clicking a `bitAction` button and icon button shows the spinner.

| Check                                     | Result                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------- |
| Story snapshots (light + dark, u04 + u05) | **294 / 294 identical**                                                      |
| Interaction checks                        | **39 / 39 identical** (25 u04 + 14 u05), none inert                          |
| Missing on the React side                 | 0                                                                            |
| Not ported on purpose                     | 26 (u04's two, In Forms ×2, chip-filter ×9, chip-group ×9, copy-click ×4)    |
| Page errors                               | 0                                                                            |
| Negative control                          | Button default `px-4` → `px-5`: 16 button snapshots/checks differ (reverted) |

One story-level fix: Link `Inline` writes each run of text as one string. `text{" "}` makes two text nodes, which kerned "can be" differently from Angular's single node (78px).

#### Rerun

```sh
npm run build-storybook -- --output-dir dist/storybook-angular
npx storybook build -c libs/react-components/.storybook -o dist/storybook-react
node libs/react-components/scripts/visual-diff.mjs   # --react/--out/--only as needed
```

## Deviations and accepted differences

- **Async timing.** `bitAction`/`bitSubmit` finish through a promise (`lastValueFrom` / `firstValueFrom`), because the repo's React lint bans `.subscribe` in components. For a synchronous handler, loading ends a microtask later than Angular's synchronous `finalize`. The spinner is debounced 75 ms, so nothing renders differently; `aria-disabled` is set for that microtask.
- **No unsubscribe on unmount.** Angular's `takeUntilDestroyed` cancels an observable handler when the button is destroyed. Here it keeps running and only the state update is skipped. Promise handlers behave the same in both.
- **`bitSubmit` switchMap.** A second submit while one runs supersedes it by run id rather than by unsubscribing; the earlier handler still finishes, but only the latest settles the form.
- **Static `title` attributes.** Angular renders a static `title="..."` on `bit-callout`/`bit-banner` hosts as a DOM attribute too (the input and the attribute), so those hosts show a native tooltip. The React components treat `title` as a prop only. Low; a consumer can pass the attribute deliberately if it matters.
- **Static input attributes** such as `buttontype="secondary"` or `size="small"` appear on Angular hosts; React doesn't render them. No CSS selects on them (screenshots identical).
- **`Chip` focus target.** Angular's `getFocusTarget()` (`FocusableElement`) has no React counterpart in u05; chip-group (u08) is its only user.

## Quirks kept for parity

- An action button inside a `SubmitForm` resets the form's `disabled` to `false` when it mounts, because the `loading$` BehaviorSubject emits `false` on subscription in Angular too. A form that starts disabled and has an action button is therefore submittable until its status next changes.
- `bitFormButton` with `disabled={false}` ignores the form's disabled state (`disabledValue !== false` check), while `undefined` follows it.
- Callout padding checks the `title` _input_, not the computed title, so a `warning`/`danger` callout with a default title uses `tw-py-2`.

## Rollback

Nothing in `apps/web` uses these components yet. Revert the `libs/react-components/src` additions, the `react-core` `getOptional`/`useOptionalService` addition and the `AngularInjectorLocator.getOptional` method. The u04 stories can go back to their `ng(...)` stand-ins (the captured DOM is still in `.storybook/angular-dom.json`).

## Notes for u06 / u08

- `Button`/`IconButton` take `action`, `formButton`, `loading`, `disabled`, `type`; `disabled={false}` and `undefined` differ inside a `SubmitForm` (see quirks).
- `SubmitForm` takes `formDisabled` for the form's DISABLED status; u06 should feed it from react-hook-form and add `DirtyFormService` registration.
- `IconButton` has a `label` prop and no tooltip; u08 adds it.
- `useOptionalService` is available for `@Optional()` dependencies.

## Independent parity review (angular-parity-reviewer, 2026-10-25)

No high findings. Three medium findings in `SubmitForm`'s status handling, all fixed to match `bitSubmit`:

- The starting form status is ignored, as `statusChanges` doesn't emit it. A form that starts `DISABLED` can submit until its status changes.
- Every status change (VALID↔INVALID too) sets `disabled` to `status === "DISABLED"`, even mid-submit. Editing a field during a submit re-enables the form, and a second submit replaces the first. Kept as a quirk. `SubmitForm` takes a new `formStatus` prop for this; `formDisabled` still works as shorthand.
- `allowDisabledFormSubmit` is read only at the next status change.

Specs: 3 new cases in `actions.spec.tsx` (33/33 pass).

Low findings, accepted:

- A consumer's `loading` is OR-ed with the action's and form's loading; Angular's last write wins.
- A bare `SubmitForm` doesn't register for dirty-form tracking; only u06's `BitForm` does.
- `preventDefault` is always called, and nothing tracks `submitted`; this matters only for `<form method="dialog">`.
- Turning `formButton` on after mount wires it up; Angular fixes this at construction.
- Link has no `focus()` method; use a `ref`.

Manual QA list from the reviewer: the spinner delay on real async actions, aria-disabled click capture with consumer `onClick` on `<a>` links and chips, the banner's `@3xl` layout and `[bit-layout_&]` offsets with VFO1 on and off, chip `has-[...]` hover and focus styles, and a submit flow with mixed buttons while editing fields.
