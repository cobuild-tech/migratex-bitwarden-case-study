# u23-admin-members

Status: **done** (2026-11-07). Packages a–h, browser QA and key-management review complete.
Depends on u22-admin-groups-policies-settings (done). Blocks u24-org-vault-collections and
u27-bit-providers.

## Scope

| Path                                                       | Component                                 | Guards / data                                                                                                                      |
| ---------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `organizations/:organizationId/members`                    | `MembersComponent` (lazy `membersRoutes`) | `organizationPermissionsGuard(canAccessMembersTab)`; `titleId: "members"`; route providers `MemberExportService`, `UserStatusPipe` |
| `organizations/:organizationId/members/sponsored-families` | `FreeBitwardenFamiliesComponent`          | **Out of scope** — billing page, stays Angular (already counted under billing units)                                               |

`getOrganizationRoute` sends members first (`canAccessMembersTab`), so the cutover must keep that
redirect. Feature flags inside the scope: `Pam`, `PamAccessConnector` (members page, invite and edit
dialogs), `InviteLinkAutoConfirm` (by-link tab), `InviteLinkNotification` (callout service).

## Inventory (lines, `apps/web/src/app/admin-console/organizations/members/`)

| Piece                                                                                                             | Lines (ts / html)        | Spec   | Notes                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| members.component                                                                                                 | 708 / 565                | 1,157  | Table, filters by status, search, selection, ~20 row/bulk actions, export, PAM column                                                   |
| edit-member-dialog                                                                                                | 800 / 355                | 961    | Tabs: details (role, custom permissions via nested-checkbox, SM access, PAM), groups, collections (`AccessSelector`)                    |
| invite-members-dialog (+ by-link tab, tour)                                                                       | 425+312+88 / 269+108+141 | 661    | By-email and by-link tabs, coach marks, seat limits                                                                                     |
| member-dialog validators + types + nested-checkbox                                                                | ~220 + 76                | ~430   | Pure functions — reuse as-is (also imported by billing-constraint.service)                                                              |
| account-recovery-dialog                                                                                           | 207 / 42                 | none   | Admin reset password; crypto via reset-password service                                                                                 |
| bulk/ (9 dialogs + 2 bases + status/progress)                                                                     | ~1,020 / ~745            | none   | Confirm (key exchange, fingerprints), remove, delete, restore/revoke, enable SM, enable privileged controls, reinvite failure, progress |
| invite-link-callout-dialog                                                                                        | 45 / 50                  | none   |                                                                                                                                         |
| services (actions, dialog-manager, export, org-members, reset-password, callout, delete-warning, problem-details) | ~1,590                   | ~3,170 | Plain injectables except dialog-manager, which opens Angular dialogs                                                                    |
| pipes / utils                                                                                                     | ~56                      | yes    |                                                                                                                                         |

### Shared outside this unit — must not break

- bit-web providers (`providers/manage/members.component.ts`, `dialogs/bulk-confirm-dialog`,
  `bulk-remove-dialog`, `provider-actions.service`) import `BulkStatusComponent`,
  `BaseBulkConfirmComponent`, `BaseBulkRemoveComponent`, `BulkUserDetails`, `AvatarIdPipe`,
  `MemberActionsService`, `MemberActionResult`. **Keep these Angular files in place until u27.**
- `OrganizationUserResetPasswordService` is used by key rotation and vault-filter organization
  options — reuse via `useService`, no changes (key-management territory).
- `isFixedSeatPlan` (input-email-limit validator) is used by billing-constraint.service.
- `member-access-report` (bit-web dirt) imports from members — check before moving anything.

### Approach

- Services stay Angular and are consumed with `useService` (pattern from `groups-page.tsx`).
  `MemberDialogManagerService` is the exception: it opens Angular dialogs, so React gets a
  `useMemberDialogs()` hook with the same flow (open → result → reload/toast).
- Validators and pipes are pure; React wraps them as react-hook-form rules / helpers.
- Collections/groups tabs reuse u22's controlled `AccessSelector` (decisions.md 2026-11-05).
- No crypto changes; account recovery and bulk confirm port as-is and are flagged for
  key-management review.

## Packages (leaves first)

- **a. Shared helpers + simple dialogs (S).** React wrappers for validators, status/avatar helpers;
  bulk progress, bulk status (result list), invite-link callout dialog, reinvite-failure dialog.
- **b. Bulk action dialogs (M).** Remove, delete (managed-member warning), restore/revoke, enable SM,
  enable privileged controls. Risk: delete of claimed accounts is destructive — keep warning service.
- **c. Bulk confirm (M).** Key exchange + fingerprint display. Risk: public-key fetch and org-key
  encryption — port as-is, key-management review.
- **d. Account recovery dialog (S–M).** Admin password reset with policy checks. Risk: crypto via
  `OrganizationUserResetPasswordService`; never log the new password.
- **e. Edit member dialog (L).** Details tab (role, custom permissions tree, SM access, PAM flags),
  groups and collections tabs with `AccessSelector`, revoke/restore/delete from the dialog, seat and
  owner rules. Port the 961-line spec to RTL first — it is the parity contract.
- **f. Invite members dialog (L).** By-email (comma-separated emails, seat limit, revoked-emails
  validators), by-link tab (`InviteLinkAutoConfirm`), coach-mark tour, PAM flags.
- **g. Members page (L).** Table with status tabs, search, selection, row menus and bulk menu, export
  (`MemberExportService`), PAM column, callout service, `useMemberDialogs()`; port the 1,157-line spec.
- **h. Route cutover (S).** `reactRoute` for `members` (`organization-members`), Angular fallback,
  route-level providers re-provided for the fallback; keep guard, `titleId`, the
  `getOrganizationRoute` members-first redirect and the Angular `sponsored-families` child.

Order: a → b → c → d → e → f → g → h. (e and f can run in parallel after a.)

## Validation approach (per package)

Port existing specs to RTL; add RTL for the spec-less pieces (all bulk dialogs, account recovery,
callout dialog); flag-on/flag-off rollback; parity review; web Jest, ESLint, Prettier, tsc; OSS and
bit-web builds (bit-web proves the providers pages still compile against the kept Angular bulk files).

## Browser QA (after h)

1. Members table: status tabs, search, sort, selection, export, PAM column flag on/off.
2. Invite: by email (seat limits, invalid/revoked emails) and by link (auto-confirm flag, tour).
3. Edit member: each role, custom permissions, groups/collections access, SM toggle, save round-trip.
4. Bulk: confirm (fingerprints), reinvite (incl. failures), remove, delete claimed member,
   restore/revoke, enable SM, enable privileged controls.
5. Account recovery on an enrolled member (throwaway account).
6. Guards and redirects: org root lands on members; non-admin blocked; flag-off Angular rollback;
   `sponsored-families` still reachable.

## Package a — done (2026-11-06)

Files in `apps/web/src/react/admin-console/members/`:

- `member-helpers.ts`: `userStatusLabel` (UserStatusPipe), `memberName` (UserNamePipe),
  `resolveAvatarId` re-export, and React CL validators that wrap the Angular member validators
  unchanged (`commaSeparatedEmailsValidator`, `emailLimitValidator`, `revokedEmailsRule`; they only
  read `control.value`). `getEmailBatchLimit`, `isSeatConstrainedEmailBatch` and
  `parseCommaSeparatedEmails` are re-exported. The Angular sources stay where they are
  (billing-constraint.service and bit-web still use them).
- `bulk-dialogs.tsx`: `BulkProgressDialog` (data `progress$: Observable<number>` instead of a
  signal; closes itself at 100%), `BulkStatusDialog` (+ pure `bulkStatusEntries`; on a rejected
  request it logs and stays loading, like Angular), `BulkReinviteFailureDialog` (closes with the
  failed members or `[]`; sortable name column; throws "Member not found" like Angular),
  `InviteLinkCalloutDialog` (closes with `InviteLinkCalloutDialogResult`; open with
  `disableClose: true`).
- Nothing is wired yet: `useMemberDialogs()` (package g) will open these. Angular bulk files stay
  for bit-web providers until u27.

Validation: new `bulk-dialogs.spec.tsx` 12 tests; with the Angular members suites 369 tests
passed. ESLint and Prettier clean; tsc clean on the new files (via a temporary tsconfig that
includes them, since `apps/web/tsconfig.json` only reaches React files through imports).

## Package b — done (2026-11-06)

Files in `apps/web/src/react/admin-console/members/`:

- `bulk-action-dialogs.tsx`: React ports of bulk remove, delete, restore/revoke, enable Secrets
  Manager and enable Privileged Controls. The dialogs preserve empty selections, per-member
  server/filtered statuses, no-master-password warnings, invited badges, success toasts and API
  error callouts. Restore resolves the active organization and delegates to
  `OrganizationUserService.bulkRestoreUsers`; revoke continues to use the bulk API directly.
- Managed-member deletion continues to use `DeleteManagedMemberWarningService`: the dialog records
  acknowledgment immediately before the destructive API call. The pre-open Enterprise warning
  remains an opener responsibility and will be preserved in `useMemberDialogs()` (package g),
  matching `MemberDialogManagerService`.
- The SM/PAM pair shares a private view while retaining separate exported dialog components and API
  calls. VFO1 delete-warning terminology follows the same feature flag as Angular.
- `bulk-action-dialogs.spec.tsx`: 7 RTL tests covering success and error results, filtered members,
  warning acknowledgment ordering, active-organization restore, noncompliant restore responses,
  role labels, toasts and close behavior.

Validation: Package a+b React suites pass (19 tests); the complete Angular+React members regression
passes (22 suites, 376 tests). ESLint and Prettier clean; targeted tsc clean via a temporary config
that directly includes the new TSX files. The OSS production build reaches webpack but remains
blocked by 11 unrelated pre-existing React type errors in auth/billing files (`lock.tsx`,
`enter-billing-address.tsx`, `enter-payment-method.tsx`, `pricing-card.tsx`); none are in u23 files.
The commercial build was not repeated because it compiles the same failing shared sources.

## Package c — done (2026-11-06)

Files in `apps/web/src/react/admin-console/members/`:

- `bulk-confirm-dialog.tsx`: React ports of `BulkConfirmDialogComponent` and
  `BaseBulkConfirmComponent`. It filters to accepted members, fetches their public keys with the
  active account id, decodes each key, generates fingerprint phrases, resolves the active
  organization's key, encapsulates that key for every eligible member and submits the unchanged
  `{ id, key }` bulk-confirm payload through `OrganizationUserService`.
- The pre-confirm fingerprint table, excluded-member rows, loading/error/empty states and
  post-confirm per-member statuses match Angular. The Angular base and organization dialog remain
  in place because the provider members page subclasses/imports the base until u27; the React
  dialog will be opened by `useMemberDialogs()` in package g.
- `bulk-confirm-dialog.spec.tsx`: 7 RTL characterization/parity tests for accepted-member
  filtering, account/user ids, base64 decoding, fingerprint rendering, organization-key
  encapsulation, request payloads, translated/server statuses, missing fingerprints, key-fetch
  errors, missing organization keys and the no-applicable-users state.

Parity review: **PARITY**. No high, medium or low code differences remain. In particular, the port
keeps the same service instances through `useService`, the same `firstValueFrom` account/org-key
lookups, sequential fingerprint/encryption work, request mechanics and close behavior.

Quirks deliberately kept:

- Only `Accepted` members are confirmable. Excluded members appear in the fingerprint table but
  disappear from the result table.
- A public key is retained only when fingerprint generation returns a value. A member without one
  is silently omitted from the encrypted request and receives the filtered status unless the
  server returns a status for that id.
- A public-key load failure leaves Confirm available; submitting can therefore send an empty key
  list. Existing error text is not cleared by a later submit.
- With no accepted members, the danger callout and an empty completed-status table are rendered and
  Confirm is hidden.

Validation:

- Focused React suite: **1 suite, 7 tests passed**.
- Complete Angular + React members regression: **23 suites, 383 tests passed**.
- ESLint (`--max-warnings=0`) and Prettier: clean. Targeted TypeScript check: clean through a
  temporary tsconfig that directly included the unwired package-c files.
- Rollback remains the untouched Angular dialog. The production build was not repeated: package c
  is not imported into the bundle until package g, and package b already recorded the unrelated
  pre-existing auth/billing build failures.

Needs manual QA after package g wires the opener: compare fingerprint rows and loading/error states
side by side, then confirm throwaway members against a real organization key. The use of deprecated
`getFingerprint` and `encapsulateKeyUnsigned` is intentionally unchanged and should receive the
planned key-management owner review before route cutover.

## Package d — done (2026-11-06)

Files in `apps/web/src/react/admin-console/members/`:

- `account-recovery-dialog.tsx`: React port of the account-recovery dialog. It preserves the
  master-password and two-step-login choices, disables two-step reset when the target has no 2FA,
  shows the Require Two-Step Login policy hint, sends the unchanged recovery payload, displays the
  success toast and closes with `"ok"`.
- Master-password policy lookup remains scoped to enabled policies for the target organization.
  Admin and Owner targets remain policy-exempt and do not query policy services.
- Password collection deliberately continues to host the existing Angular `InputPasswordComponent`
  with `ChangePasswordDelegation`. This retains its validation, weak-password confirmation and
  policy evaluation without duplicating sensitive password logic. The resulting password is passed
  directly to `OrganizationUserResetPasswordService.recoverAccount` and is never logged or stored
  in React state.
- `account-recovery-dialog.spec.tsx`: 8 RTL parity tests covering policy filtering, Admin/Owner
  exemption, two-step policy and availability, validated-password cancellation, both recovery
  modes, success payload/toast/result, disabled Save and Cancel.
- The dialog is exported but not opened yet. Package g's `useMemberDialogs()` will wire it; the
  untouched Angular dialog remains the flag-off rollback until route cutover.

Parity review: **PARITY**. The React port keeps both independent policy streams, active-account id
resolution, initial form values, payload fields, service ordering, toast text and close result. The
password is only read from the hosted component after its own validation succeeds.

Validation:

- Focused React suite: **1 suite, 8 tests passed**.
- Complete Angular + React members regression: **24 suites, 391 tests passed**.
- ESLint (`--max-warnings=0`) and Prettier: clean. Targeted TypeScript check: clean through a
  temporary config that directly included the unwired package-d file.

Needs manual QA after package g wires the opener: recover a throwaway enrolled member with password
only, 2FA only and both options; verify Admin/Owner policy exemption and ordinary-member password
policy enforcement side by side with the Angular rollback.

## Package e — done (2026-11-06)

Files in `apps/web/src/react/admin-console/members/`:

- `edit-member-dialog.tsx`: React port of the complete edit-member dialog. It retains the details,
  groups and collections tabs; claimed-member name/email rules; role descriptions; Secrets Manager
  and PAM access; the full nested custom-permissions tree; external and SSO IDs; created date; and
  the controlled React `AccessSelector` from u22.
- Collection access retains direct editable grants, readonly grants and inherited group rows. Group
  access is omitted from the update request when restricted administrators edit themselves. Hidden
  PAM and rotation grants remain in form state and round-trip unchanged, while changing away from
  the custom role clears every custom permission through a fresh `PermissionsApi`.
- Save continues to use `OrganizationUserUpdateRequest` and `UserAdminService.saveV2`. Recognized
  HTTP 400 problem details render as inline name/email errors and clear on the next edit; unexpected
  failures continue through the shared async-action error path.
- The dialog also ports revoke, restore, remove and claimed-member delete. It preserves the
  no-master-password double confirmation, key-connector wording, restore seat check, Enterprise
  managed-member warning, VFO1 delete terminology, success toasts and `MemberDialogResult` values.
- `edit-member-dialog.spec.tsx`: 16 RTL and pure-contract tests covering the original Angular spec's
  parity surface: initial/loading state, field editability and request inclusion, self-edit groups,
  PAM flag combinations and hidden grants, problem details, external IDs, restore constraints,
  remove/delete confirmations, generic action failures, missing details and permission clearing.
- The component is exported from the members React barrel but intentionally not opened yet.
  Package g's `useMemberDialogs()` will switch the opener; the Angular dialog remains the rollback.

Parity review: **PARITY**. Service calls, request fields, access mapping, permission preservation,
action ordering and close values match the Angular dialog. The React form owns only non-sensitive
member administration data; package e introduces no crypto or password handling.

Validation:

- Focused React suite: **1 suite, 16 tests passed**.
- Complete Angular + React members regression: **25 suites, 407 tests passed**.
- ESLint (`--max-warnings=0`) and Prettier: clean. Targeted TypeScript check: clean through a
  temporary config that directly included the unwired package-e source and spec.

Needs manual QA after package g wires the opener: edit each role, verify nested collection
permissions and group-inherited rows, exercise PAM flags on/off, and run revoke/restore/remove/delete
against throwaway members side by side with the Angular rollback.

## Package f — done (2026-11-06)

Files in `apps/web/src/react/admin-console/members/`:

- `invite-members-dialog.tsx`: React ports of `InviteMembersDialogComponent`, `ByLinkTabComponent`
  and the temporary `ByLinkTabTourComponent`.
  - By email: comma-separated emails (deduplicated), required + comma-separated + seat/batch limit
    (`tooManyEmailsForRemainingSeats` vs `tooManyEmails`) + revoked-email validators wrapped from
    the unchanged Angular sources; dynamic/seat-limited/single/zero seat hints; role select with
    Custom disabled without `useCustomPermissions` (plus the `customNonEnterpriseError` submit
    guard); custom-permission tree; PAM `manageAccessRules` / `manageRotation` gated on
    `usePam` + `Pam` (+ `PamAccessConnector`); SM checkbox (locked on SM standalone); "more
    settings" disclosure with groups and editable-only collections via u22's `AccessSelector`.
    Submit uses `MemberActionsService.invite`; failure toasts and keeps the dialog open, success
    toasts and closes with `MemberDialogResult.Saved`.
  - By link (`useInviteLinks`): verified-domain prefill only when no link exists (failures logged,
    never surfaced), create with the `InviteLinkAutoConfirm` value, domain-only update for an
    existing link, comma-only input rejected, copy with `Organization_InviteLinkClientCopied`
    telemetry, regenerate carrying the confirmation setting, deactivate, self-host
    email-verification warning, and the independently-saved require-admin-confirmation switch
    (serialized saves, rollback + `ValidationService.showError` on failure).
  - Tour (`showCoachMarks`): inert dummy data, 250 ms delayed first coach mark, back/next/finish,
    closing any popover finishes the tour (`MemberDialogResult.Canceled`); by-email tab disabled
    and footer hidden while touring. Keep the `guided-tour removal` checklist in mind for u32.
- The collection-permission tree and `PermissionCheckbox` are now exported from
  `edit-member-dialog.tsx` and shared, instead of a duplicate copy.

Fixes made while completing the package (the earlier draft had these gaps):

- Dirty tracking: `form.formState.isDirty` never re-rendered for the by-link form, so server
  emissions could overwrite unsaved domain edits and Copy stayed enabled while dirty. Now uses the
  field's dirty state, and link sync uses `reset` so the saved server value is the baseline.
- Require-admin-confirmation now syncs from every server emission, even with unsaved domain edits
  (Angular parity).
- The link field renders only when the link has a `url` (Angular `inviteLinkUrl` gate).
- VFO1 labels for `editAnyCollection` / `deleteAnyCollection` used non-existent keys
  (`editAnySharedFolders`); fixed via the shared tree (`editAnySharedFolder`,
  `deleteAnySharedFolder`).
- Save tooltip (`mustEnterAtLeastOneDomain`, left-center) uses the CL `Tooltip` instead of `title`;
  the self-host warning link uses `linkType="warning"`.

`invite-members-dialog.spec.tsx`: 21 RTL tests — helpers, by-link prefill/create/update/
comma-only/confirmation rollback/flag-off/copy+telemetry/regenerate, dirty-copy and switch-sync
regressions, missing-url gate, email normalization, comma-only and error-keeps-open, and the tour.

Parity review: **PARITY** after the fixes above. Same services, request shape, toasts, close
values, and flag gates. No crypto or password handling.

Validation:

- Members React suites: **6 suites, 71 tests passed**.
- Complete Angular + React members regression: **26 suites, 428 tests passed**.
- ESLint (`--max-warnings=0`) and Prettier clean; targeted tsc clean on the members React files via
  a temporary tsconfig.
- Not wired yet: `useMemberDialogs()` (package g) opens it; the Angular dialog stays the rollback.

Needs manual QA after package g: invite by email at seat limit, with invalid and revoked emails;
by-link create/update/copy/regenerate/deactivate with `InviteLinkAutoConfirm` on and off; tour
from the invite-link callout; PAM flags on/off.

## Package g — done (2026-11-06)

Files in `apps/web/src/react/admin-console/members/`:

- `members-page-logic.ts`: pure ports of `bulkMenuOptions`, `showConfirmBanner`, the
  `PeopleTableDataSource` status counts and selection helpers (`checkAllFilteredUsers`,
  `getCheckedUsers[InVisibleOrder|WithLimit]`, `limitAndUncheckExcess`), `showEnrolledStatus`,
  the revocation-reason key and `UserTypePipe`. `peopleFilter` and `MaxCheckedCount` are reused
  from the Angular `people-table-data-source` (still used by bit-web providers).
- `members-page-store.ts`: `MembersPageStore`, a framework-free port of `MembersComponent`'s state
  and every action (load, remove, reinvite, sendInvite, confirm, revoke, restore, invite, edit,
  account recovery, delete, all bulk actions incl. staged/invited `bulkSendInvite`, export),
  seat-limit gates, `handleMemberActionResult`, the `connect()` lifecycle (environment bulk
  limit, billing-metadata warm-up, billing warning dialogs, load on every organization emission,
  `viewEvents`), the 200 ms search debounce and the PM-40482 Staged→All fallback.
- `use-member-dialogs.ts`: `useMemberDialogs()`, the React `MemberDialogManagerService`: opens the
  React invite/edit/account-recovery/bulk dialogs from packages a–f with the same data, pre-open
  checks (Enterprise managed-member warning, no-master-password second confirmation, SM/PAM
  eligibility toast) and results. The entity-events dialog stays Angular (shared with reporting).
- `members-page.tsx`: `MembersPage` — free-trial banner, header search + invite, status toggles with
  berries, confirm-users callout, virtual table (66 px rows, email default sort, role sort),
  manage vs read-only cells, row menu and bulk menu (SM / Privileged Controls gated on
  `useSecretsManager` and `usePam` + `Pam`), export, reset-password policy icons.

Deliberately unchanged:

- `MemberActionsService` still opens the Angular bulk progress and bulk reinvite-failure dialogs
  itself (`startProcessing`, `offerResend`). The service is shared with bit-web providers, so the
  React ports from package a stay unwired until u27 gives the service an opener (decision logged).
- `isProcessing` is read at click time (`(click)="isProcessing ? null : …"`), not rendered.
- The invite-link callout service lives in the organization layout, not this page; it keeps
  opening the Angular invite dialog via `MemberDialogManagerService` until the layout moves.
- Angular quirks kept: most bulk menu items show with an empty selection (`every` on `[]`); a
  dismissed account-recovery dialog still reloads (result defaults to Ok); removal is by object
  identity.
- The inventory's "PAM column" does not exist in the current template; nothing was ported for it.

Tests: `members-page-store.spec.ts` (51 tests: every Angular spec case ported against the store,
plus connect/viewEvents/warnings, debounce, export, cloud selection caps and logic helpers) and
`members-page.spec.tsx` (10 RTL tests: sorting/badges/icons, status toggles, search param, empty
state, invite round-trip, row-menu edit tab, bulk remove with checked rows, export, read-only
mode, viewEvents).

Validation:

- Complete Angular + React members regression: **28 suites, 489 tests passed**.
- ESLint (`--max-warnings=0`, incl. React Compiler rules) and Prettier clean; targeted tsc clean
  via a temporary tsconfig including the members React files and specs (removed afterwards).
- Not routed yet: package h adds the `reactRoute` and re-provides `MemberExportService` /
  `UserStatusPipe` for the React host (`MemberExportService` is route-provided, not root).

Needs manual QA after h: all items in "Browser QA" above, plus selection behaviour with >500
members in cloud vs self-hosted, and the bulk progress dialog (Angular) appearing over the React
page for large reinvites.

## Package h — done (2026-11-06)

- `members.routes.ts`: the `""` route is now `...reactRoute({ reactId: "organization-members",
react: MembersPage, angular: MembersComponent })`. Guard
  (`organizationPermissionsGuard(canAccessMembersTab)`), `titleId: "members"` and the route-level
  `MemberExportService` / `UserStatusPipe` providers are unchanged and apply to both the React host
  and the Angular fallback (`MemberExportService` is not root-provided). The route stays lazy.
- `sponsored-families` remains the Angular `FreeBitwardenFamiliesComponent` child, unchanged.
- `getOrganizationRoute` is untouched, so the org root still redirects to `members` first.
- All other services the React page and dialogs use are root/CoreModule-provided; no
  `reactProviders` / `reactComponentProviders` needed (`MembersComponent` has no component providers).
- `apps/web/config/development.json`: `organization-members` added to `reactRoutes`. Rollback:
  remove the id (Angular page served, untouched).
- `members.routes.spec.ts`: 6 tests — React host on flag, Angular fallback off, providers on both,
  sponsored-families child kept on both.

Validation:

- Angular + React members regression: **29 suites, 495 tests passed**.
- ESLint (`--max-warnings=0`) and Prettier clean. `tsc` for `apps/web` and `bit-web`: 0 errors.
- Smoke manifest already lists `${ORG}/members` under u23.

Remaining before marking the unit done: Browser QA list above (flag on vs off), and key-management
owner review of bulk confirm (package c) and account recovery (package d).

## Browser QA (2026-11-07) — passed

Side by side on Vaultwarden 1.37.4: React build (`:8449`) vs Angular baseline (the same build minus
`organization-members`, `:8450`), each from an identical fresh seed per scenario. Scripts, seed and
output in `.debug/u23-qa` (gitignored): `scripts/{build,servers,run-all}.sh`, `lib.mjs`,
`qa1`–`qa6.mjs`, `cmp.py`.

Seed (`seed-final`): owner, alice (confirmed, enrolled in account recovery), bob (confirmed),
carol and dave (needs confirmation), erin (revoked), frank (invited), "QA Group", two collections,
Single organization + Account recovery policies. A Mailpit SMTP sink (`u23-mail`) is attached
because Vaultwarden only supports account recovery with email enabled.

Stubs, identical on both builds (Vaultwarden lacks the endpoints): billing metadata, invite link
(in-memory, echoing the SDK's sealed invite), `domain/mini` claimed domains, org `private-key`
(served from the seed DB), feature flags via `/api/config`, org abilities via sync, and claimed
members via the users list.

| Area                                                                                                                                               | Result                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Table: status tabs + counts, search (`?search=`), name/role sort, select-all, bulk and row menus, export                                           | Same; flags PAM / VFO1 / SM on and off same   |
| Invite by email: required, invalid, comma-only, revoked, >20, seat limit (Teams Starter), Custom gated, success payload/toast/row                  | Same                                          |
| Invite by link, `InviteLinkAutoConfirm` on and off: prefill, comma-only, create, copy, update, confirmation switch, regenerate, deactivate         | Same toasts and request sequence/bodies       |
| Invite-link callout + 3-step tour                                                                                                                  | Same                                          |
| Edit member: all member types, roles, Custom tree (mixed parent), groups/collections tabs, SM, revoke/restore/remove in dialog                     | Same (after fixes)                            |
| Bulk: confirm (fingerprints, key payload), reinvite, revoke, restore, remove, SM, Privileged Controls, delete claimed                              | Same requests, toasts and results             |
| Account recovery: validation, mismatch, request                                                                                                    | Same request (`recover-account`, same fields) |
| Guards: org root (owner → vault; manage-users custom → members), plain user blocked, sponsored-families, logged-out deep link, back/forward, title | Same and correct                              |

Found and fixed:

| Severity | Difference                                                                                                                     | Fix                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| medium   | React select options inside the invite/edit dialogs were under an `aria-hidden` overlay container (hidden from screen readers) | `overlayContainer()` picks the latest non-hidden container (react-components, + `overlay.spec.tsx`)              |
| medium   | Dialog title read "Edit memberbob" (visual and accessible name), all React dialogs with a subtitle                             | Space between title and subtitle in `Dialog` (+ spec)                                                            |
| low      | Custom role save omitted `false` permissions, and React warned "uncontrolled → controlled" when the server omits unset grants  | `memberFormValues` defaults grants, SM and PAM to `false`; request now sends all 13 fields like Angular (+ spec) |
| low      | No 16 px gap under by-link / by-email / bulk-confirm descriptions (`div` vs Angular `<p>`)                                     | `Typography as="p"` (tour counter `as="span"`)                                                                   |
| low      | `<div>` inside `<p>` warning after the above                                                                                   | `Link` content wrapper is a `span`                                                                               |

Accepted: invite dialog autofocuses Email (Angular intends it but its dialog fallback overrides it),
so blurring shows "Input is required." earlier; React menu items have no leading template
whitespace; React multi-select placeholder is an input `placeholder` and clear-all is a button
(as in u22); Custom option is `aria-disabled` in React (class only in Angular).

Not verifiable on Vaultwarden (same 422 on both builds): bulk enable Secrets Manager / Privileged
Controls and `recover-account`. Logging in with a recovered password therefore needs a real
Bitwarden server.

Validation after fixes: react-components 359 tests, `apps/web/src/react` 1,190 tests, members
Angular + React regression 29 suites / 496 tests passed; ESLint and Prettier clean on changed
files; `tsc` 0 errors for `apps/web`, `bit-web` and `react-components`.

Open before marking done: key-management owner review of bulk confirm (package c) and account
recovery (package d).

## Key-management review (2026-11-07) — passed

Scope: package c (`bulk-confirm-dialog.tsx`) and package d (`account-recovery-dialog.tsx`), compared
line by line with `BaseBulkConfirmComponent` + `BulkConfirmDialogComponent` and
`AccountRecoveryDialogComponent`.

Bulk confirm — **no findings.**

- Same services and instances via `useService`: `LegacyCompatKeyService.getFingerprint`,
  `EncryptService.encapsulateKeyUnsigned`, `KeyService.orgKeys$`,
  `OrganizationUserApiService.postOrganizationUsersPublicKey`, `OrganizationUserService.bulkConfirmUsers`.
- Key binding is kept: the exact public-key bytes that produced the displayed fingerprint are
  the ones encapsulated on submit. A key without a fingerprint is never encapsulated.
- The org key is resolved at submit time from the active account, only lives in a local variable,
  and a missing key throws before anything is sent. Only public keys are held in React state.
- The effect's `active` guard drops stale results (StrictMode double-run or unmount) — it never
  mixes keys from two fetches.
- Deprecated `getFingerprint` / `encapsulateKeyUnsigned` are unchanged from Angular and still shared
  with the provider bulk-confirm (u27). Moving to the SDK is a key-management follow-up, not part of
  the migration.

Account recovery — **no findings.**

- Password entry, validation and policy checks stay in the Angular `InputPasswordComponent`
  (`ChangePasswordDelegation`), hosted through `AngularComponentHost`. Input updates use
  `setInput`, so typed values survive policy loading. On unmount the ref is set to `null`.
- The new password is only a local in `submit`. It goes straight to
  `OrganizationUserResetPasswordService.recoverAccount` (unchanged; still used by key rotation).
  It is never stored in state, logged, or included in the toast or dialog result.
- Policy scoping (enabled, target org only; Admin/Owner exempt) and the brief window before
  policy options load (`undefined`) match the Angular `async` pipe.
- With 2FA off, `resetTwoFactor` is always `false`: React uses a disabled control, Angular a
  disabled control that is dropped from the value and replaced by `?? false`.

Checks: `git status` shows no changes under members `services/`, `components/bulk`,
`components/account-recovery`, `libs/key-management`, `libs/legacy-crypto` or `libs/admin-console`.
The focused suites pass (15 tests).

Not covered (environment): a real `recover-account` and login with the recovered password need a
Bitwarden server (Vaultwarden returns 422 on both builds). Do this once on a staging server before
the `organization-members` flag goes on in production.

Unit marked **done**. Next: u25-bit-leaves.
