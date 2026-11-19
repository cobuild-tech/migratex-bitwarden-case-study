import { Router } from "@angular/router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { filter, firstValueFrom, map } from "rxjs";

import { AuthRequestServiceAbstraction } from "@bitwarden/auth/common";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { MessageListener } from "@bitwarden/common/platform/messaging";
import { StateProvider } from "@bitwarden/common/platform/state";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { Banner, Link } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { OrganizationFreeTrialWarning } from "../../../../react/billing/billing-warnings";
import { VerifyEmail } from "../../../../react/settings/account";
import {
  VaultBannersService,
  VisibleVaultBanner,
} from "../vault-banners/services/vault-banners.service";

/**
 * `VaultBannersService` is provided by `app-vault-banners` itself (component providers), not
 * by the root injector, so the React port builds its own instance from the root services.
 */
function useVaultBannersService(): VaultBannersService {
  const accountService = useService(AccountService);
  const stateProvider = useService(StateProvider);
  const billing = useService(BillingAccountProfileStateService);
  const platformUtils = useService(PlatformUtilsService);
  const sync = useService(SyncService);
  const authRequests = useService(AuthRequestServiceAbstraction);
  return useMemo(
    () =>
      new VaultBannersService(
        accountService,
        stateProvider,
        billing,
        platformUtils,
        sync,
        authRequests,
      ),
    [accountService, stateProvider, billing, platformUtils, sync, authRequests],
  );
}

/** Which banners to show, in the Angular order (`determineVisibleBanners`). */
export async function determineVisibleBanners(
  service: Pick<
    VaultBannersService,
    | "shouldShowUpdateBrowserBanner"
    | "shouldShowVerifyEmailBanner"
    | "shouldShowPendingAuthRequestBanner"
  >,
  userId: Parameters<VaultBannersService["dismissBanner"]>[0],
): Promise<VisibleVaultBanner[]> {
  const showBrowserOutdated = await service.shouldShowUpdateBrowserBanner(userId);
  const showVerifyEmail = await service.shouldShowVerifyEmailBanner(userId);
  const showPendingAuthRequest = await service.shouldShowPendingAuthRequestBanner(userId);
  return [
    showBrowserOutdated ? VisibleVaultBanner.OutdatedBrowser : null,
    showVerifyEmail ? VisibleVaultBanner.VerifyEmail : null,
    showPendingAuthRequest ? VisibleVaultBanner.PendingAuthRequest : null,
  ].filter((banner): banner is VisibleVaultBanner => banner !== null);
}

export type VaultBannersProps = {
  organizations?: Organization[];
  /** Tests inject a stub; the page leaves it unset. */
  service?: VaultBannersService;
};

/** React port of `VaultBannersComponent` (`app-vault-banners`). */
export function VaultBanners({ organizations = [], service }: VaultBannersProps) {
  const { t } = useI18n();
  // React navigation has no `state`; the payment page reads `launchPaymentModalAutomatically` from it.
  const router = useService(Router);
  const accountService = useService(AccountService);
  const messageListener = useService(MessageListener);
  const ownService = useVaultBannersService();
  const bannerService = service ?? ownService;
  const [visible, setVisible] = useState<VisibleVaultBanner[]>([]);

  const refresh = useCallback(async () => {
    const userId = await firstValueFrom(accountService.activeAccount$.pipe(map((a) => a?.id)));
    if (!userId) {
      return;
    }
    setVisible(await determineVisibleBanners(bannerService, userId));
  }, [accountService, bannerService]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Auth request messages show the banner at once (the Angular constructor subscription).
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax
    const sub = messageListener.allMessages$
      .pipe(filter((message: { command: string }) => message.command === "openLoginApproval"))
      .subscribe(() =>
        setVisible((current) =>
          current.includes(VisibleVaultBanner.PendingAuthRequest)
            ? current
            : [...current, VisibleVaultBanner.PendingAuthRequest],
        ),
      );
    return () => sub.unsubscribe();
  }, [messageListener]);

  const dismiss = async (banner: VisibleVaultBanner) => {
    const userId = await firstValueFrom(accountService.activeAccount$.pipe(map((a) => a?.id)));
    if (!userId) {
      return;
    }
    await bannerService.dismissBanner(userId, banner);
    await refresh();
  };

  const navigateToPaymentMethod = (organizationId: string) =>
    router.navigate(["organizations", organizationId, "billing", "payment-details"], {
      state: { launchPaymentModalAutomatically: true },
    });

  return (
    <>
      {organizations.map((organization) => (
        <OrganizationFreeTrialWarning
          key={organization.id}
          organization={organization}
          includeOrganizationNameInMessaging
          onClick={() => void navigateToPaymentMethod(organization.id)}
        />
      ))}

      {visible.includes(VisibleVaultBanner.OutdatedBrowser) && (
        <Banner
          id="update-browser-banner"
          variant="warning"
          onDismiss={() => void dismiss(VisibleVaultBanner.OutdatedBrowser)}
        >
          {t("updateBrowserDesc")}{" "}
          <Link
            linkType="secondary"
            target="_blank"
            href="https://browser-update.org/update-browser.html"
            rel="noreferrer noopener"
          >
            {t("updateBrowser")}
          </Link>
        </Banner>
      )}

      {visible.includes(VisibleVaultBanner.PendingAuthRequest) && (
        <Banner
          id="pending-auth-request-banner"
          variant="primary"
          icon="bwi-info-circle"
          onDismiss={() => void dismiss(VisibleVaultBanner.PendingAuthRequest)}
        >
          {t("youHaveAPendingLoginRequest")}{" "}
          <Link linkType="secondary" href="#/settings/security/device-management">
            {t("reviewLoginRequest")}
          </Link>
        </Banner>
      )}

      {visible.includes(VisibleVaultBanner.VerifyEmail) && (
        <div id="verify-email-banner">
          <VerifyEmail
            onDismiss={() => void dismiss(VisibleVaultBanner.VerifyEmail)}
            onVerified={() => void dismiss(VisibleVaultBanner.VerifyEmail)}
          />
        </div>
      )}
    </>
  );
}
