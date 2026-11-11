# u20-lock-and-keys

Status: **done** (2026-11-05). Packages a–f are implemented and source-validated: a (`#/lock`),
b (`#/set-initial-password`), c (`#/change-password`), d (`#/remove-password`), e
(`#/confirm-key-connector-domain`) and f (`#/login-initiated`). Manual QA is still pending (see each
package's "Needs manual QA").

## Package a — `#/lock` complete (2026-11-05)

Ported the web lock screen to `apps/web/src/react/auth/lock.tsx`:

- Active-account changes, account subtitle, loading state and unlock-option refresh.
- Master-password unlock, decrypted-key verification and password-policy evaluation.
- WebAuthn PRF availability, unlock, cancellation and error handling.
- The complete post-unlock sequence: device trust, encrypted migrations, unlocked messaging,
  blocking web sync, asymmetric-key regeneration and vault navigation.
- No-unlock-option forced logout and confirmed user logout.

The route uses the `lock` React-route id, keeps `LockComponent` as its flag-off rollback, retains
`lockGuard()` and the existing anonymous-layout data, and is enabled in
`apps/web/config/development.json`.

### Package-a parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

The port intentionally specializes the shared multi-client Angular component to the web client:
web unlock options expose master password and WebAuthn PRF, while PIN and biometrics remain in the
Angular component used by browser and desktop clients. Account-change cancellation, one-shot
non-master continuation, unlock-option polling, policy failure fail-open behavior, migration
failure fail-open behavior and the blocking web sync are retained.

The React Button supplies shared `tw-gap-2` passkey-icon spacing where Angular uses `tw-mr-1`; this
is a low visual variance to check manually.

Validation:

- Package-a RTL: **10/10 passed**.
- Lock/routing/adjacent-auth regression selection: **5 suites, 59 tests passed**.
- React-route flag-on/flag-off rollback contract: **7/7 passed**.
- Full web Jest: **259 suites, 3,913 tests, 12 snapshots passed**.
- Touched-file ESLint: **passed with no errors**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-a errors; the repository still has
  unrelated existing spec/type errors.

Needs manual QA:

- Compare flag-off/flag-on `#/lock` for initial loading, subtitle, autofocus, password visibility,
  invalid/valid master password, button loading and logout confirmation.
- Exercise PRF availability, successful unlock, cancellation and missing-credential errors against
  a real WebAuthn-capable account.
- Confirm the post-unlock full sync and weak-master-password redirect behavior with live policy data.

## Package b — `#/set-initial-password` complete (2026-11-05)

Ported the authenticated initial-password route to
`apps/web/src/react/auth/set-initial-password.tsx`:

- Preserved the blocking full sync, active-account snapshot, force-password-reason lookup and all
  four user classifications.
- Preserved query-parameter/fallback SSO identifier resolution, reset-password auto-enrollment and
  master-password policy loading, including the source error toast and the TDE-offboarding policy
  shortcut.
- Preserved account-encryption-v2 and legacy JIT password initialization. The legacy compatibility
  path still derives the master key/hash in the route and uses the old request shape while
  `EnableAccountEncryptionV2JitPasswordRegistration` is off.
- Preserved the TDE Manage Account Recovery and trusted-device offboarding service paths, success
  toasts, logout reasons and destination routes.
- Preserved the untrusted-device terminal warning and confirmed logout.

The route uses the `set-initial-password` React-route id, retains `SetInitialPasswordComponent` as
its flag-off rollback, keeps `authGuard`, `maxWidth: "lg"` and `LockIcon`, and is enabled in
`apps/web/config/development.json`. The shared Angular `InputPasswordComponent` remains mounted
through `AngularComponentHost`; replacing that shared form belongs with the remaining Unit 20
password consumers and is not required to move this route's orchestration.

### Package-b parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

Mappings used:

- Angular component/template to a React function component and JSX.
- Component fields to `useState`; one-shot query/account values and submit callbacks to stable refs.
- RxJS snapshots to `firstValueFrom` inside the guarded initialization effect.
- Router navigation/query params to the React navigation adapter.
- Angular DI to the shared bridge service locator.
- Angular inputs/outputs to `AngularComponentHost` input and callback maps.

Quirks intentionally retained:

- A missing/unknown force-password reason navigates to root for `None`; an unexpected type still
  reports the source validation error and leaves the submitting state set.
- Credential assertions remain outside the service `try/catch`, matching the source failure and
  loading behavior for impossible/incomplete state.
- Organization-info failure shows a generic toast and still renders the password form with the
  incomplete org state, as Angular does.
- TDE offboarding logs out with `setInitialPassword` and navigates to root instead of going directly
  to the vault.

Validation:

- Package-b RTL: **9/9 passed**.
- Set-initial-password/lock/SSO/2FA/registration-finish regression selection: **5 suites, 81 tests
  passed**.
- Full web Jest: **260 suites, 3,922 tests, 12 snapshots passed**.
- React-route flag-on/flag-off rollback contract: **7/7 passed**.
- Touched-file ESLint and `git diff --check`: **passed**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-b errors; the repository still has
  unrelated existing spec/type errors.
- The OSS webpack build compiles the package-b module and emits assets, then fails on eight existing
  errors in `lock.tsx` and billing files; none point to package-b files.

Needs manual QA:

- Compare flag-off/flag-on `#/set-initial-password` for the spinner, JIT/TDE titles and subtitles,
  auto-enrollment warning, password policy messages, button labels/loading and logout confirmation.
- Exercise account-encryption-v2 on/off against compatible cloud and self-hosted servers and verify
  the two JIT success toasts and vault navigation.
- Exercise Manage Account Recovery plus trusted/untrusted TDE offboarding with live organization
  policy data, including the post-password logout and root redirect.

## Package c — `#/change-password` complete (2026-11-05)

Ported the authenticated forced/standalone password-change route to
`apps/web/src/react/auth/change-password.tsx`:

- Preserved active-account lookup, joined/invited organization policy resolution and force-set
  reason lookup.
- Preserved the admin-reset and weak-password anon-layout variants, warning visibility and forced
  flow logout action.
- Preserved standard password change, account-recovery temporary-password replacement and optional
  user-key rotation dispatch.
- Preserved invalid-current-password handling, generic error handling, success feedback,
  password-change logout, optional root navigation and browser-extension popout follow-up.
- Preserved confirmed logout cleanup for pending organization invites and the web deep-link state.

The route uses the `change-password` React-route id, keeps `ChangePasswordComponent` as its
flag-off rollback, retains `authGuard` and `LockIcon`, and is enabled in
`apps/web/config/development.json`. The shared Angular `InputPasswordComponent` remains mounted
through `AngularComponentHost`, matching package b and the existing React password-settings page.

### Package-c parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

Mappings used:

- Angular component/template to a React function component and JSX.
- Component fields to `useState`; account, user id and force reason needed by async callbacks to a
  stable ref.
- RxJS snapshots to `firstValueFrom` inside the guarded initialization effect.
- Router navigation to the React navigation adapter and Angular DI to the shared service locator.
- Angular form inputs/outputs to `AngularComponentHost` input and callback maps.

Quirks intentionally retained:

- User-key rotation emits no success toast and does not log out; the settings page continues to
  own any surrounding reaction to the shared flow.
- Admin-forced reset suppresses the generic change-password warning, while weak-password and
  voluntary flows show it.
- The web service decides whether post-change navigation goes to root and optionally closes an
  extension popout, even though the web client normally returns false and has no popout hook.
- Initialization errors remain uncaught, matching the source component.

Validation:

- Package-c RTL: **8/8 passed**.
- Change-password/lock/set-initial-password/login/new-device/2FA regression selection: **6 suites,
  90 tests passed**.
- Change-password service and React-route rollback selection: **3 suites, 41 tests passed**.
- Full web Jest: **261 suites, 3,930 tests, 12 snapshots passed**.
- Touched-file ESLint and `git diff --check`: **passed**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-c errors; the repository still has
  unrelated existing spec/type errors.

Needs manual QA:

- Compare flag-off/flag-on `#/change-password` for loading, forced-flow titles/subtitles, warning,
  password fields, policy validation, inline buttons and loading state.
- Exercise normal and weak-password changes, admin account-recovery follow-up and invalid current
  password against live accounts; verify logout and the next-login destination.
- Exercise the optional user-key rotation path from settings to confirm the hosted form and shared
  web service continue to coordinate correctly.

## Package d — `#/remove-password` complete (2026-11-05)

Ported the authenticated Key Connector conversion route to
`apps/web/src/react/auth/remove-password.tsx`:

- Preserved active-account lookup, missing-account logging and root redirection.
- Preserved the blocking full sync, managing-organization lookup, missing-organization logging and
  root redirection.
- Preserved organization and Key Connector hostname presentation, including the domain tooltip.
- Preserved Key Connector user migration, success feedback and root navigation.
- Preserved confirmed organization departure, cancellation, success feedback and root navigation.
- Preserved source error-message extraction for both conversion and departure failures.

The route uses the `remove-password` React-route id, keeps `RemovePasswordComponent` as its flag-off
rollback, retains `authGuard` and the existing anonymous-layout title/icon data, and is enabled in
`apps/web/config/development.json`.

### Package-d parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

Mappings used:

- Angular initialization to a StrictMode-safe React effect and RxJS account snapshot.
- Angular router navigation to the React navigation adapter and Angular DI to the shared service
  locator.
- Angular buttons and icon-button tooltip to the corresponding React component-library controls.
- `bitAction` promise handling to React async button actions, preserving per-action loading and
  retry behavior.

Quirks intentionally retained:

- Initialization failures other than the two expected missing-data cases remain uncaught, matching
  the source component.
- A missing account skips sync and organization lookup; a missing organization occurs only after
  the blocking full sync.
- Non-`Error` action failures display the generic error title with an empty message.
- Canceling organization departure performs no follow-up action or navigation.

Validation:

- Package-d RTL: **8/8 passed**.
- Remove-password/lock/set-initial-password/change-password/Angular-source/React-route regression
  selection: **6 suites, 56 tests passed**.
- Full web Jest: **262 suites, 3,938 tests, 12 snapshots passed**.
- Touched-file ESLint and `git diff --check`: **passed**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-d errors; the repository still has
  unrelated existing spec/type errors.

Needs manual QA:

- Compare flag-off/flag-on `#/remove-password` for loading, organization/domain text, tooltip,
  full-width actions and action loading states.
- Exercise successful and failed Key Connector migration against a live managing organization.
- Exercise confirmed, canceled and failed organization departure and verify the resulting toast and
  root navigation behavior.

## Package e — `#/confirm-key-connector-domain` complete (2026-11-05)

Ported the unguarded Key Connector domain-confirmation route to
`apps/web/src/react/auth/confirm-key-connector-domain.tsx`:

- Preserved active-account resolution and the message-based Key Connector error logout used when
  no user id is available.
- Preserved confirmation-state lookup and the reasoned logout used when its required parameters
  are missing.
- Preserved organization confirmation-detail lookup, organization/domain presentation and the
  domain-only compatibility fallback for old self-hosted servers, including its warning and dynamic
  page title.
- Preserved Key Connector conversion, both success messages, the blocking full sync, the `loggedIn`
  message and root navigation in source order.
- Folded in the web wrapper's pre-navigation behavior: a stashed organization invite and its accept
  redirect are cleared after conversion, while unrelated login redirects remain untouched.
- Preserved user-initiated logout when confirmation is declined.

The route uses the `confirm-key-connector-domain` React-route id, keeps the web
`ConfirmKeyConnectorDomainComponent` wrapper as its flag-off rollback, retains the intentionally
empty guard list and existing anonymous-layout title/icon data, and is enabled in
`apps/web/config/development.json`.

### Package-e parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

Mappings used:

- The base Angular component and web wrapper to one web-specific React route component.
- Angular initialization to a StrictMode-safe effect and RxJS snapshots.
- Component fields to React state and the resolved user id to a ref shared by async actions.
- Angular router navigation to the React navigation adapter and Angular DI to the shared service
  locator.
- Angular buttons, action handling, spinner and icon-button tooltip to their React component-library
  equivalents.

Quirks intentionally retained:

- The route remains unguarded. With no active account it sends the source `logout` message and
  remains on the loading UI because there is no user id for `LogoutService`.
- Missing confirmation state also remains on the loading UI after reasoned logout.
- Failure of the confirmation-details endpoint is fail-open for old self-hosted servers; all later
  conversion, sync, invite-cleanup and navigation failures still propagate through the action.
- An empty organization name follows the source's domain-only display/toast behavior without the
  compatibility title override, which is reserved for a nullish result.

Validation:

- Package-e RTL: **9/9 passed**.
- Confirmation/SSO/2FA/routing/React-route regression selection: **5 suites, 67 tests passed**.
- Full web Jest: **263 suites, 3,947 tests, 12 snapshots passed**.
- Touched-file ESLint and `git diff --check`: **passed**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-e errors; the repository still has
  unrelated existing spec/type errors.

Needs manual QA:

- Compare flag-off/flag-on `#/confirm-key-connector-domain` for loading, organization-aware and
  legacy domain-only copy, title override, hostname, tooltip and action loading states.
- Exercise successful conversion against current and old self-hosted servers and verify toast,
  sync, login messaging and navigation order.
- Exercise missing account/state, canceled confirmation, stashed-invite cleanup and preservation of
  an unrelated login redirect with live session state.

## Package f — `#/login-initiated` complete (2026-11-05)

Ported the TDE decryption-options route to `apps/web/src/react/auth/login-decryption-options.tsx`:

- Preserved the two active-account snapshots, the missing-email error toast, the `missingEmailError`
  logout and the root redirect, which leaves the page in its loading state.
- Preserved the remember-device default from device-trust state (falling back to `true`) and the
  persisted value on every change. Only the latest failed write is reported, later toggles still
  persist, and a failure that settles after the page is left is dropped, matching `switchMap` plus
  `takeUntilDestroyed`.
- Preserved new-user versus existing-untrusted-device classification and both anonymous-layout
  title/subtitle pairs, plus the approval options and the `or` separator rules.
- Preserved the shared-unlock bootstrap for existing users: the first `Unlocked` status trusts the
  device, re-enables unlock sharing and navigates to the vault; later emissions are ignored.
- Preserved the unlock-sharing choice that is written before every approval navigation (other device,
  master password with `from=login-initiated`, admin approval) and before JIT account creation. An
  untrusted device turns off both allow-sharing directions.
- Preserved JIT provisioning for both `PM27279_V2RegistrationTdeJit` branches. SDK v2 does org keys,
  TDE registration, the V1-state rejection, the cryptographic-state write, the device key and the
  unlock. Legacy does the existing-key guard, key-pair creation, state write before unlock, account
  keys post, reset-password enrollment and optional device trust. Both show the two success toasts,
  run the web service's invite cleanup and navigate to the vault.
- Preserved confirmed logout with the `userInitiated` reason and root redirect.

The route uses the `login-initiated` React-route id, keeps `LoginDecryptionOptionsComponent` as its
flag-off rollback, retains `tdeDecryptionRequiredGuard()` and the `DevicesIcon` page icon, and is
enabled in `apps/web/config/development.json`.

### Package-f parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

The review closed two low gaps in the earlier partial port: late remember-device write failures after
unmount are no longer reported, and the remember-device form suppresses native submission as
Angular's `formGroup` directive does.

Mappings used:

- The shared multi-client Angular component to a web-specific React route component. Browser
  `/tabs/vault` navigation and the desktop `redrawMenu` message are dropped because the client type
  is always web.
- The reactive form control to React state plus a ref read by async actions. The `valueChanges`
  subscription becomes an explicit persist-on-set with a revision counter and mounted guard.
- The `authStatusFor$` subscription to `useObservable`, with a handled-once ref for `take(1)` and
  StrictMode. Stream errors are logged and contained.
- `bitAction` on Continue to the React async button action. The other buttons stay plain click
  handlers, as in the source.
- Angular router navigation to the React navigation adapter and Angular DI to the shared service
  locator.

Quirks intentionally retained:

- A failed SSO-identifier or auto-enroll lookup reports its error. Reading `.id` from the undefined
  status then reports a second error through the outer catch, and the Continue button still renders.
- A `getShouldTrustDevice` failure is outside the guarded block, so the page stays loading, as in
  the source.
- Shared-unlock trust/navigation that has already started finishes even if the page is left. The
  source's `defer` promise is not cancelled either.
- JIT success and shared-unlock success navigate to `/vault`, not root.

Validation:

- Package-f RTL: **18/18 passed** (15 existing, plus unmounted write failure, native-submit
  suppression and missing SSO identifier). The unmount test was mutation-checked against the
  unguarded handler.
- Decryption-options/SSO/2FA/login-with-device/lock/web-service regression selection: **6 suites, 93
  tests passed**.
- React-route flag-on/flag-off rollback contract: **7/7 passed**.
- Full web Jest: **264 suites, 3,965 tests, 12 snapshots passed**.
- Touched-file ESLint, Prettier and `git diff --check`: **passed**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-f errors; the repository still has
  unrelated existing spec/type errors.

Needs manual QA:

- Compare flag-off/flag-on `#/login-initiated` for the spinner, both title/subtitle pairs,
  remember-device checkbox and hint, approval-option combinations with the `or` separator, Continue
  loading state and logout confirmation.
- Exercise JIT TDE provisioning with `PM27279_V2RegistrationTdeJit` on and off against a live SSO
  organization with remember-device checked and unchecked. Verify the toasts, invite cleanup,
  device trust and vault landing.
- Exercise each existing-user approval path and confirm the unlock-sharing settings written for
  trusted and untrusted choices.
- Exercise shared-unlock bootstrap from a second client while the page is open.
