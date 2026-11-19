# u29-vault-item-ui

Status: **done** (2026-11-11). Packages a–j done; reports and org vault browser QA green against a real Angular baseline (see "Completion — 2026-11-11").
Depends on u13-tools-generator-send (done) and u11-cl-table (done). Blocks u24 packages f–h and
u30-individual-vault.

## Scope

u29 has no route of its own. It ports the vault item UI that the vault pages open: cipher view,
cipher form (every type), the vault-item dialog, assign-collections, bulk delete/move, folder
dialogs, and the "New" menu. As proposed below, it also ports the web `app-vault-items` table that
the org vault renders.

| Consumer (opens these pieces)                                     | Status today                                 | Switches to React in |
| ----------------------------------------------------------------- | -------------------------------------------- | -------------------- |
| React reports (u15: `use-cipher-report.ts`, `passkey-report.tsx`) | Open the **React** `VaultItemDialog` (u29 i) | done (u29 package i) |
| Org vault (u24)                                                   | Angular page                                 | u24 f/g              |
| Personal vault, `vault-next`, shared folders (u30)                | Angular page                                 | u30                  |

Feature flags inside the scope: `PM32009NewItemTypes` (new-item dialog/grid instead of the "New"
dropdown, `new-cipher-menu`), `VFO1Foundation` (terminology/icons), `WindowsDesktopAutotypeGA`
(autofill options; desktop only, so the web keeps the flag-off branch, but keep the check),
plus the premium/org policy checks the form already reads through services.

**Rollback:** u29 adds no route id. A React piece is used only from a page that is already React
(its `reactRoutes` id). With the id off, the Angular page opens the Angular dialogs, which stay
untouched.

### Placement — browser and desktop still use these

`libs/vault` is shared with browser and desktop, which stay Angular after u32. So:

- **React code goes in `libs/vault/src/react/`** (the `libs/importer/src/react` pattern from
  u14), exported through a separate `@bitwarden/vault-react` path alias (the u14
  `@bitwarden/importer-react` pattern), so Angular clients never load React. Add the alias and the
  ESLint boundary in package a.
- **No edits to the Angular components** in `libs/vault` beyond what is needed to export pure
  logic. Pure rules that sit in components are copied out to framework-free `*-data.ts` files,
  as in u24.
- Services (`CipherFormConfigService`, `DefaultCipherFormService`, `CipherFormCacheService`,
  `PasswordRepromptService`, `CopyCipherFieldService`, `CipherAuthorizationService`,
  `AdminConsoleCipherFormConfigService`, …) **stay Angular** and are used through `useService`.
  `PasswordRepromptService` and `DecryptionFailureDialog` open Angular dialogs. Packages a and e
  add React openers and keep the service API.

## Inventory (lines; ts / html; spec)

`libs/vault/src/` unless stated.

| Area                                                                                                                                                                             | Lines (ts / html)                                      | Spec                            | Package |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------- | ------- |
| copy-cipher-field directive, totp-countdown, password-reprompt, org-icon + dark-image, truncated-filename, download-attachment, organization-name-badge, password-history(-view) | 203+84+84+117+206+148+51+113 / 44+29+10+10+49          | 306+95+232+84+82                | a       |
| `cipher-view/*` (14 sections + shell)                                                                                                                                            | 1,756 / 1,750                                          | 1,580                           | b       |
| `cipher-form` shell, item-details, additional-options, custom-fields, date-field-group, generator, new-item-nudge, form services                                                 | 439+531+119+557+338+60+104+360 / 64+80+39+174+25+15+20 | 245+989+136+725+421+109+114+223 | c       |
| type sections: card, identity, passport, drivers-license, bank-account, ssh-key                                                                                                  | 203+202+137+113+163+131 / 70+156+93+76+83+40           | 187+0+121+114+100+234           | d       |
| login-details (+ passkey), autofill-options (3 comps), attachments (2 comps, form + view dialog)                                                                                 | 354+682+481+262 / 173+162+103+56                       | 640+833+647+82                  | e       |
| `vault-item-dialog` (view/form, drawer, URL mode, admin console) + decryption-failure dialog + web generator dialog                                                              | 831+69+114 / 134+72+26                                 | 628+147+135                     | f       |
| assign-collections (+ web wrapper/adapter), bulk delete (web), bulk move, add-edit-folder, delete-folder, delete-shared-folder                                                   | 733+66+158+111+239+70+65 / 88+34+38+24+40+35+29        | 489+0+0+0+203+0+0               | g       |
| new-cipher-menu, add-item-dialog, add-item-grid                                                                                                                                  | 151+45+99 / 65+14+28                                   | 73+151+229                      | h       |
| web `app-vault-items` (`apps/web/src/app/vault/components/vault-items`: items, cipher row, collection row)                                                                       | 564+417+198 / 145+245+140                              | 232+340+140                     | j       |

Specs to port: about 13,800 lines. Pieces without a spec get new RTL tests: identity section,
assign-collections web wrapper, bulk delete/move, delete-folder dialogs, password reprompt,
the badge and history leaves.

### Out of scope (u30)

`vault-items-table` (libs, 1,492 / 354, spec 2,880; used by `vault-next`), nav/pinned nav,
shared-folders and card grid, my-folders, carousel, empty-vault, onboarding, batch bar,
vault-items-transfer, tour callouts, routed vault filter services, `vault-item-actions.service`
(personal vault, stays Angular), the personal vault header/filter/banners.

The **coachmark** stays Angular. Package h hosts it with `AngularComponentHost` (as the u24 header
hosts the whole menu today).

## Packages (leaves first)

- **a. Leaves and openers (M).** `useCopyCipherField()` (the directive's rules: field
  availability, reprompt, toast, event collection), `TotpCountdown`, `TruncatedFilename`,
  `DownloadAttachment`, `OrgIcon`/favicon (dark-image swap), `OrganizationNameBadge`,
  `PasswordHistoryView`, and a React `PasswordRepromptDialog` with a
  `usePasswordReprompt()` opener that has the same `showPasswordPrompt` / `passwordRepromptCheck`
  contract. Port all their specs.
- **b. Cipher view (L).** `CipherView` shell, then each section: item details, login credentials
  (TOTP, passkey, copy), card, identity, passport, driver's license, bank account, SSH key, custom
  fields (hidden/linked/boolean), autofill options, attachments list, additional options, item
  history, read-only card. Port the cipher-view spec (429) and the section specs. Risk: hidden-field
  reveal + reprompt, and event collection on copy/reveal. Compare `EventCollectionService` calls
  exactly.
- **c. Cipher form core (L).** `CipherForm` as one controlled form store (no nested
  `ControlContainer` tree). Each section registers its slice and validation, like Angular's
  `CipherFormContainer`, behind a React context. Item details (name, folder, org, collections,
  ownership rules: 989-line spec), additional options (notes, reprompt), custom fields (add/edit/
  reorder dialog), date-field group, generator button (reuse u13 `GeneratorSettings` /
  generation service), new-item nudge. Save goes through the existing `CipherFormService` and form
  cache. Write the store spec first. Risk: org/collection ownership rules and `CipherFormConfig`
  modes (add/edit/clone/partial-edit).
- **d. Type sections (M).** Card, identity (new spec), passport, driver's license, bank account, SSH
  key (import prompt through `SshImportPromptService`). Port the specs.
- **e. Login, autofill, attachments (L).** Login details (username/password, TOTP, passkey
  remove, generator), autofill options (URI list with match detection, drag reorder, autofill on
  page load), attachments dialog (upload, delete, premium/size limits, key-rotation fix-up). Port
  640 + 833 + 647 + 82.
- **f. Vault-item dialog (L).** `VaultItemDialog` view ↔ form switching, title by type/mode,
  footer actions (edit, clone, delete/restore, archive, assign, attachments), `?action=` /
  `?itemId=` URL sync on mode change and close, drawer variant, admin-console path
  (`isAdminConsoleAction`, `AdminConsoleCipherFormConfigService`), partial-data and
  decryption-failure handling (React `DecryptionFailureDialog`), web generator dialog. Same
  `VaultItemDialogResult` values. Port the 628-line spec as the parity contract. The opener is
  `useVaultItemDialog()` with `open` / `openDrawer` and the same params.
- **g. Collection and folder dialogs (M).** Assign collections (single and bulk, ownership move,
  shared-to-shared rules: 489-line spec) with the web wrapper's params/result, bulk delete
  (permanent vs trash, org admin path), bulk move (folder), add/edit folder (203), delete folder,
  delete shared folder. Openers keep the Angular adapters' `open(...)` shapes so callers swap 1:1.
- **h. New menu and add-item flow (S).** `NewCipherMenu` (restricted types, label rules,
  collection-only shortcut, suspended tooltip, `PM32009NewItemTypes` branch), `AddItemDialog` +
  `AddItemGrid`. Coachmark stays hosted Angular. Then swap the u24 header's `AngularComponentHost`
  for the React menu (small u24 follow-up; keep the u24 header spec green).
- **i. Wiring and the reports switch (M).** A barrel plus `useVaultDialogs()` that bundles the
  openers (item view/form/drawer, assign, bulk delete/move, folder, attachments, reprompt). Switch
  the u15 React reports from the Angular `VaultItemDialogComponent` to the React dialog. This is the
  first real consumer, so record the decision update on the 2026-11-02 u15 entry. Browser QA runs
  through the reports pages.
- **j. Org items table (L, confirmed 2026-11-07).** React `VaultItems` for the web `app-vault-items`
  (the table the org vault uses): collection rows, cipher rows (icons, org badge, collection
  badges, row menu by permission), selection, bulk menu, sorting, virtual scroll (u15
  `VirtualTable` page-scroll pattern), restricted types and trash state. Port 232 + 340 + 140. This
  closes the u24 open question ("owner of the React `VaultItems` table"). u30 uses the libs
  `vault-items-table` and ports that one itself.

Order: a → b → (c → d, e) → f → g → h → i, with j in parallel after a. c and b share leaves but no
code. d and e both need c. g and h need only a. u24 f/g can start after f + g + j.

## Package a — done (2026-11-07)

Added `@bitwarden/vault-react` (`libs/vault/src/react`, path alias in `tsconfig.base.json`) and an
`import/no-restricted-paths` zone in `eslint.config.mjs`: the Angular `libs/vault` code and
`apps/browser`/`apps/desktop` cannot import it (verified with a probe import). No Angular file in
`libs/vault` was edited.

- `copy-cipher-field-data.ts`: `cipherFieldValue()`, the directive's action → field mapping.
- `use-copy-cipher-field.ts`: `useCopyCipherField({ action, cipher, disabled })` returns
  `{ disabled, copy }`. Same availability rules (`hasCopyableValue`, `totpAllowed`), same
  external-disabled combination, same click guard, `CipherListView` decrypted through
  `CipherService` first. Reprompt/toast/events stay in `CopyCipherFieldService`. The directive's
  writes into `BitIconButtonComponent`/`MenuItemComponent` become the returned `disabled`, which
  callers pass to `IconButton` / menu items (menu items add `tw-hidden` when disabled).
- `totp-countdown.tsx`: `TotpCountdown` + pure `toTotpInfo` / `formatTotpCode`; `onSendCopyCode`
  fires once per code tick.
- `leaves.tsx`: `OrgIcon` (`orgIconClasses`), `DarkImage` / `useDarkTheme` (theme state +
  `SYSTEM_THEME_OBSERVABLE` through the locator), `TruncatedFilename` (`fitFilename`, same canvas
  measuring and `truncateFilename` util), `OrganizationNameBadge` (`ellipsis: 13`, navigates
  `[]` relative with `organizationId` merged, `Unassigned` fallback), `PasswordHistoryView`
  (`formatDate(..., "medium", translationLocale)`, copy with toast).
- `download-attachment.tsx`: `downloadAttachment(services, params)` + `DownloadAttachment`. Same
  SDK URL call/options (admin, emergency access), NotFound fallback to `attachment.url`, legacy
  decryption for emergency access, error toasts. Decryption stays in `CipherService`.
- `dialogs.tsx`: `PasswordRepromptDialog` (proof of decryption through the existing
  `MasterPasswordUnlockService`, error toast, closes `true`), `createPasswordReprompt` /
  `usePasswordReprompt()` with the `PasswordRepromptService` API (`enabled`, `protectedFields`,
  `showPasswordPrompt`, `passwordRepromptCheck`), `PasswordHistoryDialog` +
  `openPasswordHistoryDialog`.

Not switched yet: the u15 reports still use the Angular `PasswordRepromptService` (switch in i).

### Specs ported (RTL, `libs/vault/src/react/*.spec.tsx`, 69 tests)

copy-cipher-field directive (every case; the icon-button/menu-item cases are the returned
`disabled`), totp-countdown, download-attachment (all), password-history-view, password-reprompt
service (`enabled`) plus new tests for the prompt flow and the dialog, org icon, dark image,
organization badge, truncated filename, password-history dialog. No "should create" specs dropped.

Test note: `libs/vault/test.setup.ts` replaces `getComputedStyle`, which breaks accessible-name
queries; `spec-kit.tsx` finds buttons by `aria-label`/text instead.

### Validation

| Check                                                            | Result                       |
| ---------------------------------------------------------------- | ---------------------------- |
| `libs/vault` Jest (all)                                          | 106 suites, 1,955 tests pass |
| ESLint `--max-warnings=0` on `libs/vault/src/react`              | Pass                         |
| Prettier                                                         | Pass                         |
| `tsc` web / bit-web / browser / desktop                          | 0 errors each                |
| Boundary probe (Angular file importing `@bitwarden/vault-react`) | Rejected by ESLint           |

## Package b — done (2026-11-07)

`CipherView` and every section, in `libs/vault/src/react`, exported from `@bitwarden/vault-react`.
No Angular file in `libs/vault` was edited.

- `cipher-view-data.ts` (framework-free): section visibility (`hasCard`, `hasLogin`, `hasAutofill`,
  `hasSshKey`, `hasBankAccount`, `hasDriversLicense`, `hasPassport`, `cardIsExpired`), the
  component's streams as builders (`resolvedCollections$`, `organization$`, `folder$`,
  `hadPendingChangePasswordTask$`, `passwordIsAtRisk$`), `showChangePasswordLink`, identity
  address/rows, linked-field options, card section title and document-date parsing.
- `cipher-view.tsx`: `CipherView` (same inputs: `emergencyAccessId`, `collections`,
  `isAdminConsole`, `hasAnonymousPremium`, `hideChangePasswordLink`, `hideItemHistory`; `children`
  is the `[slot=button]` content) and `useCipherViewState()`. The change-password URL loads only
  while the link shows; `launchChangePassword` re-fetches and calls `launchUri`, as in Angular.
- `cipher-view-sections.tsx`: `ItemDetails` (VFO1 terms/icons, small-screen collapse at
  `< 681px`), `LoginCredentialsView` (masked/revealed password, character count, passkey date,
  TOTP with premium gate, at-risk hint), `AutofillOptionsView` (launch updates last-launched date
  when a user exists), `CardDetailsView`, `IdentitySectionsView`, `SshKeyViewSection`,
  `BankAccountViewSection`, `DriversLicenseViewSection`, `PassportViewSection`,
  `AdditionalOptionsView`, `CustomFieldsView`, `AttachmentsView`, `ItemHistoryView`. Helpers:
  `CopyButton` (`appCopyClick`), `CopyFieldButton` (`appCopyField` through package a's
  `useCopyCipherField`), `TextDrag` (`appTextDrag`), `ReadOnlyCipherCard`.
- `vault-icon.tsx`: `VaultIcon` (port of `@bitwarden/angular` `app-vault-icon`) and
  `PremiumBadge` + `useNotPremium()` (port of `app-premium-badge` / `*appNotPremium`). Ported
  instead of hosted: `AngularComponentHost` lives in `apps/web`, which `libs/vault` cannot import.

Event collection matches Angular call for call: reveal of password, card number/code, hidden
field, bank account number/PIN/SWIFT/IBAN, license number, passport number, national id; copy of
password, card code, hidden field. Reveal state resets on a new `cipher` object, as `ngOnChanges`
does (custom-field character counts do not reset, as in Angular).

Deviations / notes:

- `CIPHER_VIEW_BANNER` is an Angular component token with no web provider. React takes
  `renderBanner(cipher)` instead; nothing renders without it (same as web today).
- `AttachmentsV2ViewComponent` subscribes to premium and org keys but never reads them; not ported.
- Dates use `formatDate(..., i18n.translationLocale)` (package a convention) for `DatePipe`.
- `ItemHistory` and the password-history link go through the existing `ViewPasswordHistoryService`
  (opens the Angular dialog on web until package i wires the React one).
- `FormField` clones affixes one by one, so multi-button suffixes are flattened into keyed arrays
  and the wrapper buttons declare `rendersIconButton` to get the small size, like `bitSuffix`.
- In the item details list, the header gets `tw-mb-2` only when resolved detail items exist,
  matching Angular's signal-aware template binding (corrected by the 2026-11-11 review fixes).

### Specs ported (RTL, 77 new tests)

`cipher-view.spec.tsx` (banner slot, every `passwordIsAtRisk` case, `showChangePasswordLink`, plus
pending-task, collections and full render/launch tests), `cipher-view-sections.spec.tsx` (item
details incl. VFO1 cases and small-screen collapse, login credentials, card, identity, passport,
driver's license incl. `formatDate`, bank account, custom fields, item history),
`vault-icon.spec.tsx`. `attachments-v2.component.spec.ts` is the attachments **dialog** spec and
moves to package e. No "should create" specs dropped.

### Validation

| Check                                               | Result                                                |
| --------------------------------------------------- | ----------------------------------------------------- |
| `libs/vault` Jest (all)                             | 109 suites, 2,021 tests pass; no React console errors |
| ESLint `--max-warnings=0` on `libs/vault/src/react` | Pass                                                  |
| Prettier                                            | Pass                                                  |
| `tsc` web / bit-web / browser / desktop             | 0 errors each                                         |
| Angular `libs/vault` files changed                  | None                                                  |

Not run: `angular-parity-reviewer` (no such agent is configured in this checkout) — run it before
package i switches the reports. Browser QA stays scheduled after i.

## Package c — done (2026-11-07)

Cipher form core in `libs/vault/src/react`, exported from `@bitwarden/vault-react`. No Angular
file in `libs/vault` was edited; `CipherFormService`, `CipherArchiveService`, `PolicyService`,
`NudgesService` etc. are used through `useService`.

- `cipher-form-data.ts` (framework-free): `initialUpdatedCipher` (add/edit/clone, clone clears id,
  key, attachments, fido2 credentials), `applyCachedCipher`, `cannotSaveWithoutOrgs`,
  `savedToastKey`; item-details ownership rules (`allowOwnershipChange`, `showOwnership`,
  `defaultOwner`, `showPersonalOwnershipOption`), `collectionOptions`, `defaultCollectionId`,
  `initialCollectionSelection`, `collectionsLocked`, `readOnlyCollections`, `patchItemDetails`;
  `patchAdditionalOptions`; custom-field conversion/linked options/type options/hints;
  date parse/combine/part errors/`validateDate` (`{ invalidDate, fieldCount }`); nudge copy.
- `cipher-form-store.tsx`: the React `CipherFormContainer` — one store behind a context.
  `patchCipher` (writes the cache), `getInitialCipherView`, `initializedWithCachedCipher`,
  `website`, `formDisabled` + `disableFormFields`/`enableFormFields` (enable only after a
  form-level disable), `setInvalidCount` per section (replaces `registerChildForm` +
  `countInvalidFields`), `touchAllVersion` (`markAllAsTouched`). Hook: `useInvalidCount`.
- `cipher-form.tsx`: `CipherForm` (`formId`, `config`, `beforeSubmit`, `onCipherSaved`,
  `onFormReady`, `onSubmitStateChange` for an outside submit button, `cache`,
  `renderTypeSection`, `attachmentButton`). Re-initializes on a new `config`. Submit: no-org
  guard, invalid-field toast, `beforeSubmit`, archive-permission unarchive (`itemRestored`),
  `saveCipher`, clear cache, success toast — same order as Angular.
- `cipher-form-sections.tsx`: `ItemDetailsSection`, `AdditionalOptionsSection`,
  `CustomFieldsSection` (keyboard reorder with announcements, native drag, hidden-field reveal
  event), `AddEditCustomFieldDialog`, `DateFieldGroup`, `CipherFormGenerator` +
  `CipherFormGeneratorProvider`, `NewItemNudge`.

Deviations / notes:

- **Generator is a host slot.** The React generator (u13) is in `apps/web`, which `libs/vault`
  cannot import. `CipherFormGenerator` renders whatever `CipherFormGeneratorProvider` supplies
  (type, uri, disableMargin, onGenerated, onAlgorithm); nothing without a provider. Package e/f
  wires the web generator.
- **Cache:** `CipherFormCacheService` is component-scoped Angular. React takes an optional
  `CipherFormCache`; the default is no-op, matching web's `NoopViewCacheService`.
- **Type sections** come in through `renderTypeSection` until packages d/e add them to the shell.
- Organizations are sorted on a copy (Angular sorts `config.organizations` in place).
- The data-ownership policy lookup keeps Angular's `find((p) => p.organizationId)` (any org's
  policy counts, not only the selected org's).
- Custom-field drag uses native HTML5 drag instead of CDK drag-drop; keyboard reorder is the
  tested path.

### Specs ported (RTL + pure, 102 new tests)

`cipher-form-data.spec.ts` (58: clone rules, cache selection, submit rules, ownership,
collection options/defaults/locks/read-only, custom-field conversion and dialog options, every
date-field case incl. leap years and `fieldCount`, nudge copy) and `cipher-form.spec.tsx` (44:
save/invalid/no-org/archive/beforeSubmit/cache flows, item details incl. clone, default
collection policy, read-only hint, disabled personal-cipher form, partial edit, archive badge,
VFO1; additional options; custom fields populate/permissions/partial edit/hidden reveal
event/reorder/add-rename-remove; add/edit field dialog; date group; generator slot; nudge).
`default-cipher-form.service` and `default-cipher-form-cache.service` specs stay (services
unchanged). No "should create" specs dropped beyond trivial creation checks.

### Validation

| Check                                               | Result                                                       |
| --------------------------------------------------- | ------------------------------------------------------------ |
| `libs/vault` Jest (all)                             | 2,123 tests pass; no React console warnings in the new specs |
| ESLint `--max-warnings=0` on `libs/vault/src/react` | Pass                                                         |
| Prettier                                            | Pass                                                         |
| `tsc` web / bit-web / browser / desktop             | 0 errors each                                                |
| Angular `libs/vault` files changed                  | None                                                         |

Not run: `angular-parity-reviewer` (not configured; run on c+d+e together as planned).

## Package d — done (2026-11-07)

Type sections in `libs/vault/src/react`, exported from `@bitwarden/vault-react`. No Angular file in
`libs/vault` was edited; `EventCollectionService`, `SdkService`, `SshImportPromptService` and
`PlatformUtilsService` are used through `useService`.

- `cipher-form-type-data.ts` (framework-free): card brand/month options, `initialCardValue`
  (prefill `??` initial values, new card `||` plus brand from the initial number),
  `withCardNumber` (detected brand replaces the selected one), `patchCard`
  (`normalizeExpiryYearFormat`), `cardSectionHeading`, `shouldLogCardReveal`; identity title
  options, `initialIdentityValue`, `patchIdentity`; passport / driver's license initial values
  (prefill, then `originalCipherView`) and patches; bank account type options,
  `initialBankAccountValue` (`|| ""`), `numericOnly` (PIN), `patchBankAccount` (`?? undefined`);
  `sshKeyValue`, `showSshImport`, `patchSshKey`.
- `cipher-form-type-sections.tsx`: `CardDetailsSection`, `IdentitySection`, `PassportSection`,
  `DriversLicenseSection`, `BankAccountSection`, `SshKeySection` (Ed25519 via `generate_ssh_key`
  after `sdk.client$`; import button off on Web or for a read-only original), and
  `renderBuiltInTypeSection` (the Angular template's `@if` chain: `disabled` for partial-edit,
  none for SSH key).
- `CipherForm` now renders the built-in section for these types. `renderTypeSection` stays as an
  override (Login, until package e).

Parity notes:

- Initial patch matches Angular's `ngOnInit` emits: card, identity and SSH key always patch on
  init; passport, driver's license and bank account only when the cipher has that data.
- Identity: for an existing cipher Angular's `populateFormData` overwrites
  `initFromExistingCipher`, so only `initialValues.username` survives. Ported as-is.
- Card events: number/code reveal logged only when shown in edit/partial-edit, same arguments.
- Date groups report `fieldCount` per group into the section's invalid count (the Angular
  `countInvalidFields` behaviour for `vault-date-field-group`).
- Disabled: every section uses `disabled || formDisabled`. Deviation: Angular's card, identity
  and driver's-license sections do not watch `formStatusChange$`, so a form-level enable could
  re-enable them in partial-edit; React keeps them disabled.
- Ids go through `FormField controlId` (FormField owns the control id).

### Specs ported (RTL + pure, 59 new tests)

`cipher-form-type-sections.spec.tsx`: card (all 8 Angular cases + new-card brand, reveal events
per mode, show-only logging), identity (**new spec**: new/existing init, username rule, patching,
masked fields, sections, disabled), passport (all 4 + fallback, form disabled, patch, invalid
date count), driver's license (all 5), bank account (all 7 incl. every PIN filter case + no init
patch, masks, disabled), SSH key (all 10 Angular cases + read-only), `renderBuiltInTypeSection`.
The Angular "registers form with container" cases have no React equivalent (no child-form
registry) and are covered by the init/patch cases. No "should create" specs dropped.

### Validation

| Check                                               | Result                                                                  |
| --------------------------------------------------- | ----------------------------------------------------------------------- |
| `libs/vault` Jest (all)                             | 112 suites, 2,182 tests pass; no React console warnings in the new spec |
| ESLint `--max-warnings=0` on `libs/vault/src/react` | Pass                                                                    |
| Prettier                                            | Pass                                                                    |
| `tsc` web / bit-web / browser / desktop             | 0 errors each                                                           |
| Angular `libs/vault` files changed                  | None                                                                    |

Not run: `angular-parity-reviewer` (not configured; run on c+d+e together after e). Payload
parity vs the Angular dialog is part of the browser QA after i.

## Package e — done (2026-11-07)

Login details, autofill options and attachments in `libs/vault/src/react`, exported from
`@bitwarden/vault-react`. No Angular file in `libs/vault` was edited; `CipherFormGenerationService`,
`TotpCaptureService` (optional), `AuditService`, `DomainSettingsService`,
`AutofillSettingsServiceAbstraction`, `CipherService`, `ApiService` and `OrganizationService` are
used through `useService` / `useOptionalService`.

- `cipher-form-login-data.ts` (framework-free): `initialLoginValue` (existing: initial values
  win with `??`, passkeys dropped on clone; new: `||`), `patchLoginDetails` (TOTP trimmed),
  `loginViewHiddenFields`, `shouldLogLoginReveal`; `initialAutofillValue` (initial `loginUri`
  added only when not cached and not a duplicate), `patchAutofillOptions` (raw `match` from value
  changes, `match ?? null` on reorder, as `updateUriFields`), `moveUri`,
  `autofillOnPageLoadOptions`, `uriMatchOptions`, `uriLabel` (app label for `desktopapp://`),
  `uriMatchHints`, `isAdvancedMatch`; `attachmentUploadError` (select file / 500 MB / duplicate
  name), `attachmentUploadErrorMessage`, `DeletePasskeyDialogResult`, `AttachmentDialogResult`
  (same values as Angular).
- `cipher-form-login-sections.tsx`: `LoginDetailsSection` (username/password/TOTP, generate
  buttons, check-password audit toast, reveal events, TOTP capture, passkey field + remove with
  `DeletePasskeyDialog`, TOTP help popover; renders `AutofillOptionsSection` after it, as the
  Angular template does), `AutofillOptionsSection` (URI list, add website / website-or-app menu on
  Windows desktop with `WindowsDesktopAutotypeGA`, remove, keyboard reorder with announcements,
  native drag, focus + "websiteAdded" announcement on add, autofill-on-page-load select with the
  "Default (x)" label), `UriOption`, `AdvancedUriOptionDialog` (`disableClose`, help link).
- `cipher-attachments.tsx`: `CipherAttachments` (load through admin endpoint or `CipherService.get`,
  upload with progress via `saveAttachmentWithServer`, key fix-up via
  `upgradeOldCipherAttachments`, remove), `DeleteAttachment`, `AttachmentsDialog` +
  `openAttachmentsDialog` / `useAttachmentsDialog()` (same params and `{ action }` results;
  `setDisableClose` + `beforeunload` guard while uploading; Upload vs Close label).
- `CipherForm` now renders the Login section for `CipherType.Login` (`renderBuiltInTypeSection`).
  `renderTypeSection` stays as an override.

Parity notes / deviations:

- Login disabled state: whole section off for partial-edit or a form-level disable; password and
  TOTP also off when `!viewPassword` (Angular's `formStatusChange$` re-disable). Remove-passkey
  shows when the section is enabled and `viewHiddenFields`.
- Init patches: login and autofill patch the cipher on init (Angular's `patchValue` emits).
- Advanced match dialog: the choice is applied immediately and reverted on cancel, as in Angular.
  Deviation: Angular's `pairwise` re-opens the dialog when cancel reverts from one advanced
  strategy to the other (StartsWith ↔ RegEx); React does not re-open on a revert.
- Generator buttons use the existing `CipherFormGenerationService` (web still opens the Angular
  generator dialog until package f wires the React one).
- Attachments submit button sits outside the form (`form="attachmentForm"`), driven by
  `onSubmitStateChange`: disabled while no file is chosen once loaded, except for users who cannot
  edit (the button closes).
- **Key-management look needed:** attachment upload and the legacy-key fix-up only call the
  existing `CipherService` methods; no crypto in React. Flag for the KM review as planned.

### Specs ported (RTL + pure, 105 new tests)

`cipher-form-login-sections.spec.tsx` (74): login details (patching, partial-edit, init with
original/initial values, hidden fields, username/password generation incl. null results, reveal
events, password check toasts, TOTP capture cases, passkey render/remove/cancel), delete-passkey
dialog, autofill options (patching, partial-edit/disabled, every init case, page-load label and
hidden field, add+announce+focus, remove, add-app dropdown cases, drop and keyboard reorder,
browser-only default match), URI option (value changes, disabled, match toggle and label, remove,
`uriLabel` cases, advanced hint), advanced match dialog (apply/revert, link, close values), plus
pure data cases. `cipher-attachments.spec.tsx` (31): fetch/admin fetch, test ids, submit-button
state, every submit error (no file, 500 MB, duplicate, server/fallback/string error), success
(admin flag, toast, re-decrypt, progress, reset), close for non-editors, remove, key fix-up,
decryption failure row; delete-attachment (all 4); attachments dialog (upload/close label,
uploaded/removed/closed results, close lock). Dropped: "should create" (autofill, uri option) and
the "registers form with container" cases (no child-form registry; covered by init/patch cases).
Updated: package d's "renders nothing for Login" case now covers Secure Note only;
`cipher-form.spec.tsx` gets the login services.

### Validation

| Check                                               | Result                       |
| --------------------------------------------------- | ---------------------------- |
| `libs/vault` Jest (all)                             | 114 suites, 2,287 tests pass |
| ESLint `--max-warnings=0` on `libs/vault/src/react` | Pass                         |
| Prettier                                            | Pass                         |
| `tsc` web / bit-web / browser / desktop             | 0 errors each                |
| Angular `libs/vault` files changed                  | None                         |

Not run: `angular-parity-reviewer` for c+d+e (not configured in this checkout) — run before
package i. Payload parity and attachment upload/download/delete go to the browser QA after i.

## Package f — done (2026-11-07)

Vault-item dialog, decryption-failure dialog and the web generator dialog. No Angular file in
`libs/vault` or `apps/web/src/app` was edited.

- `vault-item-dialog-data.ts` (framework-free): `VaultItemDialogResult` (same values),
  `VaultItemDialogMode`, `vaultItemDialogTitleKey` (`updateTitle()` table incl. the
  `PM32009NewItemTypes` secure-note keys), `vaultItemDialogFlags` (every template getter:
  `showCipherView`, `showEdit`, `showCancel`, `showClose`, `showActionButtons`, `disableEdit`,
  `isPartialData`, archive/unarchive options), `deleteAsAdmin`, `decryptionFailureKeys`.
- `vault-item-dialog.tsx`: `VaultItemDialog` (view ↔ form with the form-ready wait, title, header
  focus + scroll reset, `?action=`/`?itemId=` merge + `replaceUrl` through `useNavigate`, forced
  view mode for non-editable/partial ciphers, client-viewed event, restore/edit/save/cancel/close
  footer, archive/unarchive/delete, attachments button with premium prompt and post-upload
  `patchCipher`, save → admin-endpoint refresh + re-authorize, cancel refresh from local state,
  archived chip); `openVaultItemDialog` / `openVaultItemDrawer` / `useVaultItemDialog()` with the
  Angular params; `DecryptionFailureDialog` + `openDecryptionFailureDialog`; `ServiceOverrides`
  (subtree service-token overrides over the surrounding locator).
- `CipherForm` gained `containerRef` (the dialog's `viewChild(CipherFormComponent).patchCipher`)
  and `onFormStatusChange` (`formStatusChange$`, real changes only).
- `apps/web/src/react/vault/web-vault-item-dialog.tsx`: `WebVaultGeneratorDialog` +
  `openWebVaultGeneratorDialog`, `createWebCipherFormGenerationService` (React
  `WebCipherFormGenerationService`), `renderCipherFormGenerator`, and `useWebVaultItemDialog()`, which
  is the web opener package i will use (share button, generator dialog, form generator).

Parity notes / deviations:

- Close result: Angular's `ngOnDestroy` re-closes with `Saved` after a modification. React maps
  an `undefined` close (X/Escape) to `Saved` in the opener's `closed` stream, skipped after a
  confirmed premium upgrade. Explicit close results are unchanged.
- Mutated state: like Angular, the dialog writes `params.mode`, `formConfig.mode`/`initialValues`/
  `originalCipher` in place (module helpers, to satisfy `react-hooks/immutability`).
- `ViewPasswordHistoryService` is overridden inside the dialog to open the React history dialog
  (Angular's component-level `VaultViewPasswordHistoryService`).
- `SHARE_ITEM_ENTRY_POINT`: libs/vault cannot import it as React, so the host passes
  `renderShareButton`; web hosts the Angular `ShareButtonComponent` via `AngularComponentHost`.
- Generator: there is no embeddable React username generator yet (u13 ported the page and the
  Send password generator), so both the web generator dialog and the form's generator slot host the
  Angular `CipherFormGeneratorComponent`. Swap for React when one exists.
- `DecryptionFailureDialog` uses the standard dialog shell at every width; the Angular
  narrow-viewport `bit-simple-dialog` layout is not ported (visual only; same content/actions).

### Specs ported (RTL + pure, 70 new tests)

`vault-item-dialog.spec.tsx` (60): titles (view/edit/add/clone, new secure-note keys), init
(event, forced view, decryption failure), `disableEdit`, partial data, submit text and hidden,
archive (confirm, call + toast, cancel, error), unarchive + archived chip, archive option flags,
`changeMode` (form-ready wait, title, header focus, URL edit/view), cancel (unmodified, Saved,
refresh from local state, no local cipher, clone), delete (soft, permanent, cancel, admin rule,
disabled), restore/close, `onCipherSaved` (canEdit/canDelete, config → edit, admin endpoint),
attachments (premium prompt, admin decrypt + patch), openers (`open`/`openDrawer`, X-close → Saved,
premium upgrade, refused drawer), decryption failure dialog (singular/plural, copy, close).
`apps/web/src/react/vault/web-vault-item-dialog.spec.tsx` (10): generator dialog (inputs, button
enable rules, email default label, reset on algorithm change, select result) and the generation
service (password, username + uri, cancel/dismiss → null). Dropped: the "should create" cases
(dialog, generator dialog). The decryption-failure spec's narrow-viewport case is not ported (see
deviation).

### Validation

| Check                                                                            | Result                                                                                                                                                            |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `libs/vault` Jest (all)                                                          | 115 suites, 2,347 tests pass                                                                                                                                      |
| web Jest `src/react/vault` + `src/react/reports`                                 | 156 tests pass                                                                                                                                                    |
| ESLint `--max-warnings=0` on `libs/vault/src/react`, `apps/web/src/react/vault`  | Pass                                                                                                                                                              |
| Prettier                                                                         | Pass                                                                                                                                                              |
| `tsc` web / bit-web / browser (`tsconfig.build.json`), desktop (`tsconfig.json`) | 0 errors in u29 files; web and bit-web show 11 pre-existing errors in `src/react/auth/lock.tsx` and `src/react/billing/*` (other in-flight units, untouched here) |
| Angular `libs/vault` files changed                                               | None                                                                                                                                                              |

Not run: `angular-parity-reviewer` for f (not configured in this checkout). Run before i together
with c+d+e. Package i switches the u15 reports to `useWebVaultItemDialog()`; browser QA follows.

## Package g — done (2026-11-07)

Collection and folder dialogs. No Angular file in `libs/vault` or `apps/web/src/app` was edited.

- `collection-folder-dialogs-data.ts` (framework-free): `CollectionAssignmentParams` /
  `CollectionAssignmentResult`, `BulkDeleteDialogParams` / `BulkDeleteDialogResult`,
  `BulkMoveDialogParams` / `BulkMoveDialogResult`, `AddEditFolderDialogResult`,
  `DeleteFolderDialogParams`, `DeleteSharedFolderDialogParams` (same values and shapes as Angular);
  assign rules (`canAccessDefaultCollection`, `assignableCollections`, `orgCollectionsForTransfer`,
  `readOnlyCollectionNames`, `initialAssignSelection`, `assignmentCounts`,
  `collectionAssignmentToastKey`, `transferWarningText` / `transferWarningSegments`,
  `assignSubmitButtonKey`, `assignOrgIcon`, `collectionSelectItem`); bulk-delete rules
  (`deletedItemsToastKey`, `canDeleteCollections`, adapter `itemDeleteTitle` / `itemDeleteContent` /
  `collectionDeleteDialogCopy` / `collectionsDeletedToastKey`); `movedItemsToastKey`;
  `folderNameErrors` (VFO1 trim rule), `folderSavedMessageKey`, `deleteFolderCopy`,
  `splitAroundMarker`.
- `collection-folder-dialogs.tsx`:
  - `AssignCollectionsDialog` (the libs component and the web wrapper in one: title + editable
    count, legacy/VFO1 copy, org selector for personal items, multi-select with read-only hint,
    submit label) + `openAssignCollectionsDialog` (= `AssignCollectionsWebComponent.open`),
    `createAssignCollectionsDialogAdapter` / `useAssignCollectionsDialog()` (=
    `AssignCollectionsWebDialogAdapter.open(params) → Promise<result>`).
  - `BulkDeleteDialog` + `openBulkDeleteDialog` (web `BulkDeleteDialogComponent`), and
    `createBulkDeleteDialogAdapter` / `useBulkDeleteDialog()` (= `BulkDeleteDialogWebAdapter`:
    items / collections / mixed confirms, single VFO1 shared folder through the named dialog).
    Both go through the existing Angular `BulkDeleteService` via `useService`.
  - `BulkMoveDialog` + `openBulkMoveDialog`, `AddEditFolderDialog` + `openAddEditFolderDialog`
    (= `AddEditFolderDialogComponent.open(dialogService, data)`), `DeleteFolderDialog` +
    `openDeleteFolderDialog`, `DeleteSharedFolderDialog` + `openDeleteSharedFolderDialog`.

Payload parity (asserted in specs): `shareManyWithServer(personal, orgId, collectionIds, userId)`;
single org cipher → in-place `collectionIds` write, `encrypt`, `saveCollectionsWithServer` (or
`…Admin` with `isSingleCipherAdmin`); bulk → `bulkUpdateCollectionsWithServer(org, user, ids,
selected, false)` then `(…, [active], true)` when the active collection was deselected;
`moveManyWithServer(ids, folderId, user)`; folder `encrypt(view, userKey)` → `folderApi.save`,
`folderApi.delete(id, user)`; `BulkDeleteService.deleteCiphers/deleteCollections` with the
Angular arguments. No new crypto.

Parity notes / deviations:

- Placement: the web-only bulk-delete dialog/adapter and the assign web wrapper live in
  `libs/vault/src/react` (they depend only on libs services), so package i's barrel can use them
  without an `apps/web` hop. Angular placement is unchanged.
- Assign: the org selector's default (first org) is derived during render, not patched in a
  `setTimeout`; a single org disables the selector as before. Changing org clears the selection
  (selection is keyed by org). The title count renders `N itemLower/itemsLower` inline instead of
  the `pluralize` pipe (same output).
- Add/edit folder: `FormField` assigns the input id, so the Angular `id="folderName"` is not on the
  DOM (no caller reads it). Submit stays disabled while invalid without VFO1 and enabled with VFO1,
  as in Angular.
- `BulkMoveDialog`: the default is the first folder's id, which is `""` for the "No folder" entry
  — the same value Angular sends.
- `DeleteFolderDialog` uses the `bwi-error` danger icon; `DeleteSharedFolderDialog` hides the icon
  (Angular has none).

### Specs ported (RTL + pure, 90 new tests)

`collection-folder-dialogs-data.spec.ts` (50): the assign spec's logic cases (read-only hint
names, read-only filtered out, default-collection rules ×3, `getOrgIcon` ×6, transfer warning
segments ×3, terminology off/on: warning text, submit label, toast keys incl. the 0-collection
`moveToOrganization` case), plus counts, selection order, VFO1 icons, transfer list; bulk-delete
toast/title/content/collection-copy and `canDeleteCollections`; move toast; folder name rule,
saved key, delete-folder copy.
`collection-folder-dialogs.spec.tsx` (40): assign dialog (hint, title count + read-only warning,
nothing-editable cancel, submit disabled until selection, single cipher payload + toast, admin
endpoint, bulk add + active-collection removal, personal items org selector, VFO1 labels, adapter
result mapping ×3); web bulk delete (items + collections, permanent, missing permissions, cancel);
adapter (empty, items, declined, collections legacy, VFO1 single shared folder, mixed); bulk move
(default folder, payload, toast, cancel); add/edit folder (the full Angular spec: required name,
new folder payload, toast + Created, save error logged, edit populate/submit/delete, VFO1 late
flag, plus trim/toast and `hideDelete`); delete folder ×2 and shared folder ×2.
Dropped: the assign spec's `orgIconTiles` stable-reference cases (an Angular `afterRenderEffect`
concern; the React `Select` takes `orgIconTile()` per option) and the `bitSubmit`/`submitBtn`
wiring case (React binds `disabled` directly; covered by "submit disabled until selection").
Not covered by RTL: the `shareManyWithServer` path end-to-end (needs a MultiSelect pick); the call
shape matches Angular line for line — verify in browser QA.

### Validation

| Check                                                                            | Result                                                                                       |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `libs/vault` Jest (all)                                                          | 117 suites, 2,437 tests pass                                                                 |
| ESLint `--max-warnings=0` on `libs/vault/src/react`                              | Pass                                                                                         |
| Prettier                                                                         | Pass                                                                                         |
| `tsc` web / bit-web / browser (`tsconfig.build.json`), desktop (`tsconfig.json`) | 0 errors (the 11 earlier web/bit-web errors in `lock.tsx` / `billing/*` no longer reproduce) |
| Angular `libs/vault` files changed                                               | None                                                                                         |

Not run: `angular-parity-reviewer` for g (not configured in this checkout). Next: h (new menu)
or i (wiring: `useVaultDialogs()` bundles `useAssignCollectionsDialog`, `useBulkDeleteDialog`,
`openBulkMoveDialog`, `openAddEditFolderDialog`, the delete-folder openers).

## Package h — done (2026-11-07)

New menu and add-item flow. No Angular file in `libs/vault` was edited.

- `new-item-menu-data.ts` (framework-free): `AddItemGridResult` (also exported as
  `AddItemDialogResult`), `AddItemDialogData`, `AddItemDialogCloseResult` (same values/shapes as
  Angular); `newCipherMenuItems` (= `cipherMenuItems$`), `isOnlyCollectionCreation`,
  `newCipherButtonLabelKey` (= `getButtonLabel`, VFO1 `addSharedFolder`), `canCreateAnything`,
  `addItemGridItems` (= `AddItemGridComponent.items`, `DIALOG_CIPHER_MENU_ITEMS`),
  `addItemDialogSize` (large at ≥ 6, also the grid's two-column threshold).
- `new-item-menu.tsx`: `NewCipherMenu` (legacy dropdown vs `PM32009NewItemTypes` button, same ids
  `newItemDropdown` / `newItemButton`, collection-only shortcut, suspended tooltip, restricted
  types, SSH key gate), `AddItemGrid`, `AddItemDialog` + `openAddItemDialog(dialogService, data)`
  (= `AddItemDialogComponent.open`). Outputs become `onCipherAdded`, `onFolderAdded`,
  `onCollectionAdded`, `onAddItemDialog`.
- u24 follow-up: `apps/web/src/react/admin-console/collections/vault-header.tsx` now renders the
  React `NewCipherMenu` instead of `AngularComponentHost(NewCipherMenuComponent)`; its spec mocks
  `@bitwarden/vault-react` instead of the host (same 41 tests, green).

Parity notes / deviations:

- **Coachmark:** the plan said "host the Angular coachmark". That cannot work: the Angular
  `vault-coachmark` popover must anchor (`bitPopoverAnchorFor`) to the button, which is now a
  React element. `NewCipherMenu` instead takes an optional `coachmark` slot
  (`{ open, popover, onOpenChange, position }`) and wraps the button in `PopoverAnchor` with the
  spotlight. The org header passes none: the only `addItem` step (new-user tour) routes to
  `/vault`, so it never opens on the org vault. u30 (personal vault) must supply the slot from
  `CoachmarkService` (or port the coachmark) — added to its notes.
- The tooltip is applied through `useTooltip` on the button itself (`TooltipButton`), because the
  `Tooltip` wrapper drops the `ref` that `MenuTrigger` / `PopoverAnchor` need.
- `appA11yTitle` → `title` + `aria-label` with the same label.

### Specs ported (18 new tests)

`new-item-menu.spec.tsx`: the whole add-item-grid spec (all types, SSH key, `canCreateCipher=false`,
folder/collection on/off, VFO1 `sharedFolder`, restricted, result per tile) as pure cases; the
add-item-dialog spec (close with result, `dialogSize` large/default incl. restriction change as the
pure `addItemDialogSize` + grid count); menu items, label and collection-only rules; RTL: renders
nothing without permissions, legacy dropdown (restricted/SSH filtered, `cipherAdded`,
`folderAdded`), collection-only shortcut, flag-on button → `onAddItemDialog`, suspended disabled,
grid emit, dialog close, `open()` data.
Dropped: the new-cipher-menu spec's two coachmark cases (popover open while step active / closed
with `coachmarkEnabled=false`) — the coachmark is caller-supplied now; re-add in u30 with the slot.

### Validation

| Check                                                                            | Result                       |
| -------------------------------------------------------------------------------- | ---------------------------- |
| `libs/vault` Jest (all)                                                          | 118 suites, 2,455 tests pass |
| web Jest `vault-header`                                                          | 41 pass                      |
| ESLint `--max-warnings=0` (`libs/vault/src/react`, header + spec)                | Pass                         |
| Prettier                                                                         | Pass                         |
| `tsc` web / bit-web / browser (`tsconfig.build.json`), desktop (`tsconfig.json`) | 0 errors                     |
| Angular `libs/vault` files changed                                               | None                         |

Next: i (wiring + reports switch; `useVaultDialogs()` can add `openAddItemDialog`).

## Package i — done (2026-11-07)

Wiring and the reports switch. No Angular file in `libs/vault` was edited.

- `libs/vault/src/react/use-vault-dialogs.ts` (exported from `@bitwarden/vault-react`):
  `useVaultDialogs(host?)` bundles every opener with the Angular params/results — `item`
  (`open` / `openDrawer`), `assignCollections`, `bulkDelete`, `attachments`, `reprompt`
  (`PasswordRepromptService` contract), `bulkMove(config)`, `addEditFolder(data)`,
  `deleteFolder(params)`, `deleteSharedFolder(name)`, `addItem(data)`, `decryptionFailure(params)`.
  `VaultDialogs` is its return type.
- `apps/web/src/react/vault/web-vault-item-dialog.tsx`: the web host is now
  `useWebVaultItemDialogHost()` (share button through `SHARE_ITEM_ENTRY_POINT`, web generator
  dialog, hosted generator); `useWebVaultItemDialog()` keeps its behavior; new
  `useWebVaultDialogs()` = `useVaultDialogs(webHost)`.
- Reports switch: `use-cipher-report.ts` (all five personal reports + the org scope) and
  `passkey-report.tsx` (personal + org) open the React item dialog and the React reprompt through
  `useWebVaultDialogs()` instead of `VaultItemDialogComponent.open` and the Angular
  `PasswordRepromptService`. `VaultItemDialogResult` now comes from `@bitwarden/vault-react` (same
  values) there and in `personal-cipher-reports.tsx`. Decision update recorded on the 2026-11-02 u15
  entry in `decisions.md`.

Parity notes / deviations:

- Same open params as before (`mode: "view"`, `buildConfig("edit", id, type)` from the personal
  or admin-console config service, `isAdminConsoleAction` for org scope), same refresh on
  `Saved` / `Deleted`.
- `lastValueFrom(ref.closed, { defaultValue: undefined })`: a React dialog that closes without a
  value no longer throws `EmptyError` in the reports (it simply skips the refresh, as Angular's
  `undefined` result did).
- The org reports' item dialog in admin-console mode is now React; the Angular dialog is still
  used by every Angular page (rollback: `reports` route id off).

### Specs (4 new, 4 report specs adjusted)

`use-vault-dialogs.spec.tsx` (4): item `open` data (params + host + fresh session, result
passthrough) and `openDrawer`; assign adapter maps non-Saved to `Canceled`; each static opener
passes the Angular `open()` data to the right React component (bulk move, add/edit folder, delete
folder, delete shared folder, decryption failure, attachments, add item); reprompt opens the React
dialog with a master password and skips it without one.
Report specs: `use-cipher-report.spec.tsx` and `passkey-report.spec.tsx` mock
`useWebVaultDialogs` (item `open` spy instead of `jest.spyOn(VaultItemDialogComponent, "open")`;
reprompt still read from the test's service map) — same assertions.
`personal-cipher-reports.spec.tsx` and `unit15-package-8.spec.tsx` stub the hook (they never
open the dialog).

### Validation

| Check                                                                            | Result                                                                                                                                                                    |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `libs/vault` Jest (all)                                                          | 119 suites, 2,459 tests pass (one run had `bank-account-view.component.spec.ts` fail at suite level; it passes alone and on rerun, untouched Angular spec — flaky worker) |
| web Jest `src/react/reports` + `src/react/admin-console`                         | 34 suites, 510 tests pass                                                                                                                                                 |
| ESLint `--max-warnings=0` (new files, reports, web vault)                        | Pass                                                                                                                                                                      |
| Prettier                                                                         | Pass                                                                                                                                                                      |
| `tsc` web / bit-web / browser (`tsconfig.build.json`), desktop (`tsconfig.json`) | 0 errors                                                                                                                                                                  |
| Angular `libs/vault` files changed                                               | None                                                                                                                                                                      |

Not done here: browser QA (the section below; needs the Vaultwarden seed) and
`angular-parity-reviewer` (not configured). Next: j (org items table, still "proposed — confirm")
and the browser QA pass through the reports pages.

## Package j — done (2026-11-07)

Org items table: React `VaultItems` for the web `app-vault-items`. Confirmed by the user on
2026-11-07 (recorded in decisions.md; closes the u24 open question). No Angular component was edited.

Files (`apps/web/src/react/vault/vault-items/`, barrel `index.ts`):

- `vault-items-data.ts`: the pure rules copied out of the three Angular components — row height,
  `optionsColumnWidthClass`, collection `canEdit/canDelete/canViewCollectionInfo`, cipher
  `canEditCipher` / `canAssignCollections` / `canManageCollection`, `buildItems` (collections first,
  restricted types dropped), `editableItems` (partial ciphers never selectable), `sortedEditableItems`,
  `sortByName` / `sortByGroups` / `sortByPermissions`, legacy `showDelete`, `cipherRowRules`
  (archive/unarchive/clone/attachments/assign/favorite/event logs/launch/click action),
  `cipherShowCheckbox`, cipher and collection permission text + tooltip, `collectionShowAddAccess`,
  `collectionQueryParams` (VFO1 key).
- `vault-items.tsx`: `VaultItems` on the u15 `VirtualTable` page-scroll pattern (`scrollLayout`,
  `RowHeight` 76.5). Header select-all (first 500 editable items in visual sort order), sortable
  name (admin only), groups and permissions (default `desc`, applied on first render) columns,
  owner / collections / Controlled access / options columns, `addAccessToggle` cipher hiding.
  Selection is the batch bar's `SelectionModel` passed as `selection` (re-renders on
  `selection.changed`); `ref` exposes `clearSelection()`. Restricted types, PAM flag, quick-copy
  setting and `VAULT_ROW_LEASE_BADGE` come through services (`useOptionalService` for the badge).
  Per-row `canClone$` (restricted types first) / `canDeleteCipher$` / `canRestoreCipher$` resolve in
  a small `CipherRowHost`.
- `vault-cipher-row.tsx`: checkbox, `VaultIcon`, name link (`?itemId=&action=view|showFailedToDecrypt`,
  merge, replaceUrl), attachment / fix-attachments icons, subtitle, owner badge, collection badges,
  permission cell with tooltip, hosted lease badge (`AngularComponentHost`), launch + copy actions,
  full row menu (favorite, edit, attachments, clone, assign, share via link, event logs,
  archive / premium prompt, unarchive, restore, delete / permanently delete) and the
  decryption-failure menu. Same `VaultItemEvent` payloads as Angular.
- `vault-collection-row.tsx`: checkbox, icon, name link (collection query params), Add access badge,
  owner, group badges (u24 `GroupNameBadge`), permission + Unassigned tooltip, menu (edit/view
  info, edit/view access, delete). Right-click opens the row menu (`openRowMenu`, Shift+Ctrl
  keeps the native menu).
- `libs/vault/src/react/item-copy-actions.tsx` (exported from `@bitwarden/vault-react`): React
  `VaultItemCopyActions` for `vault-item-copy-actions` (quick copy per field, single copyable
  button, copy menu with empty entries hidden, every cipher type) on package a's
  `useCopyCipherField`.
- `libs/tools/share/src/index.ts`: now also exports `ShareItemService` (additive; the React row
  calls `share()` like `ShareLinkMenuItemDirective`).

Parity notes / deviations:

- The `<tr>` is rendered by `VirtualTable`, so the row context menu is wired on every cell
  (`contextmenu` bubbles the same way) and `tw-group/cipher-row` sits on every row via `rowClassName`.
- The name link cannot pass router `state: { focusAfterNav: false }` (React `NavigateOptions` has no
  state); the React item dialog manages its own focus.
- `addAccessToggle` ciphers are removed from the table data instead of rendering an empty `<tr>`;
  select-all and the empty check still use all items, as Angular.
- `showDelete` is kept as a pure function only (the Angular getter is unused by the template).
- Bottom padding follows `selection.hasValue()` (= `barVisible` for the default selection source).

### Specs (47 new)

`vault-items-data.spec.ts` (24): options column width, partial ciphers not selectable, restricted
ciphers dropped and collections first, Unassigned never selectable, cipher edit/assign/manage
rules, `showAssignToCollections` (4 Angular cases), `showFavorite` (4), archive/unarchive in the org
vault, clone gating, `isPartial`, org-vault checkbox, permission text/tooltip for ciphers and
collections, Add access, collection query params, the three sorts and sorted select-all order.
`vault-items.spec.tsx` (14): Controlled access column (the 4 Angular cases + badge gets the row's
cipher), partial row checkbox disabled / normal enabled, select all + toggle off, checkmarks kept
across new cipher references, `clearSelection`, empty table disables select all, add-access cipher
hiding, name click URL, menu events (clone, delete), deleted item (restore, permanently delete, no
edit), collection row group badges + edit access event.
`item-copy-actions.spec.tsx` (9): single copyable item, view-password filtering, card counts/menu
order, single-button copy payload, menu with hidden empty entries, disabled menu with nothing to
copy, quick copy labels, quick copy without view password, secure note.
Dropped: none ("should create"-style cases did not exist).

### Validation

| Check                                                                            | Result                       |
| -------------------------------------------------------------------------------- | ---------------------------- |
| `libs/vault` Jest (all)                                                          | 120 suites, 2,468 tests pass |
| web Jest `src/react/vault` + `src/react/reports` + `src/react/admin-console`     | 37 suites, 558 tests pass    |
| ESLint `--max-warnings=0` (new files, share barrel)                              | Pass                         |
| Prettier                                                                         | Pass                         |
| `tsc` web / bit-web / browser (`tsconfig.build.json`), desktop (`tsconfig.json`) | 0 errors                     |
| Angular `libs/vault` / web vault-items files changed                             | None                         |

Not done here: browser QA (needs a React consumer: u24 g renders `VaultItems` in the org vault)
and `angular-parity-reviewer` (not configured). Next: u24 f/g can start (f + g + j are done).

## Validation (per package)

Port the specs to RTL (drop only the "should create" ones and list them here). Then run web Jest
plus the `libs/vault` Jest project (React specs under `libs/vault/src/react`), ESLint
(`--max-warnings=0`), Prettier, and `tsc` for `apps/web`, `bit-web` **and browser/desktop**,
which proves the Angular `libs/vault` exports did not change. Run the `angular-parity-reviewer`
on b, c+d+e, f and g. Payload parity: for every save/delete/move/assign, compare the
`CipherService` / API calls with the Angular dialog's on the same input (as u24 b did).

Security: the form encrypts through the existing `CipherFormService` / `CipherService`. **No new
crypto in React.** Never log a `CipherView` or any field value. Attachment upload and key-rotation
fix-up use the existing services unchanged. Flag package e's attachments for a key-management look
because they touch attachment keys.

## Browser QA (after i, again after j)

Side by side on Vaultwarden, React reports vs the Angular baseline, from the same seed (reuse
`.debug/u23-qa`). Seed every cipher type, passkey, TOTP, custom fields of each kind, attachments,
reprompt items, org items in nested collections, an archived item and a decryption-failure item.

- View each type: copy, reveal, TOTP countdown, reprompt, event log entries.
- Add/edit/clone each type: validation, generator, custom fields, URIs and match detection,
  folder/org/collections, save payloads.
- Attachments: upload, download, delete, premium gate.
- Dialog: view ↔ edit, URL params, drawer, close, delete/restore/archive, admin console path.
- Assign collections, bulk delete/move, folder add/edit/delete.
- New menu with `PM32009NewItemTypes` on/off, restricted types, suspended org.
- Rollback: `reports` route id off restores the Angular pages and dialogs.

## Parity and key-management review — done (2026-11-10)

`angular-parity-reviewer` run on b, c+d+e (two passes), f+g (two passes), i+j. Key-management
review of e's attachments: **clean** (no crypto in React; all key choice stays in
CipherService/SDK; fix-up, download, gates and logging match Angular) — signed off.

Review fixes — implemented 2026-11-11 (none changed payloads, crypto or permissions except #1):

| #   | Sev      | Finding                                                                                                       | Resolution                                                                          |
| --- | -------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 1   | high     | Folder Select ignores form-level disable (personal ownership off)                                             | Fixed: folder Select follows `formDisabled`.                                        |
| 2   | medium   | Org change races (no concatMap); stale policy lookup can win                                                  | Fixed: latest-owner guard rejects stale async collection/policy results.            |
| 3   | medium   | Custom-field rows keyed by index (reveal state moves on reorder/delete)                                       | Fixed: stable per-row React keys.                                                   |
| 4   | medium   | Autofill URI rows keyed by index (match-detection panel moves)                                                | Fixed: stable per-row React keys.                                                   |
| 5   | medium   | Assign dialog with org not found: silent, Submit stuck disabled                                               | Fixed: logs the missing org and closes Canceled.                                    |
| 6   | medium   | Custom-field textareas don't autosize                                                                         | Fixed: controlled textareas remeasure on value and after layout settles.            |
| 7   | low      | Decryption-failure and bulk-delete dialogs not centered                                                       | Fixed: explicit centered position; React simple dialogs now match Angular globally. |
| 8   | low      | Delete-shared-folder dialog hides warning icon                                                                | Fixed: warning icon is visible.                                                     |
| 9   | low      | Item-details header gets `tw-mb-2`; Angular never applies it (deviation note below was wrong)                 | Fixed: margin applies only when detail items exist.                                 |
| 10  | low      | Invalid form with 0 counted fields can save                                                                   | Fixed: validity is tracked separately from the display count.                       |
| 11  | low      | Collection options drop `name`                                                                                | Fixed: options retain `name`, `listName`, and `labelName`.                          |
| 12  | cosmetic | Show more/less typography; org icon title on wrapper; generator `uri ?? ""`; assign title count while loading | Fixed to match the Angular DOM/data behavior.                                       |

Focused regression specs were added for the behavioral fixes. Test execution on 2026-11-11 is
pending dependency restoration: this checkout has no root `node_modules`, and `npx jest` cannot
reach the npm registry from the restricted environment.

Accept as deviations (record, no change): reveal reset on cipher change for bank/license/passport;
live dialog title on flag resolve; null-safe attachments result; generator `defaultValue: undefined`;
card heading in partial-edit; identity patch in partial-edit; date-group error timing;
read-only hint org lookup.

Not covered by review (browser QA or follow-up): j row menus line by line; `UriOption` /
`AdvancedUriOptionDialog`; `AngularComponentHost` generator wiring; assign submit spinner;
delete-folder copy helpers; drag-and-drop and focus.

Browser QA additions: reports view↔edit keeps route path (`navigate` without `relative`);
custom-field textarea height; password toggles on card number/SSN/passport; item details <681px;
VirtualTable row height with bulk bar; cell context menus; lease badge; shareManyWithServer path;
header focus/scroll on mode switch in modal and drawer.

## Reports browser QA — not green (2026-11-11, superseded below)

The seeded React/Angular run verified parity for all six personal report lists, item view content,
copy/reveal, narrow layout, the delete request, and absence of page errors. It found two defects:

- **Fixed in source:** view → edit closed the React dialog because the URL update could navigate
  from the router root. The web opener now captures the report page's navigator before crossing the
  dialog bridge, and `VaultItemDialog.changeMode()` passes `relative: true`; edit/cancel and
  host-context regression assertions cover the fix.
- **Fixed in source:** a successfully deleted item remained visible because the dialog-result
  wrapper tried to overwrite Angular's getter-only `closed` observable after opening the overlay.
  It now proxies the mapped observable and binds all other operations to the original ref; a
  bridge-shaped regression test covers delivery of the `Deleted` result.

The edit failure invalidated the downstream generator, validation, save, reprompt, and attachment
steps. A post-fix browser rerun and the organization-report pass are still required. Full evidence
and disposition: `.debug/u29-qa/out/reports-qa.md`.

## Completion — 2026-11-11

### Tests, types, lint

- Root `npm ci` restored; Jest runs. u29 suites: `libs/vault/src/react` 592 passed; web
  `src/react/vault`, `src/react/reports`, `src/react/admin-console/collections` 440 passed.
- Stale specs fixed: passport invalid-count expectation (third `invalid` argument, review #10);
  the stale-policy regression test now opens the owner select with ArrowDown and queries
  `[role=option]` directly (accessible-name queries break under `libs/vault/test.setup.ts`);
  u24 `vault-cipher-actions.spec.ts` expects `centerPosition: true` (review #7).
- `tsc`: 6 errors in u29 files that the 2026-11-07 records missed, all from web's
  non-`strictNullChecks` config (`() => void x` and `null` literals widening to `any`, union
  narrowing, the tooltip button `ref`). Type-only fixes in `vault-cipher-row.tsx`,
  `vault-items-data.ts`, `collection-folder-dialogs.tsx`, `new-item-menu.tsx`. Browser and desktop
  are clean. web/bit-web keep 13 errors owned by other units (`auth/lock.tsx`, `billing/*`,
  u24 `vault-header.tsx`).

### Defects found by browser QA

| #   | Sev  | Defect                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Fix                                                                                                                                                                                                                |
| --- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | high | Edit crashed the React item dialog: `NG0201: No provider found for CipherFormService`. `CipherFormModule` provides it to the Angular dialog only; the React form looked it up in the root injector. The unit specs mock the service, so they never saw it. Every downstream step (generator, validation, save, reprompt, attachments, archive, org report edit/save/delete) failed because of it. The 2026-11-11 "relative navigation" diagnosis was not the cause. | `vault-item-dialog.tsx` creates `DefaultCipherFormService` in Angular's `EnvironmentInjector` (`runInInjectionContext`) unless the locator already provides one. The spec registers a `mock<CipherFormService>()`. |
| 2   | low  | Password generator hint, match-detection hint, view-only collections hints (form + assign dialog), at-risk password hint rendered as body text, not `<bit-hint>`. `asHint` wraps only string hints.                                                                                                                                                                                                                                                                 | Wrapped in `<Hint>`.                                                                                                                                                                                               |
| 3   | low  | Passkey and SSH key (private, public, fingerprint) read-only fields kept the input border/padding. React `FormField` needs an explicit `readOnly`; Angular derives it from the input.                                                                                                                                                                                                                                                                               | `readOnly` on those `FormField`s.                                                                                                                                                                                  |

### Angular baseline was not Angular

`NODE_ENV=production` builds with type errors emit nothing, so every earlier "Angular" run
(including 2026-11-10) served the leftover React build: those comparisons were React vs React.
The baseline is now `ENV=development npm run build:bit` with a temporary, git-ignored
`apps/web/config/local.json` of `{ "devFlags": { "reactRoutes": [] } }`, deleted after the build
(the bundle shows `"reactRoutes":[]`). `scripts/rerun.sh` still uses the old Angular build step and
needs the same change before it is reused.

### Browser QA results (React vs real Angular, fresh seed)

- Reports (`qa1.mjs`, `qa2.mjs`, React): 32/32 steps pass, no page errors; edit keeps
  `action=edit`, deleted rows leave personal and org reports. The two narrow steps now need an item
  that stays weak after the save step: `narrow-only.mjs` reruns them on "QA Exposed" (pass).
- Review gaps (`qa4.mjs`): mode-switch focus/scroll (both builds focus `<main>`; not a
  regression), match-detection options and the "Regular expression" warning dialog, notes
  autosize, custom-field reorder (keyboard + drag), item details at 600px, hint and read-only
  styling — identical in both builds.
- Org vault (`qa3.mjs`): 9/9 steps identical in both builds, no page errors: rows, row height,
  selection + bulk bar, sort, item view→edit→cancel URLs, item deep link, row and context menus,
  nested collection navigation. Found and fixed a u24 defect on the way (recorded in u24): the
  page was blank because the Angular batch action was created without the page injector.
  Harness fix: items show only under the "All items" filter.

### Not covered (follow-ups)

- Card number / SSN / passport show-hide toggles: reachable from the org vault ("Org Card"), not
  scripted yet. Do in u24 browser QA.
- Assign collections spinner and `shareManyWithServer` path, bulk move, folder add/edit/delete and
  delete-folder copy helpers, lease badge: opened from the personal vault. Do in u30.
- `PM32009NewItemTypes` on/off, restricted types, suspended org in the New menu; rollback with the
  `reports` route id off.
- A single full rerun (`qa1`–`qa3`) on a fresh seed after `rerun.sh` gets the new Angular build
  step and the narrow-step item change.

## Open questions

- ~~Confirm package j~~ — confirmed and done 2026-11-07 (decisions.md).
- ~~Angular pages still opening the Angular dialog unaffected by React `useNavigate`?~~ Resolved
  2026-11-10 (i+j parity review): React navigates only from its own `changeMode`; same params,
  merge + replaceUrl.
