# Phase 2 handoff: browser and desktop

Written in u32 package j (2026-11-26). Phase 1 (`apps/web` + `bitwarden_license/bit-web`) is
code-complete except u32 l (port the 137 Angular components the React web build still ships) and
u32 k (validation and close). Phase 2 is a separate plan run for the browser popup and the desktop
renderer. It reuses everything below instead of rebuilding it.

Read first: `docs/web-vault-react.md` (how the React web vault is built), `.migration/decisions.md`
and `units/u31-shell-flip.md` / `units/u32-cutover.md` (how the cutover was done).

## React libraries ready to reuse

| Lib                                                     | Size (non-spec files) | What it gives phase 2                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@bitwarden/react-core` (`libs/react-core`)             | 14                    | `ServiceContainer` / `ServiceLocator` that consumes the existing `safeProvider` lists, `ServicesProvider`, `useService`, `useObservable`, `useI18n`, navigation abstraction + React Router adapter, route-tree → route-table conversion, guarded loaders, `useCanDeactivate`, formatting, anon-layout data |
| `@bitwarden/react-components` (`libs/react-components`) | 104                   | React design system mirroring `libs/components` (`tw-` Tailwind classes copied unchanged): buttons, forms, table/TableV2, dialog service (`openDialog`, close-all on lock), toast, menu, popover, tabs, layout/nav, search, chips, bulk-actions bar, …                                                     |
| `@bitwarden/vault-react` (`libs/vault/src/react`)       | 53                    | Item view/add-edit dialogs, cipher form, new-item menu, copy actions (`useCopyCipherField`), coachmarks (`useCoachmarkAnchor`, `VaultCoachmark`), carousel, `useSignalValue`, `useRouteHref`                                                                                                               |
| `@bitwarden/importer-react` (`libs/importer/src/react`) | 16                    | Import UI                                                                                                                                                                                                                                                                                                  |

The browser popup and desktop are not hash-routed web pages, so expect to reuse the service and UI
layers directly but write new route inventories and layouts (the web ones in
`apps/web/src/react/{routes,layouts}` are web-specific).

## Shared Angular libs: what was split out (package d) and what stays Angular

Every move left a re-export at the old path, so browser and desktop callers did not change.

- **Angular-free contracts split out of Angular entry points:**
  `libs/auth/src/common/types/input-password-flow.ts` (from `auth/angular` input-password),
  `libs/subscription/src/types/card-actions.ts` (from the subscription card components),
  `libs/tools/send/send-ui/src/add-edit/send-item-dialog-result.ts` (from `send-add-edit-dialog`).
- **Moved to `react-core`:** anonymous-layout wrapper data (was `libs/components/src/anon-layout`)
  and date / currency / user-name formatting.
- **React-side twins of CL services:** `ToastService`, `DialogRef` in `react-components`. The
  Angular `@bitwarden/components` versions remain for browser/desktop.
- **Leaf imports instead of barrels:** React imports vault, pricing, subscription,
  key-management-ui and Send APIs by leaf path, because each barrel pulls in Angular components.
  Phase 2 should keep that rule; the `check-no-angular` gate (`scripts/check-no-angular.js`) works
  on any webpack `stats.json`.
- **`jslib-providers.ts`** (package e) no longer imports classes that need `@Injectable` metadata
  for the React container. `@Injectable`-only classes are built by `containerScope()` /
  `root-injectable-services.ts` in web; phase 2 needs its own equivalents.
- **Removed:** `libs/angular/src/react-bridge/` (the coexistence bridge). Phase 2 must pick its own
  coexistence approach; the u02–u31 bridge history is in `decisions.md`.
- **Kept, still Angular, used by browser/desktop:** `@bitwarden/angular`, `components`, `vault`
  (Angular parts), `auth/angular`, `key-management-ui`, `send-ui`, `importer-ui`. Their React
  replacements for web live in the libs above or in `apps/web/src/react`; promote web-only ports to
  a shared lib when a second client needs them.

## Lessons worth carrying over

- Keep page logic in framework-free stores/actions (`*-page-store.ts`) so specs need no render.
- Replace TestBed with `TestInjector`-style zoneless injectors only where Angular classes remain.
- Characterization smoke tests before moving any feature (u03) paid off; the frozen URL list
  (`web-route-table.spec.ts`) caught routing drift.
- Type-only imports keep dead Angular components alive; move types to `*.types.ts` before deleting.
