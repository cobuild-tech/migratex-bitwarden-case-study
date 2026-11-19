import { useEffect, useMemo } from "react";
import { map, switchMap } from "rxjs";

import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { Avatar, Container, Table, TableCell, TableRow } from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

/** React port of the provider list in the user layout. */
export function ProvidersPage() {
  const { t } = useI18n();
  const providerService = useService(ProviderService);
  const accountService = useService(AccountService);
  const i18nService = useService(I18nService);

  const providers$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => providerService.providers$(userId)),
        map((providers) => providers.sort(Utils.getSortFunction(i18nService, "name"))),
      ),
    [accountService, i18nService, providerService],
  );
  const providers = useObservable<Provider[] | undefined>(providers$, undefined);

  useEffect(() => {
    document.body.classList.remove("layout_frontend");
  }, []);

  return (
    <>
      {/* Angular `<app-header>` falls back to the route `titleId: "providers"`. */}
      <WebHeader title={t("providers")} />
      <Container>
        {providers == null ? (
          <p className="tw-text-muted">
            <i className="bwi bwi-spinner bwi-spin" title={t("loading")} aria-hidden="true" />
            <span className="tw-sr-only">{t("loading")}</span>
          </p>
        ) : providers.length > 0 ? (
          <Table data={providers}>
            {(rows) =>
              rows.map((provider) => (
                <TableRow key={provider.id}>
                  <TableCell className="tw-w-1">
                    <Avatar text={provider.name} id={provider.id} />
                  </TableCell>
                  <TableCell>
                    <a href={`#/providers/${provider.id}`}>{provider.name}</a>
                    {!provider.enabled && (
                      <>
                        {" "}
                        <i
                          className="bwi bwi-exclamation-triangle tw-text-danger"
                          title={t("providerIsDisabled")}
                          aria-hidden="true"
                        />
                        <span className="tw-sr-only">{t("providerIsDisabled")}</span>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))
            }
          </Table>
        ) : null}
      </Container>
    </>
  );
}
