# u15-reports

Status: done (2026-11-02). Packages 1–8 are implemented. The logged-in smoke suite and side-by-side browser QA against the Angular baseline pass. See "Needs manual QA" for what this setup can't reach.

## Implemented: package 1 — shared report surfaces

- Added shared React report cards, responsive lists, and loading/error/empty states under `apps/web/src/react/reports`.
- Added personal and organization report homes with existing SVG assets and translation keys.
- Preserved personal Premium, free-organization Upgrade, and non-Enterprise Member Access restrictions. The Premium chip reuses `PremiumUpgradePromptService` and prevents card navigation like Angular.
- Preserved `PasskeyLoginReport` visibility and organization VFO1 copy.
- The Member Access card still navigates to the commercial Angular route; no React route owns that leaf.
- Added React stories matching the existing report card, report list, and organization report-home stories.

## Implemented: package 2 — personal breach report

- Ported account-email prefill, required/email validation, lower-case audit lookup, loading/failure/success states, breach details, VFO1 breadcrumbs, and audit lifecycle logging.
- Reuses `AuditService`, `AccountService`, `ConfigService`, and `LogService` through the coexistence injector.
- Breach descriptions are converted to a small allowlisted React tree. Script/style/template content and unsafe link protocols are discarded; no API description is passed to `dangerouslySetInnerHTML`.

## Implemented: package 3 — shared cipher-report engine

- Added the compositional `useCipherReport` controller for full sync, decrypted cipher loading, loading/error/ready state, organization filters and counts, toggle-group versus chip-filter selection, and filter persistence.
- Added a shared virtualized report table using the Unit 11 `VirtualTable` and the existing React CL callouts, badges, chips, breadcrumbs, and controls.
- Cipher selection preserves password reprompt behavior and intentionally opens the existing Angular `VaultItemDialogComponent` through the live coexistence injector. Save and deletion results refresh the report without performing a second full sync.
- The controller accepts a report analyzer rather than inheriting report behavior. Organization scope and manageability remain extension points for package 5.

## Implemented: package 4 — personal cipher reports

- Ported Reused Passwords, Weak Passwords, Exposed Passwords, Unsecured Websites, and Inactive Two-Factor as flat React leaves.
- Preserved eligibility rules (`edit`, `viewPassword`, deleted/login/password checks), reused counts, password-strength username inputs and badges, exposed-count ordering, exact unsecured HTTP matching, and 2fa.directory host/domain/help-link behavior.
- Preserved VFO1 breadcrumbs, owner badges, shared/attachment indicators, Premium guards, loading/empty/error states, and personal item-management behavior.
- The algorithms are framework-neutral functions; existing `AuditService`, `PasswordStrengthServiceAbstraction`, cipher/sync services, URL utilities, and Angular vault icon/dialog are reused.

## Packages 3–4 parity pass (2026-11-02)

An `angular-parity-reviewer` run against `CipherReportComponent` and the five personal reports found these gaps, now fixed:

- After a save or delete, only the edited row is updated in place, like Angular `refresh()`. There is no loading state and no full reload. The exposed report re-checks only the edited password. The reused report recalculates from its candidate set, like `ciphersToCheckForReusedPasswords`.
- `hasLoaded` keeps rows visible while the exposed report re-checks. The first load shows the Angular `bwi-spinner` markup instead of skeleton cards.
- The selected filter is kept across loads. The Angular reset branch never runs, because nothing sets `currentFilterStatus`.
- Sortable headers come back on weak passwords (Name, Owner, Weakness; default `scoreKey` desc) and exposed passwords (Name, Owner, Times exposed).
- Inactive 2FA flags a cipher on any directory hit (`has`), even when its documentation link is empty. No chip is shown in that case.
- The shared icon follows the VFO1 icon map. Result header classes and the 2FA owner badge size now match each template.

Intentional differences (quirks not kept):

- Filter options are rebuilt from the current rows. Angular could leave stale entries with a count of 0 after edits.
- Exposed and weak rows keep the `CipherView` prototype. Angular's `{...cv}` spread dropped the subtitle and attachment getters.
- A failed first load shows `reportError`. Angular left the spinner spinning forever.
- `VirtualTable` needs a numeric height, so it is capped at 560px instead of filling the space like `bit-table-scroll`.

## Implemented: package 5 — organization cipher reports

- Ported the five admin-console leaves (exposed, reused, weak, unsecured websites, inactive 2FA) by giving the shared `CipherReportPage` an optional organization `scope` (`organization-report-scope.tsx`, `organization-cipher-reports.tsx`). There is no per-report duplication.
- The scope mirrors each Angular `ngOnInit`: org lookup, `cipherService.getAll` manageable ids, non-default shared collection ids, `getAllFromApiForOrganization(orgId, true)`, and the shared `canManageCipher` rule (unassigned / outside shared collections → no; `allowAdminAccessToAllCollectionItems` → yes; else manageable ids).
- Org mode hides the filter, the Owner column, and the shared icon. Only manageable names are links. The admin form config and `isAdminConsoleAction` are used, and a save re-reads through `AdminConsoleCipherFormConfigService.getCipher(...) ?? cipherService.get(...)`.
- Routes: flat `reactRoute()` leaves under `reports/*` with `organizationPermissionsGuard()` + `isPaidOrgGuard()`, the same as the nested Angular parent plus child.
- Parity fix to package 4: the personal **exposed passwords** report now loads on init like Angular `ngOnInit → load()`. Before, it waited for the button.

## Implemented: package 6 — passkey reports and organization event logs

- **Passkey (personal + org)** — `passkey-report.tsx`. `PasskeyReportService` is component-provided, so its pure logic was ported to `passkey-report-algorithms.ts`; `PasskeyDirectoryApiService` is reused. Kept: directory caching, `www.` stripping, host/domain match, FIDO2/deleted/viewPassword exclusions, filter status ordering (All, My vault, orgs), singular/plural suffix, in-place dialog refresh, the org-only manageability rule (no collections → manageable), and the admin refresh path. Guards: `hasPremiumGuard` / `isPaidOrgGuard` plus `canAccessFeature(PasskeyLoginReport)`.
- **Organization event logs** — `organization-events.tsx`, remounted per `organizationId`. Kept: member and provider-user maps (`UserNamePipe`), `getUserName` rules including Send-access accessor labels, `EventService.getEventInfo` with `disableLink`/linkable ids/org name, continuation-token paging, load more, CSV export through `EventExportService`, the Send and member id click dialogs (member also navigates to Members), the upgrade badge, callout, placeholder rows and overlay, and the change-plan dialog. `EventService`, `openEntityEventsDialog` and `openChangePlanDialog` are reused through the injector.
- The event message is not passed to `dangerouslySetInnerHTML`. `EventMessage` renders an allowlist (`a` with `#`/http(s) `href` + `title`, `code`, emphasis, text). The parity review confirmed this covers everything `EventService` emits.
- Timestamps use Angular `formatDate(value, "medium", i18n.translationLocale)`, which matches `DatePipe` with the app `LOCALE_ID` in every locale.

## Packages 5–6 parity pass (2026-11-02)

Two `angular-parity-reviewer` runs. These gaps were fixed:

- Org cipher reports render the page shell (header, breadcrumbs, description) with a spinner while org context resolves. Angular renders the full page immediately; the React version was a bare spinner.
- Org not found or setup failure: Angular continues with no organization and shows the empty state. React now does the same through an empty scope, instead of a blank page.
- Org passkey with no organization found: shows the empty "good news" state like Angular, not a spinner that never stops. Directory failures in org scope go to the outer "Failed to load report" handler.
- Event logs: `placeholder` is true until the org resolves (`!organization?.useEvents`). Upgrade orgs reproduce Angular's disabled-control quirk: no event request plus the invalid-date toast. Timestamps use `formatDate`. State resets per org. Unresolved users keep `email` undefined.

Quirks kept for parity:

- Upgrade orgs show an "invalid date range" toast on load and on change-plan reload; no events request is made.
- "Installation: <id>" is untranslated; SCIM shows the raw enum name; placeholder rows after index 4 show `******`; Load more can appear in placeholder mode.
- Change-plan reloads with the stale organization object.
- The org passkey `canManageCipher` differs from the other org reports.
- Org cipher reports show the "good news" callout when the org is missing or setup failed (Angular's misleading pre-load state).

Intentional differences:

- The org passkey and org cipher reports show a spinner (inside the page shell) while the org resolves, where Angular briefly shows a "good news" callout.
- `dirtyDates` is set on every input change rather than on the native `change` commit.
- An export with invalid dates no longer leaves an unused `loading` flag stuck (it is not rendered in Angular).
- The event-log `loading` signal isn't ported because the template never reads it.

## Implemented: package 7 (RTL coverage and stories)

### Scenario map

All new specs live in `apps/web/src/react/reports/` and share `report-test-utils.tsx` (service locator, navigation, i18n and VFO1 config stubs, breadcrumb-trail query).

- **`breach-report.component.spec.ts`** (12): all ported title-for-title to `breach-report.spec.tsx`. Form-state checks (`touched`, `invalid`, `hasError("email")`) go through the input's `aria-invalid`. `breachedAccounts`/`checkedEmail`/`error`/`loading` go through the rendered results, callouts and button.
- **`exposed-`, `weak-`, `reused-`, `unsecured-websites-report.component.spec.ts`** (5 each) and the five page-level cases of **`inactive-two-factor-report.component.spec.ts`**: `personal-cipher-reports.spec.tsx`, one `describe.each` block per report (25). It uses the Angular `reports-ciphers.mock.ts` fixture. The "Can Edit" cases check the rendered edit links (ids ending 2/3, or 4/5 for 2FA) instead of `component.ciphers`. 2FA mocks `fetch` for the 2fa.directory response.
- **`inactive-two-factor-report.component.spec.ts` `isInactive2faCipher`** (10): `cipher-report-algorithms.spec.ts`, against `findInactiveTwoFactor`. Angular's `[doc, isInactive]` tuple is rebuilt from the returned row.
- **`cipher-report.component.spec.ts`** (4): `use-cipher-report.spec.tsx`. `refresh()` is reached through `selectCipher` with the vault dialog closing Saved/Deleted. `determinedUpdatedCipherReportStatus` is the hook's `updateCipher` option. In the delete case React removes the row without calling the updater; Angular calls its mocked check, and the result is the same.
- **`passkey-report.service.spec.ts`** (25): `passkey-report-algorithms.spec.ts`. `loadPasskeyDirectory` becomes `toPasskeyDirectory(await api.getPasskeyDirectory())`. `buildPasskeyCipherRow` is folded into `evaluatePasskeyCipher`, so those two cases go through it.
- **`passkey-report.component.spec.ts`** (19) and **`organizations/org-passkey-report.component.spec.ts`** (9): `passkey-report.spec.tsx` (28), rendering the pages:
  - Row checks read the edit links.
  - Instructions are checked through the Instructions button.
  - "log error when loadPasskeyServices fails" also shows `reportError`.
  - Org `canManageCipher` is checked as link vs plain text.
  - `refresh` is reached by clicking a row with the dialog mocked to Saved.
- **`events.component.spec.ts`** (12):
  - `isSendAccessMemberLink` (3) and `getUserName` (3) were already covered by package 6 in `unit15-packages-5-6.spec.tsx` ("links a Send access only when the accessor is a confirmed member", "resolves Send access Member labels"). They are not duplicated.
  - The 4 "interactive id clicks" cases are new in `organization-events.spec.tsx`. They render the page and click the message `<code>` or the member name. `openEntityEventsDialog` and the change-plan module are jest-mocked. The "does nothing" case clicks an unknown-member message link: React's member-name link only renders for resolvable members, so it can't be clicked for an unknown id.
- **Not ported:**
  - `linkableMemberIds` (2): React calls the shared `collectLinkableMemberIds` from `send-access-member.ts` unchanged. It stays covered by `send-access-member.spec.ts`.
  - The "should initialize component" cases are expressed as a render smoke check (heading present, first load settles).
  - Specs for reused-unchanged code: `report-utils`, `event.service`, `send-access-member`, `entity-events`. They stay covered by their Angular specs.
- **Stories:**
  - `report-card`: Enabled, RequiresPremium and RequiresUpgrade already existed; React also has RequiresEnterprise.
  - `report-list`: Default already existed.
  - `reports-home`: added `FlagOn` / `FlagOff` (VFO1 on/off via `parameters.vfo1`) next to `Default`.

### Fixes found while doing package 7

- No production-code changes. Every ported scenario passed against the existing React code.
- **Open difference, resolved in package 8:** the "Reports" breadcrumb was a `<button>` that called `navigate()`. Angular renders `<a href>`. Package 8 passes `href` to the shared `Breadcrumb`, which already rendered an `<a>` for it. The breadcrumb specs now assert the link and its `#/…` href.

## Implemented: package 8 (parity remediation, browser QA, closeout)

### Browser / visual QA setup (2026-11-02)

- Two Vaultwarden 1.37.4 containers serve `build:bit:dev` output from `.debug/u15-qa` (gitignored):
  - React build (`reactRoutes` with `reports`) on `https://localhost:8443`.
  - Angular baseline (the same flags minus `reports`) on `:8444`.
- The baseline differs only through a temporary `apps/web/config/local.json`, removed after each build.
- Both builds also set `urls: {}` there. The development config points notifications at `ws://localhost:61840`, which the CSP blocks, so every logged-in route logged an error on both builds.
- Data: one account (`u15qa@example.test`) and one organization, created on Vaultwarden's bundled vault because a self-hosted build asks for a license. Each build gets a copy of the same data directory.
- The data holds 5 personal and 5 organization logins, imported as Bitwarden CSV, covering weak + unsecured + exposed (`password` on `http://`), reused, no-2FA (`github.com`) and a clean item, plus org event logs.
- Scripts in `.debug/u15-qa/scripts`, all run against both builds:
  - `compare.mjs`: all 16 Unit 15 routes, comparing headings, breadcrumbs, callouts, rows, buttons, chips, badges, console errors and the item dialog, with screenshots of each.
  - `measure.mjs`: layout boxes.
  - `scroll-check.mjs`: page-scroll windowing.
  - `probe-click.mjs`: personal and org item dialogs.
  - `events-qa.mjs`: event logs in `de-DE` plus the entity-events dialog.

### QA found and fixed

| Severity | Difference                                                                                                                                                                                                                                            | Resolution                                                                                                                                                                                                                                                                                                                              |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| high     | Every personal cipher report crashed on load with `NG0201: No provider found for CipherFormConfigService`. The flat React routes sit outside `ReportsModule`, whose providers the Angular reports inherit                                             | Fixed: `personalReportProviders` (`report-providers.ts`) mirrors `ReportsModule` (`CipherFormConfigService` → `DefaultCipherFormConfigService`, `AdminConsoleCipherFormConfigService`, `RoutedVaultFilterService`, `RoutedVaultFilterBridgeService`) via `reactProviders`                                                               |
| high     | Org cipher and passkey reports had no providers at all. Once added at route level, clicking an item did nothing. `RoutedVaultFilterService` saw a route without `organizationId`, so `AdminConsoleCipherFormConfigService.buildConfig` waited forever | Fixed: new bridge option `reactComponentProviders`. The route host creates them in a child of its node injector, as Angular does for a component's `providers`. `organizationReportProviders` mirrors the Angular org reports' component providers                                                                                      |
| high     | The React report homes (personal and org) showed raw i18n keys (`exposedPasswordsReport`, `…Desc`) on every card                                                                                                                                      | Fixed: `ReportList` translates title and description, as Angular's `report-list` template does with the `i18n` pipe                                                                                                                                                                                                                     |
| medium   | Cipher-report header cells had browser-default padding: 29px rows against Angular's 51px `th[bitCell]`                                                                                                                                                | Fixed: new shared `TableHeaderCell` and `tableCellClasses`, used by the cipher and passkey report headers and sortable headers                                                                                                                                                                                                          |
| medium   | `VirtualTable` used its own scroll box capped at 560px, so a long report got a nested scrollbar. Rows were forced to `rowSize` (54 vs 51px). The header was sticky                                                                                    | Fixed: `VirtualTable` gets a `scrollLayout` mode, like `bit-table-scroll` in `bitScrollLayout`. It windows against the layout's `.cdk-virtual-scrollable`, reserves `rows × rowSize + header` like the CDK viewport, and has no sticky header. Rows take their content height, matching `cdkVirtualFor`. The reports use `scrollLayout` |
| medium   | Breadcrumb text was smaller than Angular's: `bitTypography` h3/h6 wasn't applied to crumbs                                                                                                                                                            | Fixed in the shared `Breadcrumbs`. This affects every React page with breadcrumbs                                                                                                                                                                                                                                                       |
| medium   | The "Reports" crumb was a `<button>` with no href (package 7 open difference)                                                                                                                                                                         | Fixed: `href="#/reports"` or `` `#${reportsRoute}` ``, as Angular's `routerLink` renders                                                                                                                                                                                                                                                |
| low      | Found-callouts said "your Vaults"/"Vault"; Angular says "vaults"/"vault"                                                                                                                                                                              | Fixed as a kept quirk: Angular passes `vaultMsg` untranslated, so React now passes the raw word                                                                                                                                                                                                                                         |
| low      | Weak and exposed reports showed the username subtitle and attachment icon                                                                                                                                                                             | Fixed as a kept quirk: Angular builds those rows with object spread, which drops `CipherView`'s `subTitle`/`hasAttachments` getters. React hides both on those two reports (`rowsLoseGetters`)                                                                                                                                          |
| low      | Item names were plain `<a>` tags with hand-written classes: inline display, 24px line-height, no `bitLink` hover/focus styles                                                                                                                         | Fixed: the shared `Link` (`a[bitLink]`), as the passkey report already used                                                                                                                                                                                                                                                             |

Quirks added for parity:

- The found-callouts use the untranslated "vault"/"vaults".
- Weak and exposed rows have no subtitle and no attachment icon.

Intentional differences:

- Exposed-password ties are in vault order. Angular appends results in HIBP response order, so its tie order changes from run to run.
- The page title sits 5px higher on React pages. This comes from the shared `WebHeader` h1 line-height (u13), the same accepted difference as u14.

Final comparison:

- All 16 routes show the same headings, breadcrumbs, callouts, chips, badges, item dialogs and errors on both builds.
- Remaining script differences are artifacts:
  - Angular's header row sits inside `cdk-virtual-scroll-viewport`, which the row selector matches.
  - Angular name links carry the `bitlink` attribute the button selector counts.
  - QA's own "viewed item" events change the event-log data between runs.
- Table boxes match to the pixel apart from the 5px title offset:
  - Header cells 51/49px and rows 51/74px.
  - Scroll host 799 vs 797px.
  - Page scroll height 1175 vs 1178px.
  - No inner scroller in either build.
- Event logs in `de-DE` match: timestamps (`02.11.2026, 18:45:33`), labels, date inputs, and the entity-events dialog opened from an item id.

### Needs manual QA (not reachable with this setup)

- The upgrade overlay over the event table, the `titleSuffix` badge and the change-plan dialog. Vaultwarden organizations are never on a free plan.
- Passkey report rows. The importer can't create FIDO2 credentials, so the passkey pages were only compared in their empty state. Rows are covered by `passkey-report.spec.tsx`.
- Async-button busy states. Checked only in specs.
- A real screen-reader pass.

## Routing and rollback

- `reports` is the Unit 15 rollback id in `devFlags.reactRoutes`.
- React owns every Unit 15 route: personal home, breach, five personal cipher reports, personal passkey, org home, five org cipher reports, org passkey, and org event logs.
- Member Access stays on its commercial Angular route (Unit 25).
- The Angular components and nested routes remain in place behind the flag.
- Removing `reports` restores all original nested Angular report routes.
- The React routes carry the providers the Angular components got from their module or component: personal reports use `reactProviders: personalReportProviders`, and org cipher and passkey reports use `reactComponentProviders: organizationReportProviders`. Both are only added while the React page is served.

## Validation

- Package 3–4 React controller/algorithm suites plus existing React and Angular cipher-report regressions: 9 suites, 59 tests passing.
- Targeted ESLint: passing for the React cipher-report engine, algorithms, pages, tests, and OSS routes.
- Targeted TypeScript diagnostics: no Unit 15 package 3–4 errors (the repository command still reports unrelated pre-existing diagnostics).
- OSS production-mode development-config build: passing with 6 existing warnings. The cached development build hit webpack's filesystem-cache `sourceFilename` collision; disabling the cache via production mode completed successfully.
- After the parity pass: report and Angular dirt-report suites, 13 suites and 124 tests passing. Targeted ESLint and TypeScript are clean.
- Commercial development build (`nx build web -c commercial-dev`) passes with `reports` on and with it removed.
- u03 logged-out smoke tests for `u15-reports`: 11 passed with the flag on (React) and 11 passed with it off (Angular).
- Not run: the logged-in smoke tests (they need Vaultwarden credentials via `SMOKE_EMAIL`/`SMOKE_PASSWORD`; 11 skipped) and manual visual QA of `VirtualTable` against `bit-table-scroll` and of the hosted vault icon.
- Packages 5–6: React report, Angular dirt, and org reporting suites — 30 suites, 401 tests passing (new: `unit15-packages-5-6.spec.tsx`, including the ported `events.component.spec.ts` cases for Send-access links, member labels, and id-link parsing). Targeted ESLint, Prettier, and TypeScript (web and bit-web) are clean.
- Commercial development build passes with `reports` on and with it removed (needed `NODE_OPTIONS=--max-old-space-size=8192`; the default heap ran out of memory once).
- u03 logged-out smoke for `u15-reports`: 11 passed with the flag off (Angular) and 11 passed with it on (React).
- Not run: logged-in smoke (needs `SMOKE_EMAIL`/`SMOKE_PASSWORD`). Manual QA is still needed for: non-en timestamp rendering, the upgrade overlay position over the React table, the `titleSuffix` badge, async-button states, entity-events/change-plan dialogs opened from React, the org passkey `../reports` feature redirect with the flag off, and `VirtualTable` vs `bit-table-scroll`.
- (Superseded by package 8.) All Unit 15 packages are implemented. The logged-in smoke run and the browser QA are recorded below.
- Package 7: Jest — React reports 10 suites, 139 tests (108 new); Angular dirt reports + event-logs 14 suites, 237 tests; 24 suites, 376 tests in total, all passing.
- Package 7: ESLint (`apps/web/src/react/reports`) and Prettier — clean.
- Package 7: TypeScript (`apps/web/tsconfig.spec.json`) — 0 errors.
- Package 8: logged-in smoke (`SMOKE_SERVER=vaultwarden`, `-g u15`): 11 passed on the React build and 11 passed on the Angular baseline. This also exercises rollback: the baseline differs only by removing `reports` from `reactRoutes`, and every report route rendered the Angular components (no `bit-react-route-host`).
- Package 8: browser QA as described under package 8. 16 routes are compared, and the item dialog opens for personal and org reports on both builds.
- Package 8: Jest (2026-11-02): `libs/react-components` 346, `libs/react-core` 15, react-bridge 11, `libs/importer` 1,869 (1 skipped), web React + dirt + org reporting + tools 538. All pass. New specs: `unit15-package-8.spec.tsx`, `report-providers.spec.ts`, and the `scrollLayout`, `TableHeaderCell`, content-height-row, component-provider and `reactRoute` cases.
- Package 8: web TypeScript, 0 errors. ESLint and Prettier clean on every touched file. The pre-existing `libs/react-components/src/table/v2/table-v2.tsx:328` error (u11) is untouched.
- Package 8: `build:bit:dev` passes with 0 errors for both builds. A stale webpack filesystem cache reproduced the `sourceFilename` collision; it was moved aside to `node_modules/.cache/webpack.u15-stale` and the cache rebuilt.
