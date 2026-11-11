# u19-auth-login

Status: **done** (2026-11-05). Packages a–g are implemented and source-validated: a (`#/login`),
b (`#/login-with-passkey`), c (`#/login-with-device`, `#/admin-approval-requested`), d (`#/sso`,
`#/sso-login-failed`), e (`#/2fa` with its provider screens), f (`#/device-verification`) and g
(`#/authentication-timeout`). Manual QA is still pending (see each package's "Needs manual QA").

## Package a — `#/login` complete (2026-11-04)

Ported the primary and `secondary` outlet to `apps/web/src/react/auth/login.tsx`:

- Email entry, remembered-email persistence, query-email prefill and validation.
- SSO-required cache behavior, passkey/SSO actions and disabled-action tooltips.
- Open-organization-invite title, domain pre-check and invalid-link routing.
- Master-password entry, prelogin-data prefetch, known-device detection and login-with-device.
- Password authentication outcomes: legacy encryption, 2FA, device verification, SSO, successful
  login, invite-policy forced password change, and host-specific invalid-password errors.
- Back/forward in-place state transitions, focus, password reset and environment-change refresh.
- Registration-disabled create-account content in the `secondary` outlet.

Both children use the `login` React-route id, retain `LoginComponent` and
`LoginSecondaryContentComponent` as flag-off fallbacks, and leave the Angular environment-selector
outlet in place. The id is enabled in `apps/web/config/development.json`.

RTL coverage is in `login.spec.tsx` (19 scenarios). The original login page had no direct component
spec; the new suite characterizes the behavior from the Angular source and covers initialization,
forms, invite handling, SSO enforcement, device recognition, history, environment changes,
authentication results, server errors, policy enforcement and the secondary outlet.

### Package-a parity review

Verdict: **PARITY** by source review after fixes. No high or medium differences remain.

Fixed during review:

- **High:** password entry did not reset the password control to untouched, which could show a
  required-password error immediately after Enter or back/forward navigation.
- **Medium:** an unchanged server-rejected password could be submitted again. The inline server
  error now remains until the password is edited or the environment changes.
- **Medium:** back navigation waited for the open-invite title lookup before showing email entry.
  The UI state now changes before that lookup, matching Angular ordering.

Quirks kept:

- A query email is prefilled when it merely contains `@`; full validation waits for Continue.
- Continue pushes a history entry before validation, including invalid attempts.
- Unexpected invite-domain failures show an error but fail open to password entry.
- The known-device lookup runs during initialization and again on password entry.
- SSO-required tracking captures only the first cache value.
- Incorrect credentials are detected from the server-message substring.
- Policy-evaluation errors log and fail open.
- Both form steps stay mounted and switch with `tw-hidden`.

Low/manual visual difference to check: the React Button supplies shared `tw-gap-2` icon spacing,
while Angular gives the passkey/provider icons `tw-mr-1`.

Validation:

- Package-a RTL: **19/19 passed**.
- Auth/routing regression selection: **7 suites, 86 tests passed** before the final four package-a
  regressions were added; the final focused package suite passes all 19 tests.
- Full web Jest: **251 suites, 3,810 tests, 12 snapshots passed**.
- Touched-file ESLint: **passed with no errors**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-a errors; the repository still has
  unrelated existing spec/type errors.
- Commercial-dev webpack emitted the package and then failed type checking on the same four
  pre-existing Unit 17 billing errors in `billing-history.tsx`, `pricing-card.tsx`, and
  `self-hosted-subscription.tsx`. No package-a file appeared in the errors.
- The route-specific Playwright smoke could not start its local HTTPS server because listening on
  `0.0.0.0:8091` is rejected with `EPERM` in the managed workspace.

Needs manual QA:

- Compare flag-off/flag-on `#/login` visually, including passkey/provider icon spacing.
- Native Enter on email and remember-email, and disabled SSO-required action tooltips/
  `aria-describedby`.
- Browser back/forward focus, password reset, password-manager and autofill interaction.
- Environment switching while the inline invalid-password error is displayed.
- Query-error auto-progress, open-invite, known-device and successful/failed login flows against a
  real identity server.

## Package b — `#/login-with-passkey` complete (2026-11-04)

Ported `LoginViaWebAuthnComponent` to
`apps/web/src/react/auth/login-with-passkey.tsx` and switched the route through the existing
`reactRoute()` rollback flag:

- Automatic WebAuthn assertion-options lookup, native credential assertion and identity login.
- Loading, assertion-failed and retry states, including the security-key/warning layout icons.
- Unsupported passkey-plus-2FA handling with the existing localized validation error.
- Conditional `LoginSuccessHandlerService` execution when the passkey decrypted a user key.
- Client-specific success routes and browser-extension `autoClosePopout` messaging/close behavior.
- Configurable trouble-login copy, description alignment and alternate-login navigation.

The `login-with-passkey` React-route id retains `LoginViaWebAuthnComponent` as its flag-off fallback,
keeps the Angular environment-selector outlet, and is enabled in
`apps/web/config/development.json`.

RTL coverage is in `login-with-passkey.spec.tsx` (9 scenarios). The Angular component had no direct
spec, so the suite characterizes its source behavior: one-time initialization, presentation flags,
assertion failure/retry, 2FA rejection, key-dependent success handling, client routing, identity and
unexpected login errors, browser-popout completion and alternate-login navigation.

### Package-b parity review

Verdict: **PARITY** by source review after fixes. No high or medium differences remain.

Fixed during review:

- **Medium:** the first React version read `autoClosePopout` from live query params on retry. Angular
  snapshots it once in `ngOnInit`; React now snapshots it once on initial render too.

Intentional low markup variance:

- The final body-typography wrapper is a `div` instead of Angular's `p`. The shared React `Link`
  renders a `div` internally, so using a `p` creates invalid `<p><a><div>` nesting and React
  hydration warnings. Typography, spacing, centering, link semantics and visible output are kept.

Quirks kept:

- Credential assertion starts immediately and intentionally floats from initialization/retry.
- Assertion-option and browser-assertion errors are passed through verbatim to `showError`.
- Identity login failures replace their server detail with `invalidPasskeyPleaseTryAgain`; other
  login failures are logged without validation copy.
- A successful login calls the success handler only when `userKey$` emits a key.
- Retry can overlap a still-running authentication attempt, as in Angular.

Mappings used: component class/template to JSX; component fields to `useState`/`useRef`; `OnInit` to
an effect; DI tokens to `useService`; router snapshot/navigation to `useQueryParams`/`useNavigate`;
the async `userKey$` read remains `firstValueFrom`; `*ngIf` to conditional JSX.

Validation:

- Package-b RTL: **9/9 passed**.
- React auth regression suite: **8 suites, 99 tests passed**.
- Login/passkey/routing selection: **3 suites, 30 tests passed**.
- Full web Jest: **252 suites, 3,819 tests, 12 snapshots passed**.
- React-route rollback tests: **7/7 passed**, including flag-off Angular fallback.
- Touched-file ESLint: **passed with no errors**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-b errors; the repository still has
  unrelated existing spec/type errors.
- Commercial-dev webpack emitted the package and then failed type checking on the same four
  pre-existing Unit 17 billing errors in `billing-history.tsx`, `pricing-card.tsx`, and
  `self-hosted-subscription.tsx`. No package-b file appeared in the errors.

Needs manual QA:

- Compare flag-off/flag-on `#/login-with-passkey` loading and failure states visually.
- Exercise native passkey selection, cancellation, invalid credentials and retry against an
  identity server.
- Confirm decrypted and non-decrypted passkey login behavior with real accounts.
- Confirm browser-extension `autoClosePopout=true` reopens the popup and closes the popout; the web
  React route preserves this shared-component behavior but cannot exercise extension chrome.
- Route-specific Playwright remains unavailable in the managed workspace because its HTTPS server
  cannot bind `0.0.0.0:8091` (`EPERM`).

## Package c — `#/login-with-device` and `#/admin-approval-requested` complete (2026-11-04)

Ported the shared `LoginViaAuthRequestComponent` to
`apps/web/src/react/auth/login-via-auth-request.tsx`, with route-specific React entry points for the
standard device request and admin approval flows:

- New and cached standard auth requests, fingerprint generation, access-code caching, SignalR
  connection and the 12-second resend action.
- Login-email/active-account fallback, missing-email error handling and SSO-authenticated return
  routing.
- Pending, denied, missing and approved request handling for both standard and admin requests.
- Unauthenticated auth-request login with two-factor/success navigation.
- Authenticated shared-user-key decryption, one-time admin-request cleanup, device trust and login
  success handling.
- Web, browser and non-web notification/help variants, including the device-management URL.
- Hub and view-cache cleanup on route teardown.

The `login-with-device` and `admin-approval-requested` React-route ids retain
`LoginViaAuthRequestComponent` as their flag-off fallback. Each React route recreates the original
component-scoped `LoginViaAuthRequestCacheService`, and both ids are enabled in
`apps/web/config/development.json`.

RTL coverage is in `login-via-auth-request.spec.tsx` (13 scenarios). The Angular component had no
direct spec, so the suite characterizes new, missing-email, resend, cached, denied, approved,
two-factor, SSO trusted-device, client-presentation, new/pending/denied/already-approved admin and
teardown behavior.

### Package-c parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

Intentional low markup variance:

- The non-web notification wrapper is a typography `div` instead of Angular's `p`. The shared React
  `Link` renders a `div` internally, so a `p` would create invalid `<p><a><div>` nesting and React
  hydration warnings. The copy, link, alignment and typography are retained.

Quirks kept:

- Standard request and pending-request resend buttons appear from independent 12-second timers;
  repeated attempts may leave multiple timers running.
- Unexpected request-creation failures are logged while the pending screen remains visible.
- A missing admin-flow email first shows the missing-email toast/navigation and then attempts the
  new request, which logs the missing email, matching Angular's fall-through.
- Admin initialization deliberately reads the active-account stream multiple times, as the source
  does; an account change between reads can change the email used by the request.
- The approval push listener sets loading before processing and relies on successful navigation to
  remove the route rather than resetting loading.
- A missing/not-found standard response becomes the source's generic
  `Auth request response not generated` log rather than immediately creating a replacement.

Mappings used: component class/template to JSX; component fields to state/refs; constructor and
`OnInit` subscriptions to effects with cleanup; component-scoped provider to
`reactComponentProviders`; RxJS state to `firstValueFrom`/`useObservable`; the SignalR event stream
remains an explicit subscription; router navigation to `useNavigate`; `*ngIf` to conditional JSX;
Angular buttons/links/icons to the React component library.

Validation:

- Package-c RTL: **13/13 passed**.
- Auth/routing regression selection: **6 suites, 60 tests passed**.
- Full web Jest: **253 suites, 3,832 tests, 12 snapshots passed**.
- React-route rollback/host tests: **2 suites, 12 tests passed**; the host suite retains its existing
  React `act(...)` teardown warnings.
- Touched-file ESLint: **passed with no errors**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-c errors; the repository still has
  unrelated existing spec/type errors.
- OSS development webpack emitted the package and then failed type checking on the same four
  pre-existing Unit 17 billing errors in `billing-history.tsx`, `pricing-card.tsx`, and
  `self-hosted-subscription.tsx`. No package-c file appeared in the errors.

Needs manual QA:

- Compare flag-off/flag-on loading, standard pending, resend and admin pending screens visually.
- Exercise new, resumed, denied and approved device requests against a real identity and SignalR
  server, including the 12-second resend timing.
- Exercise SSO trusted-device and admin approval through user-key decryption, device trust and vault
  navigation with a real account.
- Confirm web/browser/desktop notification variants and the device-management external link. The
  web routes were migrated; browser and desktop continue using the Angular fallback.
- Route-specific Playwright remains unavailable in the managed workspace because its HTTPS server
  cannot bind `0.0.0.0:8091` (`EPERM`).

## Package d — `#/sso` and `#/sso-login-failed` complete (2026-11-04)

Ported `SsoComponent` (libs/auth) to `apps/web/src/react/auth/sso.tsx` and the web-only
`SsoLoginFailedComponent` to `apps/web/src/react/auth/sso-login-failed.tsx`:

- `#/sso` pre-authentication: query/state email lookup, claimed-domain auto-submit, stored-identifier
  prefill, integration `identifier` auto-submit, and delegated-client PKCE values (`clientId`,
  `redirectUri`, `state`, `codeChallenge`) with the invalid-client-type error.
- Pre-validation, `ssoHandOff` document cookie, code-verifier/challenge and state generation,
  `_identifier=` state suffix, and the exact `/connect/authorize` URL launched in the same window.
- IdP callback: one-time verifier/state reset, state verification, PKCE code exchange and routing to
  `2fa`, `confirm-key-connector-domain`, TDE (`login-initiated` or `closeWindow`, with offboarding and
  reset-permission force-set-password reasons), `set-initial-password`, or `lock`.
- Login error logging and the Key Connector error toast; manual-submit errors via
  `ValidationService`, auto-submit errors back to `/login`.
- `#/sso-login-failed`: `kind` → `getSsoLoginFailedUi` (reused unchanged) for anon-layout chrome and
  body copy; unknown/missing kinds redirect to `/login`; Return-to-login link.

The `sso` React-route id is the `#/sso` primary child and keeps `SsoComponent` as its flag-off
fallback plus the Angular environment-selector outlet. The `sso-login-failed` id keeps
`SsoLoginFailedComponent` and `unauthGuardFn()`. Both ids are enabled in
`apps/web/config/development.json`.

RTL coverage: `sso.spec.tsx` (19 scenarios) and `sso-login-failed.spec.tsx` (5 scenarios). Neither
Angular component had a direct spec; the suites characterize stored-identifier prefill/autofocus,
empty submit, the full authorize URL, environment-driven redirect URI, manual and auto-submit
failures, claimed-domain lookup (hit, 404, other error), delegated-client PKCE, state mismatch,
successful code exchange, 2FA, key-connector confirmation, both TDE branches, null TDE option,
set-initial-password, Key Connector error, and every failed-login variant and redirect.

### Package-d parity review

Verdict: **PARITY** by source review after fixes. No high or medium differences remain.

Fixed during review:

- **Medium:** the first React version treated a `null` `trustedDeviceOption` as TDE-enabled. Angular
  checks truthiness before its `!== undefined` helper, so `null` follows the non-TDE path; React now
  matches, with a regression test.

Omitted dead code: Angular's `submitSso(returnUri, includeUserIdentifier)` parameters are never
passed by any caller, so the `_returnUri` state suffix and `getSsoUserIdentifier()` branch were not
ported (user-to-SSO linking lives in `LinkSsoService`).

Quirks kept:

- `loggingIn` is never reset after a failed code exchange, a failed auto-submit, or a claimed-domain
  submit, so the spinner remains (Angular identical).
- Empty submit returns silently without marking the field touched (`bitSubmit` does not touch).
- An invalid delegated `clientId` throws from initialization as an unhandled rejection, as from
  Angular's async `ngOnInit`.
- Each global-environment emission overwrites the redirect URI, including one supplied by a
  delegating client, as the constructor subscription does.
- Auto-submit detection reads the current `identifier` query param at submit time.
- The failed-login body renders empty until initialization sets it; invalid kinds flash the
  Return button before redirecting.

Intentional low markup variance: the identifier input gets `id="identifier"` from `controlId` so the
React `FormField` label is associated; Angular's form field associates it internally.

Mappings used: component fields to refs (`redirectUri`, `state`, `codeChallenge`, `clientId`,
`email`) and state (`loggingIn`, identifier); `FormControl` + `Validators.required` to
`useControlState`; `[bitSubmit]`/`bitFormButton` to `SubmitForm`/`formButton`; `*ngIf` re-creation
of the `appAutofocus` input to a conditionally mounted child with `useAutofocus`; constructor
environment subscription to `useObservable` plus an effect; `ngOnInit` to a one-time effect;
`routerLink` to an anchor `Button` with `useNavigate`.

Validation:

- Package-d RTL: **24/24 passed** (19 + 5).
- Full web Jest: **255 suites, 3,856 tests, 12 snapshots passed**.
- React-route rollback/host tests: **2 suites, 12 tests passed**.
- Touched-file ESLint and Prettier: **passed with no errors or warnings**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-d errors; the repository still has
  unrelated existing spec/type errors.
- OSS development webpack emitted the package and then failed type checking on the same four
  pre-existing Unit 17 billing errors in `billing-history.tsx`, `pricing-card.tsx`, and
  `self-hosted-subscription.tsx`. No package-d file appeared in the errors.
- Route-specific Playwright was not run; its HTTPS server cannot bind `0.0.0.0:8091` (`EPERM`) in the
  managed workspace. The smoke manifest already covers `#/sso` and `#/sso-login-failed`.

Needs manual QA:

- Compare flag-off/flag-on `#/sso` (form and spinner) and both `#/sso-login-failed` variants visually.
- Run a real IdP round trip on web: identifier entry, claimed-domain auto-redirect,
  `?identifier=` integration links, callback exchange and each post-login destination (lock, 2FA,
  TDE, set-initial-password, key-connector domain confirmation).
- Exercise browser/desktop/CLI delegated SSO through web (`clientId`/`redirectUri`/`state`/
  `codeChallenge`) and confirm the `ssoHandOff` cookie reaches `sso-connector.html`.
- Confirm the staged-org-user invite and no-seats redirects from `WebLoginComponentService` land on
  the React failure page with the right chrome.

## Package e — `#/2fa` and its provider screens complete (2026-11-04)

Ported `TwoFactorAuthComponent` (libs/auth), its five provider children and the
`TwoFactorOptionsComponent` dialog to `apps/web/src/react/auth/two-factor-auth.tsx`:

- Page: cached token/remember/provider restore, default-provider selection (including the
  client-gated `webAuthnResponse` route param), provider data, per-provider anon-layout subtitle and
  icon, popup-width hooks, Duo launch action, and the authentication-session-timeout redirect.
- Submit: form path (`required`, `updateOn: "submit"`, trimmed token) and programmatic Duo/WebAuthn
  path (empty-token toast), cache-before-submit, `TokenTwoFactorRequest`, invalid-code toast.
- Post-login routing: legacy-encryption stop, login success handler, org SSO identifier, key
  connector domain confirmation, SSO-only TDE (offboarding and reset-permission reasons,
  `login-initiated`), `set-initial-password`, single-action popout close, and `lock` /
  `change-password` / `vault` with the `identifier` query param.
- Providers: Authenticator (text, keyup cache, paste-to-submit), Email (one-time send guarded by its
  view cache, resend with toast, lost-session toast), YubiKey (password input, native Enter submit),
  Duo (result stream submits, direct launch or extension popout, missing-URL toast) and WebAuthn
  (connector iframe with ready/error/success callbacks and a 500 ms auto start, the new-tab fallback
  and route-param response, teardown).
- Options dialog: supported providers sorted by `sort`, provider illustrations, name/description,
  close-with-type and cancel. Choosing a provider re-caches it and resets the form.
- Remember checkbox hidden for the Duo popout and the WebAuthn new-tab flows; "Select another
  method" only with more than one provider; recovery opens `#/recover-2fa` on the web vault.

The `2fa` React-route id wraps the whole `#/2fa` route and keeps `TwoFactorAuthComponent` as its
flag-off fallback, with `unauthGuardFn()` and `TwoFactorAuthGuard` unchanged. The route's existing
children (a second `TwoFactorAuthComponent` and the environment selector) are kept as-is; neither
component has outlets, so they never rendered in Angular and do not render in React. The page cache
and the email cache are recreated per route through `reactComponentProviders`; both are keyed
`ViewCacheService` signals, so one route-scoped instance of each holds the same state the Angular
component- and child-scoped instances did. `TwoFactorAuthComponentCacheService` and
`TwoFactorAuthEmailComponentCacheService` are now exported from `@bitwarden/auth/angular` for this.
The id is enabled in `apps/web/config/development.json`.

RTL coverage is in `two-factor-auth.spec.tsx` (30 scenarios): initialization and caching, cached
restore, WebAuthn route-param selection, required validation, successful submit and caching,
rejected token, legacy encryption, lock/weak/admin-reset routes, key connector, both TDE reasons,
null trusted-device option in the SSO flow, set-initial-password, keyup cache and paste submit,
Enter submit, email send/resend, cached email and lost session, Duo direct launch and result
stream, missing Duo URL, Duo popout, WebAuthn iframe lifecycle, WebAuthn new-tab response, provider
switch and cancel, recovery link, session timeout, teardown, and the options dialog.

### Package-e parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

Quirks kept:

- The TDE check uses `trustedDeviceOption !== undefined` and the `sso=true` query param, so a `null`
  option counts as TDE in the SSO flow (unlike `#/sso`, which checks truthiness first).
- Any error from post-login handling or navigation is reported as `invalidVerificationCode`.
- Email init throws (unhandled) when providers or email provider data are missing.
- `sendEmail` drops overlapping requests; a failed send is only logged.
- Programmatic Duo/WebAuthn submissions do not show the form's loading state.
- The WebAuthn new-tab response submits with the route's `remember`; the iframe path uses the form's.
- Enter anywhere in the form clicks Continue for Authenticator/Email, including Enter on a focused
  secondary button, which still activates that button too.

Intentional low variances:

- Enter in an Authenticator/Email input calls `preventDefault` before clicking Continue. Angular
  relies on `bitSubmit` filtering the native implicit submit that follows; React's `SubmitForm`
  disables through state, so suppressing the implicit submit keeps the single submission.
- The Duo child reads `providerData?.AuthUrl`; Angular's `ngOnInit` would throw on missing provider
  data. Missing data now reaches the existing null-URL toast on launch instead of an unhandled error.
- `use2faRecoveryCode` is named `openRecoveryCode`: the React hooks lint rule reserves `use*`.
- Under React `StrictMode` (development only) the WebAuthn iframe is built, torn down and rebuilt.
- The token input gets `id="verificationCode"` so the React `FormField` label is associated.

Mappings used: component fields to state/refs (refs for values `submit` reads after awaits);
`FormBuilder` group to `useControlState` plus a touch counter for `updateOn: "submit"`;
`@ViewChild` continue button to a scoped DOM lookup; `@ViewChild` Duo child to a ref handle
(`useImperativeHandle`); `@Output` emitters to callbacks; `WINDOW` to the global `window`;
`ActivatedRoute` snapshot params/query to first-render `useParams`/`useQueryParams` (current query
for the `sso` check); `takeUntilDestroyed` subscriptions to effect subscriptions with cleanup;
`TwoFactorOptionsComponent.open` to the React `DialogService` with `TwoFactorOptionsDialog`;
`*ngIf` to conditional JSX keyed per provider so switching providers remounts the child.

Validation:

- Package-e RTL: **30/30 passed**.
- Angular two-factor-auth specs after the new exports: **4 suites, 29 tests passed**.
- Touched-file ESLint and Prettier: **passed with no errors or warnings**.
- `tsc -p apps/web/tsconfig.json --noEmit` and `tsc -p libs/auth/tsconfig.json --noEmit` report no
  package-e errors; the web project still has unrelated existing spec/type errors.
- Full web Jest: **256 suites, 3,865 tests, 12 snapshots**; every test passed. Two untouched suites
  (`link-sso.service.spec.ts`, `organization-free-trial-warning.component.spec.ts`) failed to start
  under the full parallel run and pass when rerun alone (**2 suites, 21 tests passed**).
- Route-specific Playwright was not run; its HTTPS server cannot bind `0.0.0.0:8091` (`EPERM`) in the
  managed workspace.

Needs manual QA:

- Compare flag-off/flag-on `#/2fa` visually for each provider, the options dialog and the loading
  spinner.
- Exercise each provider against a real identity server: authenticator, email (send, resend,
  reload with the cached sent state), YubiKey, Duo frameless via the `duoResult` BroadcastChannel,
  organization Duo, and WebAuthn through `webauthn-connector.html`.
- Confirm Enter/paste behavior with password managers, the remember checkbox, reload restoring the
  cached form, the authentication-timeout redirect and each post-login destination (SSO TDE,
  key connector, set-initial-password, lock, change-password).

## Package f — `#/device-verification` (new-device verification) complete (2026-11-05)

Ported `NewDeviceVerificationComponent` (libs/auth) to
`apps/web/src/react/auth/new-device-verification.tsx`:

- Verification-code field (`required`, `updateOn: "change"`, `appInputVerbatim` attributes).
- Continue disabled while the form is invalid; submit through `logInNewDeviceVerification`.
- Post-login routing: `/2fa` when two-factor is required (no success handler), otherwise
  `LoginSuccessHandlerService.run`, then `/change-password` for weak/admin-reset force-set
  reasons or `/vault`.
- Server errors as a `serverError` on the code control (`Invalid New Device OTP` →
  `invalidVerificationCode`, else `error_description`, else `errorOccurred`), marked touched so
  Enter submissions show it; cleared by the next value change.
- Paste: trimmed text replaces the value and submits the form directly, even while Continue is
  still disabled; blank pastes fall through to the native paste.
- Resend-code link (`POST /accounts/resend-new-device-otp`), aria-disabled while in flight, logs
  missing email/master-password hash or request failures.
- Client-specific back button (`NewDeviceVerificationComponentService.showBackButton()`, read once)
  with `history.back()`.
- Session-timeout redirect to `/authentication-timeout`, unsubscribed on teardown.

The `new-device-verification` React-route id is the route's `""` child and keeps
`NewDeviceVerificationComponent` as its flag-off fallback. The parent route's
`unauthGuardFn()`/`activeAuthGuard()` guards and anon-layout data (`EmailCodeSentIcon`,
`verifyYourIdentity`, `weDontRecognizeThisDevice`) are unchanged. The id is enabled in
`apps/web/config/development.json`. The web client uses the default component service (back
button shown).

RTL coverage is in `new-device-verification.spec.tsx` (14 scenarios). The Angular component had no
direct spec (only the default service has one), so the suite characterizes rendering and verbatim
attributes, the hidden back button, back navigation, vault / both change-password reasons / 2FA
routing, the invalid-OTP error and its clearing, server and fallback error copy, paste-to-submit,
blank paste, resend in flight, resend with missing credentials and the session-timeout redirect
with teardown.

### Package-f parity review

Verdict: **PARITY** by source review. No high or medium differences remain. Angular
`button[bitLink][disabled]` sets `aria-disabled`, which the React `Link as="button"` matches.

Quirks kept:

- The session-timeout `try/catch` only catches a synchronous navigation throw; a rejected
  navigation promise is not logged (`void this.router.navigate`).
- A server error keeps the form invalid, so Continue stays disabled until the code is edited.
- Paste submits through the form even while Continue is disabled, and the empty-code guard in
  `submit` returns silently.
- Resend failures (including missing email/hash) are only logged; no toast is shown.
- Post-login handler or navigation errors surface as the code-field error.

Intentional low variance: the paste path uses `form.requestSubmit()` and reads the code from a ref
so the pasted value is submitted before React re-renders; Angular calls
`formGroupDirective.onSubmit` after a synchronous `setValue`.

Mappings used: `FormBuilder` group to `useControlState` plus a touch counter; `setErrors` to a
`serverError` overlay on the control state; `[bitSubmit]`/`bitFormButton` to
`SubmitForm`/`formButton`; `ngOnInit` service read to a `useState` initializer; `takeUntil`
subscription to an effect with cleanup; `Location.back()` to `history.back()`; `button[bitLink]`
to `Link as="button"`; `@if` to conditional JSX.

Validation:

- Package-f RTL: **14/14 passed**; with the routing spec, **2 suites, 16 tests passed**.
- Full web Jest: **257 suites, 3,900 tests, 12 snapshots passed**.
- React-route rollback/host tests (`libs/angular/src/react-bridge`): **2 suites, 12 tests passed**.
- Touched-file ESLint and Prettier: **passed with no errors or warnings**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-f errors; the repository still has
  unrelated existing spec/type errors (e.g. `oss-routing.module.spec.ts` import-route `canMatch`).
- Webpack was not rerun for this package; earlier packages showed the dev build stops on the four
  pre-existing Unit 17 billing type errors.
- Route-specific Playwright was not run; its HTTPS server cannot bind `0.0.0.0:8091` (`EPERM`) in the
  managed workspace. The smoke manifest already covers `#/device-verification`.

Needs manual QA:

- Compare flag-off/flag-on `#/device-verification` visually, including the resend link size and
  the disabled Continue button.
- Against a real identity server: trigger new-device verification from `#/login`, submit valid and
  invalid OTPs, resend the code, paste a code from the email, and confirm the 2FA, change-password
  and vault destinations.
- Confirm the session-timeout redirect and browser back from the page.

## Package g — `#/authentication-timeout` complete (2026-11-05)

Ported `AuthenticationTimeoutComponent` (libs/angular) to
`apps/web/src/react/auth/authentication-timeout.tsx`:

- Centered `authenticationSessionTimedOut` message in a plain `<p class="tw-text-center">`.
- Full-width primary `logIn` link to `#/login`, navigating in-app (`routerLink="/login"` →
  `useNavigate`).

The `authentication-timeout` React-route id is the route's `""` child and keeps
`AuthenticationTimeoutComponent` as its flag-off fallback. The parent route's `unauthGuardFn()`,
anon-layout data (`ExpiredIcon`, `authenticationTimeout` title/`titleId`) and the Angular
environment-selector outlet are unchanged. The id is enabled in `apps/web/config/development.json`.
The Angular component stays in libs/angular for browser and desktop. This is the destination of
the session-timeout redirects ported in packages e and f.

RTL coverage is in `authentication-timeout.spec.tsx` (3 scenarios, under `StrictMode`): message
markup, the full-width primary link's `href`, and in-app navigation with the default prevented. The
Angular component had no spec.

### Package-g parity review

Verdict: **PARITY** by source review. The component is stateless and has no inputs, lifecycle or
services beyond i18n and routing. No differences or quirks.

Mappings used: `i18n` pipe to `useI18n`; `a[bitButton][block][routerLink]` to `Button as="a" block`
with `href="#/login"` and a `navigate` click handler.

Validation:

- Package-g RTL: **3/3 passed**.
- Routing spec (`oss-routing.module.spec.ts`): **2/2 passed**.
- React-route rollback/host tests (`libs/angular/src/react-bridge`): **2 suites, 12 tests passed**.
- Full web Jest: **258 suites, 3,903 tests, 12 snapshots passed**.
- Touched-file ESLint and Prettier: **passed with no errors or warnings**.
- `tsc -p apps/web/tsconfig.json --noEmit` reports no package-g errors; the repository still has
  unrelated existing spec/type errors.
- Webpack and route-specific Playwright were not run (same pre-existing Unit 17 type errors and
  `0.0.0.0:8091` `EPERM` limits as earlier packages).

Needs manual QA:

- Compare flag-off/flag-on `#/authentication-timeout` visually (icon, title, message, full-width
  button) and confirm the environment selector still renders below.
- Let a 2FA or new-device-verification session expire and confirm the redirect lands here, then
  that Log in returns to `#/login`.
