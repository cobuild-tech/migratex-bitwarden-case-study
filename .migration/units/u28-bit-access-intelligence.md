# u28-bit-access-intelligence

Status: **done (2026-11-15)**. Packages a–i complete; automated validation and logged-in browser QA (React vs Angular, v1 and v2, Vaultwarden + access-intelligence stub) pass. Depends on u25-bit-leaves (done).

## Scope

One route, `#/organizations/:organizationId/access-intelligence` (plus the `risk-insights` → `""`
redirect), defined in
`bitwarden_license/bit-web/src/app/dirt/access-intelligence/access-intelligence-routing.module.ts`.

| Path                   | Component                                                              | Guards / data                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `""` (v1)              | `RiskInsightsComponent` + `v1Providers`                                | `organizationPermissionsGuard(canAccessAccessIntelligence)`, `titleId: "accessIntelligence"`                      |
| `""` (v2)              | `AccessIntelligencePageComponent` + `v2Providers`                      | same; chosen by `componentRouteSwap` on `FeatureFlag.AccessIntelligenceNewArchitecture`                           |
| `risk-insights`        | redirect → `""`                                                        | backwards compatibility — keep                                                                                    |

Both v1 and v2 trees are live behind the flag, so both are ported.

**Out of scope:** `bit-common/src/dirt/access-intelligence/**` and `bit-common/.../reports/risk-insights/**`
(plain TS services/models — reused unchanged via `useService`).

## Inventory (ts / html lines, under `bit-web/src/app/dirt/access-intelligence/`)

| Piece                                                                                  | Lines         | Spec | Notes                                                              |
| -------------------------------------------------------------------------------------- | ------------- | ---- | ------------------------------------------------------------------ |
| v1 shell `risk-insights`                                                               | 541 / 138     | —    | Tabs, report generation, drawer, dev menu                          |
| v1 activity (all-activity, activity-card, password-change-metric, period-selector)     | 515 / 288     | 1    | Metric cards                                                       |
| trend-widget + shared `LineChartComponent` / `ChartExportService`                      | 373 / 54      | 1    | **chart.js** — only chart in the unit                              |
| v1 new-applications dialog (+ review / assign-tasks views)                             | 491 / 267     | —    | Multi-step dialog, creates security tasks                          |
| v1 all-applications / applications / critical-applications                             | 780 / 340     | 1    | Tables, mark critical, search                                      |
| shared (app-table-row-scrollable{,-m11}, drawer dialog, page/report-loading, dev-menu) | 529 / 541     | 3    | Virtual-scroll tables, drawer                                      |
| onboarding (coachmark, welcome dialog, post-import modal, services)                    | 220 / 190     | 4    | Coachmark positioning                                              |
| empty-state-card                                                                       | 28 / 114      | —    |                                                                    |
| v2 page shell `access-intelligence-page`                                               | 576 / 136     | 1    | Tabs, drawer state, report persistence                             |
| v2 activity-tab, password-change-metric-v2, new-applications-dialog-v2 (+ review view) | 835 / 399     | 4    |                                                                    |
| v2 applications / all-applications / critical-applications tabs                        | 834 / 352     | 2    |                                                                    |
| v2 shared drawer-v2, applications-table-v2                                             | 189 / 374     | 2    |                                                                    |
| services (risk-over-time, security-tasks, v2 access-security-tasks)                    | —             | 3    | Plain TS — keep as injectables                                     |

~32 components, ~3,200 template lines, 21 spec files.

### Shared outside this unit — must not break

- Route-scoped `v1Providers` / `v2Providers`: React must resolve these from the **route injector**,
  not root. Confirm `ReactRouteHost` passes the child injector to `ServiceLocator`.
- `bit-web/src/app/dirt/shared/line-chart` + `chart-export.service` may be used by other reports —
  add a React wrapper, don't move the Angular one.
- `AdminTaskService` / `DefaultAdminTaskService` (vault) — use as-is.
- `componentRouteSwap` (libs/angular) — keep; React route wraps each branch.

### Approach

- `reactRoute(...)` twice inside `componentRouteSwap` (v1 id `access-intelligence-v1`, v2 id
  `access-intelligence-v2`), each with its own rollback flag; providers stay on the Angular route.
- `*.react.tsx` next to originals (u22 convention). Tables → u11 (+ `@tanstack/react-virtual` for
  the scrollable rows); dialogs/drawers → u09; tabs → existing React tab-group.
- Charts: thin `LineChart.react.tsx` over chart.js (already a dependency), same config builder.
- No crypto changes: report encryption/persistence services are called exactly as Angular does;
  key-management review at the end (as in u23/u25).

## Packages (leaves first) — to-do list

- [x] **a. Plumbing (S).** Route-injector check in `ReactRouteHost`; `reactRoute` per branch of
      the flag swap; rollback ids; keep `risk-insights` redirect.

  Done 2026-11-15:
  - Injector check: `ReactRouteHostComponent` builds its `AngularInjectorLocator` from its own node
    injector, whose parent is the route's environment injector, so `v1Providers`/`v2Providers`
    resolve through `useService`. Neither Angular page declares component `providers`, so no
    `reactComponentProviders` are needed.
  - `access-intelligence-routing.module.ts`: `componentRouteSwap` replaced by two `reactRoute(...)`
    calls in the same order (v2 first with `canMatch: [canMatch$]`, then v1). Guard, `titleId`
    and per-branch providers unchanged; `routes` exported for the spec.
  - Rollback ids `access-intelligence-v1` / `-v2`, exported as constants. **Not** added to
    `development.json` yet — the pages are empty placeholders (`risk-insights.react.tsx`,
    `v2/access-intelligence-page/access-intelligence-page.react.tsx`). Add each id when h / i land.
  - New `access-intelligence-routing.module.spec.ts` (4 tests): order, `canMatch`, guard/title/
    providers on both branches, redirect, each id flips only its own branch.
  - Validation: access-intelligence Jest 22 suites / 386 tests pass; bit-web `tsc` (app + spec)
    no errors in these files; ESLint and Prettier clean.

- [x] **b. Shared leaves (S).** empty-state-card, page-loading, report-loading, period-selector,
      activity-card. Port period-selector spec.

  Done 2026-11-15:
  - `empty-state-card.react.tsx` (`EmptyStateCard`), `shared/page-loading.react.tsx`
    (`PageLoading`), `shared/report-loading.react.tsx` (`ReportLoading`, exports the same
    `ProgressStepConfig`), `activity/period-selector/period-selector.react.tsx` (`PeriodSelector`,
    `onSelectedPeriodChange`), `activity/activity-card.react.tsx` (`ActivityCard`,
    `onButtonClick` / `onActionClick`). Markup and `tw-` classes copied from the templates.
  - Host tags (`<dirt-*>`, `<empty-state-card>`) are not rendered: no CSS selects on them. The
    activity-card host classes sit on its outer `div`.
  - Specs (19 tests): period-selector port (default, 5 ordered options, `aria-current`, select +
    emit, label update), activity-card, empty-state-card, report-loading steps, page-loading.
    Role queries use the `getComputedStyle` shim from `secret-delete.react.spec.tsx`.
  - Validation: access-intelligence Jest 26 suites / 405 tests pass; bit-web `tsc` (app + spec)
    no errors in these files; ESLint and Prettier clean.
  - Quirks: page-loading's 300 ms `:leave` fade-out isn't ported (React unmounts at once) —
    check in browser QA whether the v1/v2 shells need it. Empty-state-card's missing-title warning
    now fires outside production builds, not via Angular `isDevMode()`.

- [x] **c. Chart (M).** `LineChart.react.tsx` + chart export; trend-widget React; port
      trend-widget spec. Check theme colours in light/dark.

  Done 2026-11-15:
  - `dirt/shared/line-chart-options.ts` (new, framework-free): Chart.js registration, `LineData`,
    `ChartConfig`, `buildLineChartOptions`, `mapLinesToDatasets` — moved verbatim from
    `line-chart.component.ts`, which now imports and re-exports them (its private `buildOptions`
    delegates, so the existing afterBuildTicks spec is unchanged).
  - `dirt/shared/line-chart.react.tsx` (`LineChart`): creates the chart once on mount, swaps
    options / datasets + `update()` on prop change, destroys on unmount; `ref` handle exposes
    `chart()` for PNG export. `ChartExportService` (providedIn root, plain TS) is reused via
    `useService` — no React copy.
  - `trend-widget/trend-widget.config.ts` (new, framework-free): `TrendWidgetViewType`,
    `TrendWidgetData`, label keys per view, file name, `trendChartConfiguration` (period windows +
    adaptive All-time bounds) — moved from the Angular component, which delegates and re-exports.
  - `trend-widget/trend-widget.react.tsx` (`TrendWidget`): view toggle, `PeriodSelector`, PNG/CSV
    menu, loading / error states, dark-mode series colours from `ThemeStateService` +
    `SYSTEM_THEME_OBSERVABLE` (same pattern as u25 integrations). Props `onViewChanged` /
    `onTimespanChanged`.
  - Specs: `line-chart.react.spec.tsx` (4), `trend-widget.config.spec.ts` (9, the Angular
    configuration cases ported), `trend-widget.react.spec.tsx` (8: series, loading, error, view
    switch, period emit, CSV content/name, PNG labels, error toast). Angular specs unchanged and
    passing.
  - Validation: `src/app/dirt` Jest 42 suites / 559 tests pass; bit-web `tsc` (app + spec) no
    errors in these files; ESLint and Prettier clean.
  - Browser QA still open: chart render, legend/ticks, light/dark colours, PNG export output.

- [x] **d. Onboarding (S).** Coachmark, new-admin-welcome dialog, post-import modal; port 4 specs.

  Done 2026-11-15:
  - `libs/vault/src/react/carousel.tsx` (`VaultCarousel`, exported from `@bitwarden/vault-react`):
    port of `<vault-carousel>` + slide/button/content. Slides passed as `slides` data, the
    `[carouselActions]` slot as `actions`, `#carousel.nextSlide()/prevSlide()` via `ref` handle.
    Roving tabindex, FocusKeyManager keys (wrap, Home/End, LTR, ignores modified keys, moves focus
    only), min-height measured a frame after mount then one slide per frame. Angular carousel
    untouched.
  - `onboarding/use-signal.react.ts` (`useSignalValue`): reads an Angular signal in React via
    `toObservable` + the route injector (`useService(Injector)`).
  - `onboarding/access-intelligence-coachmark.react.tsx` (`AccessIntelligenceCoachmark`): the
    popover element; callers wrap the anchor in `PopoverAnchor` (Angular `[bitPopoverAnchorFor]`).
    Uses the route-scoped `AccessIntelligenceCoachmarkService` unchanged.
  - `onboarding/new-admin-welcome-dialog.react.tsx` (`NewAdminWelcomeDialog`,
    `showNewAdminWelcomeDialog`) and `onboarding/post-import-modal-dialog.react.tsx`
    (`PostImportModalDialog`, `showPostImportModalDialog`): `showDialog` statics become functions
    taking the React `DialogService`, `OnboardingService`, `LogService`; same 600px /
    `disableClose`; navigation via `useNavigate`.
  - CL: `PopoverFooter` takes an optional `className` (host classes, as Angular templates set).
  - Specs: carousel (6), coachmark (5, real service in TestBed), welcome dialog (7), post-import
    (6); shared `onboarding/dialog-test-utils.react.tsx`. Service specs (coachmark service,
    onboarding service) stay as-is — services unchanged. Angular component specs retained.
  - Parity review (angular-parity-reviewer): 2 medium (modifier keys, measurement timing) and
    footer-host low fixed; no high findings.
  - Validation: `src/app/dirt` Jest 45 suites / 577 tests pass (one earlier run had a transient
    suite failure that didn't reproduce); vault carousel 6 pass; bit-web / vault /
    react-components `tsc` (spec) no errors in these files; ESLint and Prettier clean.
  - Quirks kept: post-import "already acknowledged" log says "Welcome dialog"; carousel keyboard
    position not synced on click; `TOTAL_SLIDES = 4` hardcoded.
  - Browser QA open: carousel min-height (no button jump across slides, cold image cache),
    coachmark footer alignment and anchor position. Not wired into a page yet (h / i).
- [x] **e. Shared tables + drawers (M).** app-table-row-scrollable (+ m11), applications-table-v2,
      risk-insights drawer dialog, access-intelligence-drawer-v2; port 3 specs.

  Done 2026-11-15:
  - `shared/app-table-cells.react.tsx`: `ClickableCell` (role=button td, click/Enter/Space, optional
    `bitcell`), `openRowClass`, `stopProp` (`appStopProp`), `useDefaultSort` (Angular
    `bitSortable default` activates on init; React `SortableHeader` only on click).
  - `shared/app-table-row-scrollable.react.tsx` (`AppTableRowScrollable`, v1, callback props as
    Angular), `shared/app-table-row-scrollable-m11.react.tsx` (`AppTableRowScrollableM11`,
    `allAppsSelected`; outputs → `onCheckboxChange` / `onSelectAllChange`),
    `v2/shared/applications-table-v2/applications-table-v2.react.tsx` (`ApplicationsTableV2`;
    `showAppAtRiskMembers` output → `onShowAppAtRiskMembers`). All `VirtualTable scrollLayout`,
    rowSize 53, take the **React** `TableDataSource` (parents in f / i create it). Sort headers keep
    `tabindex=0` + `bitcell`; default sort `atRiskPasswordCount desc` on mount.
  - `shared/risk-insights-drawer-dialog.react.tsx` (`RiskInsightsDrawerDialog`) and
    `v2/shared/access-intelligence-drawer-v2/access-intelligence-drawer-v2.react.tsx`
    (`AccessIntelligenceDrawerV2`): read `useDialogData`, opened by parents via
    `DialogService.openDrawer`. Same CSV guards/headers/file names/log messages; v2 Org + Critical
    templates were identical, rendered by one function each.
  - Specs: tables (6 + v2 13 incl. default sort), v1 drawer (7), v2 drawer (7). Angular specs kept.
  - Parity review: 1 high (default sort not applied) and 2 low (sort `th` tabindex / `bitcell`)
    fixed; drawers at parity.
  - Validation: `src/app/dirt` Jest 49 suites / 608 tests pass; bit-web `tsc` (spec) no errors in
    access-intelligence; ESLint and Prettier clean.
  - Divergences recorded: v2 select-all recomputes on filter change (Angular `computed` misses
    non-signal `filteredData` — stale until `selectedUrls` changes); m11 with unset
    `selectedUrls` renders unchecked instead of throwing.
  - Quirks kept: name cell has no `bitCell`; trailing space in name aria-label when not critical;
    `aria-label="select"` on first td; Space not prevented; m11 throws if `showAppAtRiskMembers`
    unset.
  - Browser QA open: select-all tooltip (incl. disabled), `Badge` vs `span[bitBadge]`, drawer
    title/close rendering, row menu keyboard + position with `stopProp`, virtual scroll in the page
    scroller, row with `iconCipher` (not covered by tests).
- [x] **f. v2 tabs (M).** applications / all-applications / critical-applications tabs,
      password-change-metric-v2; port specs.

  Done 2026-11-15:
  - `v2/applications-tab/applications-tab.react.tsx` (`ApplicationsTab`),
    `v2/all-applications-tab/all-applications-tab.react.tsx` (`AllApplicationsTab`),
    `v2/critical-applications-tab/critical-applications-tab.react.tsx` (`CriticalApplicationsTab`),
    `v2/activity-tab/password-change-metric-v2/password-change-metric-v2.react.tsx`
    (`PasswordChangeMetricV2`, output → `onExtendWidget`). Enum-likes (`ApplicationFilterOption`,
    `PasswordChangeView`) imported from the Angular files, not duplicated.
  - Shared: `v2/shared/use-applications-report.react.ts` (`useApplicationsReport` — report$ with
    re-render on every emission like `equal: () => false`, loading$, React `TableDataSource` filled in
    `useLayoutEffect`; `toApplicationRows`; `useDrawerState` (signal via `useSignalValue`);
    `useUntilDestroyed` (action subscriptions torn down on unmount — keeps the `.subscribe` out of
    `.tsx`, which ESLint forbids); `useDebounced` (`skipInitial` where Angular had no `startWith`)),
    `v2/shared/summary-cards.react.tsx` (identical cards of all/critical tabs),
    `v2/shared/selection.react.ts`, `v2/shared/tab-test-utils.react.tsx`.
  - Critical tab coachmark: `PopoverAnchor` `left-center` + spotlight, `host={null}` (Angular host
    was `tw-absolute`, no flex slot). Table host `tw-mb-10` kept as a wrapper div (applications tab).
  - Specs: applications (10), all-applications (4, new — no Angular spec), critical (12),
    password-change-metric (10). Angular specs retained.
  - Parity review: 1 medium (assign-tasks button remounted when the tooltip toggled → one
    always-present `Tooltip` with `suppressed`), 2 low (extra initial filter on all/critical →
    `skipInitial`; `loadTasks$` twice under StrictMode → run-once ref) fixed; Typography default `div`
    confirmed. No high findings.
  - Validation: `src/app/dirt` Jest 53 suites / 643 tests pass; bit-web `tsc` (spec) no errors in
    access-intelligence; ESLint and Prettier clean.
  - Divergences: `allSelectedAppsAreCritical` recomputes on filter change (as e); `goToAllAppsTab`
    (unused by the template) not ported.
  - Quirks kept: `!organizationId` guard on a required input; whole-tab swap to loading view.
  - Browser QA open: assign-tasks tooltip + describedby only when disabled, coachmark spotlight
    position, `ProgressBar hideStartHint`, `[&:not(bit-layout_*)]` rounded corners. Not wired into
    a page yet (h).
- [x] **g. v2 activity + new-applications dialog (M).** activity-tab, new-applications-dialog-v2,
      review-applications-view-v2 (task creation via `AccessSecurityTasksService`); port specs.

  Done 2026-11-15:
  - `v2/activity-tab/activity-tab.react.tsx` (`ActivityTab`): metric cards, `activityViewState`
    (caught-up / needs-review / default), drawer toggles, `TrendWidget` wired to
    `RiskOverTimeService` (initialize on org-id change, `setTimeframe` / `setDataView`),
    `PasswordChangeMetricV2`. Report/loading via `useApplicationsReport` (rows unused). Review card
    wrapped in `PopoverAnchor` (`prioritizeRisks`, `above-center`, spotlight, `host={null}`).
  - `.../new-applications-dialog-v2.react.tsx` (`NewApplicationsDialogV2`,
    `openNewApplicationsDialogV2`): select → assign flow, empty-selection confirm, skip assign view
    when no at-risk ciphers, `markApplicationsAsReviewed$` → `markApplicationsAsCritical$` →
    `requestPasswordChangeForCriticalApplications$` chain unchanged (same args, 404 / generic error
    toasts, log message, success toast, close payloads). Double-click guard via ref. `DialogView` /
    result type / data interface imported from the Angular file.
  - `.../review-applications-view-v2.react.tsx` (`ReviewApplicationsViewV2`): search, star toggles,
    select-all over the filtered list; `VirtualTable scrollLayout` inside a
    `cdk-virtual-scrollable tw-h-96` box (reproduces `bitScrollLayoutHost`); `bitTypography` on
    cells via `typographyClasses`.
  - `activity/application-review-dialog/assign-tasks-view.react.tsx` (`AssignTasksView`): shared
    with v1 (package i reuses it). Dark video via `useDarkTheme()` (`appDarkImgSrc`).
  - Specs: activity-tab (7), dialog (10), review view (3). Angular specs retained.
  - Parity review: PARITY, low findings only (all accepted): coachmark remounts when view state
    changes; open handler no longer awaits `closed` (nothing followed it); cipher ids captured at
    click; `muted` is a DOM property, not attribute.
  - Divergences: no `data-testid="new-applications-dialog"` (React Dialog has no host; no consumers
    outside the Angular spec); `shape="circle"` on icon tiles dropped (not an input).
  - Quirks kept: caught-up card wires `buttonClick` with empty `buttonText`; `riskOverTimeData!`.
  - Validation: `src/app/dirt` Jest 56 suites / 663 tests pass; bit-web `tsc` (app + spec) no
    errors; ESLint and Prettier clean.
  - Browser QA open: VaultIcon size in review rows, virtual scroll inside the dialog, coachmark
    spotlight on all three review cards, live theme switch of the video. Not wired into a page
    yet (h).
- [x] **h. v2 page shell (M).** `access-intelligence-page.react.tsx` — tabs, URL tab state, drawer
      state, report generate/persist flow; port page spec. Add `access-intelligence-v2` to
      `development.json`.

  Done 2026-11-15:
  - `v2/access-intelligence-page/drawer-content.ts` (new, framework-free): `buildDrawerContent` +
    the five `get*Content` builders and `mapMembersToDrawerData`, moved verbatim from the Angular
    page. The Angular page's `map` calls `buildDrawerContent`; its private `get*Content` methods
    stay as one-line delegates so the existing spec (43 tests) still passes unchanged.
  - `v2/access-intelligence-page/use-access-intelligence-page.react.ts`: the page's subscriptions
    (kept out of `.tsx`): `useProgressStep` (skip(1) / concatMap / 250 ms / trailing null),
    `useSkeletonLoading` (`skeletonLoadingDelay(1000, 1000)`, subscribed once),
    `useOrganizationInitialization` (switchMap-like resubscribe on org change, finalize →
    `initializing=false`), `useDrawerSync` (same `distinctUntilChanged` → `openDrawer` →
    `closed` → `closeDrawer` pipeline, ref = `currentDialogRef`, closes on unmount),
    `useTourCompleted`.
  - `v2/access-intelligence-page/access-intelligence-page.react.tsx` (`AccessIntelligencePage`):
    `WebHeader`; ReportLoading → PageLoading → empty states (import / run report) → report view
    (run-report bar with `runReport` coachmark, `formatDate(..., "MMMM d, y 'at' h:mm a",
    translationLocale)` as the `date` pipe with `LOCALE_ID`), `TabGroup` with Milestone11
    branches and berries. Tab index from `?tabIndex` (NaN → AllActivity, reset on every
    query-param change); `onTabChange` merge-navigates, `closeDrawer`, closes the drawer.
    ngOnInit work: `?source=import&status=success` → generate report + post-import tour flag,
    then clear both params (`replaceUrl`); one-shot new-admin welcome tour; coachmark
    `requiredTabIndex` forces the tab, closes popovers and reopens them a frame later
    (rAF, cancelled on cleanup). `tourCompleted$` opens `openNewApplicationsDialogV2`.
  - `shared/dev-menu.react.tsx` (`DevMenu`): pulled forward from package i because the v2 page
    uses it. Shift+? / Esc / outside click (dev mode only), sequential ack loads, same log
    messages, classes and labels.
  - `apps/web/config/development.json`: `access-intelligence-v2` added to `reactRoutes`.
  - Specs: `access-intelligence-page.react.spec.tsx` (18): org init, page loading, tab from
    query (valid / invalid), both empty states + navigation, report error log, tabs + berries,
    milestone 11 tabs, tab change URL + drawer close, progress-step timing, drawer open/reset,
    drawer closed on unmount, import return params, post-import dialog, welcome tour gated by
    flag, tour-completed dialog, coachmark tab switch. Children stubbed (covered in b–g).
    Angular page spec retained (43 pass).
  - Parity review (angular-parity-reviewer): **PARITY**, no high/medium. Low: rAF not cancelled
    on unmount (fixed); signals reach React one effect-flush late via `toObservable` (accepted,
    QA); Run-report button uses `onClick`, not `bitAction` (`generateReport` returns void, so no
    loading state either way; accepted).
  - Validation: `src/app/dirt` Jest 681 tests pass, 0 fail; bit-web `tsc` (app + spec) no
    errors; ESLint and Prettier clean.
  - Divergences: `<app-header>` / `<dirt-dev-menu>` host tags not rendered (b convention).
    Angular `bit-tab` hosts are never projected into the DOM, so the `monitorActivity` /
    `criticalApplications` coachmarks have no real-element equivalent; React anchors them on a
    `div` wrapping the tab content. `@fadeIn` → `tw-animate-[dialogFade_300ms_100ms_ease-in_both]`
    (same opacity keyframe). ngOnInit's `currentDialogRef()?.close()` (always undefined at init)
    not ported.
  - Quirks kept: tab index overwritten on any query-param emission (can undo a coachmark-forced
    tab); dev-menu listeners attached whenever mounted; tour methods no-op until the adoption
    flag emits.
  - Browser QA open: tab coachmark anchor/spotlight position + forced tab switch timing, fade-in,
    drawer on rapid invoker clicks, full import round-trip → post-import dialog, dev menu
    (Shift+?), `formatDate` output vs Angular in non-en locales.
- [x] **i. v1 tree (L).** all-activity, password-change-metric, new-applications dialog (+ views),
      applications / all-applications / critical-applications, `risk-insights` shell. Reuse b–e
      leaves and h's `DevMenu`. Add `access-intelligence-v1` to `development.json`.

  Done 2026-11-15:
  - Activity: `activity/activity-cards/password-change-metric.react.tsx` (`PasswordChangeMetric`,
    calls `setExtendPasswordWidget` itself, no output), `activity/all-activity.react.tsx`
    (`AllActivity`) + `activity/use-all-activity.react.ts` (the three ngOnInit subscriptions, shared
    mutable state in Angular field order), `application-review-dialog/review-applications-view.react.tsx`
    (plain `<table>` as v1, `ReviewApplication` type), `new-applications-dialog.react.tsx`
    (`NewApplicationsDialog`, `openNewApplicationsDialog`; `saveApplicationReviewStatus` →
    `requestPasswordChangeForCriticalApplications` with pending-task filtering, identical toasts/logs/
    404/close payloads; reuses `AssignTasksView`).
  - Applications: `all-applications/applications.react.tsx`, `all-applications/all-applications.react.tsx`,
    `critical-applications/critical-applications.react.tsx` (no props, org from `useParams`, own
    React `TableDataSource`). New `shared/use-v1-report-table.react.ts` (`useV1ReportTable`) and
    `shared/v1-table-test-utils.react.tsx`. v2 helpers reused unchanged (`useUntilDestroyed`,
    `useDebounced`, selection, `SummaryCards`).
  - Shell: `risk-insights.react.tsx` (`RiskInsightsPage`) + `use-risk-insights.react.ts` (one hook
    per Angular subscription; drawer sync with `dataService.destroy()` on unmount). No
    drawer-content extraction needed (v1 passes raw `DrawerDetails`).
  - `apps/web/config/development.json`: `access-intelligence-v1` added.
  - Specs: password-change-metric (9), review view (3), dialog (12), all-activity (8),
    applications (26, all Angular cases ported via UI), all-applications (6), critical (10),
    shell (20). Angular specs retained.
  - Parity review (shell): 1 high fixed (coachmark rAF cancelled by the effect's own cleanup on
    tab change → popover never reopened; rAF now in a ref, cancelled only on unmount; test added);
    1 medium fixed (`source`/`status` read when flags resolve, not at mount); 1 medium accepted
    (tab index reset on every query-param change, matches Angular/h). Sub-trees not yet reviewed
    by the parity agent (self-validated by specs) — do in final validation.
  - **Follow-up for h:** the same coachmark-rAF high bug exists in
    `v2/access-intelligence-page/access-intelligence-page.react.tsx` (code was copied from there).
    Not fixed yet.
  - Validation: `src/app/dirt` Jest 65 suites / 774 tests pass; bit-web `tsc` (spec) 0 errors in
    `bitwarden_license/**` (444 pre-existing in apps/web specs); ESLint and Prettier clean.
  - Divergences: no `data-testid="new-applications-dialog"` (no React host); review coachmark via
    `PopoverAnchor` per `<li>` (v2 pattern) instead of one trailing coachmark; host tags not
    rendered; `goToAllAppsTab` and unused `downloadAtRisk*` not ported; select-all/critical
    recompute on filter change (as e/f); `?.` on null `drawerDetails` where Angular would throw.
  - Quirks kept: Cancel closes with `false`; `markingAsCritical` set before the empty-selection
    confirm; `toggleAll` compares against total, not filtered; `riskOverTimeService.initialize`
    once only; `hasLoadedApplicationData` never reset; all-apps save error leaves button loading;
    critical summary `{}` until report; request button gated on member count, ids from another
    stream; report-status `distinctUntilChanged` on status only (no repeat error toast; post-import
    tour skipped if already Complete); `generateReport` no-op without org id; any query-param change
    overwrites tab index; tour no-op without adoption flag.
  - Browser QA open: TabGroup null children (3 tabs / 2 with M11), coachmark spotlight + forced
    tab timing, fade-in, import round-trip → post-import dialog, rapid drawer clicks, dev menu,
    `formatDate` non-en, StrictMode double mount (`destroy()` then re-init), chip filter counts,
    assign-tasks tooltip, VaultIcon size in review rows, `ProgressBar` `data-testid` forwarding,
    review table overflow in dialog, route-scoped v1 services resolving in React-opened dialogs.

## Final validation (2026-11-15): passed

| Check | Result |
| --- | --- |
| Full bit-web Jest | Pass: 177 suites, 1,838 tests (dirt: 66 suites, 779 tests; 5 consecutive green runs) |
| bit-web `tsc` app + spec | 0 errors |
| ESLint / Prettier, 90 u28 files + `development.json` | Clean |
| `npm run build:bit:dev`, both u28 ids on | **First run failed: 22 TS errors, all in u28** (fixed, below). Then pass, 0 errors |
| Same build without the two u28 ids (Angular rollback) | Pass |
| Parity review, v1 activity + v1 applications (package i sub-trees) | PARITY, low findings only |
| Key-management review (all 44 React files, v1 + v2) | No findings: no crypto primitives, same service calls/arguments, no sensitive logging, exports field-for-field |
| u03 smoke `-g u28`, React and Angular builds | 2 passed, 2 logged-in skipped (each); `risk-insights` redirect covered |
| Logged-in browser QA, React vs Angular, v1 and v2 | Pass after the fixes below (details in Browser QA) |

The u20/u21 build blocker noted in u25 is gone; the build had no errors outside u28.

### Fixed during final validation

- **Build-only type errors (22, all u28).** bit-web `tsc` reported 0 errors, but the webpack build
  checks u28 files through the `apps/web` config, which is stricter here: `(): void` on
  `onClick={() => void …}` handlers (TS7011), `JSX.Element` → `ReactElement` (no global `JSX`),
  an untyped anchor `event`, `t(key, ...args)` args typed `(string | number)[]`, `noRows` typed
  `never[]`, `toggleSelectAll` taking `readonly { applicationName: string }[]` (v1 rows), and
  `WebHeader title={t("accessIntelligence")}` on both pages (Angular `<app-header>` falls back to
  the route `titleId`). **Lesson: run `npm run build:bit:dev` per package, not only bit-web `tsc`.**
- **Route-scoped services in React dialogs (would have been NG0201, as in u27).** The React
  `DialogService` is `ReactDialogBridge` (`providedIn: "root"`), so dialog content resolves from
  the root injector and can't see route `providers` or the lazy `AccessIntelligenceModule`.
  The four affected dialogs now get the instances from the opener in the dialog data:
  `NewApplicationsDialog` / `NewApplicationsDialogV2` (`services: { dataService,
  securityTasksService }`, new third argument of `open*`), `NewAdminWelcomeDialog`
  (`onboardingService`) and `PostImportModalDialog` (`onboardingService`, `coachmarkService`;
  `showPostImportModalDialog` gained a `coachmarkService` parameter). The two drawers only use root
  services. Dialog specs no longer register these services on the locator, so a `useService` for
  them fails the test; opener specs assert the same instances are passed. QA: no NG0201 anywhere.
- **`useSignalValue` render loop (QA bug 1, v2 page froze on tab click / drawer open).** It used
  `toObservable(signal, { injector })` with the route host's *node* injector, which is an Angular
  **view effect**: it ran inside every change-detection pass and pushed buffered values into a
  React `useObservable` store, React re-rendered (triggering Angular CD again) — "Maximum update
  depth exceeded", page hung. Stack captured in the browser (`runEffectsInView` →
  `ReplaySubject.next` → `forceStoreRerender`). Rewritten: `useSyncExternalStore` with
  `getSnapshot = () => source()` (React reads the signal itself and only re-renders when it
  changes) and a **root** effect on the `EnvironmentInjector` that only notifies. New spec
  `onboarding/use-signal.react.spec.tsx` (4). Note: the spec guards the contract; the loop itself
  only reproduces with a real route host, so the browser repro (`.debug/u28-qa/scripts/repro-stack.mjs`)
  is the regression check.
- **Coachmark tour hang (QA bug 2, v1 and v2).** Same root cause; fixed by the same change. The
  tour now walks all 5 steps and opens the review dialog, as in Angular.
- **v2 coachmark reopen after a forced tab switch** (package h, found in i's parity review): the
  rAF that restores `activeStepId` was cancelled by the effect's own cleanup. Same ref-based fix as
  v1, plus a regression test that fails on the old code.
- **New-applications dialog (v1) stale value:** the assign-view decision read the unassigned
  cipher ids captured at click time; Angular reads them after the save resolves. Now read through
  a ref.
- **Flaky test:** the two "reopens the coachmark step" tests waited a fixed 50 ms for an animation
  frame; now `waitFor`.

## Browser QA (2026-11-15): passed

Harness: `.debug/u28-qa/` (gitignored). React build (both u28 ids) at https://localhost:18462,
Angular baseline (ids removed) at https://localhost:18463, Vaultwarden 1.37.4 with the u26 seed plus
120 logins imported through the org import page (62 applications, weak/reused/strong mix).
`scripts/ai-stub.mjs` (Playwright route stub) grants `useRiskInsights` in sync/profile and stubs
the report, summary/application data, member-cipher-details, legacy password-health and security-task
endpoints. Report payloads are encrypted by the app; the stub only stores and echoes them.
Flags via `/api/config` (v2: `pm-31936-access-intelligence-new-architecture`; tour:
`pm-34723-access-intelligence-adoption-ux-improvements`).

| Suite | Result (React vs Angular) |
| --- | --- |
| qa1 v1: run report, tabs/berries, chart + PNG/CSV, periods, review dialog → assign → send (3 tasks), all-apps scroll/search/select/mark, drawers + CSV, critical unmark, dev menu, redirect | 22 same / 6 diff, none functional |
| qa1 v2 (same flow, drawers and tab clicks included) | 20 same / 8 diff, none functional |
| qa2 v1 / v2: welcome dialog (3 slides), post-import dialog, coachmark tour (5 steps), tour-complete dialog | 3 / 4 same; diffs below |

Remaining differences, all accepted:
- Virtual-scroll render buffer: React keeps more rows mounted (26 vs 21 in the table, 16 vs 12 /
  20 vs 16 in the review dialog). Same data and markup per row.
- After "Mark as critical", focus lands on "Send notifications" (React) vs `body` (Angular).
- Popover count 3 vs 2 in the QA selector: the React overlay adds a `[popover=manual]` bounding box
  around the same pane (`libs/react-components/src/overlay/overlay.tsx`); one popover in both.
- **Tour URL:** Angular writes a lagging `?tabIndex=` during the tour (`0` on the step that needs
  tab 2, `2` on the step back to tab 0) and logs `NG0103: Infinite change detection` (existing
  Angular bug in both v1 and v2). React shows the correct tab and leaves the URL alone. Not copied:
  it would mean porting a self-sustaining loop.
- Timestamps in report payloads, progress-bar sr-only counter.

Console: React has no page errors in any suite; no NG0201 / NullInjector anywhere. 404s on
`/reports/organizations/:org/latest` before the first report (stub's "no report") in both.

Not covered (staging check before u32): the file-storage report flow (`ReportFileStorage` flag,
upload not stubbed), `formatDate` in non-en locales, chart light/dark colours, the real import
round-trip (`?source=import&status=success`; the post-import dialog was opened from the dev menu),
and StrictMode double mount in dev.
