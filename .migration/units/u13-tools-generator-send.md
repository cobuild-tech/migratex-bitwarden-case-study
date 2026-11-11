# u13-tools-generator-send

Status: done (2026-11-01)

## Implemented so far

- Added feature-flagged React route entries for Generator, Sends, public Send access, personal vault export, and organization vault export while retaining every Angular fallback.
- Added React public-Send authentication for no-auth, password, and email/OTP flows, token retry, decryption, text copy/visibility, and guarded file download.
- Added the React Sends list, policy/premium filtering, search, copy/delete/remove-password actions, unsaved-edit protection, and coexistence bridges to the existing Angular add/edit and success drawers.
- Added React personal and organization export flows, policy-aware scope selection, encrypted formats, user verification, download, audit events, and skipped-attachment feedback.
- Ported the Send add/edit drawer and the Send-created success drawer to React (2026-10-30): `react/tools/send-drawer.tsx` (drawer, details/text/file/options sections, inline password generator, unsaved-edits dialog, success drawer) and `react/tools/send-form-store.ts` (framework-free port of `DefaultSendFormService`). It covers view/edit/add modes, validation, policy-disabled Sends and make-a-copy, delete, password removal, the generator hand-off, the unsaved-edits prompt and aborting an in-flight upload on close. The leave-page guard now closes the open drawer through `registerUnsavedSendEditsHandler` (`app/tools/guards/unsaved-send-edits-handler.ts`), and lock/logout suppresses the reload prompt through a flag that is never cleared, as in Angular. **Item-type Sends still open the Angular drawer**, because the drawer embeds the vault cipher viewer (React port in u29). The React page handles that drawer's Created/Updated results and its guard close.
- Completed the React Generator slice: algorithm discovery and the Angular navigation cascade, preference persistence, password/passphrase/username/catch-all/plus-address/forwarder settings, policy constraints, autogeneration, copy, history, nudge spotlight, and screen-reader generation announcements.

## Validation so far

| Check                                  | Result                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused Unit 13 Jest suite             | Pass: 2 suites, 18 tests                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Send drawer store/guard specs          | Pass: `send-form-store.spec.ts`, 13 tests (2026-10-30); tools + react folders 10 suites, 62 tests                                                                                                                                                                                                                                                                                                                                                 |
| React core navigation suite            | Pass: 4 suites, 15 tests                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Targeted ESLint                        | Pass                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Targeted web TypeScript check          | Pass                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Full web Jest regression               | Pass: 209 suites, 3,236 tests, 12 snapshots (2026-10-30, after the drawer port)                                                                                                                                                                                                                                                                                                                                                                   |
| Full `nx lint web`                     | Pass: 0 errors, 168 existing warnings; targeted lint also passes after final parity fixes                                                                                                                                                                                                                                                                                                                                                         |
| Commercial web build                   | Pass: webpack compiled with 6 existing unused-compilation warnings (re-run 2026-10-30)                                                                                                                                                                                                                                                                                                                                                            |
| Unit 13 React specs (2026-10-30)       | Pass: `apps/web/src/react` + `apps/web/src/app/tools`, 114 tests; ESLint clean; web tsc 0 errors                                                                                                                                                                                                                                                                                                                                                  |
| Browser/visual comparison (2026-11-01) | Pass: local Vaultwarden on :8222, React build on :8091 vs Angular baseline on :8092 (Playwright). Covered: Sends list, drawer view/edit/add, validation, generator hand-off, success drawer, public text/password/OTP Sends, File Send create and public download, personal and organization export, policy-disabled drawer after a mid-session sync.                                                                                             |
| Final gates (2026-11-01)               | Pass: `jest apps/web/src/react apps/web/src/app/tools` 15 suites / 124 tests; `jest libs/angular/src/react-bridge` 2 suites / 9 tests; `libs/react-components` 340/341 in a parallel run (one focus-timing test in `table-surfaces.spec.tsx` failed under load and passes alone, 17/17 twice); ESLint clean on `apps/web/src/react` and changed lib files; `prettier --check` clean; clean `build:bit:dev` compiled with the 6 existing warnings. |

## Source parity review

Verdict: **all gaps closed** (2026-11-01).

| Severity | Difference                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Angular source                                                              | React source                                                       | Required fix                                                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fixed    | ~~Anonymous item Sends use the full cipher viewer in Angular, but React currently renders only name, login username/password, and notes. Other cipher types, custom fields, URIs, cards, identities, TOTP, and viewer actions are missing.                                                                                                                                                                                                                         | `apps/web/src/app/tools/send/send-access/send-access-item.component.html:1` | `apps/web/src/react/tools/send-access.tsx:572`                     | Fixed: the public item Send renders the Angular cipher viewer through `AngularComponentHost` until u29 ports it.~~                                                                                                                        |
| fixed    | ~~Send add/edit and success workflows still open Angular drawers.~~ Ported 2026-10-30 for Text and File Sends. Item Sends keep the Angular drawer until the u29 cipher viewer exists.                                                                                                                                                                                                                                                                              | `apps/web/src/app/tools/send/send.component.ts:241`                         | `apps/web/src/react/tools/send-drawer.tsx`                         | Done. A parity review found 5 medium gaps in the page wiring and submit path; all are fixed (Item Created → success drawer, guard closes the Item drawer, lock/logout flag, async validity check, save errors through ValidationService). |
| fixed    | ~~Test parity incomplete.~~ Added 2026-10-30: `send-access.spec.ts` (29: auth responses, token retry, 401/404/400 mapping, text, file safety), `sends-page.spec.ts` (14: copy/delete/remove-password, policy-disabled, premium filter), `export-page.spec.ts` (9: policy branches, org route, encrypted controls, mismatch, verification, audit events). Still uncovered: drawer open/success wiring in `SendsPage`, filter-toggle navigation, stale-load discard. | specs                                                                       | `apps/web/src/react/tools/*.spec.ts`                               | Cover the remaining page wiring in browser QA.                                                                                                                                                                                            |
| fixed    | ~~Export password visibility, copy, strength, encrypted-type hints missing.~~ Added 2026-10-30: CL radio group with hints, shared show/hide toggle on both fields, generate + copy suffix buttons, `PasswordStrength` (port of `tools-password-strength`), Angular ids `filePassword`/`confirmFilePassword`.                                                                                                                                                       | `export.component.html:42`                                                  | `react/tools/export-page.tsx`, `react/tools/password-strength.tsx` | Done.                                                                                                                                                                                                                                     |

## Parity fixes already made

- Premium users alone may restore the File Send filter from `?type=file`, matching Angular.
- Send filter navigation now merges unrelated query parameters through the shared navigation adapter.
- Generator preferences, navigation, settings commit timing, policy constraints, autogeneration, passphrase length, algorithm-specific labels, source labels, nudge spotlight, and accessibility announcement are preserved.
- Generator forwarder URL handling preserves unsafe-URL confirmation, legacy trusted URLs, validation, password visibility, and focus restoration.
- Organization export rejects an invalid `organizationId` route parameter instead of casting it blindly.

## Send drawer quirks kept for parity

- The "Hide text by default" checkbox shows in view mode based on the encrypted `config.originalSend.text.hidden`, as in Angular.
- The unsaved-edits check ignores `password` and needs a touched field. Fields count as touched on blur or after `markAllAsTouched`.
- In view mode the masked password `************` is patched into the working SendView, as Angular's `initializeFormFromOriginal` does.
- An oversized file is rejected in the UI, but a file chosen earlier stays queued in the store, as in Angular.
- Deletion dates use `Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" })` in place of Angular's `DatePipe` `short` format. Output can differ slightly by locale.
- The success drawer works out its expiry text once, when it opens. Angular recalculates it on every change detection.
- The two max-access-count hints render in one hint slot.
- Public Send OTP: React sets `otpSubmitted` on every OTP-required response (Angular only in the else-branch); no visible difference found. The OTP subtitle shows the untrimmed email.
- `send-access.spec.ts` has one `eslint-disable-next-line no-restricted-imports` for `@bitwarden/legacy-crypto` (the component injects those services).

Manual QA still needed for the drawer: the `areSendsAllowed: false` disabled states, when validation errors appear (emails at 2,500 characters, emails required, max access count), the generator's "Use this password" label and that Escape is blocked while the generator is open, and the send-link card hiding in edit mode.

## Fixes made in the final QA sessions (2026-10-30 → 2026-11-01)

- `SendFormModule` providers registered as `reactProviders` so the React drawer resolves the Send form services.
- `sends-list.tsx` port of the Angular Sends table (columns, row menu, sorting).
- `web-header.tsx`: the web header (product switcher, account menu) on Unit 13 React pages.
- `generate-once.ts`: one generation per settings change, as Angular's generator cascade does.
- StrictMode `account$` fix: the double-mounted effect no longer drops the active-account emission.
- `th[bitCell]` padding matches Angular.
- View-mode deletion-date marker: no required asterisk in view mode, as Angular (the input isn't bound to the control).
- Public Send field and date-format fixes (labels, expiry text, field order).
- Export: validation timing, a native `select[bitInput]` for File format, and the generate/copy suffix buttons rendered as an array.
- Generator special-characters label.
- `AngularComponentHost` for the public item Send cipher viewer and for the premium badge.
- `TableDataSource.setData` added for the React Sends table.
- 2026-11-01, view-mode readonly: React `Input` let a `FormField` `readOnly={false}` override its own `readOnly`, so view-mode drawer inputs were editable. `Input` now ORs the two, and the drawer passes `readOnly` to each `FormField` (gap and padding styling), as Angular's input drives the field.
- 2026-11-01, drawer push layout: React drawers hosted in Angular's `bit-layout` never declared a push width, so the layout fell back to overlay and covered the Sends list. `DialogScope` gains `declarePushWidth` and `drawerPushMode`; React `Dialog` declares 24/32/42rem like `bit-dialog`, and `ReactDialogHostComponent` forwards it to `DrawerService` and re-renders on `isPushMode()`. The drawer width now matches current `bit-dialog` (`tw-w-full`, with a `max-w` cap only in push mode).
- 2026-11-01, hint styling: a plain-string `hint` on `FormField`/`FormControl` rendered unstyled with no `aria-describedby`. `asHint` wraps strings in `<Hint>`, matching Angular's projected `<bit-hint>`.
- 2026-11-01, org export: "Export from" now shows in the Admin Console route, disabled and set to the org (Angular `vaultSelector.disable()`), with `disableMargin` and the required marker.

## Quirks kept for parity (final list)

- `__$1__` appears in the password-strength screen-reader text when there is no score (Angular's i18n output).
- `<p><a bitLink><div>` nesting warning on the public Send page; the markup is the same as Angular's.
- The OTP email subtitle shows the untrimmed email.
- `otpSubmitted` is set on every OTP-required response (Angular sets it only in the else-branch); no visible difference.
- After a DisableSend policy arrives mid-session, an already-open drawer stays editable until it is reopened, as in Angular (verified on both builds).
- Escape does nothing while focus is on `body` with a drawer open, as in Angular.

## Out of scope

- Earlier units' React pages that use `<Header>` don't have the web header (product switcher and account menu).
- An existing ESLint error in `table-v2.tsx` (not a Unit 13 file).

## QA environment notes

- Vaultwarden builds file-download URLs from its DOMAIN (set to :8091). On :8092 both builds correctly block the cross-origin `http://localhost` URL with "sendDownloadBlocked". Swapping ports confirmed that Angular downloads on :8091 and React blocks on :8092.
- The Vaultwarden instance has no plans, so the QA org ("QA Export Org") was created with `OrganizationBillingService.startFree` from the page.
- The `/api/sync` policy injection logs "invalid type: unit value, expected a valid string" on both builds; it comes from the injected test data, not from either build.

## Rollback

All Angular components remain unchanged. Remove `generator`, `sends`, `send-access`, and `vault-export` from `devFlags.reactRoutes` to return immediately to the Angular routes.

## Next

Unit 13 is done. Next unit: `u14-importer`. Item-type Send add/edit still opens the Angular drawer until u29 ports the cipher viewer.
