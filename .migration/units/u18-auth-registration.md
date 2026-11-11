# u18-auth-registration

Status: **done** (2026-11-04). Packages a–e are implemented and validated, and the close-out is done.
Manual QA is still pending (see each package and "Needs manual QA" below).

## Package a — complete (2026-11-04)

Ported the seven simple recovery and information pages to
`apps/web/src/react/auth/registration-info-pages.tsx`:

- `recover-delete`, `verify-recover-delete`, `verify-recover-delete-org`
- `verify-email`, `hint`, `signup-link-expired`
- `organization-invite-link-invalid`

Each route uses its planned `reactRoutes` id and keeps the original Angular component as the
rollback. The existing Angular environment-selector children remain under `hint` and
`recover-delete`. The seven ids are enabled in `apps/web/config/development.json`.

Characterization/RTL coverage is in `registration-info-pages.spec.tsx` (11 scenarios). It covers
request normalization, required validation, token/name query parameters, missing-parameter
bounces, password-hint prefill/toast validation/cancel persistence, email verification success and
failure (including session refresh and React StrictMode), expired-link actions, and invalid-invite
layout data.

### Package a parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

| Area          | Result                                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forms         | `recover-delete` keeps required-only validation, including whitespace acceptance before trim/lowercase; hint keeps toast-based required/`@` validation.       |
| Routing       | Guards, parent layout data, child outlets, query-parameter first-read behavior, redirects and intentionally un-awaited verify-email navigation are preserved. |
| Services/data | Existing API, token, login-email, toast, log and anon-layout services are resolved from the Angular injector; request types and call order are unchanged.     |
| Markup/a11y   | Existing CL React primitives preserve labels, required state, button variants, autofocus, callouts, spinner label and layout classes.                         |
| Timing        | One-shot initialization is guarded under React StrictMode so token verification and layout mutations run once, matching one Angular component initialization. |

Quirks kept:

- `recover-delete` checks only `required`; whitespace passes and becomes an empty normalized request.
- `verify-recover-delete` briefly renders its empty form before a missing-param bounce.
- `verify-recover-delete-org` uses the query-string `name`, not a server response.
- Hint invalidity means only “missing `@`”; errors are toasts, and cancel saves the current email.
- Verify-email refreshes only the linked user's existing access token, logs failure, shows the
  matching toast, and does not await the final navigation.
- Invalid `returnTo` values default to registration; missing `orgName` becomes an empty placeholder.

Validation:

- Focused Jest: **11/11 passed**.
- Full web Jest: **246 suites, 3,733 tests, 12 snapshots passed**.
- Full web lint: **passed with 168 pre-existing warnings and no errors**; touched-file lint is clean.
- Commercial-dev webpack emitted the package, then failed its type-check phase on four pre-existing
  u17 billing errors (`billing-history.tsx`, `pricing-card.tsx`, and two in
  `self-hosted-subscription.tsx`). Package-a files have no TypeScript errors.
- Browser smoke could not start its local HTTPS server in the managed workspace: listening on
  `0.0.0.0:8091` failed with `EPERM`.

Needs manual QA before the whole unit is done:

- Compare the seven flag-off/flag-on routes in a browser, including the environment-selector outlet,
  invalid/missing query links, autofocus, loading state and button loading/disabled state.

## Package b — complete (2026-11-04)

Ported `recover-2fa` to `apps/web/src/react/auth/recover-two-factor.tsx`. The route uses the
planned `recover-2fa` id, retains `RecoverTwoFactorComponent` as its flag-off rollback, and keeps
the Angular environment-selector outlet. The id is enabled in `apps/web/config/development.json`.

RTL coverage is in `recover-two-factor.spec.tsx` (6 scenarios). It covers required fields, email
and recovery-code normalization, the complete successful-login sequence, the SSO-required recovery
branch, inline invalid-code handling and clearing, other identity errors, and non-identity errors.
The existing Angular characterization spec remains unchanged and passing.

### Package b parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

| Area           | Result                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Forms          | All three fields remain required-only; email autofocus and verbatim input attributes are preserved; whitespace behavior matches Angular.                     |
| Authentication | The same `PasswordLoginCredentials` and recovery-code `TokenTwoFactorRequest` are passed to `LoginStrategyService`; master-password state is not duplicated. |
| Success        | Both toasts occur before `LoginSuccessHandlerService.run`, followed by navigation to two-factor settings.                                                    |
| Errors         | The SSO-required message keeps its two toasts and login redirect; invalid codes stay inline; all other errors retain logging and `ValidationService`.        |
| Routing        | `unauthGuardFn`, anon-layout data, and the Angular environment-selector child remain on the parent route; flag-off restores the original component.          |

Quirks kept:

- Email is trimmed/lowercased, while all recovery-code whitespace is removed before lowercasing.
- Master-password text is passed directly to the login and success-handler services and is never
  logged or copied into another state value.
- Any form edit clears the inline invalid-recovery-code error.
- The SSO-required recovery branch does not log or call `ValidationService`.

Validation:

- Package-b RTL: **6/6 passed**.
- Focused package-a/b plus Angular fallback Jest: **3 suites, 21 tests passed**.
- Full web Jest: **247 suites, 3,739 tests, 12 snapshots passed**.
- Full web lint: **passed with 168 pre-existing warnings and no errors**; touched-file lint is clean.
- Commercial-dev webpack emitted the package, then failed its type-check phase on the same four
  pre-existing u17 billing errors (`billing-history.tsx`, `pricing-card.tsx`, and two in
  `self-hosted-subscription.tsx`). Package-b files have no TypeScript errors.
- Browser smoke remains unavailable in the managed workspace because its local HTTPS listener is
  rejected with `EPERM` (recorded under package a).

Needs manual QA before the whole unit is done:

- Compare flag-off/flag-on `#/recover-2fa`, including autofocus, required and invalid-code messages,
  loading/disabled button state, the external help link, and the Angular environment selector.

## Package c — complete (2026-11-04)

Ported the four invite landings to `apps/web/src/react/auth/accept-invites.tsx`:

- `accept-organization` (`accept-org-direct`) and `join/:organizationId/:inviteLinkCode`
  (`accept-org-open`) through a `useAcceptFlow` hook that runs the existing `AcceptFlowService`
  once with the first-read params.
- `accept-emergency` and `accept-families-for-enterprise` (`accept-families`) through
  `useBaseAcceptFlow`, a React port of `BaseAcceptComponent.ngOnInit`. The Angular base class is
  unchanged because other flows still extend it.

Each route keeps its Angular component as the flag-off rollback, along with its `deepLinkGuard` and
route data. `accept-emergency` imports its Angular rollback eagerly and gets
`EmergencyAccessModule` providers through `reactProviders` (open question 4, the recommended
option). The four ids are enabled in `apps/web/config/development.json`. The open invite's error
UI reuses `getOpenOrgInviteStatusErrorUi` / `getOpenOrgInviteAcceptErrorUi` unchanged.

RTL coverage is in `accept-invites.spec.tsx` (22 tests). It covers direct-invite routing for
existing/SSO/new users, authed accept with the init-org toast, malformed-link cleanup, open-invite
stash → signup and SSO routing, mapped status errors, the domain-interpolated error, VFO1 copy and
unexpected-failure logging, emergency name decoding and both actions, authed emergency accept with
the legacy flash, missing params, API `ErrorResponse` messages, non-GUID ids on both paths, the
families spinner markup, and families routing in all three states.

### Package c parity review

Verdict: **PARITY** by source review after two fixes. No high or medium differences remain.

| Area        | Result                                                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Flow        | `AcceptFlowService.run` is called once (StrictMode-safe) with the same parse, handlers, `getErrorMessage` and scoped `onError` cleanup as Angular.                 |
| Base accept | Required-empty-as-missing, the authed/unauthed split on `LoggedOut`, the `platformUtils` error toast, the un-awaited `/` navigation and `loading = false` match.   |
| Open invite | Path and query params merged once; status/accept error mapping, anon-layout override, domain interpolation, log lines and the MP-detour no-op are unchanged.       |
| Routing     | Guards, titles, `doNotSaveUrl`, the anon-layout parent and all navigation targets and query params are preserved.                                                  |
| Markup/a11y | The legacy logo spinner, the `bit-spinner` loading state, error test ids, the emergency button pair, and the families `<i aria-hidden>` + `sr-only` spinner match. |

Fixed during review:

- **High:** the base-accept catch used the message only from `Error` instances. Angular reads
  `e.message` from anything thrown, and `EmergencyAccessService.accept` throws `ErrorResponse`,
  which does not extend `Error`. React showed `emergencyInviteAcceptFailed` instead of
  `emergencyInviteAcceptFailedShort` with the API message. It now reads `message` from any thrown
  object.
- **Medium:** the families spinner used `bit-icon` with an `aria-label`. Angular renders a hidden
  `<i>` with a `title` plus `tw-sr-only` text, so React now does the same.

Quirks kept:

- `authed` is never set, so after a logged-in emergency accept the "Log in / Create account" block
  shows before the un-awaited `/vault` navigation completes.
- Missing parameters on the base-accept pages leave the empty logged-out block (emergency) or
  nothing (families) rendered after the error toast.
- The direct invite maps "Expired token." to `inviteAcceptFailed`; other API messages are
  interpolated verbatim into `inviteAcceptFailedShort` (upstream TODO PM-39080).
- Families drops the unused `policyResponse`, `policyApiService` and `configService` fields.

Validation:

- Package-c RTL: **22/22 passed**; all four React auth suites: **41/41 passed**.
- Full web Jest: **248 suites, 3,761 tests, 12 snapshots passed**. The first full run reported one
  suite that failed to start, with no failing tests, and it did not recur on rerun.
- Full web lint: **passed with 168 pre-existing warnings and no errors**; touched-file lint is clean.
- `tsc -p apps/web/tsconfig.json --noEmit`: no errors.
- Browser smoke remains unavailable in the managed workspace (local HTTPS listener `EPERM`,
  recorded under package a).

Needs manual QA before the whole unit is done:

- Direct invite as a new user (→ finish-signup), an existing user (→ login) and an SSO org (→ sso);
  logged in with both success toasts and an expired token.
- Open invite logged out (→ signup or sso) and logged in (accepted, already member, a mapped error
  with and without VFO1, and the domain error).
- Emergency and families links, logged in and logged out, including an API rejection toast.

## Package d — complete (2026-11-04)

Ported the signup page to `apps/web/src/react/auth/registration-start.tsx`:

- `RegistrationStartPage`: the data-entry and check-email states of `RegistrationStartComponent`.
- `RegistrationEnvSelector`: the web-only port of `RegistrationEnvSelectorComponent`. It keeps
  the self-hosted dialog branch, which on web is reachable only when the current environment has
  no region config.
- `RegistrationStartSecondaryPage` (the `secondary` outlet) through `RegistrationStartSecondary`
  with `loginRoute` passed as a prop.

Both `signup` children use the `signup` id and keep their Angular components as the flag-off
rollback. `unauthGuardFn`, the anon-layout data and the `register`/`trial` redirects stay on the
Angular routes. The id is enabled in `apps/web/config/development.json`. The libs/auth components
are unchanged (open question 1).

RTL coverage is in `registration-start.spec.tsx` (17 tests, all under StrictMode). It covers the US/EU
marketing defaults and their reset on region change and on an environment re-emission,
`setEnvironment` on a user choice, the hidden selector and checkbox on self-hosted web, the
`email`/`emailReadonly` query rules, the login-email prefill, the error summary after an invalid
submit, the token → finish-signup branch, the check-email state and go-back (email kept,
`resetToCachedRouteData`), and all open-invite paths: the title override, the sealed request, the
`not-allowed` field error until the email changes, `link-invalid`, fail-open `unexpected`, and a
failed seal. It also covers the secondary link. The Angular story is ported to
`registration-start.stories.tsx`, with its five web variants. The desktop and browser variants
are dropped because the port is web-only.

### Package d parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

| Area         | Result                                                                                                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Form         | `required` + `email` on email only; name `""` → `null`; error summary only after the first invalid submit; values survive check-email → go back.                       |
| Region       | Every `environment$` emission sets the select without a `setEnvironment` call and reapplies the marketing default; user choices report and call `setEnvironment`.      |
| Open invite  | Title override once; domain pre-check outcomes, seal-or-omit, `clearOpenOrgInvite` before the invalid-link navigation and its query params are unchanged.              |
| Server reply | A string token navigates to `/finish-signup?token&email`; `null` sets check-email with the same anon-layout payload, including the four `ANON_LAYOUT_DEFAULTS` fields. |
| Markup/a11y  | Input ids, the checkbox id, external link targets, typography variants, the `follow_the_link_body` id and the `tabindex=0` go-back link match.                         |

Fixed during review:

- **Medium:** the secondary "Log in" link used `href="/login"`. Angular's `routerLink` renders
  `#/login` under hash routing, so open-in-new-tab would have broken. It now uses `#/login`.
- **Medium:** `useObservable` drops identical emissions, so a repeated `environment$` region would
  not have reset the marketing checkbox as Angular does. Each emission is now wrapped in a
  new object.

Quirks kept:

- The marketing default is reapplied on every environment emission, even for the same region,
  overwriting a manual toggle.
- `emailReadonly` changes only when an `email` param containing `@` is applied, and stays as it
  was otherwise. Later query-param and `loginEmail$` changes still overwrite the email.
- The `not-allowed` domain error keeps the form invalid until the email value changes. A
  resubmit with the same email shows the error summary without calling the server.
- `registrationStartStateChange` is not ported because no web route binds it.

Notes:

- React warns in dev about `<div>` inside `<p>` for the terms links, because the CL `Link`
  wraps its content in a `div`. Angular's `bitLink` renders the same DOM, so this is CL-wide and
  not a page difference.
- Packages a and c render router links with `href={to}` (no `#`), so open-in-new-tab on those
  buttons differs from Angular. Track it for the u18 close-out or a CL `RouterLink` helper.

Validation:

- Package-d RTL: **17/17 passed**; all React auth suites: **5 suites, 58 tests passed**.
- Full web Jest: **249 suites, 3,778 tests, 12 snapshots passed**.
- ESLint on `apps/web` + `bitwarden_license/bit-web`: **0 errors**; touched files are clean.
- `tsc -p apps/web/tsconfig.json` and `tsc -p .storybook/tsconfig.json`: no errors in the
  touched files. Unrelated spec files have existing errors.
- Browser smoke remains unavailable in the managed workspace (recorded under package a).

Needs manual QA before the whole unit is done:

- `#/signup` flag off/on: the US↔EU switch (environment and marketing default), the check-email
  state and go back, `?email=…&emailReadonly=true`, the remembered login email, the error summary,
  and the secondary "Log in" link (including open-in-new-tab).
- An open invite logged out → signup: the "Join <org>" title, a disallowed domain, an invalid
  link, and Vaultwarden's token branch to finish-signup.

## Package e — complete (2026-11-04)

Ported the finish page to `apps/web/src/react/auth/registration-finish.tsx`:

- `RegistrationFinishPage`: the loading, error and password-form view states of
  `RegistrationFinishComponent`, the sealed open-invite unseal and URL strip, the invite and
  default titles, email-link verification, and finish → toast → auto-login → `/vault` or `/2fa`
  with premium interest.
- `InputPasswordComponent` stays Angular. It is hosted through `AngularComponentHost` with
  `flow = SetInitialPasswordAccountRegistration`, `primaryButtonText = createAccount`, and
  `onPasswordFormSubmit` bridged as an output (open question 2).

The `finish-signup` child uses the `finish-signup` id and keeps `RegistrationFinishComponent` as the
flag-off rollback. `unauthGuardFn` and the `LockIcon`/`setAStrongPassword` route data stay on the
Angular parent. The id is enabled in `apps/web/config/development.json`. `RegistrationFinishService`,
`WebRegistrationFinishService` and the libs/auth component are unchanged.

RTL coverage is in `registration-finish.spec.tsx` (13 tests, all under StrictMode). It covers the
spinner → form transition and hosted inputs, the query-param rules (`@` email, paired emergency and
provider tokens, `fromMarketing=premium`), email-link verification (toast, expired link →
`/signup-link-expired`, other errors → `showError`), the invite title/subtitle and policy options,
the sealed invite (single unseal call, secret cleared and URL stripped with `replaceUrl` before
anything else, status hydrate, `/join` replay persisted before `logIn` with encoded segments), the
decryption-failed and mapped status error views and their "Go to login" button, the unseal skip
without an email, the full finish → login → premium → `/vault` path, the `Expired token.` mapping
and form re-enable, the 2FA branch (`loading` stays true), and the auto-login failure → `/login?email`
with a log line that has no email.

### Package e parity review

Verdict: **PARITY** by source review. No high or medium differences remain.

| Area          | Result                                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Init order    | Query params (first read only) → unseal (stop on error) → invite flow → email-link verification or defaults → password form. Runs once under StrictMode.            |
| Sealed invite | `clearSealedOpenOrgInviteSecret` and the `merge` + `replaceUrl` strip run before any error return; unseal is skipped without an email; log lines are unchanged.     |
| Error view    | Body from the i18n key, `go-to-login` button only (other mapper kinds are logged and skipped), same `data-testid`s; the hosted form is not mounted.                 |
| Submit        | Same `finishRegistration` argument order; `Expired token.` → `inviteAcceptFailed`; success toast before login; `/join?key=` persisted before `logIn`.               |
| Post-login    | 2FA → `/2fa` with `submitting` left true; `loginSuccessHandler.run(userId, masterPassword ?? null)`; premium interest only after success; failure → `/login?email`. |
| Security      | The `PasswordInputResult` stays in the submit handler's scope (not stored in state or refs) and is never logged.                                                    |

Notes:

- The submit handler is bridged through a ref, so the hosted component's output always calls the
  latest closure without resubscribing.
- A `null` thrown from `logIn` would throw inside the catch (`e.message`), as in Angular. Kept.

Validation:

- Package-e RTL: **13/13 passed**; all `apps/web/src/react` suites plus the routing and
  registration-service specs: **47 suites, 644 tests passed**.
- Full web Jest: **250 suites, 3,791 tests, 12 snapshots passed**. libs/auth registration specs:
  **14 passed**.
- ESLint on the touched files: **0 errors**. `tsc -p apps/web/tsconfig.json` and
  `tsc -p .storybook/tsconfig.json`: no errors in the touched files (existing errors in
  `web-registration-finish.service.spec.ts` and `oss-routing.module.spec.ts` are unrelated).
- Browser smoke remains unavailable in the managed workspace (recorded under package a).

Needs manual QA before the whole unit is done:

- `#/finish-signup` flag off/on: the hosted `InputPassword` (policy hints, strength meter, submit
  and its disabled state while submitting), the email-link verification toast, and an expired link.
- Vaultwarden with `SMOKE_VW_SIGNUPS=true`: signup → finish-signup → `/vault` end to end.
- An open invite logged out: signup → email link with `sealedOpenOrgInviteData` → the URL is
  stripped → finish → auto-login → `/join` replay. Also a failed unseal (clear the stored secret)
  and a status error (no seats).
- A direct invite for a new user, with an org that enforces MP policy (policy hints) and email 2FA
  at creation (the `/2fa` branch).
- `fromMarketing=premium` sets premium interest after login.

## Close-out (2026-11-04)

Router-link `href` fix. The local `RouterButton` helpers in packages a
(`registration-info-pages.tsx`), b (`recover-two-factor.tsx`) and c (`accept-invites.tsx`) rendered
`href={to}`. Under hash routing, Angular's `routerLink` renders `#/path?query`, so open-in-new-tab
and copy-link were broken. They now render `#${to}`. Package c also appends `queryParams` the way
Angular's `UrlSerializer.encodeUriQuery` does: `@ : $ ,` stay literal (`#/login?email=a@b.com`)
and nullish values are dropped. Click behavior (`navigate`) is unchanged.

Specs: the three info-page assertions that had pinned the wrong `/login` and `/signup` hrefs are
corrected. New href assertions cover recover-2fa cancel and the emergency-invite "Log in" link
with its query string.

Validation:

- Full web Jest: **250 suites, 3,791 tests, 12 snapshots passed**. One run hit a jest-worker
  SIGSEGV on `tools/generator-settings.spec.ts`, which is unrelated. That suite passes on its own
  (8/8).
- ESLint on `apps/web/src/react/auth`: 0 issues. `tsc -p apps/web/tsconfig.json`: no errors in
  `src/react/auth`.
- Browser smoke and the full manual-QA list are still outstanding, because they are unavailable in
  this workspace.

## Scope

Logged-out registration, account recovery and invite-landing routes. Source: `apps/web/src/app/oss-routing.module.ts`. Routes under the frontend layout are on lines 183–216; anon-layout routes are on lines 244–300, 372–390, 436–452 and 541–638. Use the `reactRoute()` pattern from u13 send-access: anon-layout route data stays on the Angular parent, React pages override it through `AnonLayoutWrapperDataService`, and named outlets stay as Angular child routes.

| URL                                        | Component                                                                      | Layout   | Guard           | Lines (ts + html)  | Spec           |
| ------------------------------------------ | ------------------------------------------------------------------------------ | -------- | --------------- | ------------------ | -------------- |
| `signup` (+ `register`, `trial` redirects) | RegistrationStartComponent (libs/auth) + RegistrationEnvSelectorComponent      | anon     | `unauthGuardFn` | 330 + 96, 208 + 17 | – (story only) |
| `signup`, outlet `secondary`               | RegistrationStartSecondaryComponent (libs/auth), data `loginRoute: "/login"`   | anon     | –               | 38 + 4             | –              |
| `finish-signup`                            | RegistrationFinishComponent (libs/auth), embeds `auth-input-password`          | anon     | `unauthGuardFn` | 532 + 38           | –              |
| `signup-link-expired`                      | RegistrationLinkExpiredComponent (libs/auth), data `loginRoute: "/login"`      | anon     | `unauthGuardFn` | 48 + 25            | –              |
| `hint`                                     | PasswordHintComponent (libs/auth) + EnvironmentSelector outlet                 | anon     | `unauthGuardFn` | 112 + 40           | –              |
| `recover`                                  | redirects to `recover-2fa` (broken, see quirks)                                | frontend | –               | –                  | –              |
| `recover-2fa`                              | RecoverTwoFactorComponent + EnvironmentSelector outlet                         | anon     | `unauthGuardFn` | 173 + 39           | 148            |
| `recover-delete`                           | RecoverDeleteComponent + EnvironmentSelector outlet                            | anon     | `unauthGuardFn` | 68 + 16            | –              |
| `verify-recover-delete`                    | VerifyRecoverDeleteComponent                                                   | anon     | `unauthGuardFn` | 73 + 16            | –              |
| `verify-recover-delete-org`                | VerifyRecoverDeleteOrgComponent                                                | frontend | `unauthGuardFn` | 60 + 39            | –              |
| `verify-email`                             | VerifyEmailTokenComponent                                                      | frontend | –               | 69 + 10            | –              |
| `accept-organization`                      | AcceptOrgDirectInviteComponent (uses `AcceptFlowService`)                      | frontend | `deepLinkGuard` | 141 + 12           | –              |
| `join/:organizationId/:inviteLinkCode`     | AcceptOrgOpenInviteComponent (uses `AcceptFlowService`)                        | anon     | `deepLinkGuard` | 319 + 24           | –              |
| `organization-invite-link-invalid`         | OpenOrgInviteLinkInvalidComponent                                              | anon     | `unauthGuardFn` | 49 + 12            | –              |
| `accept-emergency`                         | AcceptEmergencyComponent (lazy `loadComponent`, extends `BaseAcceptComponent`) | anon     | `deepLinkGuard` | 105 + 32           | –              |
| `accept-families-for-enterprise`           | AcceptFamilySponsorshipComponent (extends `BaseAcceptComponent`)               | frontend | `deepLinkGuard` | 60 + 14            | –              |

Total is about 2,700 lines of TS and HTML. That is more than the plan's "M", so treat u18 as L.

Out of scope: `providers/accept-provider` and `setup-provider` (bit-web, u27), and `verify-recover-delete-provider` (u27). `finish-signup` already reads `providerInviteToken`/`providerUserId`, so u27 depends on this unit's finish page.

## Packages (leaves first)

| #   | Package                        | Contents                                                                                                                                                                                                                                                                                                                                                                                               | Size (lines) | Risk     |
| --- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | -------- |
| a   | Simple recovery and info pages | recover-delete, verify-recover-delete, verify-recover-delete-org, verify-email (token landing, no UI), password hint, signup-link-expired, organization-invite-link-invalid. EnvironmentSelector outlets stay Angular. Write specs first; none exist.                                                                                                                                                  | ~650         | low      |
| b   | Recover two-step               | RecoverTwoFactorComponent: recovery-code login through `LoginStrategyService`, then `LoginSuccessHandlerService`. Port the 148-line spec to RTL.                                                                                                                                                                                                                                                       | ~360         | med–high |
| c   | Invite landings                | A `useAcceptFlow` hook that calls the existing `AcceptFlowService.run` (resolved from the injector) for the direct and open invites. A React port of `BaseAcceptComponent`'s flow for accept-emergency and accept-families-for-enterprise. The open invite's mapped error UI reuses `getOpenOrgInviteStatusErrorUi` / `getOpenOrgInviteAcceptErrorUi` unchanged.                                       | ~800         | high     |
| d   | Registration start             | Web-only React ports of RegistrationStart (two states: data entry and check email), the secondary outlet, and RegistrationEnvSelector (cloud region select → `EnvironmentService.setEnvironment`). Open-invite title override, sealing and the domain pre-check stay in `OrganizationInviteService`. Port the story.                                                                                   | ~700         | high     |
| e   | Registration finish            | Web-only React RegistrationFinish: the loading/error/password-form view states, sealed open-invite unseal and URL strip, finish → toast → auto-login → `/vault` or `/2fa`, and premium interest. `InputPasswordComponent` stays Angular, hosted through `AngularComponentHost` with `flow = SetInitialPasswordAccountRegistration`, as u16 package g did. `WebRegistrationFinishService` is unchanged. | ~570         | high     |

Proposed batches: a, then b–c, then d–e. Stop for review after each batch, as in u16.

New React files go in `apps/web/src/react/auth/`: `registration-*.tsx`, `recover-*.tsx`, `accept-*.tsx`, `password-hint.tsx`, `invite-link-invalid.tsx`, `verify-email-token.tsx`. Any `.subscribe` goes in a `.ts` helper, because it is banned in TSX.

Proposed `reactRoutes` ids: `recover-delete`, `verify-recover-delete`, `verify-recover-delete-org`, `verify-email`, `password-hint`, `signup-link-expired`, `invite-link-invalid`, `recover-2fa`, `accept-org-direct`, `accept-org-open`, `accept-emergency`, `accept-families`, `signup`, `finish-signup`.

## Stays in Angular / TypeScript

- The libs/auth Angular components (RegistrationStart, RegistrationStartSecondary, RegistrationFinish, RegistrationLinkExpired, RegistrationEnvSelector, PasswordHint). `apps/browser/src/popup/app-routing.module.ts` and `apps/desktop/src/app/app-routing.module.ts` use them, so the React versions are web-only (see open question 1).
- `InputPasswordComponent` (626 + 180 lines; also used by change/set password in u20). It is hosted, not ported.
- `EnvironmentSelectorComponent` in the `environment-selector` outlet. The login routes (u19) use it too.
- `BaseAcceptComponent`. Org and provider flows outside u18 still extend it.
- These services: `AcceptFlowService`, `OrganizationInviteService` (seal, unseal, status, accept, domain check), `RegistrationFinishService` / `WebRegistrationFinishService`, `AccountApiService`, `LoginStrategyService`, `LoginSuccessHandlerService`, `LoginEmailService`, `DeepLinkRedirectService`, `PremiumInterestStateService`, `EmergencyAccessService`, `OrganizationApiService`, `ApiService`, `TokenService`, `EnvironmentService`, `AvailableRegionsService`, `ValidationService`.
- `deepLinkGuard` and `unauthGuardFn` stay on the Angular routes until u31.

## Security notes

- No crypto moves into React. Key derivation, master-password hashing, invite sealing/unsealing and the registration request stay in the services listed above.
- In package e, React receives the `PasswordInputResult` (which contains the new master password) from the hosted Angular form and passes it straight to `finishRegistration` and `PasswordLoginCredentials`. Do not store it in state beyond the submit handler, and never log it.
- Keep the existing log lines as they are. They contain no email or token. Do not add the invite key, sealed data or email to new logs.
- `sealedOpenOrgInviteData` must still be removed from the URL with `replaceUrl: true` before anything else navigates.

## Quirks to keep (parity)

General

- `#/recover` redirects to `recover-2fa` relative to the frontend-layout children, where that route doesn't exist. It falls through to the wildcard and lands on login, which u03 records. Keep it (open question 3).
- Pages with missing query params navigate to `/` after first rendering an empty form (verify-recover-delete) or a spinner (verify-recover-delete-org, the invite pages).

Package a

- verify-email: no UI. The success toast shows first, then `navigate(["/"])` (not awaited). `refreshIdentityToken` runs only if `hasAccessToken$(userId)` is true for the userId in the link. Any failure logs the error, shows `emailVerifiedFailed`, and navigates to `/`.
- recover-delete: the only validator is `required` (no email-format check). The email is trimmed and lowercased.
- verify-recover-delete-org: the page's `name` comes from the `name` query param, not the server.
- password hint: validation errors appear as toasts (`emailRequired`, `invalidEmail`), not as form-field errors. "Invalid" means no `@`. The email is pre-filled once from `loginEmail$`. Cancel saves the email to `LoginEmailService` before going to `login`.
- link-expired and signup secondary: `loginRoute` comes from route data. React has no route-data hook, so the route passes it as a prop (`"/login"`).

Package b

- The code is whitespace-stripped and lowercased; the email is trimmed and lowercased.
- On success, two success toasts (`youHaveBeenLoggedIn`, `twoStepRecoverDisabled`) show before `loginSuccessHandlerService.run`, then the page navigates to `/settings/security/two-factor`.
- Error handling matches on the message text: "SSO authentication is required" → two toasts then `/login`; "Two-step token is invalid" → a field error on the recovery code; anything else → `ValidationService.showError`.
- Any change to the form clears the recovery-code error.

Package c

- `AcceptFlowService`: a parse failure or a thrown error runs `onError`, shows a 10-second error toast and navigates to `/`. A direct-invite "Expired token." becomes `inviteAcceptFailed`.
- Open invite: path params and query params are merged, and `key` is required. The `VFO1Foundation` flag changes the error UI. The email-domain error shows the domain from the active account's email. `stashed-for-mp-policy-detour` renders nothing (the service navigates).
- Direct invite (logged out): an existing user goes to `/login?email`, else an SSO org goes to `/sso`, else `/finish-signup?email`. Logged in: the toast depends on `initOrganization`.
- `BaseAcceptComponent`: a required param that is empty counts as missing. `loading = false` is set after the handler, even on error. `authed` is never set to true, so after a logged-in emergency accept the logged-out "Log in / Create account" block flashes before the (un-awaited) navigation to `/vault`.
- accept-emergency: `+` in `name` becomes a space, and `isId(id)` is checked on both paths.
- accept-families: logged in → `/setup/families-for-enterprise` with all query params; logged out without `register` → `/login?email`; with `register` → `/finish-signup` with `orgSponsoredFreeFamilyPlanToken`. The template only shows the logo and a spinner. The unused `policyResponse`, `policyApiService` and `configService` fields are dropped (dead code).

Package d

- The marketing-emails default depends on region: US true, EU/Gov/self-hosted false. It is reset on every region change, and the checkbox is hidden when self-hosted.
- The `email` query param is applied only if it contains `@`. It is read-only only when `emailReadonly === "true"`. Query-param changes keep being applied (not just the first), and so do `loginEmail$` emissions.
- The domain pre-check fails open on `unexpected`; `link-invalid` clears the invite and goes to `/organization-invite-link-invalid` with `returnTo=registration`.
- A string result from `registerSendVerificationEmail` (email verification is off) goes straight to `/finish-signup?token&email`. Otherwise the page switches to the check-email state and resets the anon-layout data to the defaults with `RegistrationCheckEmailIcon`.
- The error summary appears only after the first invalid submit.

Package e

- The init order is: query params → unseal (on failure, stop with the error view) → invite flow (title and subtitle override, MP policy options) → email-link verification, or the email-verification-disabled defaults.
- "Expired token." on finish → `inviteAcceptFailed`. Any other error goes to `ValidationService.showError` and the form re-enables.
- After registering, an auto-login failure goes to `/login?email` and is logged without the email. If 2FA is required the page goes to `/2fa` and `submitting` stays true.
- For an open invite, the post-login redirect `/join/...?key=` is persisted before `logIn`.

## Validation

- u03 smoke (`apps/web/smoke/support/route-manifest.ts`, the u18 block) has 9 landing checks (headings and titles, including the `register`/`trial` redirects) and 8 bounce checks (4 with the deep-link guard). Run it with the flag off and then on for every id.
- Vaultwarden with `SMOKE_VW_SIGNUPS=true` has no SMTP, so `registerSendVerificationEmail` returns a token. That allows an end-to-end signup → finish-signup → `/vault` check in package e.
- Jest: port `recover-two-factor.component.spec.ts`. Write specs first for every other page, since none exist. The `default-registration-finish.service` and `web-registration-finish.service` specs are unchanged and must keep passing.
- Story: port `registration-start.stories.ts` to a React story.
- `angular-parity-reviewer` runs on each package. Then `nx test web`, `nx lint`, tsc, and `npm run build:bit:dev`.

## Needs manual QA (planned)

- Signup: the region switch (US/EU) changes the environment and the marketing default, and the check-email state.
- An open invite link while logged out (to signup, then finish, then auto-login, then the `/join` replay) and while logged in (accepted, already member, and a mapped error).
- A direct invite for a new user (to finish-signup), an existing user (to login) and an SSO org (to sso).
- Emergency and families-sponsorship links, logged in and logged out.
- The hosted `InputPassword` inside the React finish page: policy hints, the strength meter, and submit.
- The environment-selector outlet still renders under the React hint, recover-2fa and recover-delete pages.

## Open questions

1. libs/auth components are shared with browser and desktop. The proposal is web-only React ports in `apps/web/src/react/auth`, with the libs left untouched (the same approach as the session-timeout port in u16). OK?
2. `InputPasswordComponent`: host it through `AngularComponentHost` and leave porting it to u20 (recommended), or port it here?
3. `#/recover` lands on login instead of `recover-2fa`. Keep this for parity (recommended; it's already recorded in u03), or fix it in this unit?
4. `accept-emergency` is lazy-loaded, and `reactRoute()` doesn't take `loadComponent`. Either import the Angular rollback eagerly (about 140 lines added to the main bundle, recommended), or add a `loadAngular` option to `reactRoute()`.
5. Batches a / b–c / d–e with a review stop after each one. OK?
