# u30-individual-vault

Status: **done** (2026-11-19). See "Closing pass" at the end.
Depends on u29-vault-item-ui (done). Blocks u31-shell-flip.

## Scope

The personal vault pages and everything they render that u29 left out:

| Route (`#/vault/...`)                   | Angular component today                            | Flag                 |
| --------------------------------------- | -------------------------------------------------- | -------------------- |
| `` (flag off)                           | `VaultComponent` (1,732 / 105, spec 582)           | `VFO1Foundation` off |
| `` (flag on)                            | `VaultNextComponent` (701 / 102, spec 1,613)       | `VFO1Foundation` on  |
| `:vaultId`, `:vaultId/my-items`         | `VaultNextComponent`                               | VFO1 required        |
| `:vaultId/shared-folders`               | `SharedFoldersComponent` (54 / 6) + card grid      | VFO1 required        |
| `:vaultId/shared-folders/:collectionId` | `VaultNextComponent`                               | VFO1 required        |
| `#/folders`                             | `MyFoldersComponent` (15, wraps libs `my-folders`) | VFO1 required        |

Guards to keep (as route options on `reactRoute()` until u31 makes them loaders):
`vaultFilterLegacyRedirectGuard`, `vaultFilterRestoreGuard`, `vaultScopeGuard`,
`organizationVaultGuard`, `canAccessFeature(VFO1Foundation, …)`.

**Rollback:** one `reactRoutes` id per route group (`vault`, `vault-next`, `shared-folders`,
`my-folders`). Id off → the Angular component, untouched.

**Placement:** same rule as u29. Shared libs code goes in `libs/vault/src/react/` behind
`@bitwarden/vault-react`; web-only code goes in `apps/web/src/app/vault/individual-vault/react/`.
Vault services (`libs/vault/src/services`, 3,767 lines) **stay Angular** and are used through
`useService`. Pure rules sitting in components get copied out to `*-data.ts` files.

## Inventory (lines; ts / html; spec)

| Area                                                                                                      | Lines                      | Spec           | Package |
| --------------------------------------------------------------------------------------------------------- | -------------------------- | -------------- | ------- |
| libs `vault-items-table` (component, actions column, row action, search, copy, filter keys, context menu) | 1,492 / 354                | 2,418 + 462    | b       |
| web vault filter (`vault-filter`, `vault-filter-section`, `organization-options`, filter services)        | 448+147+317+20 / 48+168+88 | 315+277        | c       |
| `vault-header` (360 / 93), `vault-banners` + service (102+108 / 49)                                       | 570 / 142                  | 391            | d       |
| `vault-onboarding` + service, `empty-vault`, `carousel`, tour callouts/coachmark tours                    | 245+234+337+173 / 34       | 191+396+335+40 | e       |
| `vault-nav-section`, `vault-pinned-nav`, `vault-batch-bar`, `vault-items-transfer`                        | 276+247+147+149            | 654+363+309    | f       |
| shared folders page, `shared-folder-card-grid`, collection dialog adapter                                 | 54+332+60 / 6              | 604            | g       |
| `my-folders` (libs + web wrapper)                                                                         | 319+15                     | 258            | g       |
| bulk delete web dialog + adapter (u29 g ported the dialog; reuse it)                                      | 158+230 / 38               | —              | h       |
| `VaultComponent` page shell (legacy, flag off)                                                            | 1,732 / 105                | 582            | h       |
| `VaultNextComponent` page shell (VFO1)                                                                    | 701 / 102                  | 1,613          | i       |

Specs to port: about 9,900 lines. New RTL tests for pieces without specs: items-transfer,
tour callout, my-folders web wrapper, bulk-delete adapter.

## Packages (leaves first)

- [x] **a. Plumbing (S).** Route ids `vault`, `vault-next`, `shared-folders`, `my-folders` in
      `reactRoutes`, all off. `reactRoute()` entries in `vault-routing.module.ts` that keep the
      `featureFlaggedRoute` split and every guard. `useVaultScope()` hook over the route params
      (`:vaultId`, `my-items`, `:collectionId`) and `vaultScopeCommands`. Add u03 Playwright smoke
      specs for `:vaultId`, shared folders and `#/folders` if missing (Angular baseline first).
- [x] **b. Vault items table (L).** React `VaultItemsTable` for libs `vault-items-table`: rows,
      actions column, row action/context menu, search, copy presentation, filter keys, selection,
      sort, virtual scroll (u15 `VirtualTable`). Reuse u29 j row pieces where they match. Port
      2,880 spec lines.
- [x] **c. Vault filters (M).** Filter tree, filter sections, organization options (leave org,
      policies), filter state through the routed filter services (stay Angular). Port 592.
- [x] **d. Header and banners (M).** `VaultHeader` (title, breadcrumbs, the u29 h "New" menu,
      coachmark via `AngularComponentHost`), `VaultBanners` (premium, KDF, verify email, etc.).
      Port 391.
- [x] **e. Onboarding and empty states (M).** `VaultOnboarding`, `EmptyVault`, `Carousel`,
      tour callouts. Coachmark itself stays Angular. Port 962.
- [x] **f. Nav and batch (M).** `VaultNavSection`, `VaultPinnedNav` (side-nav slot from u10),
      `VaultBatchBar` (u11 bulk-actions-bar), `VaultItemsTransfer`. Port 1,326.
- [x] **g. Shared folders and #/folders (M).** `SharedFoldersPage` + `SharedFolderCardGrid`,
      collection dialog adapter onto the u24 React collection dialog, `MyFoldersPage` (folder dialogs
      from u29 g). Turn on `shared-folders` and `my-folders` ids after browser QA. Port 862.
- [x] **h. Legacy vault page (L).** React `VaultPage` for `VaultComponent` (flag off): wire
      filter (c) + table (b, or u29 j if the legacy page uses `app-vault-items`) + header/banners (d)
  - onboarding (e), all item actions through u29 openers (view/edit/clone/delete/restore,
    assign collections, bulk delete/move, attachments, reprompt), `vault-item-actions.service`
    kept Angular. Bulk-delete web adapter. Port 582. Turn on the `vault` id after QA.
- [x] **i. VFO1 vault page (L).** React `VaultNextPage` for `VaultNextComponent`: scope routes
      (`:vaultId`, my-items, drilled shared folder), filter memory (`vaultFilterScope`), nav (f),
      batch bar, items table (b). Port 1,613. Turn on the `vault-next` id after QA.

Order: a → (b, c, d, e, f in parallel) → g → h → i. g needs only a + b. h and i need b–f.

## Done criteria (per package, from the plan's test plan)

1. Specs ported to RTL; "should create"-only specs dropped and listed here.
2. u03 smoke tests pass with the id off (Angular) and on (React).
3. `angular-parity-reviewer` run against the originals; every difference fixed or recorded as
   an intentional quirk.
4. `nx test`, `nx lint`, `npm run build:bit:dev` green.
5. Browser QA with both `VFO1Foundation` on and off.

## Open questions

- Does the legacy `VaultComponent` render libs `vault-items-table` or web `app-vault-items`
  (u29 j)? Decides whether h reuses u29 j or b. Check in package a.
- When can the legacy (flag-off) page be dropped? If `VFO1Foundation` goes GA before u31,
  package h can be skipped. Ask the vault team.

## Package a — done (2026-11-17)

Routes (`apps/web/src/app/vault/individual-vault/vault-routing.module.ts`, exported as `vaultRoutes`):

- Each route group has its own `reactRoute()` id, all **off** (not in `development.json`): `vault`
  (legacy `VaultComponent`), `vault-next` (every `VaultNextComponent` route: `""` flagged,
  `:vaultId`, `:vaultId/my-items`, `:vaultId/shared-folders/:collectionId`), `shared-folders`.
- The `""` route keeps `featureFlaggedRoute(VFO1Foundation)`: each side is built with `reactRoute()`
  and its component/options handed to `featureFlaggedRoute`, so `vault` and `vault-next` swap on
  their own. Guards, order and data unchanged (legacy redirect; legacy redirect + filter restore;
  VFO1 + scope + filter restore; VFO1 + org vault + scope; `MY_ITEMS_ROUTE_DATA`, `vaultFilterScope`).
- `#/folders` in `oss-routing.module.ts`: `reactRoute({ reactId: "my-folders" })`, same guard/data.

Placeholder pages (`apps/web/src/app/vault/individual-vault/react/`): `hostedPage()` renders the
Angular component through `AngularComponentHost` under the route host's node injector (page
`ActivatedRoute`, route providers). `VaultPage`, `VaultNextPage`, `SharedFoldersPage` in
`individual-vault-pages.tsx`; `MyFoldersPage` in its own `my-folders-page.tsx` because
`oss-routing` imports it eagerly and the barrel would pull the lazy vault components into main.
Packages g–i replace them.

Scope (`@bitwarden/vault-react`):

- `vault-scope-data.ts`: `collectionSegmentOf` (the `scopedCollectionSegment` rule on plain
  records) and `vaultScopeState(route, nav)` — `vaultId`, `collectionSegment`, `parsedScope`,
  resolved `scope` (All items fallback), `filterScopeKey`, `collectionSelected`, matching
  `VaultNextComponent`'s signals.
- `use-vault-scope.ts`: `useVaultScope()` — params from `useParams()`, route data from the page's
  `ActivatedRoute` (optional; the "My items" sentinel lives there; u31 swaps it for the React Router
  handle), nav from `VaultNavService.viewModel$(activeUserId)`, `commandsFor` /
  `navigateToScope` / `navigateToSharedFolders` on `VAULT_BASE_ROUTE` via `vaultScopeCommands`.
  `VAULT_BASE_ROUTE` is cast to `ServiceToken` (same as `POLICY_REGISTER_TOKEN`).

Smoke (`apps/web/smoke/support/route-manifest.ts`): added `#/vault/<org>`, `/my-items`,
`/shared-folders` to u30 (`#/vault`, `#/folders` were there).

Specs: `vault-scope-data.spec.ts` (8), `use-vault-scope.spec.tsx` (5),
`vault-routing.module.spec.ts` (5: all off, guards/data/VFO1 split, each id on).

Open question answered: the legacy `VaultComponent` renders web `app-vault-items` (u29 j);
`VaultNextComponent` renders libs `vault-items-table` (b). So h reuses u29 j, i uses b.

Validation:

| Check                                                                          | Result                        |
| ------------------------------------------------------------------------------ | ----------------------------- |
| New specs                                                                      | 18/18                         |
| libs/vault Jest (full)                                                         | 123 suites, 2497 tests passed |
| ESLint `--max-warnings=0`, Prettier                                            | clean                         |
| tsc web / bit-web / browser (`tsconfig.build.json`), desktop (`tsconfig.json`) | 0 / 0 / 0 / 0                 |
| tsc libs/vault `tsconfig.json` + `tsconfig.spec.json`                          | 0 / 0                         |
| `nx build web -c commercial-dev`                                               | green                         |
| Smoke logged-out u30, ids off (Angular baseline)                               | 5/5                           |

Not done in a: smoke with ids on and parity review/browser QA — the placeholders host the Angular
pages unchanged; those run in g–i with the real ports. `node_modules` was missing and was
reinstalled with `npm ci` (lockfile unchanged).

## Package b — done (2026-11-17)

**Files (new, `libs/vault/src/react/`, exported from `@bitwarden/vault-react`):**

- `vault-items-table-data.ts`: pure rules copied out of `VaultItemsTableComponent`, including
  constants, chip resolution, chip and column visibility (`vaultChipState`), synthetic-column
  comparators, nested and grouped shared folder and folder trees, the chip predicate, URL
  normalization of multi-select values, and the cell activation guard.
- `vault-items-table-search.ts`: `useCipherSearchMatches` (port of `cipherSearchMatches`). It debounces
  the term only, uses `switchMap`, catches and logs errors, and matches by cipher id.
- `vault-items-table-actions.tsx`: the actions cell (hover-revealed Launch and Copy, the overflow menu,
  premium-gated items with `PremiumBadge`, and the right-click row menu with the Shift+Ctrl escape),
  plus `useCopyPresentation()` (port of `copyPresentation$`).
- `vault-items-table.tsx`: `VaultItemsTable` on u11 `TableV2`, `TableToolbar`, `FilterMenu` and
  `FilterToggle`.

**Additive changes to `@bitwarden/react-components`:** `TableCellV2` takes `className` and
`onClick` (the `<bit-cell [class] (click)>` binding). `TableV2` takes `selectionRef`, which
exposes its `TableSelectionModel` the way `selectionModel()` does in Angular.

**Parity notes:**

- Chip values are controlled by the table. URL restore merges through `onFilterValuesChange` and
  normalizes a scalar into an array for multi-select chips. `initialFilterValues` is read once, on
  mount. If the URL also has a value for the same chip, the URL value wins. (Assumption: Angular
  applies `filters` as each chip registers; confirm in QA.)
- Search lives under `filterValues.search`, so the table writes it to the URL as `vault.search`.
  The Clear all button clears chips only.
- Batch bar: when `VaultBatchBarService` is provided, the table registers an Angular `signal`
  source with it. The source holds only the selected rows the current filters show, as
  `VaultItem`s, and is removed on unmount. A re-emitted row set re-points the selection by
  cipher id. The cap is `MAX_SELECTION_COUNT`, and rows that failed to decrypt can't be selected.
- A "My vault" pick on an organization page under data ownership is dropped from the chip value
  and from the URL, then the page navigates to All items with `vault.vault=myVault`. The Angular
  version does the same through an effect that clears the chip.
- The bottom margin (`BULK_BAR_CLEARANCE`) comes from the visible selection count, not from the
  service's `selectedCount()`. The two have the same value once the source is registered.

**Deferred (recorded, not ported here):**

- Empty state: the table takes `renderEmpty(ctx)` with `hasItems`, `filterValues`,
  `clearSearch` and `clearFilters`. The React `EmptyVault` belongs to package e. Until then the
  generic `TableV2` lockup shows.
- Filters coachmark (the `filters` walkthrough step): the coachmark stays Angular. Wire it through
  `AngularComponentHost` in d/e, or later in h/i.
- Faceted option counts come from `TableV2.optionCount`, which pins each chip value against the
  other active filters, the same as Angular. They are covered indirectly, not by a dedicated test.

**Specs:** `vault-items-table-data.spec.ts` (39) and `vault-items-table.spec.tsx` (29) together cover
the Angular table and actions-column specs: filtering, URL normalization, available types, disabled
chips, My items, My vault option and outside-scope redirect, columns, display names and tiles,
chip sorting and name order, nesting and grouping, cell activation, search (narrowing, min length,
re-decryption, failure recovery), batch bar source (register, wrap, clear both ways, re-point,
filter exclusion, cap, margin, deregister), row actions (run, show, premium, right-click,
launch with last-launched recording, decryption failure), and empty-state context.
Not ported: Angular-only projection specs (`ng-content` slot behavior), SearchService internals
(diacritics, lunr; still covered by the SearchService specs), and the coachmark specs (deferred).
Test note: in libs/vault, `fireEvent.click` does not toggle `TableV2` row checkboxes. Use `userEvent`.

**Validation:**

| Check | Result |
| --- | --- |
| libs/vault Jest (`src/react`) | 24 suites, 679 passed |
| libs/react-components Jest | 361 passed |
| eslint `--max-warnings=0` (new files + table-cell) | clean (`table-v2.tsx:336` subscribe warning is pre-existing u11 code) |
| prettier | applied |
| tsc web / bit-web / browser (build) / desktop | 0 / 0 / 0 / 0 |
| u03 smoke, browser QA, parity reviewer | not run. The table is not routed until h/i |

## Package c — done (2026-11-17)

**Files (new, web-only, `apps/web/src/app/vault/individual-vault/react/`, exported from its `index.ts`):**

- `vault-filter-data.ts`: pure rules copied out of the three components. `searchPlaceholderKey`,
  `restrictedTypesForUser` / `allowedTypeFilters` (the `addTypeFilter` rule), `ALL_ITEMS_FILTER`,
  `organizationAddAction`, `organizationHeaderVisible`, `archivePromptsForPremium`,
  `isFilterNodeSelected`, `toggledCollapsedNodes`, `allowEnrollmentChanges`,
  `organizationMenuState`, `hasOrganizationOptions`.
- `vault-filter.tsx`: `VaultFilter` (`app-vault-filter`), `VaultFilterSection` (`app-filter-section`)
  and `useFilterSections()` (`buildAllFilters`, with `excludeTypes` / `organizationId` options for
  the type section). It keeps the global `.filter-*` CSS classes, so the styling is unchanged.
- `organization-options.tsx`: `OrganizationOptions` with either `organization` (legacy filter node,
  the `OptionsInput` branch, ⋮ trigger) or `organizationId` (side nav, `bitIconButton` trigger,
  for f). It covers account recovery enroll/withdraw, SSO link/unlink and leave.

Filter state stays in the Angular services (`VaultFilterServiceAbstraction`,
`RoutedVaultFilterBridgeService`). As in Angular, selecting a filter writes `selected*Node` /
`resetFilter()` on the `activeFilter` it was given, and the bridge model turns those writes into
navigations.

**Parity notes:**

- On first load the type tree root (All items) is assigned to `activeFilter.selectedCipherTypeNode`
  once, the same as `ngOnInit`.
- Org section: Angular rebuilds it when the SingleOrg / AutomaticUserConfirmation /
  OrganizationDataOwnership policies emit. React derives it straight from
  `singleOrganizationPolicyApplies$` and `policyAppliesToUser$(OrganizationDataOwnership)`, so it
  follows the same changes. (AutomaticUserConfirmation was only a re-trigger; nothing reads it.)
- Archive premium check reads once (`take(1)`), as `addArchiveFilter` awaits it in `ngOnInit`.
- `VaultComponent.applyOrganizationFilter` reaches into `filterComponent().filters`. The React
  filter hands the organization section to the page through `onSectionsReady` for h.
- The enroll dialog `EnrollMasterPasswordReset` stays Angular (opened with the Angular
  `DialogService`). Confirmations and toasts use the React `DialogService` / `ToastService`.
- Leaving while viewing that org's vault navigates to All items. "Viewing" comes from `useIsActive`
  (subset match, query ignored), the same options as Angular's `isActive`.
- The add link (`routerLink`) is an `<a href="#">` that calls `navigate(route)`.

**Deferred:** the `shareWithCollections` coachmark on the collection section heading (stays
Angular; wire it with the other coachmarks in d/e or h). `isCollectionFilter` is accepted but
unused until then.

**Specs:** `vault-filter-data.spec.ts` (32) covers every `addTypeFilter` and
`addOrganizationFilter` case in `vault-filter.component.spec.ts`, plus placeholder, selection,
collapse and the `organization-options.component.spec.ts` menu-state cases (recovery
allowed/disabled/other org/auto-enrolled, SSO, leave for MP/TDE/claimed). `vault-filter.spec.tsx`
(12) is RTL: sections render and All items is selected, type and folder selection, folder edit,
collapse through the service, archive premium prompt vs. open, search, New organization link,
legacy trigger, not-a-member renders nothing, and leave (confirmed + navigate away, declined).
Not ported: the Angular TestBed wiring for `OptionsInput` injection (replaced by the
`organization` prop).

**Validation:**

| Check | Result |
| --- | --- |
| New specs | 44/44 |
| apps/web Jest `individual-vault` | 10 suites, 249 passed |
| eslint `--max-warnings=0`, prettier | clean |
| tsc web / bit-web / browser (build) / desktop | 0 / 0 / 0 / 0 |
| tsc web `tsconfig.spec.json`, new files | 0 |
| `nx build web -c commercial-dev` | green |
| u03 smoke, browser QA, parity reviewer | not run. The filter is not routed until h |

## Package d — done (2026-11-17)

**Files (new, web-only, `apps/web/src/app/vault/individual-vault/react/`, exported from its `index.ts`):**

- `vault-header-data.ts`: pure rules copied out of `VaultHeaderComponent`. `activeOrganizationId` /
  `activeOrganization`, `headerTitle`, `headerIcon` + `vfo1Icon` (the `vfo1Icon` pipe),
  `showBreadcrumbs`, `breadcrumbCollections`, `organizationBreadcrumbQueryParams` (VFO1 swaps
  `organizationId` → `vaultId`), `canEditCollection` / `canDeleteCollection`, `canCreateCipher`,
  `isOrganizationSuspended`, `freeOrgAtCollectionLimit` (single Free org at `maxCollections`) and
  `freeOrgUpgradeDialogOptions`.
- `vault-header.tsx`: `VaultHeader` (`app-vault-header`) on `WebHeader` (u24). Breadcrumbs are
  `<a href>` built from `Router.createUrlTree([], { queryParamsHandling: "merge" })`, same as the
  routerLinks. Collection menu (edit info / access / delete), loading spinner, and the u29 h
  `NewCipherMenu` (folder + SSH key always on, collection from `canCreateCollections`, disabled for
  a suspended org). Same callbacks as the Angular outputs.
- `vault-banners.tsx`: `VaultBanners` (`app-vault-banners`) plus `determineVisibleBanners()`.
  Free trial warning per org (React `OrganizationFreeTrialWarning`), outdated browser, pending
  auth request, verify email (React `VerifyEmail` from `apps/web/src/react/settings/account.tsx`). `VaultBannersService` stays
  Angular; since Angular provides it on the component (not root), the React port builds its own
  instance from root services (`service` prop overrides, for tests).

**Parity notes:**

- No coachmark in `app-vault-header` today (the plan line was speculative), so nothing hosted.
- Payment-method navigation uses the Angular `Router` directly: React `NavigateOptions` has no
  `state`, and the payment page reads `launchPaymentModalAutomatically` from it.
- `canDeleteCollection` treats `null` like `undefined` (Angular checks `=== undefined` but only reads
  it under `collection != null`).
- The New menu's `filter.type !== "trash"` is guarded for a missing filter (Angular would throw).
- Verify email keeps `id="verify-email-banner"` on a wrapper `div` (the Angular host element).
- "Review login request" is `<a href="#/settings/security/device-management">` (routerLink).

**Specs:** `vault-header.spec.tsx` (25): title (all 7 branches), icon + VFO1 icon map,
breadcrumbs visibility/ancestors/query params, edit/delete permissions, create/suspended,
upgrade dialog options; RTL: title + spinner + New menu, trash hides New, suspended org,
breadcrumb links, collection menu edit/delete, no menu without permissions, add
cipher/folder/item dialog, add collection, free-org limit dialog + navigate.
`vault-banners.spec.tsx` (8) ports `vault-banners.component.spec.ts`: show + dismiss for
outdated browser, pending auth request and verify email (dismiss + verified), none, device
management link, `openLoginApproval` adds once / other messages ignored, free trial per org +
payment navigation. `vault-banners.service.spec.ts` (179) is unchanged and still runs: the service
stays Angular. The header had no Angular spec.

**Validation:**

| Check | Result |
| --- | --- |
| New specs | 33/33 |
| apps/web Jest `individual-vault` | 282 passed |
| eslint `--max-warnings=0`, prettier | clean |
| tsc web / bit-web / browser (build) / desktop | 0 / 0 / 0 / 0 |
| tsc web `tsconfig.spec.json`, new files | 0 |
| `nx build web -c commercial-dev` | green |
| u03 smoke, browser QA, parity reviewer | not run. Header and banners are not routed until h/i |

## Package e — done (2026-11-17)

**Files (new):**

- `libs/vault/src/react/empty-vault-data.ts` (`@bitwarden/vault-react`): `EMPTY_VAULT_STATE`,
  `ADD_ITEM_EMPTY_STATES`, `emptyVaultState(inputs)` (the `emptyVaultState` computed, incl.
  `resolveOrgEmptyState`) and `emptyVaultProperties(inputs, t)` (icon + localized copy).
- `libs/vault/src/react/empty-vault.tsx`: `EmptyVault` (`vault-empty-vault`) on React `StatusLockup`.
  Same inputs; outputs as `onClearSearch` / `onClearFilters`; `[slot=empty-add-item]` as `addItem`.
  Fits package b's `renderEmpty(ctx)` directly (h/i wire it).
- `libs/vault/src/react/vault-tour-callout.tsx`: `VaultTourCallout` (`vault-tour-callout`).
  `Vfo1TourCalloutService` (root) and the coachmark engine stay Angular, used via `useService`.
- `apps/web/src/app/vault/individual-vault/react/vault-onboarding-data.ts`: `extensionUrlFor`
  (`setInstallExtLink`), `hasPendingTasks`, `isNewAccount` (release date 2024-04-02),
  `onboardingInitiallyOpen`, `ALL_TASKS_DONE`.
- `.../react/onboarding.tsx`: `Onboarding` (`app-onboarding`, on React `Accordion`) and
  `OnboardingTask` (`app-onboarding-task`).
- `.../react/vault-onboarding.tsx`: `VaultOnboarding` (`app-vault-onboarding`).
  `VaultOnboardingService` is component-provided in Angular, so the port builds one from
  `StateProvider` (`service` prop overrides, for tests), same as `VaultBanners` in d.

**Not ported (already done or stays Angular):** `Carousel`: `VaultCarousel` already exists from u28 d
(6 RTL specs); reused, nothing new. The coachmark component, `CoachmarkService` and the tour
definitions (`new-user-tour`, `vfo1-walkthrough-tour`) stay Angular as the plan says. Their specs
(`coachmark.service.spec.ts`, `coachmark.component.spec.ts`, `vfo1-walkthrough-tour.spec.ts`) are
unchanged and still run. The deferred `filters` / `shareWithCollections` coachmark anchors from b/c
still go to h/i, where the anchors are rendered.

**Parity notes:**

- `Onboarding` takes `completed: boolean[]` instead of reading `contentChildren`. The open state is
  computed once on mount (`ngAfterContentInit`), then user-controlled.
- Spinner instead of the badge when there are no tasks: kept (`bwi-spinner bwi-spin`).
- Import CTA `[routerLink]="['/tools/import']"` → `<a href="#/tools/import">` (same as d's links).
- Init order kept: read tasks → save the initial set if none (`importData` from `ciphers`) → profile
  creation date check only while tasks are open (old account → all done, hidden) → then the
  extension check (`postMessage(checkBwInstalled)` + `message` listener) only if still showing.
  The listener reads "showing" at event time through a ref, like the `showOnboarding()` signal.
- The `ciphers` effect runs after init (Angular's effect can also run before `ngOnInit` finishes;
  the result is the same because both write the same `importData`).
- The listener is removed on unmount (`takeUntil(destroy$)`).

**Specs:** `empty-vault.spec.tsx` (32) ports all of `empty-vault.component.spec.ts`:
13 state-rule cases plus RTL for each state's copy, Clear search / Clear all callbacks, and the
add-item slot shown for 5 states and hidden for 5. `vault-tour-callout.spec.tsx` (4, new; no
Angular spec): hidden, follows `show$`, start tour, dismiss for the active user.
`vault-onboarding.spec.tsx` (27) ports `onboarding.component.spec.ts` (4 open states) and
`vault-onboarding.component.spec.ts`: extension URLs (all 6 browsers), show, initial save,
old account hides, nothing pending → no profile call/no listener, dismiss, HasBwInstalled saves +
hides when the rest is done, other messages ignored, ciphers sync, store page opens.
Dropped: "should create", and the spec that spied on `setInstallExtLink` being called (covered by the URL cases).

**Validation:**

| Check | Result |
| --- | --- |
| New specs | 63/63 (36 libs + 27 web) |
| libs/vault Jest (`src/react`) | 715 passed |
| apps/web Jest `individual-vault` | 309 passed |
| eslint `--max-warnings=0`, prettier | clean |
| tsc libs/vault `tsconfig.json` + `tsconfig.spec.json` | 0 / 0 |
| tsc web / bit-web / browser (build) / desktop | 0 / 0 / 0 / 0 |
| tsc web `tsconfig.spec.json`, new files | 0 |
| `nx build web -c commercial-dev` | green |
| u03 smoke, browser QA, parity reviewer | not run. Onboarding, empty state and callout are not routed until h/i |

## Package f — done (2026-11-18)

**Files (new, `libs/vault/src/react/`, exported from `@bitwarden/vault-react`):**

- `vault-nav-section-data.ts`: pure rules out of `VaultNavSectionComponent`. `vaultNavRoutes`
  (My vault / All items / org vault / Shared folders / My items commands), the current-page pick
  for `queryParamsHandling`, `vaultNavLayout` (personal only / Vaults section / ownership groups),
  `coachmarkVaultId` / `coachmarkTargets` / `coachmarkExpands`, and `pinnedFolderRoutes`.
- `vault-nav-section.tsx`: `VaultNavSection` (`vault-nav-section`) on React `NavSection` /
  `NavGroup` / `NavItem` (u10), plus `VaultPinnedNav` (`vault-pinned-nav` and
  `vault-pinned-nav-node`, recursive). `VaultNavService`, `PinnedSharedFoldersService`,
  `CollectionService`, `CoachmarkService` stay Angular (`useService`). Organization options are a
  `renderOrganizationOptions(orgId)` prop (the Angular injection token's client component).
  `resolvePinnedFolderNodes` is reused from the Angular folder, not copied.
- `vault-batch-bar-data.ts` + `vault-batch-bar.tsx`: `VaultBatchBar` (`bit-vault-batch-action`) on
  the React `BulkActionsBar` (u11), over the Angular `VaultBatchBarService` signals.
  `inLayoutFooter` renders through `LayoutFooterPortal` (the `LayoutFooterService` portal); off
  until the page sits in the React layout (u31).
- `vault-items-transfer-dialogs.tsx`: `TransferItemsDialog` and `LeaveConfirmationDialog` plus
  openers. `VaultItemsTransferService` (the flow) stays Angular.

**Parity notes:**

- Active state: exact match for All items, org vault and My items; subset match for the personal
  vault and Shared folders (`routerLinkActive` defaults). Shared folders stays unlit while a
  Pinned entry of the same org is the page in view (`folderInViewChange`), via an
  `onFolderInViewChange` callback.
- The entry for the page in view keeps the page's query params (`queryParamsHandling: "preserve"`);
  others drop them. A drill-in links up to Shared folders.
- Pinned empty-state dismissal state starts as "dismissed" until loaded (no flash), as in Angular.
- Suspended org icon is an `<i role="img" aria-label title>` instead of `bit-icon` with aria-label.
- Batch bar: a pending (`undefined`) `canRestore` / `canDelete` counts as not permitted.

**Deferred to h/i (with b/c's `filters` / `shareWithCollections` anchors):** the coachmark
popover anchors in the nav: Shared folders (`shareWithCollections` / `sharedFolders` steps) and the
Vaults wrapper (`vaultList` step). The group expansion for the tour (`coachmarkExpands`) is ported;
the popover + spotlight need the Angular coachmark hosted by the page, which h/i do.

**Specs:** `vault-nav-section.spec.tsx` (40) ports `vault-nav-section.component.spec.ts` (all but
the 4 popover-anchor cases above) and `vault-pinned-nav.component.spec.ts` (incl. folder-in-view
reporting). `vault-nav-section-data.spec.ts` (14) covers the rules. `vault-batch-bar.spec.tsx` (26)
ports `vault-batch-action.component.spec.ts`: primary/overflow split, icons + labels per action
(VFO1 + trash variants), Clear, each action → its `service.bulk*`. The 1,407-line
`vault-batch-bar.service.spec.ts` and `pinned-shared-folder-nodes.spec.ts` are unchanged (code stays
Angular). `vault-items-transfer-dialogs.spec.tsx` (9, new; no Angular spec). Dropped: "should
create" only.

**Validation:**

| Check | Result |
| --- | --- |
| New specs | 89/89 |
| libs/vault Jest (`src/react`) | 804 passed |
| eslint `--max-warnings=0`, prettier | clean |
| tsc libs/vault `tsconfig.json` + `tsconfig.spec.json` | 0 / 0 |
| tsc web / bit-web / browser (build) / desktop | 0 / 0 / 0 / 0 |
| `nx build web -c commercial-dev` | green |
| u03 smoke, browser QA, parity reviewer | not run. Nav and batch bar are not routed until h/i (nav goes in the side-nav slot at u31) |

## Package g — done (2026-11-18)

**Files (new, `libs/vault/src/react/`, exported from `@bitwarden/vault-react`):**

- `shared-folders-data.ts`: pure rules out of `SharedFoldersComponent`, `SharedFolderCardGridComponent`,
  `MyFoldersComponent` and `EmptyFoldersComponent`. Shared folders: `vaultOrganizationId`
  (`injectVaultOrganizationId`), URL value normalization, `matchesSharedFolderFilters` (search /
  any permission / pinned), `sharedFolderPermissionOptions`, `compareSharedFolderPermissions`,
  `hasActiveSharedFolderChips`, `sharedFoldersEmptyState`, `sharedFoldersBulkState`,
  `sharedFolderRowCommands`, `reconciledSelection` (the `reconcileSelection` rule, shared with
  my-folders). Card grid: `cardGridColumns`, `sharedFolderCardGrid`, `cardGridCountSegments`,
  `nestedSharedFolderLabel`. My folders: `emptyFoldersState` / `emptyFoldersProperties`,
  `matchesFolderSearch`. `sharedFolderRows` and the permission helpers are reused, not copied.
- `shared-folders.tsx`: `SharedFolders` (`vault-shared-folders`) on `TableV2` (virtual rows,
  `queryParam="sharedFolders"`), `SharedFoldersBreadcrumbs`, `SharedFolderCardGrid`, plus
  `useVaultOrganizationId` / `useVaultOrganization`. The three optional dialog tokens
  (`COLLECTION_DIALOG`, `BULK_DELETE_DIALOG`, `BULK_EDIT_COLLECTION_ACCESS_DIALOG`) become optional
  props with the same contracts; the header slot is a `header` prop.
- `my-folders.tsx`: `MyFolders` (`vault-my-folders`), `EmptyFolders` (`vault-empty-folders`),
  `VaultOrganizationUserNotifications` (`vault-organization-user-notifications`). Folder dialogs are
  the u29 g React ports (`openAddEditFolderDialog`, `openDeleteFolderDialog`).
- `use-route-href.ts`: the `useRouteHref` helper moved out of `vault-nav-section.tsx` (f) so g reuses
  it; it now also takes `"merge"`.

**Files (web, `apps/web/src/app/vault/individual-vault/react/`):**

- `collection-web-dialog-adapter.ts`: `createCollectionWebDialogAdapter` / `useCollectionWebDialog`,
  a port of `CollectionWebDialogAdapter` onto the u24 React `CollectionDialog`. Tab mapping,
  `limitNestedCollections: true`, Saved → no write-back, Deleted → `CollectionService.delete`.
- `shared-folders-page.tsx`: the real `SharedFoldersPage` (notifications banner + `SharedFolders`
  under `WebHeader` with the breadcrumbs). It wires the collection adapter, `useBulkDeleteDialog()`
  (u29 g) and `createBulkEditCollectionAccessAdapter` (u24). It replaces the a placeholder in
  `individual-vault-pages.tsx`.
- `my-folders-page.tsx`: the real `MyFoldersPage` (banner + `MyFolders` under `WebHeader`).

**Parity notes:**

- Chip values (Pinned, Permissions) are controlled by the page, the same way package b does it, so
  the empty state's Clear all and the Pinned guard (`disabled` while nothing is pinned, unless the
  toggle is on) can read them. URL-restored values are normalized (a scalar permission becomes an
  array, `"true"` becomes `true`, unknown permissions are dropped).
- Add and Clear all are left out rather than given `tw-hidden`. The Angular template kept them only
  because of a content-projection limit.
- Bulk bar: rendered in place by default. `inLayoutFooter` uses `LayoutFooterPortal` once the page
  sits in the React layout (u31), the same as the f batch bar. Left out entirely when no bulk
  action applies, as in Angular.
- `VaultOrganizationUserNotificationsService` is component-provided and uses `inject()` fields, so
  the port builds it with `runInInjectionContext(rootInjector, …)` (a `service` prop overrides it in
  tests).
- Card grid: the expand state resets when the set of children (or `initiallyExpanded`) changes
  (`linkedSignal`). Focus goes to the first revealed card only after the trigger is used. The width
  comes from a `ResizeObserver` on the list, primed with `clientWidth`. The accordion's `open` is
  its initial state (`defaultOpen`), user-controlled after that.
- The card grid has no React consumer yet: `VaultNextComponent` renders it, and package i wires it in.
- My folders search: Angular put `id` / `aria-label` on `bit-search`. React `Search` takes neither,
  so the id sits on a wrapper `div` and the placeholder gives the name.
- Name-cell tooltip: React `Tooltip` around `Link`.

**Specs:** `shared-folders-data.spec.ts` (28) covers the rules: filters, normalization, options and
order, chips, empty copy, bulk state, links, reconciliation, card-grid tree, columns, count, and
the my-folders empty state and search. `shared-folders.spec.tsx` (36) ports
`shared-folders.component.spec.ts` (load, nesting, loading, re-emit, links, permission labels,
empty states plus Clear all, Pinned toggle plus pin icon, permissions chip, row menu
order/gating/pin/unpin/toasts/edit/access/delete, Add gating, bulk selection/count/clear/actions/
re-point/disabled), `shared-folders-breadcrumbs.component.spec.ts`, and
`shared-folder-card-grid.component.spec.ts` (cards, links, nothing-to-show cases, overflow +
aria + focus, width-driven rows, initially expanded, count). `my-folders.spec.tsx` (12) ports
`my-folders.component.spec.ts` (add/edit, delete/cancel/error, bulk plural/single, selection
keep/drop, empty) and `vault-organization-user-notifications.component.spec.ts`.
Not ported 1:1: Angular-only cases (column declaration order via `defineTable`, change-detection
selection churn, `virtual scroll` paginator assertion, the toast-ordering timing cases, which are
covered by the awaited pin/unpin assertion). `BulkActionsBar` is stubbed in the specs, because the
lib's jest setup nulls `CSS.escape` (same as `vault-batch-bar.spec.tsx`).

**Validation:**

| Check | Result |
| --- | --- |
| New specs | 76/76 |
| libs/vault Jest (`src/react`) | 33 suites, 880 passed |
| apps/web Jest `individual-vault` (incl. `vault-routing.module.spec.ts`) | 13 suites, 309 passed |
| eslint `--max-warnings=0`, prettier | clean |
| tsc web / bit-web / browser (build) / desktop | 0 / 0 / 0 / 0 |
| tsc libs/vault `tsconfig.spec.json` | 0 |
| tsc libs/vault `tsconfig.json` | 0 in non-spec files; 21 errors in older spec files that g did not touch (cipher-form*, vault-item-dialog, use-vault-scope …) |
| `nx build web -c commercial-dev` | green (ids off; ids on needed `NODE_OPTIONS=--max-old-space-size=8192`, otherwise OOM) |
| u03 smoke logged-out u30 | 5/5 ids off; 5/5 with `shared-folders` + `my-folders` on (temporary `development.json` edit, reverted) |
| Browser QA (logged in, VFO1 on/off), parity reviewer | **not run**, so the `shared-folders` and `my-folders` ids stay **off** until done |

## Package h — done (2026-11-18)

**Files (new, web-only, `apps/web/src/app/vault/individual-vault/react/`, exported from its `index.ts`):**

- `vault-page-data.ts`: pure rules out of `VaultComponent`. `getCipherIdFromParams`,
  `vaultEmptyState` (the `emptyState$` + `showAddCipherBtn` rule), `canCreateCollections`,
  `filterOrganizationId`, `addCipherOrganizationId` / `canCreateCipherIn` (the `canCreateCipher`
  getter), `addCipherCollectionId` / `addCipherInitialValues`, `defaultCollectionOrganizationId` +
  `collectionEligibleOrganizations` (`addCollection`), `collectionNodesForFilter` /
  `searchCollections` (the `collections$` rule incl. the `SearchPipe` match) / `selectedCollectionFor`,
  `splitDeleteItems`, `assignOrganizationId` / `assignableCollections`, `needsReprompt`,
  `restoreToastKey` / `bulkRestoreToastKey`, `COPY_FIELDS`, `focusAfterNavFor`, `collectionAfterDelete`.
- `vault-page-store.ts`: `VaultPageStore`, framework-free (same pattern as the u24 `OrgVaultPageStore`).
  The `ngOnInit` streams: ciphers (partials, restricted types, failed-to-decrypt on top, search,
  `createFilterFunction`), collections, selected collection, one `viewModel$` set per emission as the
  Angular fields were, `refreshing$`. `connect()` runs first setup (`fullSync(false)` + the
  `?action=clone|view|edit` deep link), the query-param deep link (unknown cipher,
  `showFailedToDecrypt`, view default), the one-time decryption-failure dialog, the single-org
  inactive-subscription dialog, the `syncCompleted` broadcast, debounced search into the URL,
  `conditionallyPromptUser`, batch bar `completed$` + `setConfig`; teardown unsubscribes the
  broadcaster and calls `clearOrganizationFilter()`.
- `vault-page-actions.ts`: `VaultPageActions`, every item/collection/folder action on the u29 React
  dialogs with the Angular checks, payloads, toasts and navigation: `onEvent` dispatch, item dialog
  (`openVaultItemDialog`, add/edit/view/clone, reprompt, unknown cipher, open-dialog tracking),
  add-item dialog, attachments (premium / org storage gates), favorite, copy (reprompt for protected
  fields, TOTP, events), archive/unarchive (single + bulk), restore (single + bulk), delete
  (single + bulk dialog, permissions), assign collections (list views → full views), add/edit folder,
  add/edit/delete collection (VFO1 shared-folder dialog, navigate to parent), premium link.
- `vault-page.tsx`: `VaultPage`. Notifications banner, `VaultBanners` (d), `VaultHeader` (d),
  `VaultOnboarding` (e), `VaultFilter` (c), trash and subscription-ended callouts, the u29 j
  `VaultItems` on the batch bar's selection, spinner, empty state (`StatusLockup`), React
  `VaultBatchBar` (f). Replaces the a placeholder in `individual-vault-pages.tsx`.

**Route:** `vault-routing.module.ts` exports `vaultReactProviders` (the component's 8 providers:
routed filter + bridge, `DefaultCipherFormConfigService`, `WebVaultPromptService`, items transfer,
`VaultBatchBarService`, and the Angular `ASSIGN_COLLECTIONS_DIALOG` / `BULK_DELETE_DIALOG` adapters
the still-Angular batch bar service injects). The legacy `""` route passes them as
`reactComponentProviders`. The `vault` id stays **off**.

**Bulk-delete web adapter:** nothing new. The page opens the u29 g React `openBulkDeleteDialog`
directly (as `VaultComponent.bulkDelete` does). The batch bar's bulk delete goes through
`VaultBatchBarService` → `BULK_DELETE_DIALOG`, which keeps the Angular `BulkDeleteDialogWebAdapter`
until the service moves (the React DialogService is not in Angular DI).

**Parity notes:**

- First setup awaits the deep-linked dialog before the list subscribes, as in Angular: with
  `?action=view&itemId=…` on load, the list loads after the dialog closes.
- On a query-param change, `action=clone` opens edit (not clone), as Angular does; only the
  first-setup path clones.
- Empty state: Angular leaves `showAddCipherBtn` unchanged on the search branch (stateful side
  effect). React derives it the same way as the non-search branch. Intentional.
- `showBulkAddToCollections` is not a React `VaultItems` prop (u29 j always offers it). No change.
- Focus after closing a dialog: `focusAfterNav: "#cipher-btn-<id>"` through React navigation
  (`state.focusAfterNav` in Angular).
- `VAULT_RENDERED_MARK`: marked in an effect after the first view model renders (Angular
  `afterNextRender`).
- Broadcaster id is `VaultPage` (only one of the two pages is ever mounted).
- Coachmark anchors (`filters`, `shareWithCollections`, nav) deferred from b/c/f: the legacy page
  renders none of them (they are VFO1 tour steps), so they move to i.
- `applyOrganizationFilter` has no caller in the template or outside; not ported (c's
  `onSectionsReady` remains available).

**Specs:** `vault-page-data.spec.ts` (29), `vault-page-store.spec.ts` (17), `vault-page-actions.spec.ts`
(37), `vault-routing.module.spec.ts` +1 (providers bound). They cover the whole
`vault.component.spec.ts`: view/edit/clone from the action param on init and on change, from the
`editCipher` / `clone` events, password reprompt prompt and reset params, view from local state
(`originalCipher`), the 4 `addCollection` default-org cases, the 3 `addCipher` cases (enabled,
individual, suspended). Plus the rest of the component: unknown cipher, open-dialog skip,
`showFailedToDecrypt`, decryption-failure dialog once, inactive-subscription single org, sync and
batch refresh, batch config, search debounce + filtering, delete/permanent/declined/permissions,
bulk delete (trash → permanent), restore + bulk, archive (+ error) / bulk unarchive, copy
(username, TOTP event, reprompt failure, empty), attachments (premium, org storage, refresh),
favorite, premium link. Dropped: "creates".
Not added: an RTL render spec for `VaultPage` itself (layout only; the logic is in the store and
actions). Cover it in browser QA.

**Validation:**

| Check | Result |
| --- | --- |
| New specs | 84/84 |
| apps/web Jest `individual-vault` | 16 suites, 393 passed |
| eslint `--max-warnings=0`, prettier | clean |
| tsc web / bit-web / browser (build) / desktop | 0 / 0 / 0 / 0 |
| tsc web `tsconfig.spec.json`, new files | 0 (older Angular spec errors in `vault-filter.component.spec.ts`, `bulk-delete-dialog.component.ts` unchanged) |
| `nx build web -c commercial-dev` (`NODE_OPTIONS=--max-old-space-size=8192`, `--skip-nx-cache`) | green |
| u03 smoke logged-out u30 | 5/5 ids off; 5/5 with `vault` on (temporary `development.json` edit, reverted) |
| Browser QA (logged in, VFO1 off), parity reviewer | **not run**, so the `vault` id stays **off** |

## Package i — done (2026-11-18)

**Files (new, `libs/vault/src/react/`, exported from `@bitwarden/vault-react`):**

- `vault-breadcrumbs-data.ts` + `vault-breadcrumbs.tsx`: `VaultBreadcrumbs` (`vault-breadcrumbs`).
  `vaultBreadcrumbs(scope, nav, collections, t)` holds the rules: org root crumb (nav label + `navIconTile`),
  then Shared folders → ancestors → the folder in view (`queryParamsHandling: "preserve"`). Collections
  are narrowed to the scope's org before the tree is built.
- `vault-coachmark.tsx`: `VaultCoachmark` (`vault-coachmark`, the popover content of a tour step) and
  `useCoachmarkAnchor(stepId)`, which returns `PopoverAnchor` props (also the `NewCipherMenuCoachmark`
  shape). `CoachmarkService` and the tour definitions stay Angular.

**Files (web, `apps/web/src/app/vault/individual-vault/react/`):**

- `vault-next-page-data.ts`: pure rules out of `VaultNextComponent`'s `computed`s. Scoped
  org/collection ids (the sentinel is not a guid), `defaultCollectionIdFor`, `showScopeBreadcrumbs`,
  `showItemCreationFor`, `canCreateCollectionsFor`, `activeCiphersOf` / `scopedCiphersOf`
  (failed first) / `scopedCollectionsOf` / `scopedOrganizationsOf`, `myVaultItemCountOf`,
  `emptyVaultFacts`, `vaultNextBatchConfig`, `selectionScopeKey`, `deepLinkKey`, `addItemDialogData`,
  `addCollectionOrganizationId`.
- `vault-next-page-store.ts`: `VaultNextPageStore`, framework-free (u24/h pattern). Streams: all ciphers
  (null skipped, restricted dropped), failed ciphers, folders (pseudo-folder dropped), collections,
  member orgs, data-ownership policy, subscription-ended (`take(1)`). `connect()` handles the prompt
  (`ngOnInit`), the once-per-visit decryption-failure dialog narrowed to the scope, batch bar `setConfig`,
  clearing the selection on a scope change (by type + org), and the deep-link dispatch (waits for
  decryption and a closed dialog, dispatches each `cipherId:action` once, a failed item → failure dialog).
- `vault-next-page-actions.ts`: `VaultNextPageActions` covers add cipher (scope prefilled), the
  add-item picker (empty vs toolbar options), add folder, add collection (scoped org if eligible, else the
  first by name; the scoped folder is the parent; a Save is upserted), and import (`ImportUpgrade` →
  `/tools/import`, else `ImportDialogComponent.open` with the scope).
- `vault-next-page.tsx`: `VaultNextPage`. Notifications, `VaultBanners`, `WebHeader` with breadcrumbs
  or the scope icon tile, the subscription-ended callout (Archive only), `VaultOnboarding` (active
  items), `SharedFolderCardGrid` (g), `VaultItemsTable` (b) keyed by `filterScopeKey` (the
  `*vaultRemountOn`), `EmptyVault` (e) through `renderEmpty`, the Import button with the `importData`
  coachmark, `NewCipherMenu` (toolbar + empty slot), `VaultBatchBar` (f). It replaces the
  placeholder; `hosted-page.tsx` had no callers left, so it was removed.

**Route:** `vault-routing.module.ts` exports `vaultNextReactProviders` (the component's 7 providers:
`DefaultCipherFormConfigService`, `WebVaultItemActionsService`, `WebVaultPromptService`, items
transfer, `VaultBatchBarService`, and the Angular `ASSIGN_COLLECTIONS_DIALOG` / `BULK_DELETE_DIALOG`
adapters). Every `vault-next` route passes them as `reactComponentProviders`. The `vault-next` id
stays **off**.

**Parity notes:**

- Row actions, item view/edit/clone/assign and deep-linked opens stay in the Angular
  `WebVaultItemActionsService` (`useService`), as the plan's "vault services stay Angular" rule says.
  `itemDialogOpen` is read with `useSignalValue`.
- Import opens through `ImportDialogComponent.open`, which already picks the React dialog when the
  `import` id is on.
- Coachmark: only the `importData` anchor is in this template, and it is now wired (React popover +
  spotlight, no backdrop close). The anchors deferred from b/c/f (`filters` chip,
  `shareWithCollections`, nav `vaultList` / `sharedFolders`) are not rendered by `VaultNextComponent`.
  They belong to the table and the side nav and can now use `useCoachmarkAnchor`. The nav anchors
  land with the side-nav slot (u31). The table `filters` anchor is still open (see below).
- The deep-link effect listens to `failedCiphers` too (Angular reads it `untracked`). The once-per-key
  guard keeps the dispatches the same.
- Batch config `hasCiphers` comes from the store's streams (failed + all, in scope), not from the
  rendered rows. Same value.
- The subscription-ended callout links with `href="#/settings/subscription/premium"` (routerLink).

**Open:** the table's `filters` coachmark step (b) needs an anchor prop on `VaultItemsTable`'s
toolbar. Not added here, because `VaultNextComponent` doesn't bind it either: Angular's table renders
its own `vault-coachmark` internally. Add it when the tour is QA'd.

**Specs:** `vault-next-page-data.spec.ts` (29), `vault-next-page-store.spec.ts` (23),
`vault-next-page-actions.spec.ts` (14), `vault-breadcrumbs-data.spec.ts` (5), `vault-coachmark.spec.tsx`
(4), `vault-routing.module.spec.ts` +1 (providers on all 4 vault-next routes). Together they cover
`vault-next.component.spec.ts`: onboarding prompt, ciphers (loading, null skip, restricted, trash/
archive), decryption failures (all 9 cases), every scope (All items, My vault, Trash, Archive, org,
My items, shared folder: rows, collections/orgs, search scope, item creation, breadcrumbs vs tile),
subscription callout rule, `defaultCollectionId`, folder filtering, `canCreateCollections` (8),
toolbar/picker (empty vs toolbar, folder, collection, prefill, sentinel), `addCollection` (5), bulk
actions (config, trash, active folder, sentinel, clear on rescope / not on first / not on re-emit),
`openImport` (4), deep links (wait, each action, failure, once, dialog open, second link). Plus
`vault-breadcrumbs.component.spec.ts` (4 + 1) and `coachmark.component.spec.ts` (next/done + back
and learn more).
Not ported 1:1: TestBed-only checks (title strings via `vaultScopeTitle`, already covered by its
own spec; `VaultRemountOnDirective`, replaced by the React `key`; quick-copy mapping, covered by b's
`useCopyPresentation`). No RTL render spec for `VaultNextPage` itself (layout only), same as h.
Cover it in browser QA.

**Validation:**

| Check | Result |
| --- | --- |
| New specs | 76/76 |
| libs/vault Jest (`src/react`) | 35 suites, 889 passed |
| apps/web Jest `individual-vault` | 19 suites, 460 passed |
| eslint `--max-warnings=0`, prettier | clean |
| tsc web / bit-web / browser (build) / desktop | 0 / 0 / 0 / 0 |
| tsc libs/vault `tsconfig.json` (new files) + `tsconfig.spec.json`; web `tsconfig.spec.json` (new files) | 0 / 0 / 0 |
| `nx build web -c commercial-dev` (`NODE_OPTIONS=--max-old-space-size=8192`, `--skip-nx-cache`) | green (ids off, and with `vault-next` on) |
| u03 smoke logged-out u30 | 5/5 ids off; 5/5 with `vault-next` on (temporary `development.json` edit, reverted) |
| Browser QA (logged in, VFO1 on), parity reviewer | **not run**, so the `vault-next` id stays **off** |


## Browser QA — logged in (2026-11-19)

Harness: `.debug/u30-qa` (`build.sh`, `scripts/servers.sh`, `scripts/qa.mjs <react|angular> <off|on>`, `scripts/cmp.py`).
Two Vaultwarden 1.37.4 servers from the u29 seed snapshot: React build (u30 ids on) on 18455, Angular baseline (ids off) on 18456,
same steps on both, results diffed. Output in `out/vfo1-{off,on}-{react,angular}.json`, screenshots in `shots/`.

**Bug found and fixed:** the welcome dialog ("You're in! Welcome to Bitwarden") stacked on the React pages. `promptUser()` ran
inside `store.connect()`, which re-runs with the page's `useEffect`, so every re-run opened another dialog and Skip closed only one.
Angular prompts once in `ngOnInit`. `VaultPageStore` and `VaultNextPageStore` now prompt once per store instance
(`prompted` flag); specs added for reconnects (store specs 41/41, eslint + prettier clean). React bundle rebuilt and re-QA'd.

**VFO1 off (`vault` id, legacy page):** all steps match Angular — welcome dialog, toolbar, Add menu, search, each type /
Favorites / No folder / Trash / org filter, back/forward, item view→edit→cancel, deep link, row menu, bulk bar (Clear,
Add to folder, Assign to collections, ⋮ Archive/Delete), bulk move (with reprompt), bulk delete (`PUT /api/ciphers/delete`
identical), folder add (`POST /api/folders` identical), logged-out deep link.

**VFO1 on (`vault-next`, `my-folders`, scope routes):** all steps match Angular — every Type option, Favorites, Vault (QA
Org / My vault), My folders (No folder), Shared folders, combined filters, back/forward, item dialog, row menu, My folders page
+ add + open, `#/vault/:org`, `/my-items` and bad-org redirects (both to `#/vault`, "All items").

**Differences (recorded, not fixed in u30):**
- Shared React `TableToolbar` (u11): with several filters active the React chip row collapses behind a filter button with a count
  badge and dismissible value chips; Angular keeps the full chip row ("Vault 2", "Shared folders 1", Clear all, "0 items") at the
  same 1400px width. React chip labels list values ("Vault: My vault, QA Org"), so they overflow sooner. Same filtering and rows.
- Shared React `TableV2` (u11) URL sync: neither build applies a URL changed while the page is mounted (both read once), but React
  writes its state back over the URL (`#/vault?vault.favorites=true` → `…vault.type=3&vault.favorites=true`) where Angular
  leaves the typed URL. Also query-param order differs (`vault.sort`/`direction` first in React).
- Chip popovers: Angular renders `role=dialog` with plain buttons; React uses `menuitemradio` / `treeitem`.
- Multi-select clear button (u07): accessible name "Clear all" in React vs "×" in Angular (Angular puts the text in `title`).
- The checklist row count / rendered row count differ by virtual-scroll buffer (14 vs 16 rows before scroll); filtered sets match.
- Angular's "Get started" checklist open state is timing-dependent (`ngAfterContentInit`); React opens it at 2/3 like Angular's
  usual path.

**Not covered yet (gaps):** VFO1-off restore-from-trash and folder rename/delete; VFO1-on bulk select/move/delete/restore and the
shared-folders scope link (checkbox and link locators fail identically on both builds, so these are untested, not passed);
coachmark tour ("Start tour" path) and the deferred `filters` anchor; package b's "URL wins over `initialFilterValues`" check is
answered above (URL is read once on mount in both). Check these by hand before turning the ids on.

| Check | Result |
|---|---|
| Browser QA VFO1 off, React vs Angular | match on all scripted steps after the fix; 2 steps unscripted (above) |
| Browser QA VFO1 on, React vs Angular | match on all scripted steps; bulk + shared-folder link unscripted |
| Parity reviewer | **not run** |
| ids | still **off** |

## Closing pass (2026-11-19)

**Parity review** (`angular-parity-reviewer`, two passes: page templates, then libs internals).

Fixed:
- **addItem coachmark missing** (high). Angular's `<vault-new-cipher-menu>` turns on the `addItem` tour step by default.
  The React toolbar menu (VFO1) and the legacy header menu passed no `coachmark`, so the step had no popover or spotlight.
  Both now pass `useCoachmarkAnchor("addItem")`. The empty-state menu still passes none, matching Angular's `[coachmarkEnabled]="false"`.
- **Update loop found while wiring that** (`NewCipherMenu`). `PopoverAnchor` wrapped `MenuTrigger`, whose `ref` is an imperative
  handle that `useImperativeHandle` recreates on every render. The anchor's `setState` re-rendered forever ("Maximum update depth
  exceeded", blank vault page in the QA build). The popover now anchors to the `<button>` inside `TooltipButton`, the same element
  as Angular's `[bitPopoverAnchorFor]`. Spec added: renders with a fresh coachmark object each render, popover shown only when the
  step is open, and the menu still opens (open/closed).
- Legacy filter search: `id="search"` on the `bit-search` host (Angular has it). My folders search: `id="my-folders_input_search"`
  and `aria-label={t("search")}` on the host, not on a wrapper div. To support this, `Search` (react-components) gained optional
  `id` and `aria-label` props, rendered on `<bit-search>`.

Recorded, not fixed (low):
- Empty-state context: `organizationName`, `hasMultipleVaults` and `sharedFolderName` aren't carried in `VaultItemsTableEmptyContext`.
  `VaultNextPage`'s `renderEmpty` gets them from `emptyVaultFacts`. Re-check if another host uses the table.
- Premium-gated menu item: no `stopPropagation` (the result is the same; the row doesn't handle the click).
- Legacy filter Add link uses `href="#"` + `navigate()`, so middle-click opens "#".
- Legacy filter spinner hides one render before "All items" is selected.
- `OrganizationOptions` legacy detection uses `organization !== undefined` (never shows).
- My folders bulk bar renders as a sibling of `TableV2`, not projected into it.
- Card grid `open` is `defaultOpen` (no host toggles it).
- Nav group stays open while `activeStep !== null`, not `isRunning()`. These differ between tour steps. The nav anchors are deferred to u31.
- Batch bar portals to the layout footer only with `inLayoutFooter`. **u31 must turn it on.**
- Restart-premium link is `href` instead of `routerLink`; `data-testid` on the legacy empty state; `tw-shrink-0` on the shared-folders banner.

**Browser QA gaps closed** (`scripts/gaps.mjs`, React vs Angular on fresh seed servers, `out/gaps-{off,on}-*.json`):

| Step | VFO1 off | VFO1 on |
|---|---|---|
| Bulk select → bar text and actions | match | match |
| Bulk move (`PUT /api/ciphers/move`) | match | match |
| Bulk delete → trash (`PUT /api/ciphers/delete`) | match | match |
| Restore from trash | match (bulk, `PUT /api/ciphers/restore`) | match (row menu, `PUT /api/ciphers/:id/restore`; VFO1 trash rows have no checkboxes in either build) |
| Folder add / rename / delete (`POST`, `PUT`, `DELETE /api/folders`) | match | n/a (`#/folders` covered earlier) |
| Shared folder drill-in (card → `#/vault/:org/shared-folders/:id`, crumbs "QA Org / Shared folders / Finance") | n/a | match |
| Page errors | none | none |

Still unchecked in a browser: the coachmark tour. The seed account has no way to start it ("Get started" only toggles the checklist).
The `addItem` and `importData` anchors are covered by unit specs only. The table `filters` anchor remains open, as noted in package i.

**Validation:** apps/web Jest `individual-vault` 19 suites / 461; libs/vault Jest `src/react` 35 / 891; react-components `search` 29;
eslint `--max-warnings=0` + prettier clean on changed files; tsc web / bit-web / libs/vault / react-components 0 errors.

**Ids on.** `vault`, `vault-next`, `shared-folders` and `my-folders` were added to `apps/web/config/development.json` `reactRoutes`.
Rollback: remove an id and that route group falls back to its untouched Angular component.

| Check | Result |
|---|---|
| u03 smoke logged-out u30, Angular baseline (ids off) | 5/5 |
| u03 smoke logged-out u30, React (all 4 ids on; QA `build:bit:dev` bundle served as `SMOKE_BUILD`) | 5/5 |
| `nx build web -c commercial-dev` | **failed in this session** with webpack `ChunkRenderError: Invalid value used as weak map key` / "conflicting asset info for sourceFilename" (270+ errors, every chunk). `npm run build:bit:dev` with the same code and ids builds clean, so this looks like a build-environment problem (cache or nx/webpack state), not a code problem. **Re-run on a clean checkout/CI before merging.** |

Status: **done** (2026-11-19). Manual follow-ups carried to u31: run the coachmark tour (`addItem`, `importData`, table `filters`, nav anchors) by hand,
and turn on `inLayoutFooter` for the batch bar.
