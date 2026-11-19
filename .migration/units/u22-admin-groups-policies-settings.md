# u22-admin-groups-policies-settings

Status: **done** (2026-11-06). Packages a–g are implemented. Browser QA 1 (policies page), QA 2 (simple policy editors), QA 3 (multi-step / complex policy editors), QA 4 (groups), QA 5 (organization two-step login), QA 6 (organization info / account) and QA 7 (route guards, settings redirect, navigation) passed.
Depends on u09-cl-dialog and u11-cl-table (both done). Blocks u23-admin-members and u25-bit-leaves.

## Scope

All routes sit under `organizations/:organizationId` (`OrganizationLayoutComponent`; parent guards
`deepLinkGuard()`, `authGuard`, `organizationPermissionsGuard(canAccessOrgAdmin)`), defined in
`organization-routing.module.ts`.

| Path                  | Component                                                                                                                     | Guards / data                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `groups`              | `GroupsComponent` (eager)                                                                                                     | `canAccessGroupsTab`; `titleId: "groups"`                                               |
| `settings`            | lazy `organizationSettingsRoutes`                                                                                             | `canAccessSettingsTab`                                                                  |
| `settings/`           | none — `organizationRedirectGuard(getSettingsRoute)`: account → policies → tools/import → sso → scim → device-approvals → `/` | —                                                                                       |
| `settings/account`    | `AccountComponent`                                                                                                            | `o.isOwner`; `titleId: "organizationInfo"`                                              |
| `settings/two-factor` | `TwoFactorSetupComponent`                                                                                                     | `o.use2fa && o.isOwner`; `titleId: "twoStepLogin"`                                      |
| `settings/policies`   | `PoliciesComponent`                                                                                                           | `org.canManagePolicies`; canDeactivate `PoliciesDeactivateGuard`; `titleId: "policies"` |

Out of scope: `settings/tools/*` (already React), `sso`/`scim`/`device-approvals` (bit-web, u25 —
keep the redirect order). No route-level feature flags; policy `display$` checks use flags
(Autotype MVP, `VFO1Foundation`).

## Inventory (lines)

Under `apps/web/src/app/admin-console/organizations/`:

| Piece                                                                                      | Lines                    | Spec    | Notes                                                                                                             |
| ------------------------------------------------------------------------------------------ | ------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------- |
| manage/groups.component (.ts/.html)                                                        | 326 / 111                | none    | Table page; stories                                                                                               |
| group-add-edit (add/edit dialogs, service, types)                                          | 103+70, 185+105, 295, 53 | none    | Access selector shared with u23/u24 (to confirm)                                                                  |
| settings/account.component                                                                 | 317 / 143                | none    | Reactive form, heavy RxJS; danger zone, fingerprint, API key, purge vault; `OrganizationKeysRequest` key backfill |
| settings/components/delete-organization-dialog                                             | 194 / 35                 | none    | Destructive, user verification                                                                                    |
| settings/two-factor-setup.component                                                        | 146                      | —       | Extends user-side component; org Duo only (to confirm)                                                            |
| policies/ (page, drawer, multi-step dialog/modal, list service, guard, 17 OSS definitions) | ~4,040 total             | ~3,160  | Specs for all but disable-send, send-options, send-controls, restricted-item-types                                |
| bit-web policy files (6 extras incl. session timeout)                                      | ~2,370 total             | partial | Registered by overriding `POLICY_EDIT_REGISTER` in `bit-web/app.module.ts:47`                                     |

### Policy register

- `POLICY_EDIT_REGISTER` (`policies/policy-register-token.ts`) is a
  `SafeInjectionToken<BasePolicyEditDefinition[]>`. OSS provides `ossPolicyEditRegister`
  (`core.module.ts:256`); bit-web overrides it with `ossPolicyEditRegister.concat([...])`.
- Definition: `name`, `description` (+VFO1), `type`, `category`, `priority`, `component`, optional
  `editDialogComponent`, `warningKey`, `prerequisiteKey`, `display$(org, configService)`,
  `enabled(policy)`.
- `BasePolicyEditComponent`: `enabled` control, optional `data` group, `policySteps`; `savePolicy()`
  asserts `keyService.orgKeys$` then `policyApiService.putPolicy`.
- OSS (17): TwoFactorAuthentication, MasterPassword, RemoveUnlockWithPin, ResetPassword,
  PasswordGenerator, SingleOrg, RequireSso, OrganizationDataOwnership, DisableSend, SendOptions,
  SendControls, RestrictedItemTypes, DesktopAutotypeDefaultSetting, UriMatchDefault, FillAssist,
  AutoConfirm, OrganizationUserNotification. Shared `simple-toggle-policy`.
- Bit-web (6): SessionTimeout, DisablePersonalVaultExport, FreeFamiliesSponsorship, ActivateAutofill,
  AutomaticAppLogin, BlockClaimedDomainAccountCreation.

Reusable React: `angular-component-host.tsx`, `reactRoute`, `settings/two-factor.tsx`,
`settings/account.tsx`, `key-management/session-timeout.tsx`, `emergency-access.tsx` (table +
dialogs), `auth/user-verification-form-input.tsx`, u21 dialogs.

## Package a — policy registry + policies page complete (2026-11-05)

The organization `settings/policies` route now serves `PoliciesPage` through `reactRoute`
(`reactId: "organization-policies"`), with `PoliciesComponent` as the flag-off rollback. The
route keeps `organizationPermissionsGuard(canManagePolicies)`, `PoliciesDeactivateGuard` and
`titleId: "policies"`.

- **Registry** (`apps/web/src/react/admin-console/policies/policy-registry.ts`): a React
  `PolicyDefinition` (keys + VFO1 variants, category, priority, `display$`, `enabled`, `editor`)
  and `createPolicyRegistry`, which reproduces `PolicyListService`'s priority sort,
  registration-order tie-break and fixed section order. `policyRegistryFromRegister` adapts the
  value of `POLICY_EDIT_REGISTER`, so the OSS build gets `ossPolicyEditRegister` and bit-web gets
  its `ossPolicyEditRegister.concat([...])` override with no second list to keep in sync. Every
  definition's `editor` is `{ kind: "angular", definition }` until packages b–c add React editors.
- **Page**: categories with `display$` filtering and empty sections dropped, on/off badges from
  each definition's `enabled()`, VFO1 title/description keys and breadcrumbs, the spinner until
  sections, policies and organization have loaded, refetching from the API whenever the synced
  policies change, and the `?policyId=` launch. Clicking a policy opens
  `editDialogComponent ?? PolicyEditDrawerComponent` through the Angular `DialogService` with the
  Angular definition, then restores focus to the trigger.
- **Deactivate guard**: `PoliciesDeactivateGuard` now calls the routed component's
  `canDeactivate()` when it has one, and otherwise the handler the React page registers
  (`policies-deactivate-handler.ts`, the u13 unsaved-Send-edits pattern). The handler closes the
  open drawer, so its discard-edits prompt decides; with no drawer it allows navigation. Locked or
  logged-out sessions still skip the prompt. Unmounting closes any open drawer.
- The policies barrel now also exports `PolicyEditDrawerComponent`, `PolicyListService` and the
  handler functions (the web lint rule forbids deep imports into `organizations/policies/*`), and
  re-exports `PolicyEditDialogResult` with `export type`.

Parity quirks kept:

- As in the Angular `combineLatest`, a `?policyId=` launch re-opens the drawer each time the org
  policies refetch (after a sync).
- A missing organization leaves the spinner up. Angular's async pipe sends that error to the
  `ErrorHandler`; React catches it, so the page doesn't unmount through an error boundary.

Implementation note: the org-policies stream is subscribed once in an effect, not through
`useObservable`. The extra synchronous read `useObservable` does would send a second
`getPolicies` request.

Validation:

- Focused tests: **3 new suites, 22 tests passed** (registry parity with `PolicyListService`
  on the real OSS register, page, guard fallback). Existing policies specs still pass.
- Regression: `apps/web/src/react`, `apps/web/src/app/admin-console` and bit-web admin-console:
  **137 suites, 1,921 tests passed**.
- Targeted ESLint and Prettier: clean. Targeted TypeScript (web, web spec, bit-web configs): no
  errors in package a files. Other pre-existing diagnostics elsewhere in the worktree remain.
- OSS (`webpack`) and bit-web (`bit-web/webpack.config.js`) development builds compiled, then
  failed only on diagnostics already in the worktree from earlier units (`react/auth/lock.tsx`,
  `react/billing/pricing-card.tsx`, `enter-billing-address.tsx`, `enter-payment-method.tsx`).
  No build error came from package a files.
- Needs manual QA: compare the Angular and React pages on OSS and bit-web builds, including the
  bit-web policies appearing in their categories; open and save a policy; navigate away with a
  dirty drawer (discard prompt, then stay or leave); `?policyId=` from the event logs; VFO1 flag
  on and off.

## Package b — simple policy editors complete (2026-11-05)

Every package b policy now opens a React drawer (`policy-edit-drawer.tsx`) instead of its Angular
one. The Angular definitions stay the source of truth for names, keys, callouts, `display$` and
`enabled()`; only the editor component is replaced.

- **Editor contract** (`policy-editor.ts`): a `ReactPolicyEditor` is the React counterpart of a
  `BasePolicyEditComponent` subclass: `defaultValues` (`ngOnInit` + `loadData`), `rawData`
  (`data.getRawValue()`), `invalid` (`data.status === "INVALID"`), optional `buildRequest`, and a
  `Fields` component bound to the drawer's react-hook-form form `{ enabled, data }`.
- **Selection**: editors are keyed by the Angular component they replace, so one entry for
  `SimpleTogglePolicyComponent` covers every simple-toggle definition, including bit-web's. A
  definition uses its React editor only if it opens the dialog that editor ports (the default drawer,
  or `MultiStepPolicyEditDialogComponent` for `presentation: "multiStep"`); any other custom dialog
  stays Angular. The new `REACT_POLICY_EDITORS` token mirrors `POLICY_EDIT_REGISTER`: the OSS
  build provides nothing and falls back to `ossReactPolicyEditors`, and bit-web's `app.module`
  provides `bitReactPolicyEditors` (OSS map + Activate autofill).
- **Drawer** (`PolicyEditDrawer`): load with the 404 → new-policy fallback, VFO1 drawer title and
  description keys, on/off badge, prerequisite (with link) and warning callouts with
  `hideWarningVfo1`, Save disabled until the data or switch changes (`policyDataHasChanged`), when
  invalid, or when `canToggleState` is false, the org-key wait, the "editedPolicyId" toast,
  close with `"saved"`, error toasts, and the discard guard (close predicate, `beforeunload`, both
  disarmed on lock/logout). `presentation: "multiStep"` reproduces a single-step
  `MultiStepPolicyEditDialogComponent`: no badge while loading, no callouts, Save gated only on
  validity, and `savePolicy`'s `assertNonNullish` org-key checks.
- **Page**: React editors open through the React `DialogService`; the rest still open their Angular
  drawer. Because each service only closes its own drawers, the page closes the open drawer (either
  framework, through its discard prompt) before opening the next.
- **Editors ported** (`editors/`): simple toggle (two-step, remove PIN, single org, require SSO,
  restricted item types, autotype, and bit-web personal vault export, free families sponsorship,
  block claimed domain account creation), disable Send, Send options, Send controls, URI match
  default, master password (multi-step presentation), password generator, Fill Assist,
  organization user notification, and bit-web Activate autofill
  (`bit-web/.../activate-autofill.react.tsx`).
- Still Angular after package b: reset password, organization data ownership, auto confirm, session
  timeout, automatic app login (all ported in package c).
- The policies barrels now also export the editor component classes and the drawer key helpers
  (`policyDrawerTitleKeys`, `policyDrawerDescriptionKeys`, `policyTitleKeys`).

Parity quirks kept:

- **Dirty means "edited by the user"**, not "differs from saved": reverting a change still
  prompts on close. Changes Angular makes with `patchValue` (Send controls' Send switch, Send type
  multi-select and deletion-date checkbox) don't count as edits, so they don't prompt.
- **Simple-toggle policies with saved data**: they compare the saved data with `undefined`, so Save
  is enabled as soon as the policy has any data.
- **Fill Assist**: the saved data (`rulesUrl`) never matches the raw form (`ruleSource`,
  `rulesUrl`), so Save is always enabled for a saved policy.
- **Send controls**:
  - The Send type multi-select is disabled until the policy has been saved once, because it binds
    the saved `enabled`.
  - Claimed domains are only fetched for a policy that has been saved.
  - `loadData` writes its defaults into the saved response data, which moves the
    changed-data baseline, and re-runs (overwriting edits) when the temporary item sharing flag
    changes.
- **Organization user notification**:
  - Single organization is read once at open. Without a synchronous value, the switch stays
    disabled.
  - Turning the policy off and on leaves the button text disabled until the header changes.
- **Password generator**: hidden sections keep their validators, so an out-of-range hidden value
  still blocks Save.

Validation:

- Focused tests: **3 new suites, 35 tests** — drawer (13: load/404, callouts and VFO1 keys,
  Save rules, save/toast/close, org-key errors, discard guard incl. lock disarm, multi-step), editors
  (20, including the four previously spec-less policies: disable Send, Send options, Send controls,
  restricted item types via the simple toggle), and bit-web Activate autofill + bit register
  mapping (2). Page spec +3 (React drawer, custom dialog stays Angular, cross-framework close);
  registry spec +2 (the real OSS register maps exactly the package b policies to React).
- Regression: `apps/web/src/react` + `apps/web/src/app/admin-console`: **131 suites, 1,868 tests
  passed**; bit-web admin-console: **9 suites, 93 tests passed**.
- ESLint (changed files): no errors; 3 warnings, all in Angular templates package b didn't touch.
  Prettier: clean. TypeScript (web, bit-web, and the new specs): no errors in package b files.
- bit-web development build (`npm run build:bit:dev`) compiled, then failed only on the 11
  diagnostics already in the worktree from earlier units (`react/auth/lock.tsx`,
  `react/billing/pricing-card.tsx`, `enter-billing-address.tsx`, `enter-payment-method.tsx`), as in
  package a. No build error came from package b files. The OSS build wasn't run separately; the web
  TypeScript check covers the same files.
- Needs manual QA: open and save each ported policy on OSS and bit-web builds and compare with
  the Angular drawer (flag off); dirty a drawer then close, navigate away, and reload (prompt
  each time); lock with a dirty drawer (no prompt); master password with Key Connector; Send
  controls with claimed domains; Fill Assist on cloud and self-hosted; user notification with single
  org on and off; VFO1 on and off.

## Package c — multi-step / complex policy editors complete (2026-11-05)

Every policy in the OSS and bit-web registers now opens a React editor; the Angular drawer path
remains only for a definition whose component has no React editor or that opens a dialog its
editor doesn't port.

- **Multi-step contract** (`policy-editor.ts`): `ReactPolicyEditor.steps` is the React
  `PolicyStep`. Angular's step templates become `Title`/`Body`/`Footer` components (they receive
  `PolicyStepProps`, including `modal`), and `sideEffect(ctx)` receives the form values, the
  organization, a `ServiceLocator`, `navigate` and the default `savePolicy`. A custom `Footer` owns
  its disabled state, as Angular's `footerContent` reads `disableSave` itself. `Fields` now also
  receives `currentStep`. Without `steps`, a `multiStep` editor gets the single save step.
- **Async `buildRequest`**: it may return a promise and receives `PolicyRequestContext`
  (`t`, `organization`, `services`, and the `orgKey` the drawer resolved), matching
  `buildRequest(orgKey)`.
- **Drawer** (`PolicyEditDrawer`): runs `MultiStepPolicyEditDialogComponent.submit` — the step's
  side effect, then toast + close on the last step or `{ closeDialog: true }`, otherwise advance
  and reset the discard guard's baseline (`markAsPristine`). Default button reads Save on the last
  step and Next before it (also Next while loading, when Angular has no steps yet). Custom step
  titles use the new `Dialog.titleContent` slot (Angular's `[bitDialogTitle]`).
- **Modal** (`modal: true` in the drawer data): `MultiStepPolicyEditModalComponent` — no badge, a
  Cancel button beside the default button, opened with `open` instead of `openDrawer`. The vault
  page's first-time auto-confirm prompt (`WebVaultPromptService`) opens it through
  `ReactDialogBridge` when the `organization-policies` React flag is on, and the Angular modal
  otherwise.
- **Editors ported**:
  - `editors/reset-password.tsx` — prerequisite and Key Connector callouts, auto-enroll disabled
    and cleared while the policy is off.
  - `editors/organization-data-ownership.tsx` (single-step multi-step) — My Items transfer prompt,
    and the encrypted "My items" `defaultUserCollectionName` metadata via `EncryptService` with
    the org key, unchanged from Angular.
  - `editors/auto-confirm.tsx` — two steps: risk acknowledgement gating the switch, Save disabled
    while both the synced policy and switch are off, SingleOrg enabled first and rolled back on
    failure, setup-dialog state dismissed, early close when turned off or for manage-policies-only
    users; then the extension step navigating to `/browser-extension-prompt?url=AutoConfirm`.
  - bit-web `key-management/policies/session-timeout.react.tsx` — type/hours/minutes/action form,
    "never" (React port of `SessionTimeoutConfirmationNeverComponent`) and "on system lock"
    confirmations with revert to the last confirmed type, legacy data without `type` read as
    custom, `buildRequestData` errors as toasts, 8-hour backwards-compatible minutes.
  - bit-web `automatic-app-login.react.tsx` — IdP host field.
- Registration: OSS editors in `ossReactPolicyEditors`; session timeout and automatic app login in
  `bitReactPolicyEditors`. The Angular barrels now export `ResetPasswordPolicyComponent` and
  `AutoConfirmPolicyEditComponent`; the React barrel exports `PolicyEditDrawer`,
  `PolicyEditDrawerData`, `autoConfirmPolicyEditor`, `patchData` and `PolicyEditorContext`.
- Shared additions: `useServiceLocator()` (react-core) and `Dialog.titleContent`
  (react-components).

Parity quirks kept:

- **Reset password / session timeout**: the raw form never matches saved data with fewer keys
  (`{}` for a never-saved reset-password policy; session timeout's raw `hours`), so Save is
  enabled without changes, as in Angular.
- **Auto confirm**: the risk checkbox is not part of the policy form, so ticking it alone doesn't
  prompt on close; the side effect does not assert org keys (Angular overrides `savePolicy`).
- **Session timeout**: the declined type change briefly shows the new value before reverting;
  React confirms type changes in order like the `concatMap`, but reads the last confirmed type when
  each confirmation starts rather than when the change was emitted.
- **Data ownership** reads `useMyItems` from the organization passed to the drawer rather than
  re-reading it from `OrganizationService` (same organization, same value).

Validation:

- Focused tests: new `editors/package-c-editors.spec.tsx` (10: reset password ×2, data ownership
  ×3, auto confirm ×5 incl. SingleOrg rollback and early closes), bit-web
  `session-timeout.react.spec.tsx` (6) and `automatic-app-login.react.spec.tsx` (2); drawer spec +4
  (steps/Next/side effects/guard baseline, `closeDialog`, async `buildRequest` with org key, modal
  Cancel); registry spec now expects every OSS policy in React (+1 for a custom dialog staying
  Angular); bit-web mapping spec expects no Angular editors; `web-vault-prompt.service.spec` +1
  (React modal behind the flag).
- Regression: `apps/web/src/react` + `apps/web/src/app/admin-console` +
  `apps/web/src/app/vault/services`: **139 suites, 1,989 tests passed**; bit-web admin-console +
  key-management: **13 suites, 158 tests passed**; react-components dialog (11) and react-core (15)
  passed.
- ESLint and Prettier on all changed files: clean. TypeScript (web and bit-web configs): no errors
  in package c files; the remaining diagnostics are pre-existing spec typing errors elsewhere.
- bit-web development build (`npm run build:bit:dev`) compiled, then failed only on the same 11
  diagnostics already in the worktree from earlier units (`react/auth/lock.tsx`,
  `react/billing/pricing-card.tsx`, `enter-billing-address.tsx`, `enter-payment-method.tsx`), as in
  packages a–b. No build error came from package c files.
- Not done: browser verification. Exercising the drawers needs a running server with an
  organization; earlier units recorded that this workspace rejects the loopback listener.
- Needs manual QA (OSS and bit-web, flag on and off): account recovery with and without Key
  Connector; data ownership with and without My Items (check the "My items" collection is created
  for members); auto confirm from the policies page and from the vault first-time prompt (modal),
  including with Single org already on, turning it off, and a manage-policies-only custom role;
  session timeout never / on system lock confirm and cancel, custom times, legacy minutes-only
  data; automatic app login host round-trip.

## Package d — groups page, add/edit dialog, access selector complete (2026-11-05)

The React groups page and dialog are built and tested. The `groups` route still serves the Angular
`GroupsComponent`; package g switches it to `reactRoute` (with the Angular page as flag-off rollback).

- **Access selector** (`apps/web/src/react/admin-console/access-selector/`): a controlled React port
  of `bit-access-selector`, shared with u23 (member dialog) and u24 (collection dialog). Value and
  `onChange` replace the `ControlValueAccessor`; the selection is derived from `value` + `items`
  instead of `FormSelectionList`. It keeps the Angular contract: readonly items always listed (muted,
  with their `readonlyPermission` label, no remove button) and never emitted; emitted rows sorted
  by type → listName → labelName → readonly (`I18nService.collator`); `{ id, type }` in Hidden and
  Readonly modes, `{ id, type, permission }` in Edit mode; the top permission select sets the
  permission for newly added items (`initialPermission`); `disabled` hides the multi-select and
  remove buttons; `hideTable` uses the inline multi-select (removals apply immediately, additions
  on close); member rows show role, invited badge and email; optional group column; VFO1 icons and
  permission labels. Also exports `useVfo1Enabled`, `accessItemIcon`, `accessItemComparator`,
  `userTypeLabel` and a `PermissionMode` const with the Angular enum's values.
- **Data** (`groups/group-add-edit-data.ts`): framework-neutral port of `GroupAddEditService`:
  organization, collection access items (readonly unless `canEditGroupAccess`, dropped unless the
  group already has them), member items (current user hidden when they may not add themselves and
  aren't already in the group), group details with the `getGroupUsers` members (errors logged →
  `undefined`), `cannotAddSelfToGroup`, `canAssignAccessToAnyCollection`, `loaded`, and `saveGroup`.
  The Angular service and dialogs are unchanged.
- **Dialog** (`groups/group-add-edit-dialog.tsx`): one `GroupAddEditDialog` for both Angular dialogs
  (`groupId` → edit). Spinner until loaded; tabs Group info / Members / Collections with
  `initialTab`; name required, max 100, autofocused; edit title with the group name, read-only
  external ID with copy button (same element ids), delete icon button (confirm, delete, toast, close
  `deleted`); invalid submit toasts `fieldOnTabRequiresAttention` when not on the info tab; save toasts
  `createdGroupId`/`editedGroupId` and closes `saved`. Reuses `GroupAddEditTabType` and
  `GroupAddEditDialogResultType` from the Angular types file.
- **Page** (`groups/groups-page.tsx`): `GroupsPage` — header search (200 ms debounce, seeded from
  `?search=`) and Add group; spinner; `noGroupsInList`; page-scroll `VirtualTable` (50 px rows)
  sorted by name; collection badges (max 3, collator-sorted, names from decrypted org collections);
  id/name-only filter; checkbox cell toggle, select-all-visible, header bulk delete; row menu (edit
  info, members, collections, delete); cell clicks open the dialog on the matching tab; saved →
  refetch groups only, deleted → row removed locally.
- Shared change: `VirtualTable` gains `rowClassName` (Angular puts `tw-h-[50px]` on each
  `tr *cdkVirtualFor`).

Parity quirks kept:

- **Checked rows reset on refetch** (Angular builds new rows with `checked: false`); bulk delete
  includes checked rows hidden by the search, in API order, and the header checkbox is not bound
  to the rows' state.
- **Edit dialog re-patches** the form whenever the group or collection items re-emit (Angular's
  `effect`), so a sync during editing overwrites edits.
- **External ID** saves as `""` for a new group and `undefined` when the edited group has none.
- **Collection names** of collections not in the org list stay as empty badges.

Not ported (documented differences):

- The access selector emits only on user actions. Angular also re-emits a normalized (sorted,
  unknown ids dropped) value when `items` changes, marking the control dirty; the group dialog has no
  dirty guard and its values only contain known ids, so the saved request is the same.

Validation:

- Focused tests: **3 new suites, 30 tests** — access selector (10: empty row, sort, Hidden/Edit
  emission shapes, removal + touched, readonly rows, initial permission, roles/invited, disabled,
  columns), dialog (9: spinner, validation + tab toast, add save request, initial tab, restricted
  copy, edit patch/external id/readonly exclusion and save request, self-hiding, delete confirm and
  decline), page (11: load/sort/badges, debounced id/name filter, query param, empty, add → refetch,
  tab per cell/menu, edit-deleted removal, row delete confirm/decline, bulk delete incl. hidden
  checked rows, empty bulk delete). Groups had no Angular specs.
- Regression: `apps/web/src/react` + `apps/web/src/app/admin-console`: **135 suites, 1,913 tests
  passed**; react-components table suites: **3 suites, 41 tests passed**.
- ESLint and Prettier on all changed files: clean. TypeScript: no errors in package d files (checked
  through a temporary tsconfig rooted at the new barrels, since nothing imports them until g).
- Not run: OSS/bit-web builds (the page is not in the bundle until g) and browser verification.
- Needs manual QA (after g, flag on vs off): list, sort, search and `?search=`; add group with
  members and collection permissions; edit with an externally provisioned group (external ID copy);
  readonly collections for a user without "edit group access"; manage-only admin hidden from
  members; delete from dialog, row menu and bulk delete; VFO1 on and off.

## Package e — organization two-step login complete (2026-11-05)

`OrganizationTwoFactorSetupPage` (in `apps/web/src/react/settings/two-factor.tsx`) is built and
tested. The `settings/two-factor` route still serves the Angular `TwoFactorSetupComponent`; package
g switches it to `reactRoute`, keeping the `o.use2fa && o.isOwner` guard and the Angular page as
the flag-off rollback.

- **Shared template**: the provider rows (`twoFactorProviderRows`), status loading/updating
  (`useTwoFactorProviders`), premium check and the `bit-item-group` list (`TwoFactorProviderList`)
  are now shared by the personal and organization pages, as both Angular pages share
  `two-factor-setup.component.html`. The personal page's behavior is unchanged.
- **Organization page**: `WebHeader` titled `twoStepLogin` (route `titleId`), with settings →
  two-step login breadcrumbs under VFO1; no page `h1`, recovery-code callout or policy warning
  (Angular hides them when `organizationId` is set). Enterprise orgs get the enterprise text with a
  link to `settings/policies` (Angular `routerLink="../policies"`) and the SSO paragraph; other tiers
  get the Teams text. Only the `OrganizationDuo` provider is listed, loaded with
  `getTwoFactorOrganizationProviders(organizationId)` once the organization has emitted, as
  Angular's `concatMap` does.
- **Manage**: verify with `{ type: OrganizationDuo, organizationId }` (the React verify dialog
  already used `getTwoFactorOrganizationDuo`), then `TwoFactorDuoDialog` with `organizationId`.
- **Duo dialog**: with `data.organizationId` it calls `putTwoFactorOrganizationDuo` and
  `deleteTwoFactorOrganizationDuo` (`TwoFactorOrganizationDuoDeleteRequest`); without it, the
  personal endpoints as before. The client secret is only sent in the update request and shown as
  in Angular. Nothing new is logged.
- **Fix**: the enabled check icon passed `aria-label` to the React `Icon`, which only reads
  `ariaLabel`, so it had no accessible name (on the personal page too). It now passes
  `ariaLabel`, like Angular's `[ariaLabel]`.

Parity quirks kept:

- **Declined disable**: the dialog still closes with status `true`, as Angular's org parent closes on
  the first `onChangeStatus`, emitted after a declined confirmation.
- **Premium button**: the shared list keeps the lapsed-premium Disable branch, which never shows
  for organization Duo (`premium: false`).

Not ported (documented differences):

- Angular re-runs the base `ngOnInit` on every `organizations$` emission, appending the provider
  row again each time (a duplicate row after a sync). React lists it once and loads statuses once
  per organization id.

Validation:

- Focused tests: new `two-factor-organization.spec.tsx` (**11 tests**): page (only org Duo with
  status from the org endpoint, waits for the organization, Teams vs Enterprise text and policies
  link, VFO1 breadcrumbs on/off, verify with organization id → org Duo dialog → status update,
  cancelled verification) and Duo dialog (org enable, org disable with toast, personal endpoint
  without an organization id). Existing two-factor specs still pass.
- Regression: `apps/web/src/react` + `apps/web/src/app/admin-console` +
  `apps/web/src/app/auth/settings`: **141 suites, 1,952 tests passed**.
- ESLint and Prettier on changed files: clean. TypeScript (`apps/web/tsconfig.json` and
  `tsconfig.spec.json`): no errors in package e files; the remaining diagnostics are pre-existing
  ones elsewhere in the worktree.
- Not run: OSS/bit-web builds (the org page is not routed until g) and browser verification.
- Needs manual QA (after g, flag on vs off): Teams and Enterprise orgs (text, policies link); enable
  org Duo with valid credentials, disable (confirm and decline), cancel verification; enabled tick
  after each; VFO1 breadcrumbs; non-owner / no `use2fa` still blocked by the guard.

## Package f — organization info / account complete (2026-11-05)

`OrganizationAccountPage` and its destructive-action dialog are built and tested under
`apps/web/src/react/admin-console/organization-account/`. The `settings/account` route still serves
the Angular `AccountComponent`; package g performs the `reactRoute` cutover with Angular rollback.

- **Organization details**: loads the organization domain object, API response and public key in the
  same order as Angular; name/billing-email validation and cloud/self-hosted disabled states; avatar
  and fingerprint phrase; save toast. If the organization lacks its public/private key pair, save
  performs the existing `orgKeys$` → `LegacyCompatKeyService.makeKeyPair` backfill and sends an
  `OrganizationKeysRequest` unchanged. This crypto path needs @bitwarden/team-key-management-dev
  review at cutover.
- **Collection management**: all four toggles and `OrganizationCollectionManagementUpdateRequest`,
  with collection/shared-folder VFO1 labels and success toast.
- **API key**: view and rotate use the existing React `ApiKeyDialog`, organization endpoints,
  `api.organization` scope and `client_credentials` grant. The dialog data contract is now exported
  for reuse; the secret remains component state and is never logged.
- **Delete organization**: React `DeleteOrganizationDialog` loads the organization and its ciphers,
  ignores soft-deleted items, groups active content by cipher type with singular/plural labels,
  preserves both regular and invalid-Families-for-Enterprise copy, verifies the user, deletes,
  toasts and returns `deleted`. The account page navigates home only after that result.
- **Purge vault**: retains the established Angular `PurgeVaultComponent` through the dialog bridge,
  with the organization id, matching the incremental migration pattern and existing verification.
- **Shared UI**: reuses the React `AccountFingerprint` and `DangerZone` already ported for personal
  account settings.

Parity notes:

- As in Angular, both forms are patched again whenever the organization stream re-emits, so a sync
  can overwrite in-progress edits.
- The page does not add a dirty-navigation guard; the Angular page has none.
- The destructive dialog's content inventory is informational and excludes soft-deleted ciphers,
  exactly as the Angular implementation does.

Validation:

- New focused suite: **9 tests passed** (content summary; load/render; key backfill save;
  self-hosted disabled state; VFO1 collection update; API-key view/rotate; page delete/purge;
  regular deletion; invalid-Families copy).
- Adjacent React regression (`organization-account`, personal account and security keys): **3 suites,
  61 tests passed**.
- ESLint and Prettier on package f files: clean. Web application and spec TypeScript checks report no
  package f diagnostics; the application check still has the pre-existing worktree diagnostics from
  earlier units.
- Needs manual QA (after g, flag on vs off): cloud owner with and without subscription editing;
  self-hosted owner; fingerprint and legacy key backfill; all collection-management switches under
  VFO1 on/off; view and rotate API key; purge on a throwaway organization; delete with empty and
  mixed-content organizations, including verification cancellation/failure.

## Package g — route cutover complete, needs browser QA (2026-11-05)

The remaining Unit 22 pages now use `reactRoute`, with independent rollback ids enabled in the
development configuration:

- `organizations/:organizationId/groups` → `GroupsPage` (`organization-groups`), with
  `GroupsComponent` as the Angular fallback.
- `organizations/:organizationId/settings/account` → `OrganizationAccountPage`
  (`organization-account`), with `AccountComponent` as the Angular fallback.
- `organizations/:organizationId/settings/two-factor` → `OrganizationTwoFactorSetupPage`
  (`organization-two-factor`), with `TwoFactorSetupComponent` as the Angular fallback.

The paths, `titleId` values and permission guards are unchanged. The settings parent guard and
`getSettingsRoute` are untouched, so the account → policies → tools/import → SSO → SCIM →
device-approvals → `/` redirect order remains. The policies route still has
`PoliciesDeactivateGuard`. None of the three Angular components has component-level providers, so
the route host needs no React-only provider bridge.

Cutover exposed four stale `FormControl control` props in the organization account page that were
not compiled while the page was unrouted. They were removed; the checkbox controls register with
`FormControl` through its child context, matching the other React forms.

Validation:

- Focused routed-page regression: **4 suites, 40 tests passed** (groups page and dialog,
  organization account, organization two-step login).
- Broader regression: `apps/web/src/react` + `apps/web/src/app/admin-console`: **137 suites,
  1,933 tests passed**. Existing console warnings remain.
- Targeted ESLint and Prettier: clean.
- Angular/React parity review: no high or medium differences. It verified guards, metadata,
  redirects, policy deactivation, provider scope, unique route ids and Angular rollback.
- OSS and bit-web development builds both bundled the three React routes. Both then stopped on the
  same 11 pre-existing diagnostics from earlier units (`react/auth/lock.tsx`,
  `react/billing/pricing-card.tsx`, `enter-billing-address.tsx`, `enter-payment-method.tsx`); no
  Unit 22 diagnostic remains.
- Rollback: the normal test environment exercises the Angular fallbacks, while both development
  builds exercised the enabled React ids; the shared `reactRoute` suite covers explicit flag-on,
  flag-off and non-development behavior.
- Needs manual QA: this workspace cannot run the authenticated organization routes in a browser.
  Compare flag on/off for the package d–f scenarios above, including guards and the settings root
  redirect. Until that comparison is complete, Unit 22 remains `needs-qa`.

## Browser QA 1 — policies page (2026-11-06) — passed

Side-by-side on Vaultwarden 1.37.4, React build vs Angular baseline (the same build minus the four
Unit 22 route ids, via a temporary `config/local.json`), with the u15 seed account and organization.
Commercial builds on `:8445`/`:8446`, OSS builds on `:8447`/`:8448`. Scripts and output are in
`.debug/u22-qa` (gitignored): `build.sh`, `build-oss.sh`, `servers.sh`, `policies-qa.mjs`.

- VFO1 is set through the `/api/config` response, since Vaultwarden can't serve it. The "all policies" run
  also turns on `useSso`, `useResetPassword`, `useAutomaticUserConfirmation`,
  `useActivateAutofillPolicy` and the Send-controls, fill-assist and autotype flags. The sync service
  reads `organizationsNew` before `organizations`, so both lists are patched, in `/api/sync` and
  `/api/accounts/profile`.
- Colima didn't forward the new container ports; an SSH forward through `lima-colima` did.

Checked on both builds, with VFO1 off and on:

- Page: title, header, section headings and `aria-label`s, every policy row (name, description,
  On/Off badge), and breadcrumbs.
- Commercial with all features on: 21 policies in the same categories and order. All six bit-web
  definitions appear where Angular puts them.
- OSS with all features on: 15 policies and no bit-web ones.
- Remove Unlock with PIN:
  - Save is disabled when the drawer is clean and enabled when it's dirty.
  - Save shows the "Edited policy" toast, closes the drawer and the row badge turns On.
  - Reopening shows the saved value; the policy was restored afterwards.
- Discard prompt with unsaved edits:
  - Closing the drawer prompts.
  - Navigating away prompts; Back to editing stays on the page with the drawer open, and Discard edits
    leaves.
  - Navigating away with a clean drawer doesn't prompt.
- `?policyId=` opens that policy's drawer.
- Console errors are identical on both builds: three Vaultwarden 404s on Members, the navigate-away
  target.

Found and fixed:

| Severity | Difference                                                                                                                                                                                  | Fix                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| medium   | The React discard-edits prompt (every React `openSimpleDialog`) had no dialog role. The bridge host sets the CDK container to `presentation`, and `SimpleDialog` set only `aria-labelledby` | `SimpleDialog` now has `role="dialog"` and `aria-modal="true"`, matching the React `Dialog`                   |
| medium   | The React simple dialog left focus on the CDK container, and Tab went to the content. Angular's `AutofocusFallbackDirective` focuses the first footer button ("Discard edits")              | `SimpleDialog` ports the fallback: keep a mount-time autofocus, else the first footer button, else the header |
| low      | VFO1 breadcrumb "Settings" was a `<button>` that navigated on click; Angular's is an `<a href>` (same issue as u15)                                                                         | `href` on the policies and organization-account breadcrumbs; `navigate` removed from the policies page        |

Accepted: React dialogs set `aria-modal="true"`, while the Angular CDK default is `"false"`. React's
live announcer relies on `aria-modal="true"`, so changing the shared default is left as a separate u09
decision. React drawers have `role=dialog`; Angular's policy drawer has no role.

Validation after the fixes: react-components, `apps/web/src/react` and `apps/web/src/app/admin-console`
Jest: **158 suites, 2,281 tests passed**, including new specs for the simple-dialog role/name and its
focus, and the breadcrumb `href`. ESLint and Prettier are clean on changed files, and TypeScript reports
no diagnostics in them. All four builds emitted with only the same 11 diagnostics from earlier units.

## Browser QA 2 — simple policy editors (2026-11-06) — passed

Same setup as QA 1. Scripts in `.debug/u22-qa/scripts`: `editors-qa.mjs` (env `VFO1`, `KC`, `DOMAINS`,
`ACCESS`, `ONLY_POLICY`, `TAG`), `prompts-qa.mjs`, `compare-editors.py`, batch `run-qa2.sh`. Each policy
is opened, every simple field is edited, then it is saved, reopened and restored, on both builds. Policy
types Vaultwarden rejects are served from an identical in-memory mock on both builds.

- Commercial, VFO1 off and on: 16 policies in the same order, 15 identical. OSS, VFO1 off and on: 12
  policies, 11 identical. In every run the one difference is the clear-all control below. All saves
  showed the "Edited policy" toast, reopened with the saved values, and restored cleanly.
- Master password with Key Connector: identical.
- Send controls with claimed domains: choosing "Email verification" pre-fills
  `claimed-one.test, claimed-two.test` in Allowed domains on both builds, and it round-trips.
- User notification (Vault banner) with Single organization off: identical. Every full run had
  Single organization on.
- Discard prompt (Master password requirements, Remove Unlock with PIN; commercial VFO1 off and on, OSS
  VFO1 off): close, reload (`beforeunload`), Escape with focus outside and inside the drawer, and
  navigate-away all prompt the same way. Locking with unsaved edits doesn't prompt on either build.
- Fill Assist: these servers count as self-hosted, so the runs cover self-hosted. The cloud branch is
  covered only by `editors.spec.tsx`.

Found and fixed:

| Severity | Difference                                                                                                    | Fix                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| medium   | Escape in a dirty React drawer did nothing; Angular prompts. The bridged dialog host had no React key handler | `Dialog` handles Escape on its `section` (`bit-dialog` `keydown.esc`), so it goes through the close predicate |
| medium   | Send types multi-select was rendered disabled in React                                                        | Not bound to `enabled`, matching Angular, where the form control's state wins                                 |

Accepted: the shared React `MultiSelect` renders clear-all as a `<button aria-label="Clear all">`;
ng-select renders a `×` `<span>`. They look the same on screen and the difference isn't Unit 22's.

Validation: dialog and policies Jest 89 passed. Both React builds emitted with only the same 11
diagnostics from earlier units.

## Browser QA 3 — multi-step / complex policy editors (2026-11-06) — passed

Same servers and seed as QA 1–2. Scripts in `.debug/u22-qa/scripts`: `qa3-lib.mjs` (session, config and
sync patches, policies API mock with PUT capture), `qa3.mjs` (scenarios; env `SCEN`, `TAG`, `VFO1`,
`REACT_URL`, `ANGULAR_URL`), `compare-qa3.py`, and the focused probes `qa3-st-probe.mjs`,
`qa3-ac-probe.mjs`, `qa3-vault-probe.mjs`. Every policy type is served from the same in-memory mock on
both builds (`mockAll`), so the PUT bodies are compared directly; encrypted strings are compared by shape.
Output is in `.debug/u22-qa/out/qa3`.

Runs: commercial with VFO1 off and on, and OSS with VFO1 off (account recovery, data ownership, auto
confirm). In every run React and Angular had the same steps, form state, PUT bodies, toasts and badges.

- Account recovery, with and without Key Connector: same prerequisite and Key Connector callouts;
  auto-enroll is disabled while the policy is off and is cleared when the policy is turned off again;
  save, badge and reopen match.
- Centralize organization ownership, with and without My Items: the transfer prompt shows only with My
  Items and clears when the policy is turned off; the request carries the encrypted
  `defaultUserCollectionName` on both builds. VFO1 on uses the "Centralized organization ownership" name.
- Auto confirm (policies page):
  - Save and continue stays disabled until the risk checkbox and the switch are both ticked.
  - Enabling saves Single organization first, then auto confirm. The same happens with Single
    organization already on.
  - A forced auto-confirm failure turns Single organization back off; both builds show the error
    toast, and both badges stay Off.
  - The manage-policies-only custom role gets the "Edited policy" toast and the drawer closes early.
  - The extension step shows the same text; "Open extension" goes to
    `/browser-extension-prompt?url=AutoConfirm` and closes the drawer.
  - Turning an enabled policy off: with the switch off, Save stays disabled on both builds, because the
    synced policy (`policyService.policies$`) was not enabled in the test session.
- Vault first-time auto-confirm prompt (React modal through `ReactDialogBridge` vs Angular modal): it
  follows the welcome dialog on both builds; the same badge, buttons, Save disabled until both boxes are
  ticked, focus on the first checkbox; Cancel sends no PUT, and the prompt doesn't return after reload.
- Session timeout (commercial):
  - The "Never" and "On system lock" confirmations have the same accessible names and initial focus.
    Escape doesn't close "Never" (`disableClose`) and does close "On system lock".
  - Declining reverts the type and sends no PUT. Confirming keeps the new type.
  - Custom 9 h 15 min with the Log out action saves
    `{ type: "custom", minutes: 555, action: "logOut" }` and reopens as 9/15.
  - Legacy `{ minutes: 90 }` data without `type` loads as custom on both builds.
- Automatic login with SSO (commercial): the IdP host saves, reopens and clears the same way.

Accepted (low):

| Difference                                                                                                                                                                                                                                     | Reason                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| After a declined "Never"/"On system lock" change from an empty type, React shows "Input is required." and disables Save; Angular shows no error and keeps Save enabled, and clicking it gives the "Maximum allowed timeout is required." toast | Angular reverts with `emitEvent: false`, which leaves the control's stale VALID status. Both builds block the save; React reports the error inline instead of copying the stale status |
| React logs a dev-only warning for a `<div>` inside `<p>` (data ownership "Learn more" link)                                                                                                                                                    | The DOM is identical: Angular's `bitLink` also wraps its content in a `<div>`. The warning comes from the shared React `Link`, not Unit 22                                             |
| In React drawers Save sits under the form; Angular pins the footer to the bottom of the drawer                                                                                                                                                 | Shared React `Drawer` layout (also present in QA 1–2). Logged for the u09 drawer owner                                                                                                 |
| React step-2 and Never-confirm `aria-modal` differ from Angular (`"false"`)                                                                                                                                                                    | Same accepted u09 dialog decision as QA 1                                                                                                                                              |

Not covered in the browser: turning an enabled auto-confirm policy off (`package-c-editors.spec.tsx` covers
the early close), and the server creating "My items" collections for members (Vaultwarden doesn't support
the policy, so only the client request was compared).

No code changes were needed.

## Browser QA 4 — groups (2026-11-06) — passed after one fix

Same commercial servers and seed as QA 1–3. `servers.sh` now also sets `ORG_GROUPS_ENABLED=true`
(Vaultwarden turns groups off by default); the organization gets `useGroups` through the sync patch.
Scripts in `.debug/u22-qa/scripts`: `qa4.mjs` (env `VFO1`, `BUILD`, `TAG`, `EXT`), probes
`qa4-probe.mjs`, `qa4-dom.mjs`, `qa4-opt.mjs`. Output in `.debug/u22-qa/out/qa4`. Group mutation
requests are captured and compared with ids normalized; the edit run patches `externalId` into the
group GET response.

Runs: commercial, VFO1 off and on, from a fresh seed each time. After the fix, React and Angular
match on all 27 steps: tables, sort state, dialog tabs and contents, request bodies, toasts and
confirmation prompts, with no console errors on either build.

- Empty list text; Add group dialog tabs and fields.
- Save with an empty name from the Members tab: "A field on the 'Group info' tab requires your
  attention" toast; the dialog stays open.
- Add with a member and a collection ("View items"): `POST /groups` with
  `{ name, collections: [{ id, readOnly: true, hidePasswords: false, manage: false }], users: [id] }`.
- Name sort descending/ascending (`aria-sort`), debounced search, no-match empty text, `?search=`.
- Collections cell opens edit on the Collections tab; row menu → Members opens the Members tab.
- External ID: shown read-only with the copy button and "External ID copied" toast.
- Rename: `PUT /groups/:id` keeps users and collections; "Edited group …" toast.
- Delete from the dialog, from the row menu (No keeps the row, Yes deletes), bulk delete with one
  checked row hidden by the search (both deleted, `DELETE /groups { ids }`), select-all delete.
  Prompts have the same text and initial focus ("Yes").
- VFO1 on: "Shared folders" tab, description, selector and column labels match.

Found and fixed:

| Severity | Difference                                                                                                                                                                                                                                                                                                                           | Fix                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| high     | React Add group / edit did nothing: `NG0201: No provider found for InternalGroupApiService`. The service is `providedIn: CoreOrganizationModule`; `ReactDialogBridge` is root-provided, so React dialog content resolves from the root injector. Angular's `GroupsComponent` opens its dialog with the lazy module's `DialogService` | `GroupAddEditDialogData` now carries `groupService`; the page passes the instance it resolved from the route injector. Specs updated to assert it |

Accepted (low): the multi-select placeholder is an `<input placeholder>` in React and a `<div>` in
ng-select; same on screen, shared `MultiSelect` (as in QA 2).

Note for other units: any React dialog that injects a lazy-module-scoped service will hit the same
root-injector limitation of `ReactDialogBridge`.

Not covered in the browser: readonly collections for a user without "edit group access", the
manage-only admin hidden from members, and OSS builds (the specs cover the first two).

Validation after the fix: groups suites 20 tests passed; `apps/web/src/react/admin-console` 112
suites passed; ESLint and Prettier clean. The React commercial build was rebuilt and emitted with
only the same 11 diagnostics from earlier units.

## Browser QA 5 — organization two-step login (2026-11-06) — passed after three fixes

Same commercial servers and seed as QA 1–4. Script `.debug/u22-qa/scripts/qa5.mjs` (env `VFO1`, `BUILD`,
`TAG`); output in `.debug/u22-qa/out/qa5`. Vaultwarden has no organization two-factor endpoints, so
`GET /organizations/:id/two-factor`, `PUT`/`DELETE …/two-factor/duo` are served from an identical
in-memory mock on both builds. `POST …/two-factor/get-duo` is forwarded to Vaultwarden's personal
`/two-factor/get-duo`, so the master password check (and its 400) is real. The organization type,
`use2fa` and `productTierType` are set through the sync patch.

Runs: commercial, VFO1 off and on. After the fixes, React and Angular match on all steps except the
accepted differences below.

- Teams (tier 2) text; Enterprise (tier 3) text and the "Two-step Login Policy." link (`href` and
  navigation to `settings/policies`). Title, `Providers` heading and item-group label, Duo
  (Organization) row and Manage button.
- Verify dialog: master password field, "Confirm your identity to continue." hint, focus on the field.
  Close sends nothing. Wrong password: 400 and the "Invalid password" error toast; the dialog stays open.
- Duo dialog: empty Turn on shows three "Input is required." errors and sends nothing. Turn on with
  values sends the same `PUT` body (`clientId`, `clientSecret`, `host`, `userVerificationToken`), closes
  the dialog and the row gets the enabled tick.
- Reopen: "Turned on" callout with the saved values. Turn off → No closes the prompt and the Duo dialog
  on both builds, no request. Turn off → Yes: `DELETE` with `userVerificationToken`, "Two-step login
  provider turned off." toast, tick removed.
- VFO1 on: Settings → Two-step login breadcrumbs; Settings goes to `settings` (redirects to
  `settings/account`).
- Guards: an admin who isn't the owner, and an owner without `use2fa`, are both sent to the
  organization vault, and no two-factor request is made.

Found and fixed:

| Severity | Difference                                                                                                                                                                                                                                   | Fix                                                                                                                                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| medium   | React verify dialog showed "Input is required." as soon as it opened, replacing the hint. The `invalidSecret` effect in `UserVerificationFormInput` ran `trigger("secret")` on mount; Angular's setter never runs at creation                | The effect skips its first run (`react/auth/user-verification-form-input.tsx`). Also affects personal two-step login (u16)                                                                                     |
| medium   | React verify dialog left focus on the dialog header; Angular focuses the password field. The field mounts after the async verification options load and autofocuses, then the `Dialog` fallback (two frames later) moved focus to the header | The shared React `Dialog` fallback keeps focus that is already inside the dialog body when it runs, as Angular's fallback never overrides an autofocused child (`libs/react-components/src/dialog/dialog.tsx`) |
| low      | VFO1 breadcrumb "Settings" was a `<button>`; Angular renders `<a href>` (same issue as QA 1)                                                                                                                                                 | `href` on the breadcrumb; spec asserts the `href`                                                                                                                                                              |

Also fixed: React dev warnings in the Duo dialog (`value` prop `null`, uncontrolled → controlled) when the
server returns null Duo fields; the inputs now render `""`. The form values and request body are unchanged.

Accepted (low):

| Difference                                                                                                                                                         | Reason                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wrong password: React also shows "Incorrect password" under the field; Angular shows only the toast                                                                | Angular sets `invalidSecret = true` in its catch, intending the same inline error, but the form-input doesn't re-render it. React shows the intended state |
| Enterprise text: Angular's template nests `<p>` in `<p>`, so the browser splits the SSO sentence into its own paragraph; React keeps one paragraph with two `<br>` | Same words and order. React also logs the dev-only `<div>` in `<p>` warning from the shared `Link` (accepted in QA 3)                                      |
| Dialog `aria-modal` (React none/`"true"`, Angular `"false"`)                                                                                                       | Same accepted u09 dialog decision as QA 1                                                                                                                  |

Not covered in the browser: a real Duo backend (requests are mocked), OSS builds (the route is in OSS, but
the page is the same), and self-hosted vs cloud (no difference in this page).

Validation after the fixes: `apps/web/src/react/settings`, React `dialog` and user-verification Jest:
**141 tests passed**. ESLint and Prettier clean on changed files. The React commercial build was rebuilt
and emitted with only the same 11 diagnostics from earlier units.

## Browser QA 6 — organization info / account (2026-11-06) — passed after two fixes

Same commercial servers and seed as QA 1–5. Script `.debug/u22-qa/scripts/qa6.mjs` (env `VFO1`, `BUILD`,
`TAG`); output in `.debug/u22-qa/out/qa6`. Delete organization and purge vault are mocked so the seed
organization survives, but the master password is still checked for real (forwarded to
`/api/accounts/verify-password`). Vaultwarden has no `collection-management` endpoint, so that `PUT` is
served from an identical in-memory overlay on both builds. Runs: commercial, VFO1 off and on. After the
fixes, React and Angular match on every step except the accepted differences below.

- Page: title, headings, descriptions and links, name/billing email values, avatar, fingerprint phrase,
  four collection-management checkboxes, API key section (`useApi`), danger zone; VFO1 labels (shared
  folders) and the Settings breadcrumb `<a href>`.
- Details: empty name and invalid email show "Input is required." / "Input is not an email address." and
  send nothing. Save sends the same `PUT` body, "Organization saved" toast, value survives reload.
- Key backfill (org response patched to `hasPublicAndPrivateKeys: false`): save sends the same body with
  `keys.publicKey` and `keys.encryptedPrivateKey`.
- Collection management: toggling all four sends the same body, same toast (VFO1 label), survives reload;
  restored afterwards.
- API key view and rotate: same dialog text; wrong password gives the same error and keeps the dialog;
  correct password shows `client_id`, secret, scope and grant type, same endpoints
  (`api-key` / `rotate-api-key`). The secret is redacted in the output.
- Delete: same content summary ("5 Logins") and copy; Cancel sends nothing; wrong password → "Invalid
  password" toast, dialog stays; correct password → `DELETE` with the hash, "Organization deleted" toast,
  navigation home on both.
- Purge: the Angular `PurgeVaultComponent` via the bridge; close sends nothing; confirm → same request.
- Guards: an admin who isn't the owner is sent to the organization vault; `settings` redirects that
  admin to `settings/policies` on both.

Found and fixed:

| Severity | Difference                                                                                                                                                                                                                                          | Fix                                                                                                                                                                                                                                                                                                                                  |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| medium   | React delete dialog focused the header; Angular focuses the master password field. The field mounts while the bridge's dialog container is still hidden, so React's one-shot `autoFocus` failed silently and the `Dialog` fallback chose the header | `UserVerificationFormInput` uses the shared `useAutofocus` hook (retries until focus sticks) with the `appAutofocus` marker, and the React `Dialog` fallback now prefers an `appAutofocus`/`bitAutofocus` descendant over the header, as Angular's fallback does. New dialog spec. Also affects every React user-verification dialog |
| low      | API key and collection-management descriptions rendered as `<div>`; Angular uses `<p bitTypography="body1">`                                                                                                                                        | `Typography as="p"`                                                                                                                                                                                                                                                                                                                  |

Accepted (low):

| Difference                                                                                      | Reason                                    |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------- |
| React logs the dev-only `<div>` in `<p>` warning from the shared `Link` inside the descriptions | Same accepted issue as QA 3               |
| Dialog `aria-modal` (React `"true"`, Angular `"false"`)                                         | Same accepted u09 dialog decision as QA 1 |

Not covered in the browser: self-hosted (name/email disabled — covered by the spec), an owner who cannot
edit the subscription (the sync patch does not reach `canEditSubscription` on either build; spec covers
it), real deletion/purge (mocked), and OSS builds.

Validation after the fixes: `apps/web/src/react`, `libs/react-components` and
`apps/web/src/app/admin-console` Jest: **2,286 tests passed**. ESLint and Prettier clean on changed
files. The React commercial build was rebuilt and emitted with only the same 11 diagnostics from earlier
units.

## Browser QA 7 — route guards, settings root redirect and navigation (2026-11-06) — passed

Same servers and seed as QA 1–6. Script `.debug/u22-qa/scripts/qa7.mjs` (env `VFO1`, `BUILD`, `TAG`,
`REACT_URL`, `ANGULAR_URL`), probe `qa7-2fa-probe.mjs`; output in `.debug/u22-qa/out/qa7`. This closes the
package g check: flag on vs off for guards and the settings root redirect.

Runs: commercial with VFO1 off and on, and OSS with VFO1 off. Nine role/feature setups (owner, admin, user,
custom with only managePolicies / manageGroups / accessImportExport, owner without `useGroups`, owner
without `use2fa`, admin without `usePolicies`, all through the sync patch) × five routes (`settings`,
`settings/account`, `settings/policies`, `settings/two-factor`, `groups`), plus the organization nav links.
Final URL, document title, heading and nav links are identical between React and Angular in all three runs.
OSS matches commercial.

- Settings root redirect order kept: owner → `settings/account`; admin and custom-policies →
  `settings/policies`; admin without policies and custom-import → `settings/tools/import`; custom-groups
  (no settings access) → `groups`.
- Guards: account and two-factor send a non-owner admin to the organization vault; groups without
  `useGroups` and two-factor without `use2fa` send the owner to the vault; a user without admin access
  never reaches any of the five routes.
- Same pre-existing console errors on both builds (`Permission callback did not …`, Vaultwarden 404s).

Accepted (low):

| Difference                                                                                  | Reason                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Development builds call `GET /organizations/:id/two-factor` twice in React, once in Angular | `ReactRouteHost` renders in `StrictMode`, which runs effects twice in development; the first result is discarded by the effect's `current` flag. Production calls once |
| React logs the dev-only `<div>` in `<p>` warning from the shared `Link`                     | Same accepted issue as QA 3                                                                                                                                            |

Not fixed, same on both builds: if the provider list request fails (Vaultwarden has no organization
two-factor endpoint), the Providers spinner stays, because neither Angular `load()` nor the React hook
handles the error.

No code changes were needed.

## Packages (leaves first)

- **a. Policy registry + policies page (M).** React `PolicyDefinition` registry (OSS defaults, bit-web
  append), React policies list (categories, `display` filtering, VFO1 labels), deactivate guard as an
  unsaved-changes prompt. Every policy editor still Angular-hosted in the drawer. Risk: bit-web
  registration order; verify OSS and bit builds.
- **b. Simple policy editors (M).** Toggle-only policies first (single org, require SSO, two-step,
  remove PIN, disable send, autotype, block claimed domain, disable personal export, activate
  autofill), then data forms (master password, password generator, send options/controls, URI
  match, fill assist, restricted item types, user notification, free families). Add RTL for the four
  spec-less policies. Risk: org-key assertion before `putPolicy`.
- **c. Multi-step / complex policies (M–L).** Reset password, organization data ownership, auto
  confirm, automatic app login, session timeout; multi-step dialog and modal. Risk: prerequisite
  policy side effects.
- **d. Groups (M–L).** Groups table, add/edit dialogs, group service. Coordinate the access selector
  with u23/u24.
- **e. Org two-step (S).** Org-scoped Duo on the React two-factor page. Risk: user verification, Duo
  secret handling.
- **f. Org info / account (L).** Name/email form, collection-management toggles, API key + rotate,
  delete-org dialog, purge vault. Risks: destructive actions need verification; API key never logged;
  `OrganizationKeysRequest` backfill is key-management territory — port as-is, no crypto changes,
  flag for @bitwarden/team-key-management-dev review.
- **g. Route cutover (S).** `reactRoute` for `groups` and settings routes; keep `getSettingsRoute`
  redirect order and the canDeactivate behavior; flag-off rollback to Angular.

Order: a → b → c → d → e → f → g.

## Validation approach (per package)

Port existing specs to RTL; add coverage for spec-less pieces (groups, account, delete dialog, four
policies); flag-on/flag-off rollback contract; parity review; full web Jest, ESLint, Prettier, tsc;
both OSS and bit-web builds. Manual QA: each policy save/round-trip, group CRUD with collection/member
access, org delete/purge on a throwaway org, API key rotation, Duo setup.
