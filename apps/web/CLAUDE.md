# Web Vault - Critical Rules

- **NEVER** access browser extension APIs
  - Web vault runs in standard browser context (no chrome._/browser._ APIs)
  - DON'T import or use BrowserApi or extension-specific code

- **ALWAYS** assume multi-tenant organization features
  - Web vault supports enterprise organizations with complex permissions
  - Use organization permission guards: `apps/web/src/react/shell-flip/route-security/organization-permission-guards.ts`

- **CRITICAL**: All sensitive operations must work without local storage
  - Web vault may run in environments that clear storage aggressively
  - DON'T rely on localStorage/sessionStorage for security-critical data

- **The web vault is React** (no Angular app, NgModules or routing modules). Read `docs/web-vault-react.md` first.
  - New UI goes in React (`apps/web/src/react/<area>`, shared vault UI in `libs/vault/src/react`). Do not add Angular components to `apps/web/src/app` or bit-web.
  - Routes: edit `apps/web/src/react/routes/web-routes.oss.ts` / `bitwarden_license/bit-web/src/app/react-shell/web-routes.bit.ts`, then run `node apps/web-react/scripts/generate-page-registry.js`.
  - Use React `ToastService` / `openDialog` from `@bitwarden/react-components` and navigation hooks from `@bitwarden/react-core`, not Angular `Router` or the `@bitwarden/components` services.
