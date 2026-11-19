# u24-org-vault-collections

Status: **done** (2026-11-12). Packages a–h done (code complete). Parity review done (2026-11-11). Org Card / SSN / passport toggles done (2026-11-12). Browser QA done (2026-11-12, see "Browser QA results"). u03 smoke tests done (2026-11-12).
Depends on u23-admin-members (done) and u29-vault-item-ui (done 2026-11-11). Packages a–e can run
before u29. Packages f–h need it.

## Scope

| Path                                  | Component                                    | Guards / data                                                          |
| ------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------- |
| `organizations/:organizationId/vault` | `VaultComponent` (`VaultModule`, lazy route) | `organizationPermissionsGuard(canAccessVaultTab)`; `titleId: "vaults"` |

`getOrganizationRoute` sends owners to `vault` (checked in u23 QA), so the cutover must keep that
redirect. Feature flag in scope: `VFO1Foundation` (terminology and icons via `Vfo1I18nPipe`,
`Vfo1IconPipe` and `Vfo1TerminologyService`). Collection dialog extension point:
`COLLECTION_ACCESS_RULE_CALLOUT`. `providePam()` binds a component class; OSS builds leave it
unbound.

## Inventory (lines, `apps/web/src/app/admin-console/organizations/`)

| Piece                                                                                | Lines (ts / html) | Spec | Notes                                                                                                           |
| ------------------------------------------------------------------------------------ | ----------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| `shared/components/collection-dialog`                                                | 729 / 198 (+56)   | none | Info tab (name, external id, org select, free-org limit, change-plan) and access tab (`AccessSelector`), delete |
| `collections/bulk-collections-dialog` (+ web adapter)                                | 211+27 / 59       | 377  | Bulk add of group/member access to several collections                                                          |
| `collections/vault.component`                                                        | 741 / 159         | 247  | Page: items table, filter, header, dialogs, billing warnings, search, paging                                    |
| `collections/vault-header`                                                           | 282 / 127         | 554  | Breadcrumbs, title, new menu, collection actions                                                                |
| `collections/vault-filter` (+ service, routed filter model)                          | 287+66+26 / 48    | 311  | Collection tree, routed filter in query params                                                                  |
| `collections/services/vault-cipher-actions`                                          | 614               | 885  | Item actions (view/edit/clone/delete/restore/assign/events). They open u29 dialogs                              |
| `collections/services/vault-collection-actions`                                      | 213               | 528  | Collection actions (add/edit/access/delete). They open the collection and bulk dialogs                          |
| `collections/services/{default-,}vault-collection.service`                           | 234+45            | none | Data. Keep in Angular                                                                                           |
| access-restricted, collection-name badge, group-name badge, get-collection-name pipe | 60+36+34+13 / 7   | 73   | Simple leaves                                                                                                   |

Specs to port: about 2,975 lines. The collection dialog and the access-restricted component have no
specs, so their React tests are new.

### Shared outside this unit — must not break

- The **personal vault** opens `CollectionDialogComponent` (`vault/individual-vault/vault.component.ts`,
  `vault-next.component.ts`, `vault-header`, `shared-folders/collection-web-dialog.adapter.ts`).
  **Keep the Angular dialog until u30** and add the React dialog next to it, as u23 did with the bulk bases.
- `VaultItemsComponent`, `AssignCollectionsWebDialogAdapter`, `BulkDeleteDialogWebAdapter` and
  `AdminConsoleCipherFormConfigService` live under `app/vault` and are shared with the personal vault.
  They are ported in u29. u24 only uses them.
- `AccessSelector`: use u22's controlled React version (decisions.md 2026-11-05). Make no changes to
  the Angular one; groups and members dialogs still use it on the fallback.
- `openChangePlanDialog` (billing): open it through the React↔Angular dialog bridge (u09) and leave
  the dialog unported.
- `COLLECTION_ACCESS_RULE_CALLOUT` is an Angular `Type`. Render it with `AngularComponentHost` when bound.

### Approach

- Services stay in Angular and are used through `useService`. The two action services open Angular
  dialogs, so React gets a `useVaultCollectionDialogs()` hook (the `useMemberDialogs()` pattern) with
  the same open → result → reload/toast flow.
- Keep `vault-cipher-actions` as is and point its dialog calls at the u29 React openers when the
  flag is on. Do not rewrite it.
- The routed filter stays in query params (`?collectionId=`, `?type=`, `?search=`) so links and
  back/forward behave the same.

## Packages (leaves first)

- **a. Leaves (S).** Collection-name and group-name badges, `getCollectionName` helper,
  `CollectionAccessRestricted` (empty state with an edit-access action). Port the group-badge spec and
  add RTL tests for the rest.
- **b. Collection dialog (L).** Write the RTL tests first; the Angular dialog has no spec.
  Info tab: name, external id (read-only, shown when set), org select (personal-vault opener only),
  free-org collection limit validator and the change-plan prompt. Access tab: React `AccessSelector`
  for groups and members, with permission modes and the validator that requires at least one grant with Manage (it is added or removed depending on org settings). Delete with confirmation.
  Params: `initialTab`, `readonly`, `showOrgSelector`, `limitNestedCollections`; a parent picker filtered to collections the user can manage. VFO1 terminology. `COLLECTION_ACCESS_RULE_CALLOUT` host.
  Results: `saved` / `deleted` / `canceled`. Risk: the Manage-permission rule and parent filtering. Compare request payloads exactly with Angular.
- **c. Bulk collections dialog (M).** Port the 377-line spec, then the dialog (selected collections
  and an access selector for the grants to add), with the same request and toast.
- **d. Vault filter (M).** Collection tree with expand/collapse state, "all items" / type / trash nodes, routed filter model and service. Port the 311-line spec.
- **e. Vault header (M).** Breadcrumbs from the routed filter, title and VFO1 terminology, "New" menu
  (item types, collection), collection menu (edit info, access, delete), search hookup. Port the
  554-line spec. Item-type "New" entries call u29 openers. Until u29 lands they go through the bridge
  to the Angular dialogs.
- **f. Dialog wiring (M, needs u29).** `useVaultCollectionDialogs()` for collection, bulk-collections
  and access-restricted flows, plus flag-on routing of `vault-cipher-actions` /
  `vault-collection-actions` dialog calls to the React openers. Port both action-service specs
  (885 + 528) as the parity contract for the open/result/reload sequence.
- **g. Org vault page (L, needs u29).** Port the 247-line spec first. Then the page: React
  `VaultItems` table (from u29) with selection and bulk menu, filter and header layout, loading and
  refresh after actions, search, org billing warning banners (bridge if billing is not ported),
  restricted item types, trash view, and the `?itemId=` / `?cipherId=` / `?action=` deep links that open items (cleared from the URL on close, as Angular does).
- **h. Route cutover (S).** `reactRoute` for `vault` (`organization-vault`) with Angular fallback.
  Keep the guard, `titleId: "vaults"` and the org-root redirect. Add `organization-vault.routes.spec`
  for flag on/off.

Order: a → b → c → d → e → (u29) → f → g → h. b, c and d can run in parallel after a.

## Package a — done (2026-11-07)

Files in `apps/web/src/react/admin-console/collections/`:

- `collection-badges.tsx`:
  - `collectionNameFromId` (the `collectionNameFromId` pipe).
  - `CollectionNameBadge`: up to three secondary badges, or two plus "+ N more". The text is
    hard-coded English, as in Angular. An unknown id renders an empty badge, as the pipe does.
  - `GroupNameBadge`: selected group names sorted with `I18nService.collator`, in a `BadgeList`
    with `maxItems=3`.
- `collection-access-restricted.tsx`: `CollectionAccessRestricted`. `RestrictedView` lockup,
  Edit button (`bwi-pencil-square`, Info tab, editable) when the user can edit, otherwise View
  access (`bwi-users`, Access tab, read-only) when the user can view info, otherwise no button.
  The `viewCollectionClicked` output becomes `onViewCollection({ readonly, tab })`. VFO1 terms
  come from `useVfo1Enabled()` (the `vfo1I18n` pipe).
- `index.ts` barrel. Nothing imports it yet; packages e and g will.
- Specs: `collection-badges.spec.tsx` (11; includes the 4 ported group-badge tests) and
  `collection-access-restricted.spec.tsx` (5, new; Angular had no spec). Buttons are found by text
  because the web test setup stubs `getComputedStyle` (same as `complete-trial-initiation.spec`).

Parity review: **PARITY**. Same inputs, rules, badge variant, limits, icons, i18n keys and event
payloads. Angular files are untouched; the vault page still uses them until g.

Validation: focused suites 16/16, plus the Angular group-badge spec: 20/20 passed. ESLint
(`--max-warnings=0`) and Prettier clean. Targeted `tsc` (temporary config including the new files)
0 errors.

Note for package d: `Vfo1TerminologyService.collectionQueryParams` writes `sharedFolderId` instead
of `collectionId` when VFO1 is on. The routed filter must read and write both.

## Package b — done (2026-11-07)

Files in `apps/web/src/react/admin-console/collections/`:

- `collection-dialog-data.ts`: framework-free rules and state. `collectionDialogState$` (one
  stream per selected org: organization, collection, access items, nest options, initial values),
  `parseName`, `mapToAccessSelections`, `mapGroupToAccessItemView` / `mapUserToAccessItemView`,
  `nestOptionsState` (manage-only filter, self removed, deleted-parent placeholder),
  `initialFormValues` (add: parent from `parentCollectionId`, current org user as Manage),
  `reachedCollectionLimit` + `collectionLimitInputs$` (the `freeOrgCollectionLimitValidator`
  rule), `hasManagePermission`, and `buildCollectionView` (clone + form values, same request).
- `collection-dialog.tsx`: `CollectionDialog`. It takes the Angular `CollectionDialogParams`
  unchanged and returns `CollectionDialogResult` (`saved` / `deleted` / `canceled` / `upgrade`).
  Info tab (name with `required` + no `/`, org select when `showOrgSelector`, parent picker,
  read-only external ID with copy, only when `isAdminConsoleActive`), access tab (React
  `AccessSelector`, groups+members or members only, Readonly mode when `readonly`), delete
  with confirmation, VFO1 terms and icons, tab-error toasts. The Manage-grant rule applies only when
  `!allowAdminAccessToAllCollectionItems`. Name and parent are disabled when read-only or when
  `!canEditName`, and a disabled name skips validation, as Angular's disabled control does.
  At the free-org limit the button reads "upgrade"; submit closes with `upgrade` and opens the
  **Angular** change-plan dialog through `AngularDialogService` (not ported).
  `COLLECTION_ACCESS_RULE_CALLOUT` resolves through `useOptionalService` (cast: the locator
  accepts any Angular token) and renders in `AngularComponentHost` in edit mode.
- Barrel exports it. Nothing opens it yet; package f wires the openers. The Angular dialog is
  untouched and still used by both vaults (personal vault keeps it until u30).
- Spec: `collection-dialog.spec.tsx` (21, new; Angular had none): add/edit/read-only/delete
  (confirm and decline)/cancel, request payloads (parent prefix, self Manage, grants, external
  ID `""` vs `undefined`), name validation, both tab-error toasts, Manage rule, upgrade +
  change plan, canEditName, admin-console-only external ID, VFO1, plus the pure helpers.

Angular quirks kept (rollback parity): the limit check also runs in edit mode, so editing a
collection in a Free org at its limit shows "upgrade". Patching runs once per selected org, so
switching org resets parent/access but keeps the typed name.

Validation: collections suites 37/37 (a + b). ESLint (`--max-warnings=0`) and Prettier clean.
Targeted `tsc` (temporary config with the barrel and spec) 0 errors. No Angular or bit-web files
changed, so the PAM binding is unaffected. Parity reviewer and browser QA are pending; they run with f/h.

## Package c — done (2026-11-07)

Files in `apps/web/src/react/admin-console/collections/`:

- `bulk-collections-dialog-data.ts`: framework-free. `bulkCollectionsDialogState$` (org, access
  items from groups + members, pre-populated access), `sharedAccess` / `accessEquals` (one
  collection uses its own access; several only when identical by type/id/permission, else empty),
  `splitAccess` (the users/groups request split), `bulkDialogOrganization$`. Groups are only
  requested when `useGroups`. Reuses `mapToAccessSelections` from package b.
- `bulk-collections-dialog.tsx`: `BulkCollectionsDialog`. Takes the Angular
  `BulkCollectionsDialogParams` unchanged and closes with `BulkCollectionsDialogResult`
  (`saved` / `canceled`). Title "assign…Access" + muted "N collection(s)" (VFO1 terms) via
  `titleContent`; spinner while loading; React `AccessSelector` (Edit mode, groups+members or
  members only, same i18n keys); submit calls `bulkAssignAccess(orgId, ids, users, groups)`, toasts
  `collection(s)Edited` / `sharedFolder(s)Edited`, closes `saved`. Pre-population is re-applied
  when the data stream emits again, as Angular's constructor subscription does.
- Barrel exports it. Nothing opens it yet; package f wires it (the
  `BulkEditCollectionAccessWebDialogAdapter` stays Angular until then).
- Spec: `bulk-collections-dialog.spec.tsx` (18): all 15 Angular cases ported (loading, access
  items, no group request without `useGroups`, the 5 pre-population cases asserted through the
  submitted payload, request, 4 toast keys, Saved), plus title/VFO1, cancel and helper tests.

Validation: collections suites 55/55 (a + b + c). ESLint (`--max-warnings=0`) and Prettier
clean. Targeted `tsc` (temporary config over the collections folder) 0 errors. No Angular files
changed. Parity reviewer and browser QA run with f/h.

## Package d — done (2026-11-07)

Files in `apps/web/src/react/admin-console/collections/`:

- `vault-filter-data.ts`: framework-free. `restrictedTypesForUser` / `typeFilterTree$` (the
  `addTypeFilter` restriction rule, favorites excluded), `collectionFilterTree$` (VFO1 name and
  icon), `trashFilterTree$`, `searchPlaceholderKey`, `isFilterNodeSelected` and
  `filterNodeQueryParams` (the query params the `RoutedVaultFilterBridge` setters write for a
  path-org filter: type/trash set `type`, All items sets `type=all`, Collections clears both;
  `collectionId`/`sharedFolderId`, `folderId`, `organizationId`/`vaultId` nulled, merged).
- `vault-filter.tsx`: `VaultFilter`. Props: `organization`, `filter` (`ACRoutedVaultFilterModel`),
  `searchText`, `onSearchTextChange`, `ciphers$`. Calls `setOrganizationFilter` and removes
  `AllCollections` from the collapsed set when the org arrives. Spinner until the three trees emit.
  Same DOM and classes as `app-filter-section` (global `vault-filters.css` applies), selectable
  collapsible "All items" header, Collections and Trash rows, search box with the
  placeholder, focused on load (`appAutofocus`). Clicking a node navigates (`relative`, `merge`).
  Selection comes from the URL, not from legacy tree nodes.
- Barrel exports it. Nothing renders it yet; package g does.

Needs `VaultFilterServiceAbstraction` bound to the org `VaultFilterService`. It is not provided at
root, so package h must add it through `reactComponentProviders` (Angular provides it on the page).

Deliberate differences (check in browser QA):

- Angular's first load runs `resetFilter()` + select AllCollections when no type is selected. React
  does not navigate on load. For the default URL that navigation is a no-op. Verify that a
  `?collectionId=` deep link behaves the same (Angular may clear it if the bridge is already bound).
- The collections coachmark is left out. The org collection section has `showHeader: false`, so the
  Angular anchor never renders there.
- An unknown `collectionId` still marks Collections active in React. Angular finds no node and
  marks nothing.

Spec: `vault-filter.spec.tsx` (23). Ports all 11 Angular cases (restriction rules, reactive
ciphers, default `of([])`, org id wiring through `setOrganizationFilter`, placeholder VFO1, collection
naming VFO1). Adds placeholder mapping, selection, query params, render, click navigation,
active row, collapse toggle/hidden options, search binding and VFO1 render.

Validation: collections suites 78/78 (a–d). ESLint (`--max-warnings=0`) and Prettier clean.
Targeted `tsc` (temporary config over the collections folder) 0 errors. No Angular files changed.
Parity reviewer and browser QA run with f/h.

## Package e — done (2026-11-07)

Files in `apps/web/src/react/admin-console/collections/`:

- `vault-header-data.ts`: framework-free. One function per Angular `computed`/handler:
  `headerTitle`, `headerIcon`, `showBreadcrumbs`, `breadcrumbCollections` (ancestors, root
  first, selected excluded), `canEditCollection` / `canDeleteCollection` /
  `canViewCollectionInfo`, `canCreateCollection`, `canCreateCipher`, `isOrganizationSuspended`,
  `showHeaderSearch` (provider user and not a member), `showNewMenu` (not trash, not Unassigned),
  `reachedFreeOrgCollectionLimit`, `freeOrgUpgradeDialogOptions`, plus `collectionQueryParams` /
  `collectionIcon` (the `Vfo1TerminologyService` helpers) and `orgRootQueryParams`.
- `vault-header.tsx`: `VaultHeader`. Inputs are the same as Angular (`loading`, `filter`,
  `organization`, `collection`, `searchText`). Outputs become callbacks: `onAddCipher`,
  `onAddCollection`, `onEditCollection({ tab, readonly })`, `onDeleteCollection`,
  `onSearchTextChange` and `onOpenAddItemDialog`. Built on `WebHeader`. Breadcrumbs: the org root
  ("{org} collections", which clears both collection keys) and then the ancestors, using VFO1
  icon/key, navigating `[]` relative + merge. The collection menu (`bwi-angle-down`, label
  `editCollection`/`editSharedFolder`) shows edit info/access, or view info/access (read-only),
  plus delete, with the same gating. A loading spinner sits in `titleSuffix`.
  The "New" menu is the **Angular `NewCipherMenuComponent` hosted with `AngularComponentHost`**
  (inputs `canCreateCipher`/`canCreateCollection`/`disabled`; outputs `cipherAdded`,
  `collectionAdded`, `onAddItemDialog`). This keeps its new-item-dialog flag, restricted types,
  tooltip and coachmark. Replace it when u29 ports the menu. Add collection keeps the Free-org
  limit check: the Angular `openSimpleDialogRef` upgrade prompt, then on accept, if the user can
  edit the subscription, navigation to `/organizations/:id/billing/subscription?upgrade=true`.
- Barrel exports it. Nothing renders it yet; package g does.

Spec: `vault-header.spec.tsx` (41). Ports all Angular cases (title ×6, icon ×2, breadcrumbs ×3,
chain ×3, edit/delete/view-info ×10, create collection/cipher ×5, emits, add collection ×5). It
adds render tests: hosted menu inputs, New hidden in trash/Unassigned, output forwarding,
breadcrumb navigation (VFO1 key), editor menu, read-only menu and provider-only search.
The host and `WebHeader` are mocked.

Validation: collections suites 119/119 (a–e) plus the Angular header spec (160 total). ESLint
(`--max-warnings=0`) and Prettier clean. Targeted `tsc` (temporary config over the collections
folder) 0 errors. No Angular files changed. Parity reviewer and browser QA run with f/h.

Deliberate differences (check in browser QA):

- Breadcrumbs are buttons that navigate (the React `Breadcrumb` has `href`/`onClick` only), not
  `routerLink` anchors, so middle-click / open-in-new-tab is lost. The same applies to other
  React breadcrumbs.
- The search box (provider users only) gets no `ngModel` debounce; the page owns the timing (g).

## Package f — done (2026-11-07)

Files in `apps/web/src/react/admin-console/collections/` (barrel exports all three):

- `use-vault-collection-dialogs.ts`: `useVaultCollectionDialogs()` (the `useMemberDialogs()`
  pattern) with `collection(params)` (React `CollectionDialog`, Angular `CollectionDialogParams`,
  resolves to the close result) and `bulkEditCollectionAccess` (the
  `BULK_EDIT_COLLECTION_ACCESS_DIALOG` contract on the React `BulkCollectionsDialog`; non-Saved →
  Canceled, as `BulkEditCollectionAccessWebDialogAdapter`). Also `openCollectionDialog`,
  `openBulkCollectionsDialog`, `createBulkEditCollectionAccessAdapter`. The access-restricted flow
  (package a's `onViewCollection({ readonly, tab })`) goes through `editCollection` below and so
  opens the same React dialog.
- `vault-collection-actions.ts`: `createVaultCollectionActions(deps)` — a line-for-line port of
  `VaultCollectionActionsService` (`addCollection` / `editCollection` / `deleteCollection`, same
  dialog params, `canDelete` check, VFO1 confirmation/toast keys, `deleteCollection` request +
  `collectionService.delete` + `cipherService.clear`, navigate to the parent with
  `collectionQueryParams` when the selected collection was deleted, `refresh$`, and the
  `syncCompleted` listener; `dispose()` stands in for `takeUntilDestroyed`).
  `useVaultCollectionActions({ organization$, selectedCollection$, navigate })` wires services and
  the React collection dialog.
- `vault-cipher-actions.ts`: `createVaultCipherActions(deps)` — a line-for-line port of
  `VaultCipherActionsService` (attachments, add/edit/clone/view, item dialog open → refresh →
  clear `cipherId`/`itemId`/`action`, restore/bulk restore, delete/bulk delete, copy with
  reprompt + events, assign collections, events dialog, `hasOpenDialog`, `refresh$`,
  `navigate$`). Dialogs go to the u29 React openers via `useWebVaultDialogs()`: item dialog
  (`isAdminConsoleAction`, `restore`), attachments (`admin: true`), assign collections, the React
  password reprompt, and the React bulk delete dialog (`openBulkDeleteDialog`, the web dialog the
  Angular service opens directly, not the adapter). The entity events dialog stays Angular
  (`openEntityEventsDialog` on the Angular `DialogService`, as u23 does).
  `useVaultCipherActions({ organization$, filter$, activeFilter$, editableCollections$,
formConfigService })`; the page passes `AdminConsoleCipherFormConfigService`.

Approach change (vs. the plan line "keep `vault-cipher-actions` and point its dialog calls at the
React openers"): routing the Angular services' dialogs would mean editing them (they call the
Angular dialog statics directly). Instead the React page gets React counterparts of both services,
like `useMemberDialogs()` in u23; the Angular services stay untouched and keep backing the Angular
page, so flag off = Angular dialogs, flag on (g/h) = React dialogs. Both ported specs act as the
parity contract for the open → result → refresh/navigate sequence.

Deviations (check in browser QA):

- `navigate$` emits `{ queryParams, focusCipherId? }` instead of router `state.focusAfterNav`
  (React navigation has no state). Package g must merge the params (`replaceUrl`) and focus
  `#cipher-btn-<id>` itself.
- Reprompt uses the React `PasswordRepromptDialog` (u29 i), not the Angular one.

Needs from g/h: the page provides `organization$`, `selectedCollection$`, `filter$`,
`activeFilter$` (`RoutedVaultFilterBridgeService`), `editableCollections$`, and binds
`CipherFormConfigService` → `AdminConsoleCipherFormConfigService` (package h, via
`reactComponentProviders`, next to `VaultFilterService`). The batch bar's three dialog tokens get the React adapters
(`useVaultDialogs().assignCollections` / `.bulkDelete`, `bulkEditCollectionAccess`).

Specs:

- `vault-collection-actions.spec.ts` (30): all 28 Angular cases ported (add ×4, edit ×8,
  delete ×13, sync listener ×3) + `dispose` stops the listener + full edit params (access tab,
  read-only, unmanaged, initial permission).
- `vault-cipher-actions.spec.ts` (64): all 57 Angular cases ported (`hasOpenDialog`,
  attachments, add, edit, view, item dialog, clone, restore, bulk restore, delete, bulk delete,
  copy, assign, events) + 7 wiring tests (exact item-dialog params incl. `restore`, close
  navigation + focus id, no navigation after premium upgrade, add initial values, attachments
  admin params, bulk delete payload split, assign params).
- `use-vault-collection-dialogs.spec.ts` (5): both openers' component + data, adapter result
  mapping (Saved / Canceled / undefined).

### Validation

| Check                                          | Result                                                                                                                                                                                                                                                                     |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| web Jest `src/react/admin-console/collections` | 9 suites, 218 tests pass (119 a–e + 99 f)                                                                                                                                                                                                                                  |
| ESLint `--max-warnings=0` (collections folder) | Pass                                                                                                                                                                                                                                                                       |
| Prettier                                       | Pass                                                                                                                                                                                                                                                                       |
| `tsc` web / bit-web (`tsconfig.build.json`)    | 0 errors in u24 files. 13 errors elsewhere from in-flight work, left alone: `src/react/auth/lock.tsx` (4), `src/react/billing/*` (7), `libs/vault/src/react/collection-folder-dialogs.tsx:384` and `new-item-menu.tsx:106` (1 each; these appeared after u29 j reported 0) |
| Angular files changed                          | None                                                                                                                                                                                                                                                                       |

Not done here: parity reviewer (not configured) and browser QA (needs g/h; nothing renders these
hooks yet).

## Package g — done (2026-11-07)

Files in `apps/web/src/react/admin-console/collections/` (barrel exports both):

- `org-vault-page-store.ts`: `OrgVaultPageStore`, framework-free, the constructor + `ngOnInit` of
  `VaultComponent` line for line: `organizationId$` (distinct), `organization$`,
  `hideVaultFilter$` (provider and not member), `allGroups$`, `allCiphers$` (refresh-driven;
  resets add-access to All; provider non-member → `[]`; `canEditAllCiphers` → all endpoint with
  `edit`/`viewPassword` forced, else the assigned endpoint; restricted types dropped),
  `ciphers$` (no collection and no type → `[]`, access-restricted → `[]`, search via
  `SearchService` when searchable, then `createFilterFunction`), `loading$` (refreshing ||
  processing || first zip not complete), `isEmpty$`. `connect(conn)` returns the teardown and
  holds the billing dialogs subscription, `firstSetup$` (full sync when
  `!canEditAnyCollection`), refresh on cipher/collection action `refresh$` and batch
  `completed$`, `batchBar.setConfig`, `navigate$` → merge+replaceUrl navigation then focus
  `#cipher-btn-<id>` (f's `focusCipherId`), the 200 ms search debounce, the `?itemId=` /
  `?cipherId=` / `?action=` deep link (view default, edit otherwise, `showFailedToDecrypt`
  opens the decryption-failure dialog and clears the params, unknown → toast + clear, skipped
  while an item dialog is open, same id handled once), the `?viewEvents=` deep link, and the
  `reloadCollections` workaround that ends the first refresh. `refresh()` reloads collections
  and clears the table selection. `onVaultItemsEvent` is the same switch as Angular.
- `org-vault-page.tsx`: `OrgVaultPage`. Uses the Angular page providers through `useService`
  (`RoutedVaultFilterService`, `RoutedVaultFilterBridgeService`, `VaultCollectionService`,
  `VaultFilterServiceAbstraction`, `VaultBatchBarService`, `CipherFormConfigService`) plus f's
  `useVaultCipherActions` / `useVaultCollectionActions`. Layout matches the template: free-trial
  and reseller banners (React `billing-warnings`, hidden while refreshing; payment link uses the
  Angular `Router` to keep `state.launchPaymentModalAutomatically`), React `VaultHeader`,
  `VaultFilter` (hidden for provider-only users), add-access `ToggleGroup`, trash cleanup
  `Callout` (self-host key), React `VaultItems` (u29 j) with the batch bar's `selection` and
  the same column inputs, empty state (`NoResults` lockup + Add item with suspended tooltip, or
  `CollectionAccessRestricted`), refresh spinner. "New" grid dialog = React `openAddItemDialog`.
  The batch bar stays Angular (u30) and is hosted with `AngularComponentHost`.

Not routed yet (package h).

For package h — `reactComponentProviders` must carry all of the Angular component's providers:
`RoutedVaultFilterService`, `RoutedVaultFilterBridgeService`, `CipherFormConfigService` →
`AdminConsoleCipherFormConfigService`, `VaultCollectionService` → `DefaultVaultCollectionService`,
`VaultBatchBarService`, `VaultFilterServiceAbstraction` → org `VaultFilterService`, and the three
dialog tokens. The tokens are injected by `VaultBatchBarService` (Angular), so the React page
cannot swap them; bind the existing Angular adapters (`AssignCollectionsWebDialogAdapter`,
`BulkDeleteDialogWebAdapter`, `BulkEditCollectionAccessWebDialogAdapter`) as Angular does. This
replaces f's note about React adapters for the batch bar; the batch bar moves to React in u30.
`VaultCollectionActionsService` / `VaultCipherActionsService` are not needed (React ports).

Deviations (check in browser QA):

- Query params come from `useQueryParams()` pushed into a subject, not `route.queryParams`.
- The decryption-failure deep link opens the React dialog (u29), not the Angular one.
- The batch-bar host remounts once when the organization first loads (empty selection, no
  visible effect).

Spec: `org-vault-page-store.spec.ts` (27). All 5 Angular cases ported (org switching ×3,
`isRefreshing$` ×2), plus endpoints/edit flags, assigned endpoint, provider non-member, no-filter
empty, search, full sync, billing dialogs, refresh sources + clear selection, batch config,
navigate + focus, search debounce, deep links ×7 (view once, legacy edit, failed decrypt,
unknown, open dialog skip, events on/off), event dispatch (delete ×3, restore, collection tabs,
processing flag on failure). No page render test: the page is composition only and gets browser QA
after h.

### Validation

| Check                                                         | Result                                                                                                                                                              |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| web Jest `src/react/admin-console/collections`                | 10 suites, 245 tests pass (218 a–f + 27 g)                                                                                                                          |
| ESLint `--max-warnings=0` (collections folder)                | Pass                                                                                                                                                                |
| Prettier                                                      | Pass                                                                                                                                                                |
| Targeted `tsc` (temporary config over the collections folder) | 0 errors in g files                                                                                                                                                 |
| `tsc` web / bit-web (`tsconfig.build.json`)                   | 13 errors, same set as at f, none in u24: `lock.tsx` (4), `react/billing/*` (7), `libs/vault/src/react/collection-folder-dialogs.tsx`, `new-item-menu.tsx` (1 each) |
| Angular files changed                                         | None                                                                                                                                                                |

Not done: parity reviewer (not configured) and browser QA (after h).

## Package h — done (2026-11-07)

Files in `apps/web/src/app/admin-console/organizations/collections/`:

- `organization-vault.routes.ts`: `organizationVaultRoutes` = `reactRoute({ path: "", reactId:
"organization-vault", react: OrgVaultPage, angular: VaultComponent })`, same guard
  (`organizationPermissionsGuard(canAccessVaultTab)`) and `titleId: "vaults"`.
  `organizationVaultReactProviders` (passed as `reactComponentProviders`, so they live in the
  host's child injector and `RoutedVaultFilterService` sees the page's `ActivatedRoute`):
  `RoutedVaultFilterService`, `RoutedVaultFilterBridgeService`, `CipherFormConfigService` →
  `AdminConsoleCipherFormConfigService`, `VaultCollectionService` → `DefaultVaultCollectionService`,
  `VaultBatchBarService`, `VaultFilterServiceAbstraction` → org `VaultFilterService`, and the three
  dialog tokens → the Angular web adapters (the batch bar is still Angular). No `deps`: the
  injector uses each class's Angular factory (three of them use constructor injection). The two
  Angular action services are left out; the React page uses f's ports.
- `vault-routing.module.ts`: now `RouterModule.forChild(organizationVaultRoutes)`. `VaultModule`
  and the lazy `vault` path in `organization-routing.module.ts` are unchanged, so the org-root
  redirect (`getOrganizationRoute` → `"vault"`) still works.
- Spec: `organization-vault.routes.spec.ts` (3): flag on (host component, React page, title,
  guard), React providers (tokens + implementations, accepted by `Injector.create`), flag off
  (Angular `VaultComponent`, data `{ titleId: "vaults" }`, guard).

Turn on with `DEV_FLAGS={"reactRoutes":["organization-vault"]}` (dev only).

### Validation

| Check                                            | Result                                                  |
| ------------------------------------------------ | ------------------------------------------------------- |
| web Jest `collections` (Angular + React folders) | 18 suites, 412 tests pass                               |
| ESLint `--max-warnings=0` (changed files)        | Pass                                                    |
| Prettier                                         | Pass                                                    |
| `tsc` web / bit-web (`tsconfig.build.json`)      | 0 errors (the 13 unrelated errors seen at f/g are gone) |
| Angular components changed                       | None (only the routing module)                          |

Not done: parity reviewer (not configured), u03 smoke tests and browser QA (below).

## Parity review (2026-11-11)

`angular-to-react:angular-parity-reviewer` run on five slices: collection dialog; bulk dialog +
badges + access-restricted; vault filter; vault header; org vault page + cipher/collection actions.

### Fixed

- **High: org switch kept the previous org's state** (`collection-dialog.tsx`). With
  `showOrgSelector`, changing org patched the old org's access (old member as Manage) and parent,
  and the new org's initial values were never applied. The stored state is now tagged with the org
  it was loaded for and treated as loading until it matches `selectedOrg`, as Angular's
  `switchMap` on `selectedOrgId$` does. New spec: "switching org re-applies that org's initial
  access" (fails on the previous code, passes now).
- **Med: deleting the selected collection pushed a history entry** (`vault-collection-actions.ts`).
  Angular navigates to the parent with `replaceUrl: true`. `VaultQueryNavigate` now takes options and
  `navigateToParent` passes `replaceUrl: true`. Spec assertions updated.
- **Med: default search placeholder** (`vault-filter-data.ts`). With no type and no collection in
  the URL, the bridge selects "All collections", so Angular shows `searchCollection` /
  `searchSharedFolder`; React showed `searchVault`. Spec updated (the old expectation encoded the bug).
- **tsc: 2 errors in `vault-header.tsx`** (new since the last run, from shared `Icon` typing): the
  loading spinner now renders Angular's plain `<i class="bwi bwi-spinner bwi-spin tw-text-muted"
title aria-hidden>` instead of `Icon` with an unsupported `title`; `goTo` given a `void` body.

### Checked, not a defect

- `showBulkAddToCollections`: the Angular input is declared on `VaultItemsComponent` but never read.
- "Add item" coachmark on the org "New" button: the new-user tour navigates to `/vault` for that
  step, so it only shows on the org vault if the user leaves mid-step. Accepted difference.

### Kept as low / accepted differences (not fixed)

- Bulk dialog Cancel closes with `Canceled` instead of `undefined` (the web adapter maps both the same).
- No host elements (`app-collection-badge`, `app-group-badge`, `collection-access-restricted`,
  `app-filter-section`); no SCSS depends on them.
- Collection dialog and page spinners use `ariaLabel` instead of `aria-hidden` + sr-only text.
- Filter search has no `id="search"` (React `Search` takes no id).
- Filter highlight / placeholder edge cases with an unknown `collectionId` or `type=all` plus a
  `collectionId` (URLs the UI does not produce).
- Filter shows one spinner until all three trees load; Angular renders sections as they arrive.
- Empty-close dialogs: React tolerates `closed` completing without a value (Angular would throw
  `EmptyError`).

### Quirks preserved (Angular bugs kept for parity)

- Free-org limit uses `===`, and also blocks edits in edit mode (shows Upgrade).
- Delete uses `params.organizationId`, not the selected org.
- Bulk dialog re-applies shared access on every data emission (overwrites edits).
- "+ N more" badge text is hard-coded English; Collections filter label is hard-coded English.
- Filter header `aria-controls="sub-filters"` points at a missing id.
- Deep-link unknown cipher navigation has no `replaceUrl` and does not clear `action`.

### Moved to browser QA

- Focus after filter clicks and while typing in search (React navigations carry no
  `state.focusAfterNav`), and focus return to `#cipher-btn-<id>` after dialogs.
- Whether Angular's filter init strips `?collectionId=` on first load (timing dependent).
- Breadcrumbs render a real href (middle-click / new tab).
- `Button startIcon` vs inline `<i>` icon spacing; help link vs `bitLink` styling.
- Collection dialog field error timing (`mode: "all"` vs touched).
- Change-plan dialog opening after the React collection dialog closes; PAM callout render.

Validation after fixes: collections specs 246 passed; ESLint (`--max-warnings=0`) and Prettier
clean on changed files; `tsc` web and bit-web: 0 errors in u24 files (11 elsewhere: `lock.tsx` 4,
`react/billing/*` 7; the two `libs/vault/src/react` errors from the last run are gone).

## Validation (per package)

Port the existing specs to RTL. Add RTL tests for the collection dialog and access-restricted.
Check flag-on/flag-off rollback, run the `angular-parity-reviewer`, then web Jest, ESLint
(`--max-warnings=0`), Prettier, and `tsc` for `apps/web` and `bit-web`. bit-web proves the
PAM `COLLECTION_ACCESS_RULE_CALLOUT` binding still compiles. Run the u03 smoke tests for
`${ORG}/vault` with the flag off and on.

## Browser QA (after h)

Side by side on Vaultwarden, React vs Angular baseline from the same seed. Reuse the
`.debug/u23-qa` harness: seed collections (nested), groups, members with manage/edit/view access,
items in several collections and one trashed item.

- Filter tree: expand/collapse, nested collections, types, trash; URL params and back/forward.
- Header: breadcrumbs, New menu, collection menu by permission (owner, admin, custom manager, user).
- Collection dialog: create, rename, external id, access grants (groups, members, manage), delete,
  free-org limit and change-plan prompt (Free plan org), VFO1 on/off, PAM callout (bit build).
- Bulk collections dialog: add access to several collections.
- Items: open/edit/clone/delete/restore/assign collections, bulk delete/assign, deep links.
- Personal vault "New collection" still opens the Angular dialog and works (rollback boundary).
- Guards: plain member without vault tab access, logged-out deep link, title, owner org-root redirect.

### Browser QA results (2026-11-12)

Harness `.debug/u24-qa` (see its README): React vs a real Angular baseline, same seed, Vaultwarden
1.37.4. Scripts qa6–qa10. No defects found; nothing changed in app code.

| Checklist item                                                                              | Script     | Result                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Filter tree, types, trash, nested, search, URL params, back/forward, deep links             | qa6        | 26/26 same                                                                                                                                                                                                                                                                                          |
| Header / New menu / collection menu: owner, admin                                           | qa7        | same                                                                                                                                                                                                                                                                                                |
| Header for manager, member, plain                                                           | qa7        | Guard denies all three in both builds, which then bounce to `/` or `/vault`. The landing page varies run to run in both builds (timing), so not a defect. Both throw the same Angular guard error "Permission callback did not resolve to a boolean" (existing behavior, kept).                     |
| Collection dialog: create, required name, access grants, save, edit, rename, delete, nested | qa8        | same, apart from the accepted differences below                                                                                                                                                                                                                                                     |
| VFO1 on (shared-folder terminology)                                                         | qa8-vfo1   | same, apart from the accepted differences below                                                                                                                                                                                                                                                     |
| Free-plan limit and change-plan prompt (org stubbed)                                        | qa8-free   | same                                                                                                                                                                                                                                                                                                |
| Bulk collections dialog                                                                     | qa9        | same (only an Angular-side SignalR disconnect log)                                                                                                                                                                                                                                                  |
| Items: menu, clone, assign, delete, trash, restore, permanent delete, bulk assign/delete    | qa9        | same, apart from the accepted differences below                                                                                                                                                                                                                                                     |
| Logged-out deep link, title, owner org-root redirect, guards                                | qa10       | same once bundle paths are normalized (first run's extra token request did not repeat)                                                                                                                                                                                                              |
| Personal vault "New collection" opens the Angular dialog and saves                          | qa10       | same                                                                                                                                                                                                                                                                                                |
| PAM callout (bit build)                                                                     | code check | Can't be tested in a browser: `COLLECTION_ACCESS_RULE_CALLOUT` is not bound by `providePam()` in this checkout, so neither build renders it. The React host matches Angular (same `editMode && callout` condition, same `organizationId`/`collectionId` inputs). Re-check once PAM binds the token. |

Accepted differences (screenshots match; the differences only show in the logs):

- Multi-select placeholder "-- Type to filter --" is an `<input placeholder>` in React and a
  `div.ng-placeholder` in ng-select. It looks the same but doesn't show up in `innerText`.
- Multi-select clear control: React has a real button labeled "Clear all"; ng-select's is a span "×"
  with title "Clear all". Same position and behavior.
- Cipher form inputs (clone): React inputs have no `formcontrolname` attribute (u29 form).
  Not visible.
- Collection PUT body: `users` array order differs (React keeps selector order). The server treats
  the list as a set; same members and permissions.

### u03 smoke tests (2026-11-12)

Run with the pinned Playwright (`npm run test:smoke` in `apps/web`), `SMOKE_SERVER=vaultwarden`,
owner@qa.test on the u24-qa servers. The u24 builds are symlinked into `dist/apps/web/u24-react`
and `u24-angular`.

| Suite                                | React (18453)                               | Angular baseline (18454)           |
| ------------------------------------ | ------------------------------------------- | ---------------------------------- |
| Logged-in                            | 70 passed, 12 failed, 6 skipped (providers) | 70 passed, 12 failed, 6 skipped    |
| Logged-out (`SMOKE_BUILD=u24-react`) | 128/128 passed                              | not rerun (baseline passed in u03) |

Both u24 routes (`#/organizations/:id` and `…/vault`) pass in both builds. The 12 failing routes are
**the same in both builds**, and none of them is a u24 route. They are new console errors from React
code earlier units shipped to both builds: `#/settings/domain-rules` (u12: invalid HTML nesting
warning), `#/settings/security/*` (u16, 5 routes), `#/settings/subscription/*` (u17, 5 routes: "Attempted
to synchronously unmount a root while React was already rendering"), and `#/organizations/:id/members`
(u23: "Unhandled error in angular ErrorResponse"). Not a u24 regression; follow up in those units.

### Found during u29 QA (2026-11-11)

- **Fixed: blank org vault page.** `org-vault-page.tsx` created the Angular
  `VaultBatchActionComponent` through `AngularComponentHost` without an `elementInjector`, so it
  saw only the environment injector and threw `NG0201: No provider found for VaultBatchBarService`
  during layout, unmounting the whole page. It now passes `useService(Injector)` (the route host's
  child injector holding `organizationVaultReactProviders`). Web collections specs: 245 passed.
- u29's `qa3.mjs` (React vs a real Angular baseline, see u29 "Completion") is green: rows, row
  height, selection + bulk bar, sort, item view/edit/cancel, deep link, row and context menus,
  nested collection navigation. The list above is still open beyond that.
- **Done 2026-11-12: card number / SSN / passport show-hide toggles** (u29 follow-up). Script
  `.debug/u29-qa/scripts/qa5.mjs` (React vs real Angular baseline, fresh seed): "Org Card" from the
  org vault (Finance) and "QA Identity" from the personal vault, view and edit, each toggle
  revealed and hidden again. Compared per toggle: input type and value, `aria-label`,
  `aria-pressed`, `title`, icon, plus edit-mode field list and mutating requests. Result: 4/4 steps
  identical, no page errors, no requests.
  - **Found and fixed: a visibility toggle in the cipher edit form saved the item.** React
    `PasswordInputToggle` rendered `IconButton` with no `type`, so inside `cipherForm` it was a
    submit button: clicking the card-number eye sent `PUT /api/ciphers/:id/admin` and closed the
    dialog. Every Angular `bitPasswordInputToggle` is `type="button"`. Fixed at the source:
    `libs/react-components/src/form-field/password-input-toggle.tsx` now defaults `type` to
    `"button"` (covers card number/code, SSN, passport, license, bank fields, SSH key, login
    password/TOTP and hidden custom fields; callers that already passed `type="button"` are
    unchanged). New spec in `form-field.spec.tsx` ("is type=button and never submits the
    surrounding form"): fails on the previous code, passes now. react-components + libs/vault react +
    collections specs: 1198 passed. QA servers were reset from the seed snapshot afterwards because
    earlier runs had saved "Org Card".
  - Harness notes: the personal vault first shows `#/setup-extension` ("Add it later" → "Skip to web
    app") and the new-user "Welcome to Bitwarden" dialog ("Skip"); `qa5` handles both. The QA
    React build (`build:bit:dev`) still emits with the 11 known type errors in `lock.tsx` and
    `react/billing/*`; npm exits 1, so check `build/app` timestamps rather than the exit code.
- Each seeded collection row appears twice in both builds at the vault root and in Engineering;
  same in Angular, so not a React defect. Check the seed before treating it as a bug.

## Open questions

- **Resolved 2026-11-07:** u29 package j owns the React `VaultItems` table (`apps/web/src/react/vault/vault-items`).
  ~~Owner of the React `VaultItems` table.~~ u29's plan line lists cipher view/form and dialogs, but
  not the items table. u30 also needs it. Proposal: add it to u29 so both u24 and u30 can use it.
  Record this in decisions.md before u29 starts.
- Should u29 move ahead of u24 in `state.json` order? u24 can do a–e (about half its size) now, then wait.
