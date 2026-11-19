# u12-static-pages

Status: done (2026-10-30)

## What changed

- Ported Appearance settings, including theme, locale, website icons, quick-copy actions, explanatory popovers, persistence, and page chrome.
- Ported Domain Rules, including global-equivalent-domain toggles, custom-domain editing, menus, save requests, and toast feedback.
- Ported the Secret Manager landing decision tree for no organization, awaiting access, access denied, and available-organization paths.
- Ported the browser-extension prompt and its secondary install outlet while preserving their shared prompt-service state and extension interaction.
- Ported Setup Extension, including dismissal persistence, mobile fallback, later/manual-open flows, themed instructional videos, reduced-motion behavior, and responsive presentation.
- Ported the Premium checkout-success receipt and navigation actions.
- Wired every port through the feature-flagged Angular/React route bridge. The existing `404.html` is static, framework-neutral HTML and therefore required no React rewrite.

## Validation

| Check                                                     | Result                                                                                                                                   |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Focused static-page Jest suite                            | Pass: 1 suite, 9 tests                                                                                                                   |
| Full web Jest suite                                       | Pass: 206 suites, 3,206 tests, 12 snapshots                                                                                              |
| `nx lint web`                                             | Pass: 0 errors (168 existing warnings)                                                                                                   |
| Prettier and targeted ESLint                              | Pass                                                                                                                                     |
| Commercial web build                                      | Pass (10 existing build warnings)                                                                                                        |
| Source parity review                                      | Pass: route decisions, service effects, persistence, query handling, cleanup, responsive video flow, and system-theme changes reconciled |
| Browser route interaction / Angular-vs-React visual check | Pass (2026-10-30): 35 scenarios on both builds against Vaultwarden 1.37.4, 0 behavior differences, see "Browser QA" below                |

## Parity and quirks

- Angular components remain configured as the route fallback; the development config enables the seven React route identifiers for local migration verification.
- The browser-prompt primary and named secondary outlets mount separately but share the same Angular service instance through the live injector, preserving synchronized state.
- Setup videos listen for operating-system color-scheme changes when the selected theme is `system`, and clean up resize, media-query, and video callbacks.
- Domain updates preserve the API's `null` representation for an empty custom-equivalent-domain list.
- The static 404 artifact remains unchanged because it contains no Angular runtime to migrate.

## Manual QA required

- ~~Compare Appearance and Domain Rules against Angular in light/dark/system themes, alternate locales, narrow widths, and save/error states.~~ Done 2026-10-30.
- ~~Exercise every Secret Manager landing branch using organization/access combinations.~~ Done 2026-10-30.
- ~~Verify browser-prompt primary/secondary outlet synchronization, query-parameter registration, extension install/open/error flows, and viewport/body cleanup.~~ Done 2026-10-30 with a simulated extension. A check with the real extension is still recommended before release.
- ~~Verify Setup Extension on mobile and desktop, including animation sequencing, reduced motion, system-theme changes, resize transitions, later dialog, and manual-open recovery.~~ Done 2026-10-30. Mobile was an emulated iPhone user agent, not a real device.
- ~~Compare checkout-success receipt spacing, localized dates, external status link, and navigation.~~ Done 2026-10-30.

### Browser QA (2026-10-30): pass

The local-listener block is gone. Two self-hosted builds of the commercial vault
(`ENV=selfhosted NODE_ENV=development`) were made from the same source and differ only in the
`reactRoutes` dev flag (set through the gitignored `apps/web/config/local.json`, removed afterwards):
one serves the six u12 React routes, the other the Angular components. Each was served by
Vaultwarden 1.37.4 in Docker with a throwaway account, and a Playwright harness ran the same 35
scenarios against both. Per step it recorded the URL, title, accessibility tree, screenshot, API
calls (with Domain Rules request bodies), toasts, dialogs, messages posted to the extension, the
viewport meta and `body` min-width, theme class, `lang`, video sources/state and console errors.
A fake extension answered the `window.postMessage` protocol (absent, installed, opens the popup,
installed but never opens, installed after a delay).

Result: every recorded field and accessibility tree is identical between the builds, across all
three runs (105 step comparisons), with no console errors. Screenshots are pixel-identical except
pages with the autoplaying Setup Extension videos, where only the captured video frame differs
(same card highlighted, playback timing).

Covered:

- **Appearance / Domain Rules:** explicit light and dark, system theme under OS light and OS dark,
  persistence after reload, German locale (page reloads into `de`), 390px width, website-icons
  toggle persisting after reload, "About this setting" popover, Domain Rules load, add/remove custom
  rows, the global-domain menu, save (same PUT body and "Domains saved" toast) and a forced 500 on
  save (same error handling).
- **Secret Manager landing:** no organizations, only a disabled organization, member without SM,
  owner without SM, admin with SM, member with SM. Same content, "Learn more" URL and "Try it now"
  target in each (create organization, request access, billing subscription, members).
- **Browser extension prompt:** no extension (error state, secondary "Install extension" outlet),
  popup opens (success), extension never opens (manual-open hint after "Open extension"),
  `?url=AutoConfirm` and `?url=openAtRiskPasswords` (same posted command and success text), mobile
  user agent, and viewport/`body` cleanup after leaving the page.
- **Setup Extension:** no extension at 1280px and 500px, resize across the 768px breakpoint and back,
  OS theme switching while on the page (video sources swap to `-dark`), reduced motion (sequence plays
  once and stops) versus full motion (loops), the "Add it later" dialog and "Skip to web app" (lands
  on the vault and stays dismissed), already installed, installed while on the page, open succeeds,
  open never answers (manual-open hint), mobile user agent (dismissed and sent to the vault), and
  viewport/`body` cleanup after leaving.
- **Checkout success:** 1280px and 390px, German dates, link targets, and "Manage plan in web app"
  navigation.

Not covered: the real browser extension, real mobile devices, and Secret Manager branches backed by
real organizations (organizations were injected into the sync response; Vaultwarden has no Secrets
Manager). The harness is kept outside the repo history in `.debug/u12-qa/scripts/` (gitignored).

## Rollback

Angular page components remain unchanged. Remove the Unit 12 route IDs from `devFlags.reactRoutes` to use the Angular paths immediately; remove the React route mappings and static-page module to remove the port entirely.

## Next

Browser/visual QA passed 2026-10-30. Signed off by the user 2026-10-30; unit complete.
