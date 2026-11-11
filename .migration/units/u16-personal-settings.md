# u16-personal-settings

Status: done (2026-11-04). Packages a–h are implemented and validated.

## Scope

Routes under `#/settings`: `account`, `security/*` (session-timeout, password, two-factor, security-keys, device-management), `emergency-access` and `emergency-access/:id`, `sponsored-families`, `data-recovery`. Source: `oss-routing.module.ts` lines 813–890 and `auth/settings/security/security-routing.module.ts`. Use the `reactRoute()` pattern from the appearance, domain-rules and export routes.

## Packages (leaves first)

| #   | Package                            | Contents                                                                                                                                                                                                              | Size (lines) | Risk     |
| --- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | -------- |
| a   | Sponsored families                 | sponsored-families, sponsoring-org-row; port the story and the row spec                                                                                                                                               | ~580         | low      |
| b   | Data recovery                      | data-recovery, download-event-logs; `steps/*` and log-recorder stay in TypeScript                                                                                                                                     | ~400 UI      | low–med  |
| c   | Account page                       | account, profile, change-avatar and selectable-avatar, change-email, danger-zone, deauthorize-sessions, set-verify-devices, verify-email, account-fingerprint. Purge-vault and delete-account stay bridged to Angular | ~1,100       | med      |
| d   | Security shell and session timeout | Security tab shell; web-only React port of the session-timeout settings and input, wired to `WebSessionTimeoutTypeService`. libs stay untouched for browser and desktop                                               | ~900         | med      |
| e   | Security keys                      | security-keys (component-level `SecurityKeysComponentService`), React ApiKey dialog, change-kdf and its confirm dialog, key-rotation trigger plus the libs rotation dialog and trust-info. Crypto stays in services   | ~650         | high     |
| f   | Two-factor                         | setup list, verify, recovery, and the 5 provider dialogs. There are no specs, so write tests first                                                                                                                    | ~2,500       | high     |
| g   | Password tab                       | password-settings, webauthn-login-settings and its 3 dialogs; the embedded `ChangePasswordComponent` stays bridged (u20)                                                                                              | ~600         | high     |
| h   | Emergency access                   | list, add-edit, confirm, takeover, view page and view dialog (cipher-view bridged), EmergencyAccessTrust dialog                                                                                                       | ~1,500       | med–high |

## Shared Angular code kept as-is

These are also used by other routes or other clients:

- `ApiKeyComponent` (org billing-sync, org account)
- `TwoFactorSetupComponent` and its provider dialogs (subclassed by org two-factor)
- libs session-timeout (browser, desktop)
- `ChangePasswordComponent` (u20)
- `DeviceManagementComponent` (all clients)
- `EmergencyAccessService` (accept route)
- the key-rotation and trust dialogs (u20, admin account recovery)

## Decisions (2026-11-02, user)

- Packages are approved in batches. Batch 1 is a–b. Stop for review after it.
- The device-management tab stays in Angular: it is shown inside the React security shell, and porting it is left to a later unit.

## Implemented: package a — sponsored families

- `apps/web/src/react/settings/sponsored-families.tsx`: `SponsoredFamiliesPage`, `SponsoringOrgRow`, and a pure `sponsorshipStatus` function.
- Route: `reactRoute({ reactId: "sponsored-families" })`, with the Angular `SponsoredFamiliesComponent` as the rollback.
- Kept from Angular:
  - The `showFreeFamilies$` redirect to `/`. The form and table wait for the access check, as Angular did.
  - The available-org filter (`familySponsorshipAvailable`, no FreeFamiliesSponsorship policy) and the active filter (friendly name set, not admin-initiated).
  - Auto-selection of the only org on every emission.
  - Validation: required, the `invalidEmail` replacement error, and the case-insensitive `cannotSponsorSelf` check. Spaces are stripped from the email (`appInputStripSpaces`).
  - Submit payload, toast, and reset to null, followed by `fullSync(true)` with the spinner.
  - The row status priority, classes, resend and remove menu (including the aria-labels), the revoke dialog with the USD price and `MM/dd/yyyy` date, the toasts, and the reload after removal.
  - VFO1 breadcrumbs and terminology keys.
- Specs: `sponsored-families.spec.tsx` (18 cases) covers every case in the Angular `sponsoring-org-row.component.spec.ts`, plus the page form and lists.

## Implemented: package b — data recovery

- `apps/web/src/react/settings/data-recovery.tsx`: `DataRecoveryPage` and `DownloadEventLogs`.
- Route: `reactRoute({ reactId: "data-recovery" })`, with the Angular `DataRecoveryComponent` as the rollback.
- The recovery steps (`steps/*`) and `LogRecorder` are reused unchanged, and they still get the Angular `DialogService`. No crypto logic moved.
- Kept from Angular:
  - Step reveal order, icons and classes, step messages, and the old-attachment vault links.
  - Re-entrancy guards, recovery of only the steps that can recover, and a diagnostics re-run afterwards.
  - Cancel and failure handling, the timestamped log download, and the h1 shown instead of the header when VFO1 is off.
- Specs: `data-recovery.spec.tsx` (8 cases). The step modules are mocked to cover the Angular spec's behaviour. The "should create" and signal-default cases were dropped.

## Implemented: package c — account page (2026-11-02)

- `apps/web/src/react/settings/account.tsx`: `AccountPage`, `Profile`, `ChangeEmail`, `DangerZone`, `DynamicAvatar`, `SelectableAvatar`, `ChangeAvatarDialog` (state in the plain `AvatarSelectionModel` class), `DeauthorizeSessionsDialog`, `SetAccountVerifyDevicesDialog`, `AccountFingerprint`, `VerifyEmail`, `userName` (the `UserNamePipe`).
- `apps/web/src/react/auth/user-verification-form-input.tsx`: a React port of `app-user-verification-form-input` that supports **server mode only** (master password, or an email OTP requested on load, with the paste-submit hook). The Angular component stays in place for all other callers.
- Route: `reactRoute({ reactId: "account" })`. The Angular `AccountComponent` is the rollback. `account` was added to `reactRoutes` in `config/development.json`.
- Purge vault still opens the Angular `PurgeVaultComponent` through the Angular `DialogService`. Delete account still goes through `AccountDeletionService`.
- `VerifyEmail` is ported but not wired in. Its only caller is the vault banners, which belong to u30.
- The fingerprint still comes from `LegacyCompatKeyService.getFingerprint`. No crypto logic was moved.
- Specs: `account.spec.tsx`, 21 cases. They cover the Angular account, change-email and deauthorize-sessions specs, plus cases for the dialogs, the avatar model and verify-email. Not ported: "throws if userId is null" and "errors if no active user"; React has no direct counterpart for these lifecycle throws.

### Quirks kept (c)

- The fingerprint is computed once, on mount.
- The verification dialogs have no outer validator, so an empty secret still reaches `buildRequest`.
- Change email, purge and delete stay hidden until their observables emit.
- Every keystroke clears `invalidSecret`.
- Calling `.click()` on the hidden color input bubbles to the span, so `showCustomPicker` runs again (as in Angular).
- If the custom picker opens with no custom color, the previous palette selection is kept.

### Differences (c)

- The "myAccount" breadcrumb is `active`, not a link, the same as the other React settings pages.
- The "code sent" fade animation was dropped.
- The always-false `loading` block in the avatar dialog was dropped.
- `appA11yTitle` is replaced by explicit `title` and `aria-label`.

### Validation (c)

- Jest: 47/47 tests in `src/react/settings` pass. tsc reports 0 errors. eslint and prettier are clean on the changed files.
- An angular-parity-reviewer run found no must-fix gaps. One medium gap was fixed: a `stopPropagation` had been added to the color input, and it is now removed so behavior matches Angular.
- Manual QA: the native color picker opened by click and by Enter, autofocus in the dialogs, the danger-zone grid at the `@2xl`/`@3xl` breakpoints, and the u03 Playwright smoke test with the flag off and on.

## Implemented: package d — security shell and session timeout (2026-11-03)

- `apps/web/src/react/settings/security.tsx`: `SecurityPage`, the React port of `SecurityComponent`. It has the header, the VFO1 breadcrumbs and the five tabs in Angular's order, and the master-password tab is hidden without a master password.
- `apps/web/src/react/key-management/session-timeout.tsx`: `SessionTimeoutPage`, `SessionTimeoutSettings`, `SessionTimeoutInput` and `policyTimeoutMessage`. These are **web-only**; the libs Angular components stay for browser and desktop.
- `apps/web/src/react/key-management/session-timeout-form-model.ts`: `SessionTimeoutFormModel`, a plain `.ts` store (the lint rule bans `.subscribe` in `.tsx`, as with `send-form-store.ts`). It mirrors both Angular forms: the input's `writeValue` runs before `registerOnChange`; an `emitEvent:false` write echoes back from the input and is saved again; saves go through `startWith` + `distinctUntilChanged` + `pairwise` and a `concatMap` queue; action saves run concurrently.
- Services come from the existing DI: `WebSessionTimeoutTypeService` (as `SessionTimeoutTypeService`) and `SessionTimeoutSettingsComponentService`, from `core.module.ts`.
- **New bridge piece:** `AngularRouterOutlet` (`apps/web/src/react/angular-router-outlet.tsx`) together with `RouterOutletHostComponent` (`libs/angular/src/react-bridge`). A React page served by `reactRoute()` can now render its Angular `children`. The outlet is created under the page's node injector, so it binds to that route's child outlet contexts. `AngularComponentHost` gained an `elementInjector` prop, and `reactRoute()` now passes `children` through.
- **New navigation API:** an optional `Navigation.isActive$` (implemented in `AngularNavigation` with `bit-tab-link`'s match options: subset paths, everything else ignored), plus a `useIsActive` hook in react-core.
- `TabNavBar` (react-components) was brought closer to `bit-tab-nav-bar`. It now uses a `<nav>` with `bit-tab-link` hosts and `role="link"`, has the truncate label span, and gives the icons `tw-text-base`. One link is the tab stop. Arrows, Home and End move between links, and Space follows the focused link.
- Routes (`security-routing.module.ts`): the shell is `reactRoute({ reactId: "security" })` and session timeout is `reactRoute({ reactId: "session-timeout" })`. The two flags are independent. When off, the original Angular tree comes back unchanged (that is the rollback). Both ids were added to `reactRoutes` in `config/development.json`.
- Password, two-factor, devices and security-keys stay Angular and are shown inside the React shell through the outlet (packages e–g).

### Quirks kept (d)

- Writing a stored-timeout sync, or reverting after Never is declined, re-saves the value it wrote (the CVA echo).
- Declining Log out sets the action to Lock, not to the previous value.
- The `policyError` / "vaultTimeoutTooLarge" branch is kept but never runs, because nothing sets that error.
- Every valid custom keystroke saves. A total of 0, or a value over the policy maximum, is reported but rejected by the validator.
- Typing in hours or minutes clears touched, as `bitInput` does (`input.directive.ts:87`). The parity reviewer flagged this; it is not a gap.
- The custom fields are seeded from the last preset (8h for string presets) and marked touched.

### Differences (d)

- `TabNavBar` has **no overflow "More" menu** yet. At narrow widths the five tabs overflow instead of collapsing. To do: port `useOverflowList` into `TabNavBar` (the CL owns it).
- Tabs are plain hash hrefs. Angular's `routerLink` passes `state: { focusAfterNav: false }`, and `Navigation` has no state option.
- The "Security" breadcrumb is `active` (not a link), as on the other React settings pages.
- `showChangePassword` follows account changes live. Angular read it once in `ngOnInit`. The initial value is `true` in both.

### Validation (d)

- Jest: 108 tests pass across `src/react/settings`, `src/react/key-management`, `src/react/angular-*`, `react-bridge`, `react-core` and the CL tabs. That includes a new 24-case session-timeout spec that ports the Angular settings and input specs' behaviour (save, confirm and revert, sync, disabled rules, custom validation, policy messages), a 6-case shell spec, and an integration test that drives the real Angular router through `ReactRouteHost` → `AngularRouterOutlet` → child routes.
- The angular-parity-reviewer found no must-fix gaps. Fixed from it:
  - The input no longer re-inits when the options re-emit, so an in-progress edit is kept.
  - Validation errors are suppressed while the form is disabled.
  - The tab-nav markup and keyboard handling.
- tsc (`tsconfig.build.json`) reports 0 errors in the package d files. The session-timeout imports use deep paths: the barrel `@bitwarden/common/key-management/session-timeout` trips `isolatedModules` (TS1205) in this config.
- **Found, not caused by d:** `tsconfig.build.json` reports 6 implicit-any errors in package c files (`account.tsx` lines 333/429/520/989 and `user-verification-form-input.tsx` lines 174/220). They come from the `Input`/`Button` union prop typing, and the unit notes for c said 0 errors. They need a fix before u16 closes.
- eslint and prettier are clean on the changed files.

### Needs manual QA (d)

- Flag on: switching tabs keeps the header mounted and loads each Angular tab; deep-linking to `#/settings/security/two-factor` works; `#/settings/security` redirects to session-timeout.
- The Never and Log out confirm dialogs, the custom hours/minutes fields with a max-timeout policy, and the suppressed state.
- The tab bar at narrow widths (no overflow menu) and its focus order.
- The u03 Playwright smoke test with the flags off and on.

## Implemented: package e — security keys (2026-11-03)

- `apps/web/src/react/key-management/security-keys.tsx`: `SecurityKeysPage`, `ApiKeyDialog`,
  `ChangeKdf`, `ChangeKdfConfirmationDialog`, `KeyRotationSection`, and `KeyRotationDialog`.
- `libs/key-management-ui/src/key-rotation/key-rotation-trust-info.react.tsx`: React port of the
  trust-sequence introduction dialog. The later account-recovery and emergency-access trust
  dialogs stay Angular, as scoped.
- Route: `reactRoute({ reactId: "security-keys" })`, with `SecurityKeysComponent` as the rollback.
  The id is enabled in `config/development.json`.
- The page-local visibility logic matches `SecurityKeysComponentService`: KDF requires a master
  password; rotation requires SDK rotation plus master password, managed Key Connector, or TDE.
- KDF choices remain filtered by the SDK cipher-suite compliance check. PBKDF2/Argon2 defaults,
  validators, switching behavior, confirmation, SDK `change_kdf`, toast and close behavior are
  preserved. No cryptographic logic moved into React.
- API-key view and rotation retain the same request functions, verification flow, credential
  callouts, active-account error, and OAuth values.
- Key rotation retains authentication-method precedence, the legacy-attachment guard and help
  link, close locking, error handling, false/success return behavior, and the existing rotation
  service.
- The SDK trust service uses the React trust-info dialog only while `security-keys` is flagged on;
  flag-off continues to use the original Angular dialog.

### Quirks kept / accepted difference (e)

- An empty API verification object can still reach `buildRequest`, matching the Angular CVA and
  outer-validator behavior.
- OTP paste updates the verification synchronously before submitting.
- A user with no supported primary encryption type remains in the rotation dialog's loading state.
- KDF switching resets the three configuration fields to defaults while retaining the algorithm
  control's interaction state.
- Accepted low difference: trust-info Continue is a semantic React `<button>`; Angular used an
  `<a bitButton>` without an `href`. The action, styling, keyboard behavior and result are equivalent.

### Validation (e)

- React Jest: 31 security-key cases and 2 trust-info cases pass.
- Relevant regression: 106/106 tests pass across the React ports and retained Angular security-key,
  component-service, KDF, confirmation, rotation and trust-service suites.
- TypeScript (`apps/web/tsconfig.build.json`) reports 0 errors. This pass also fixed the six
  previously recorded implicit-any errors in package c.
- eslint and prettier are clean on the package files.
- Production OSS webpack build succeeds (four pre-existing unused-connector-spec warnings).
- Angular parity reviewer verdict: `PARITY`; no high or medium gaps remain.

### Needs manual QA (e)

- API-key focus, OTP paste-submit, credential formatting and focus restoration on close.
- KDF popover placement, select keyboard behavior, validation timing, FIPS option filtering and
  confirmation loading/toast behavior.
- Rotation loading UI; escape, backdrop and close locking; all three encryption methods; and the
  legacy-attachment warning stack.
- Trust-info visual layout and continuation into the retained Angular trust dialogs.
- u03 flag-off/flag-on smoke and the `#/settings/security/security-keys` deep link with a logged-in
  test account.

## Implemented: package f — two-factor (2026-11-04)

- `apps/web/src/react/settings/two-factor.tsx`: `TwoFactorSetupPage`, verification and recovery
  dialogs, the lapsed-premium custom verification dialog, and the Authenticator, Email, Duo,
  WebAuthn and YubiKey provider dialogs.
- Route: `reactRoute({ reactId: "two-factor" })`, with `TwoFactorSetupComponent` as the rollback.
  The id is enabled in `config/development.json`.
- This is the personal settings route only. The organization two-factor setup continues to use the
  Angular base component and provider dialogs because it subclasses them; that shared path remains
  intentionally available until its organization-settings unit.
- Provider discovery/order, enabled-state merge, premium gating and lapsed-premium disable flow,
  policy warning, recovery-code formatting/printing, and all provider request payloads are kept.
  The provider icons and premium badge remain shared Angular leaves mounted through the coexistence
  bridge.
- WebAuthn keeps gap-filled credential ids, browser credential creation, per-key removal loading,
  last-key protection and bulk disable. Authenticator keeps QRious loading/error handling and the
  external-link confirmations. No two-factor API or cryptographic logic moved into React.

### Quirks kept / accepted difference (f)

- Authenticator and Duo still close their management dialog after a declined disable confirmation;
  Email additionally reports disabled to the list after a declined confirmation. These are the
  original `onChangeStatus` timing quirks.
- Empty YubiKey slots are padded to 44 bullets and initially look occupied; removing a slot exposes
  its input. A successful YubiKey save does not replace the current NFC checkbox value with the
  response value.
- WebAuthn's initial synchronous `onUpdated` emission remains externally unobserved; later add,
  remove and disable operations update the list.
- Accepted low difference: empty YubiKey inputs have an explicit accessible label in React; the
  Angular sibling `bit-label` did not create a native label association in isolation.

### Validation (f)

- Characterization/React Jest: 26 package cases cover provider title/endpoint dispatch, recovery
  formatting and printing, personal provider order/status/policy behavior, and all five provider
  request flows. Relevant React settings and key-management regression: 134/134 tests pass.
- TypeScript (`apps/web/tsconfig.build.json`), eslint and prettier are clean.
- Production OSS self-host webpack build succeeds. Its six warnings are the pre-existing four
  unused connector-spec warnings plus webpack asset/entrypoint size warnings.
- Angular parity review verdict: `PARITY`. The review fixed provider heading/slot markup, custom
  premium verification semantics, Authenticator link navigation, WebAuthn per-key loading, dialog
  close/update ordering, and the retained YubiKey NFC behavior. No high or medium gaps remain.

### Needs manual QA (f)

- Side-by-side provider list spacing, icons, premium badge, policy warning and recovery print view.
- All five provider dialogs: autofocus/validation timing, confirmation cancellation, loading states,
  QR rendering/error, external-link confirmation, WebAuthn browser prompts and YubiKey masking/NFC.
- The lapsed-premium Duo/YubiKey disable flow, `#/settings/security/two-factor` deep link, and u03
  flag-off/flag-on smoke with a logged-in account.

## Implemented: package g — password tab (2026-11-04)

- `apps/web/src/react/settings/password-settings.tsx`: `PasswordSettingsPage`, `WebauthnLoginSettings`, `CreateCredentialDialog`, `DeleteCredentialDialog`, `EnableEncryptionDialog`.
- Route: `reactRoute({ reactId: "password" })` in `security-routing.module.ts`, with `PasswordSettingsComponent` as the rollback. The `password` id is enabled in `config/development.json`.
- `ChangePasswordComponent` stays Angular (u20). It is mounted through `AngularComponentHost` with `inputPasswordFlow = ChangePasswordWithOptionalUserKeyRotation`.
- Kept from Angular:
  - Users without a master password are redirected to `/settings/security/two-factor`.
  - Badge states, including the Require SSO "off" badge with `tw-max-w-full`. The PRF status cells, aria-labels, test ids and the five-passkey limit.
  - The create steps (verification → creation → failure/retry → naming), the 50-character name limit, the PRF key set, and the toast wording (based on the count from before the save; Angular's `shareReplay` replays the same value).
  - The `disableClose` order in all three dialogs. The 400 → `invalidSecret` error handling. Enable rethrows every other error, and `submit-form` sends it to `ValidationService.showError`, as `bitSubmit` did.
- WebAuthn and PRF logic stays in `WebauthnLoginAdminService` and `WebAuthnLoginServiceAbstraction`. No crypto moved into React.

### Quirks kept (g)

- When Enable fails, `disableClose` stays true because there is no `finally`, as in Angular.
- Delete has no validator, so an empty verification still reaches `deleteCredential`.

### Differences (g)

- The settings list is wrapped in a `<section>` element, which carries `aria-live`/`aria-busy` in place of the Angular host element.
- The dialog subtitle uses the shared CL `Dialog` subtitle styling, which has no `tw-normal-case`.

### Validation (g)

- Jest: 9 password-settings cases. Across `src/react/settings` and `src/react/auth`, 90 out of 90 tests pass.
- tsc (`apps/web/tsconfig.build.json`) reports 0 errors. eslint and prettier are clean.
- Angular parity reviewer: one medium gap was found and fixed. A key-set error on the checkbox did not block another submit; it now blocks it and is cleared when the checkbox changes, with a regression test. The loading spinner and SSO badge markup were also aligned. No high or medium gaps remain.

### Needs manual QA (g)

- Real browser passkey creation and assertion, with and without PRF.
- Spacing of `FormField disableMargin` compared with `!tw-mb-0`, and the dialog subtitle.
- That the embedded Angular change-password form renders and submits inside the React page.
- The u03 smoke test with the flag off and on.

## Implemented: package h — emergency access (2026-11-04)

- `apps/web/src/react/settings/emergency-access.tsx`: `EmergencyAccessPage`, `EmergencyAccessAddEditDialog`, `EmergencyAccessConfirmDialog`, `EmergencyAccessTakeoverDialog`, `EmergencyAccessViewPage`, `EmergencyViewDialog`.
- Routes: both `emergency-access` children (`""` and `:id`) use `reactRoute({ reactId: "emergency-access" })`. The Angular components are the rollback, and `organizationPolicyGuard(canAccessEmergencyAccess)` and `titleId` are kept. The view route passes `CipherFormConfigService` through `reactComponentProviders`. The id is enabled in `config/development.json`.
- Stays Angular and is hosted: `InputPasswordComponent` (u20), `CipherViewComponent` (u29, with the dialog-level `ViewPasswordHistoryService`/no-op `PremiumUpgradePromptService` built through an element injector), `PremiumBadgeComponent`, and the vault `IconComponent`. `EmergencyAccessService` and the accept route are unchanged.
- `AngularComponentHost` gained `outputs` (subscribes to `@Output` emitters, which are torn down on unmount) and `onComponentRef` (the instance, standing in for `@ViewChild`). The takeover dialog uses both to call `submit()` and to receive `onPasswordFormSubmit`/`isSubmitting`. Two host specs were added.
- Contact objects are mutated in place (status change, splice), as in Angular, followed by a forced re-render, so `instanceof Grantee/Grantor` still selects the list to remove from.

### Quirks kept (h)

- The add/edit dialog ignores `params.readOnly`: Angular's `readOnly` field is never assigned, so Save stays enabled and the premium badge never shows for non-premium users editing an existing contact. The parity reviewer found the first port diverged here (high); this was fixed, and a test now locks it in.
- The takeover dialog closes with `Done` even when the takeover fails, so the error toast is followed by the `passwordResetFor` success toast.
- Confirming through the fingerprint dialog doesn't set `actionPromise`, so a second confirm can start while one is in flight. Only reinvite and auto-confirm are guarded.
- The view dialog's title starts from the flag's `undefined` value (Secure Note shows `viewItemHeaderNote` until the flag emits).

### Differences (h)

- Dialog subtitles use the shared CL `subtitle` (`<span class="tw-text-muted tw-font-normal tw-text-sm">`) in place of `<small class="tw-text-muted">`, the same convention as earlier packages.
- The view dialog title has no `aria-live="polite"`, because the React `Dialog` title doesn't support it yet (low).
- The view page's "Emergency access" breadcrumb navigates to the absolute `/settings/emergency-access` path instead of the relative `['..']`. The URL is the same.

### Validation (h)

- Jest: 24 emergency-access cases (list states and badges, every menu action, both confirm paths, add/edit/delete, confirm dialog, takeover success/failure/submitting, view page, title mapping), plus 2 new `AngularComponentHost` cases. All of `src/react`: 451/451 tests across 34 suites pass.
- tsc (`apps/web/tsconfig.build.json`) reports 0 errors. eslint and prettier are clean.
- Angular parity reviewer: one high gap (read-only, above) was fixed. The remaining findings are the low differences listed above.

### Needs manual QA (h)

- The takeover flow with a real grantor: the hosted password form's validation, policy options, the Save button disabling while it submits, and the toasts.
- The view dialog: `CipherViewComponent` inside the React dialog, password history (nested Angular dialog), and attachment downloads with the emergency-access id.
- Visual comparison of the subtitles, avatar cell, badges and menu trigger. A real fingerprint confirm. The u03 smoke test with the flag off and on.

## Validation (batch 1)

- Jest: 26/26 tests in `src/react/settings` pass. tsc and eslint are clean for the new files.
- An angular-parity-reviewer run found no must-fix gaps. One gap was fixed: the access-check ordering, so the form and table no longer flash before the redirect.
- Flags: `sponsored-families` and `data-recovery` were added to `reactRoutes` in `apps/web/config/development.json`.
- Pre-existing and unrelated: tsc reports 2 errors in `oss-routing.module.spec.ts` (lines 51 and 58). That file was not touched.

## Quirks kept / intentional differences

- Kept: a row pending deletion has no menu trigger. The resend item stays hidden until the policy check resolves. The form resets to null. The event-log Download button has no loading state.
- Different: the last breadcrumb is `active` (not a link), the same as in earlier React settings pages. The bit-select `name` attribute is dropped. The self-sponsor check is synchronous (Angular's was async and briefly pending). With a null account email, Angular's validator threw; React shows no error.
- Vault links use hash hrefs (`#/vault?...`) plus `navigate()`. The web app uses hash routing.

## Needs manual QA

- The Select placeholder after reset.
- The timing of error display compared with `bit-error`.
- `formatCurrency` compared with `CurrencyPipe` in other locales.
- How the menu, dialog and toast look.
- A side-by-side smoke test with the u03 Playwright suite (flag off and flag on). It was not run in this session.
