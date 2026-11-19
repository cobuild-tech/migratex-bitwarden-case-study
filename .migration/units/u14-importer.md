# u14-importer

Status: done (packages 1–8 completed 2026-11-02)

## Implemented: packages 1–4

- Marked Unit 14 in progress and kept `u13-tools-generator-send` as its completed dependency.
- Added the `import` rollback id and React routing for personal source selection, personal controls, legacy personal import, upgraded organization selection, and legacy organization import.
- Preserved the `ImportUpgrade` feature flag, auth and organization permission guards, invalid vendor/org rejection, `source` and `returnTo` query parameters, and the original Angular routes when rollback is off.
- Added `@bitwarden/importer-react` with the two-step progress shell, searchable/grouped source cards, dark vendor artwork support, source preselection, and format-safe route/query validation.
- Added upgraded manual/file/paste controls, format grouping and shape detection, file-extension filtering, Bitwarden protected-file handling, KeePass SDK credentials/key file, Chromium profile execution when the host exposes it, policy gating, post-import sync, and account-mismatch/password error handling.
- Added the generic legacy personal and organization forms: vault/folder/collection destination selection, ownership policy behavior, all file/paste import formats, ZIP/HTML file reading through the existing helper, SDK imports, sync, result handling, organization navigation, and Access Intelligence return metadata.
- Kept all Angular components and browser/desktop consumers unchanged. Existing importer services, parsers, encryption, SDK registry, and API submission code are reused through the live Angular injector.
- Result, skipped-item, error, and password dialogs remain temporarily bridged to their Angular implementations. Porting those dialogs and the vendor-specific direct-import experiences is package 5/6 work, not silently claimed here.

## Implemented: packages 5–6

### Package 6: dialogs

- `libs/importer/src/react/dialogs.tsx`: React ports of the file-password and SSH-key password prompts, the import error dialog, the import success dialog, the skipped-items dialog and Keeper's partial-import dialog. Same i18n keys, table columns, `return-button`/`ok-button` test ids and close results.
- `import-pages.tsx` now opens the React dialogs. The skipped-items dialog now also receives the Access Intelligence return destination, as the Angular legacy page does.
- Vault import dialog host: `apps/web/src/react/importer/import-dialog.tsx` (`ImportVaultDialog`) wraps `LegacyImport` in `embedded` mode.
  - Its footer submit button targets `import_form_importForm` and reflects the form's loading/disabled state.
  - It closes after a successful import.
  - `ImportDialogComponent.open` opens it when `import` is in `devFlags.reactRoutes`, through `ReactImportDialogHostComponent`, an Angular wrapper that supplies the importer providers.
  - The CL `DialogConfig` can't pass providers, and `libs/components` is off limits.

### Package 5: vendor direct-import UI

- **Upgraded flow** (`libs/importer/src/react/direct/*`, `import-controls.tsx`):
  - Direct mode: intro, then Keeper and LastPass inline sign-in with every stage (method pickers, codes, waiting cards, SSO token, master password).
  - Start-over and leave confirmation, footer button ids, busy/disabled rules.
  - Reuses the existing inline auth UIs, validators and runners' logic. Angular signals reach React through `useSignalValue`.
- **Legacy flow** (`libs/importer/src/react/legacy-vendors/*`, `legacy-import.tsx`):
  - Source groups with the Method dropdown.
  - Vendor callouts: LastPass direct/CSV toggle, Zoho, GNOME, Chromium browser/CSV toggle.
  - LastPass direct with React password/MFA dialogs.
  - Keeper direct with a React auth dialog covering all stages, plus the partial-import dialog.
  - 1Password direct with React credential/2FA dialogs.
  - Chromium profile import, KDBX block, Keeper csv/json importers, SDK error-message mapping.
  - `ImportMetadataServiceAbstraction` was added to the legacy routes' `reactProviders`.
- The direct flows only activate on Desktop/Browser clients (same gate as Angular), so on web they're dormant until those apps host React.

### Package 5 changes beyond strict vendor scope (to confirm in package 8 review)

- `LegacyImport` now shows the "importWarning" confirmation before an organization import, shows the `restrictCardTypeImport` callout, and computes `canAccessImportExport` like Angular. The package 1–4 port lacked these.

### Quirks preserved (packages 5–6)

- **LastPass:**
  - The MFA Cancel button sends the string "cancel" as the passcode.
  - A dismissed password prompt passes `undefined`.
  - A wrong password or code ends the import.
  - Non-credential errors show a toast and start over.
- **Keeper:**
  - In the legacy flow, the import after the partial-import dialog isn't awaited, so loading ends early.
  - Unsupported-2FA shows a toast without starting over.
  - The error stage passes the raw message through i18n.
- **Policy check:** in the upgraded direct flow it runs after `begin()`, so the card goes busy for a moment.
- **Help-center sentence:** `importHelpCenterInstructions` interpolates the often-undefined `sourceName`.

### Known differences / unverified

- **Not run live:**
  - None of the direct flows has run in a live client, because they're unreachable on web.
  - The `useSignalValue` re-render timing is unverified.
  - The `KEEPER_SSO_TAB_MONITOR` token resolution (falls back to opening the URL plus a manual token paste) is unverified.
- **Sync timing:** the legacy React flow awaits the post-import sync before the result dialog. Angular opens the dialog without waiting.
- **Not ported:** the legacy `vfo1Enabled` destination labels/icons, and the upgraded-flow `importType` effect (the host remounts per route instead).

## Implemented: package 7 (RTL coverage and stories)

### Scenario map

- **`import-controls.component.spec.ts`** (195 Angular tests): ported title-for-title to `import-controls.spec.tsx` and `import-controls-manual.spec.tsx`. Four were not ported, because each one calls `onContinue()` directly and skips `submit()`. React has no way in except `submit()`:
  - _doesn't submit an empty password when Continue is called directly while the peek is pending_. Covered at the UI level by "blocks submit() and disables Continue while the password-protection peek hasn't resolved yet".
  - _'pasteContentRequired' toast_ and _'select a file' toast_. Covered by the inline required-error tests for paste and file mode.
  - _'selectFileUnsupportedType' toast_. Covered by the new "blocks submit() inline for an unsupported file on an ordinary vendor" test (Dashlane `.pdf`).
- **Keeper and LastPass login specs** (71 and 23 tests): `direct/keeper-login.spec.tsx` and `direct/lastpass-login.spec.tsx`.
- **Keeper method picker, code field, waiting state and UI parity**: `direct/keeper-login-parts.spec.tsx`.
- **Source select and shell progress**: `import-source-select.spec.tsx` and `apps/web/src/react/importer/import-shell.spec.tsx`.
- **Success and skipped-items dialogs**: `dialogs.spec.tsx`.
- **Stories specs**: `stories/*.stories.spec.tsx`.
- **Not ported:** service, session, validator and parser specs. That code is reused unchanged and is still covered by its own Angular-side specs.
- **Stories:** every Angular story export in the five importer story files has a React story with the same name.

### Fixes found while doing package 7

- **Keeper rejection message (legacy Keeper dialog):** a rejected master password or code now shows `invalidMasterPassword` / `invalidVerificationCode` instead of `inputRequired`. Angular's `setErrors` replaces every error. The React port stacked the rejection error under `required`, and `required` showed first because Continue clears the field. Two specs were failing on this.
- **Lint errors from packages 1–6 (52 total):**
  - Three were in production code, `import-controls.tsx`. The capabilities `.subscribe` now uses `useObservable`. The chromium profile list is now derived per fetch (`seq`), with no synchronous `setState` in the effect. The bitwarden-json password check settles a file it won't check during render.
  - The rest were in tests: `as any` casts became `as never` or concrete types, and unused imports and helpers were removed.
  - Behavior is unchanged: every timing and stale-data test passes.

## Implemented: package 8 (parity remediation, browser QA, closeout)

### Source parity review (2026-11-01)

Three `angular-parity-reviewer` passes: upgraded flow, legacy flow, dialogs + vault dialog host. **No high-severity gaps.**

| Severity | Difference                                                                                                                                                                        | Resolution                                                                                                                                                                                            |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| medium   | Success dialog's return button closed with `true`; Angular `navigateBack()` closes with `undefined`                                                                               | Fixed: `ReturnOrCloseButton` takes `returnResult` (`undefined` for success, `true` for skipped items). Spec added                                                                                     |
| medium   | Legacy: an organizations/collections emission (a sync) didn't clear the chosen target as Angular's `combineLatest` does                                                           | Fixed: every `availableOrganizations` emission clears the target. Spec added                                                                                                                          |
| medium   | Legacy: the policy organization was only forced when it changed; Angular re-forces it and re-selects My Items on every emission                                                   | Fixed in the same block. Spec added                                                                                                                                                                   |
| medium   | Legacy: an unmanageable My Items fell out of `availableTargets`, so the importWarning appeared and the import had no target                                                       | Fixed: `target` falls back to the `myItems` view, as Angular stores the object. Spec added                                                                                                            |
| medium   | Legacy: exceptions outside the import's own try opened the error dialog; Angular's `bitSubmit` logs them and shows them through ValidationService                                 | Fixed. Spec added                                                                                                                                                                                     |
| medium   | Legacy: an Admin Console import of an organization missing from `organizations$` kept the org id; Angular's setter falls back to undefined                                        | Fixed: `effectiveOrganizationId` is undefined once organizations have loaded without it                                                                                                               |
| medium   | Upgraded shell: scroll-to-top relied on a 1-second remount window, and same-step URL changes neither announced nor scrolled                                                       | Fixed: a mount scrolls when it comes from the very next router navigation (`history.state.navigationId`), and a params/query change inside a mounted shell announces and scrolls. Specs updated/added |
| medium   | Upgraded shell: duplicate announcement on mount                                                                                                                                   | Accepted: each mount announces once, as Angular's constructor does; no duplicates were heard in QA's live-region capture                                                                              |
| low      | Legacy: `DefaultUserCollection` icon, cancelled file-password prompt returning `""`, LastPass/Chromium radio groups not disabled by the policy block                              | Fixed                                                                                                                                                                                                 |
| low      | Upgraded: Continue stayed busy until navigation finished; `startOver` ref refreshed in a passive effect                                                                           | Fixed: `void navigate("/vault")`; `useLayoutEffect`                                                                                                                                                   |
| low      | Legacy: `commonImportFormats` separator classes                                                                                                                                   | No change: `<bit-option>` renders only a template, so the class never reaches the DOM in Angular either                                                                                               |
| low      | Legacy vault field removed instead of `[hidden]`; vault dialog submit/cancel disabled while loading; password-prompt `<form>` wrapper; `defaultCollectionId` filtered in the host | Accepted: no visible or behavioral difference in QA                                                                                                                                                   |
| low      | Progress bar 50→100% animation between steps                                                                                                                                      | Accepted: React mounts a new bar per step route                                                                                                                                                       |

### Browser / visual QA (2026-11-02)

Setup: two Vaultwarden 1.37.4 containers serving `build:bit:dev` output from `.debug/u14-qa` (gitignored): React build (`reactRoutes` with `import`) on `https://localhost:8443`, Angular baseline (same flags minus `import`) on `:8444`. Colima didn't auto-forward the new ports, so they were forwarded over its SSH mux. Playwright intercepts `/api/config` to set `pm-35053-import-upgrade` off/on (and `vfo1-foundation` for the vault dialog). For every step the script compares headings, element ids, labels, buttons, dialog text, progress, live-region text and page errors between the builds, and screenshots both. Confirmed the React build actually serves React (`bit-react-route-host`) and the baseline serves `tools-import` / `importer-*`.

Scenarios: landing (all four combinations); upgraded search → select → Continue → step 2 → required errors → paste → import → success dialog → Back with `?source=`; legacy Bitwarden csv import → success dialog; legacy malformed json → error dialog; legacy empty submit → required errors; vault-page import dialog (VFO1 on) → import → success dialog.

QA found and fixed:

- **Legacy section headings**: Angular's `bitTypography="h5"` isn't active in `ImportComponent` (no TypographyModule), so the global 24px h2 applies. React rendered 16px. Fixed: plain `<h2 className="tw-font-medium">`.
- **Shared React `Dialog` (u09)**: header and footer dropped Angular's base padding (`tw-py-3 tw-ps-6 tw-pe-4` / `tw-py-5 tw-ps-6 tw-pe-4`, which win over `tw-p-4` by stylesheet order), and the title was `tw-font-semibold` instead of h3's `tw-font-medium`. Fixed in `libs/react-components/src/dialog/dialog.tsx`; affects every React dialog.
- **Shared React `Select` (u07)**: the shown value was the search input's `aria-label`, overriding the form-field label (screen readers heard "-- Select --" instead of "File format"). Angular puts that `aria-label` on the `<ng-select>` host. Fixed: moved to the host; the input is named by its label again. Select, import-controls and legacy specs updated.
- **Shared React `Dialog` initial focus (u09)**: React focused the first focusable element (the vault dialog's Vault select, or the Close button once the host `FocusTrap` captured). Angular's `AutofocusFallbackDirective` runs after the CDK trap and focuses the header unless something inside autofocused. Fixed: the Dialog keeps an element that took focus on mount, else `cdkFocusInitial`, else the header, applied a frame after the trap. Two specs added.
- **VFO1 destination labels** (previously "not ported"): "My folders" / "Shared folder", no hint, `bwi-shared-folder` icon when `vfo1-foundation` is on. Ported, spec added.

Remaining accepted differences: the page title sits 2px higher on React pages (shared `WebHeader` from u13, not importer code); React's `useId` and search-field id counters differ; text-node whitespace differs inside dialogs.

### Needs manual QA (not reachable on web)

- Direct vendor flows (Keeper, LastPass, 1Password, Chromium profiles) activate only on Desktop/Browser clients, which don't host React yet. Covered by RTL specs only.
- Real screen-reader listening for the step announcements (QA checked the live-region text only).
- The organization import routes: Vaultwarden's self-hosted build can't create organizations without a license, so they're covered by specs and the route guards' unit tests only.

## Validation so far

| Check                                          | Result                                                                                                                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Existing web import/routing specs              | Pass: 4 suites, 9 tests                                                                                                                                               |
| React web + import route regression            | Pass: 14 suites, 115 tests                                                                                                                                            |
| Full importer library regression               | Pass: 86 suites, 1,302 passed, 1 skipped                                                                                                                              |
| New React source-picker specs                  | Pass: 4 tests (route/query validation, selection, preselection, search/empty state)                                                                                   |
| Targeted ESLint                                | Pass                                                                                                                                                                  |
| Targeted TypeScript diagnostics                | No Unit 14 errors; repository-wide command still reports unrelated pre-existing spec errors                                                                           |
| Commercial web build                           | Pass; webpack compiled with the 6 existing unused-compilation warnings                                                                                                |
| Packages 5–6: web TypeScript                   | 0 errors outside spec files (173 pre-existing spec-file errors)                                                                                                       |
| Packages 5–6: ESLint                           | Pass on all touched importer/web files                                                                                                                                |
| Packages 5–6: Jest regression                  | Pass: 100 suites, 1,417 passed, 1 skipped (importer lib, web React, import routes)                                                                                    |
| Package 7: Jest                                | Pass: importer lib 1,863 tests; web React + import routes 139 tests                                                                                                   |
| Package 7: ESLint                              | Pass: `libs/importer/src/react` and `apps/web/src/react/importer`, 0 errors (was 52)                                                                                  |
| Package 7: TypeScript (importer spec tsconfig) | 0 errors in `libs/importer/src/react`                                                                                                                                 |
| Package 8: Jest (2026-11-02)                   | Pass: 144 suites, 2,391 passed, 1 skipped (`libs/importer`, `libs/react-components`, `libs/react-core`, react-bridge, `apps/web/src/react`, `apps/web/src/app/tools`) |
| Package 8: web TypeScript                      | 0 errors outside spec files (the same 173 pre-existing spec-file errors)                                                                                              |
| Package 8: ESLint                              | Clean on every file touched. One pre-existing error in `libs/react-components/src/table/v2/table-v2.tsx:328` (u11, untouched)                                         |
| Package 8: `build:bit:dev`                     | Pass, 6 existing warnings                                                                                                                                             |
| Package 8: browser/visual QA                   | Pass: React vs Angular baseline, `ImportUpgrade` off and on, 6 scenarios; remaining diffs are vault item counts, `ng-select` hidden option text, and generated ids    |
| Package 8: rollback                            | Tried: the baseline build differs only by removing `import` from `reactRoutes`, and every import screen rendered the Angular components                               |

## Rollback

Remove `import` from `devFlags.reactRoutes`. The original nested upgraded route, legacy personal route, and both organization Angular routes return immediately. `FeatureFlag.ImportUpgrade` continues to choose upgraded versus legacy behavior on both sides.

## Remaining before Unit 14 can close

Nothing. Unit 14 is done; see "Needs manual QA" above for the Desktop/Browser-only flows.
