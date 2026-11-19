import { ReactNode, useEffect, useMemo } from "react";
import { EMPTY, switchMap } from "rxjs";

import { BusinessUnitPortalLogo, ProviderPortalLogo } from "@bitwarden/assets/svg";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { ProviderType } from "@bitwarden/common/admin-console/enums";
import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { useObservable, useParams, useService } from "@bitwarden/react-core";
import { AngularComponentHost } from "@bitwarden/web-vault/react/angular-component-host";
import { LayoutLogo } from "@bitwarden/web-vault/react/layouts/layout-logo";
import { LayoutShell } from "@bitwarden/web-vault/react/layouts/layout-shell";
import { providerNavigation } from "@bitwarden/web-vault/react/layouts/layout-models";
import { useActiveUserId } from "@bitwarden/web-vault/react/layouts/layout-hooks";
import { NavTree } from "@bitwarden/web-vault/react/layouts/nav-tree";
import { WebSideNav } from "@bitwarden/web-vault/react/layouts/web-side-nav";
import { TaxIdWarningComponent } from "@bitwarden/web-vault/app/billing/warnings/components";

import { ProviderWarningsService } from "../../billing/providers/warnings/services";

/** `provider.canManageUsers || provider.canAccessEventLogs` (`showManageTab`). */
export function providerLayoutAccess(provider: Provider) {
  return {
    businessUnit: provider.providerType === ProviderType.BusinessUnit,
    enabled: provider.enabled,
    manage: provider.canManageUsers || provider.canAccessEventLogs,
    useEvents: provider.useEvents,
    admin: provider.isProviderAdmin,
  };
}

/**
 * React port of `ProvidersLayoutComponent` (`providers-layout`), the u27 handoff: logo by provider
 * type, the clients item with its disabled-provider warning icon, the Manage/Billing/Settings
 * gates, the tax-id banner, and the suspended-provider dialog while the layout is mounted.
 */
export function ProvidersLayout({ children }: { children?: ReactNode }) {
  const { providerId } = useParams();
  const userId = useActiveUserId();
  const providerService = useService(ProviderService);
  const warnings = useService(ProviderWarningsService);

  const provider$ = useMemo(
    () => (userId == null ? EMPTY : providerService.get$(providerId, userId)),
    [providerService, providerId, userId],
  );
  const provider = useObservable<Provider | undefined>(provider$, undefined);

  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- shows the suspended dialog as a side effect, torn down on unmount.
    const subscription = provider$
      .pipe(switchMap((p) => warnings.showProviderSuspendedDialog$(p)))
      .subscribe();
    return () => subscription.unsubscribe();
  }, [provider$, warnings]);

  const entries = useMemo(
    () => (provider == null ? [] : providerNavigation(provider.id, providerLayoutAccess(provider))),
    [provider],
  );
  const getTaxIdWarning$ = useMemo(
    () => () => provider$.pipe(switchMap((p) => warnings.getTaxIdWarning$(p))),
    [provider$, warnings],
  );

  return (
    <LayoutShell
      sideNav={
        provider && (
          <WebSideNav
            variant="secondary"
            logo={
              <LayoutLogo
                logo={
                  provider.providerType === ProviderType.BusinessUnit
                    ? BusinessUnitPortalLogo
                    : ProviderPortalLogo
                }
                labelKey="providerPortal"
                route={`/providers/${provider.id}`}
              />
            }
          >
            <NavTree entries={entries} />
          </WebSideNav>
        )
      }
      banner={
        provider && (
          <AngularComponentHost
            component={TaxIdWarningComponent}
            inputs={{
              subscriber: { type: "provider", data: provider },
              getWarning$: getTaxIdWarning$,
            }}
            outputs={{ billingAddressUpdated: () => warnings.refreshTaxIdWarning() }}
          />
        )
      }
    >
      {children}
    </LayoutShell>
  );
}
