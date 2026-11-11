import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import {
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";

/**
 * Dev-only check that the Angular → React bridge works end to end (unit u02): services and
 * session come from the Angular injector, i18n from the web I18nService, and navigation from
 * the Angular router. Served at `#/react-bridge-check` when `reactRoutes` lists "bridge-check".
 */
export function BridgeCheckPage() {
  const { t } = useI18n();
  const accountService = useService(AccountService);
  const account = useObservable(accountService.activeAccount$, null);
  const queryParams = useQueryParams();
  const navigate = useNavigate();

  return (
    <main className="tw-p-8" data-testid="react-bridge-check">
      <h1 className="tw-mb-4 tw-text-2xl tw-font-semibold">React bridge check</h1>
      <dl className="tw-mb-6 tw-grid tw-grid-cols-[max-content_1fr] tw-gap-x-4 tw-gap-y-2">
        <dt className="tw-font-semibold">{t("emailAddress")}</dt>
        <dd data-testid="active-account">{account?.email ?? "No active account"}</dd>
        <dt className="tw-font-semibold">Query params</dt>
        <dd data-testid="query-params">{JSON.stringify(queryParams)}</dd>
      </dl>
      <button
        type="button"
        className="tw-rounded-full tw-border-none tw-bg-primary-600 tw-px-4 tw-py-1.5 tw-font-semibold tw-text-contrast"
        onClick={() => navigate("/")}
      >
        {t("back")}
      </button>
    </main>
  );
}
