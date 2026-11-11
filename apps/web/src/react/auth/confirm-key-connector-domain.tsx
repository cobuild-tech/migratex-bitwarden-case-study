import { useEffect, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { LogoutService } from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { KeyConnectorApiService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector-api.service";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { SyncService } from "@bitwarden/common/platform/sync";
import { UserId } from "@bitwarden/common/types/guid";
import { AnonLayoutWrapperDataService, ToastService } from "@bitwarden/components";
import { Button, Icon, IconButton } from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";
import { RouterService } from "@bitwarden/web-vault/app/core";

/** React route port of the web Key Connector domain-confirmation flow. */
export function ConfirmKeyConnectorDomainPage() {
  const { t } = useI18n();
  const navigate = useNavigate();

  const accountService = useService(AccountService);
  const anonLayoutWrapperDataService = useService(AnonLayoutWrapperDataService);
  const i18nService = useService(I18nService);
  const keyConnectorApiService = useService(KeyConnectorApiService);
  const keyConnectorService = useService(KeyConnectorService);
  const logService = useService(LogService);
  const logoutService = useService(LogoutService);
  const messagingService = useService(MessagingService);
  const organizationInviteService = useService(OrganizationInviteService);
  const routerService = useService(RouterService);
  const syncService = useService(SyncService);
  const toastService = useService(ToastService);

  const [loading, setLoading] = useState(true);
  const [keyConnectorHostName, setKeyConnectorHostName] = useState("");
  const [organizationName, setOrganizationName] = useState<string>();
  const userId = useRef<UserId | undefined>(undefined);

  const getOrganizationName = async (organizationSsoIdentifier: string) => {
    try {
      const details =
        await keyConnectorApiService.getConfirmationDetails(organizationSsoIdentifier);
      return details.organizationName;
    } catch (error) {
      // Old self-hosted servers may not expose confirmation details yet.
      logService.warning(
        `[ConfirmKeyConnectorDomainComponent] Unable to get key connector confirmation details for organizationSsoIdentifier ${organizationSsoIdentifier}:`,
        error,
      );
      return undefined;
    }
  };

  const init = async () => {
    try {
      userId.current = await firstValueFrom(getUserId(accountService.activeAccount$));
    } catch {
      // There is no user id with which to call LogoutService, so preserve the source message path.
      logService.info("[confirm-key-connector-domain] no active account");
      messagingService.send("logout", { logoutReason: "keyConnectorError" });
      return;
    }

    const confirmation = await firstValueFrom(
      keyConnectorService.requiresDomainConfirmation$(userId.current),
    );
    if (confirmation == null) {
      logService.info("[confirm-key-connector-domain] missing required parameters");
      await logoutService.logout(userId.current, "keyConnectorError");
      return;
    }

    const name = await getOrganizationName(confirmation.organizationSsoIdentifier);
    setOrganizationName(name);
    if (name == null) {
      anonLayoutWrapperDataService.setAnonLayoutWrapperData({
        pageTitle: { key: "verifyYourDomainToLogin" },
      });
    }

    setKeyConnectorHostName(Utils.getHostname(confirmation.keyConnectorUrl));
    setLoading(false);
  };
  const initRef = useRef(init);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void initRef.current();
  }, []);

  const confirm = async () => {
    if (!userId.current) return;

    await keyConnectorService.convertNewSsoUserToKeyConnector(userId.current);
    toastService.showToast({
      variant: "success",
      message: i18nService.t(organizationName ? "organizationVerified" : "domainVerified"),
    });
    toastService.showToast({
      variant: "success",
      message: i18nService.t("inviteAccepted"),
    });
    await syncService.fullSync(true);
    messagingService.send("loggedIn");

    // Conversion accepts a stashed invite server-side. Clear only that invite's redirect; an
    // unrelated login deep link must survive.
    if ((await organizationInviteService.getOrganizationInvite()) != null) {
      await routerService.getAndClearLoginRedirectUrl();
      await organizationInviteService.clearOrganizationInvite();
    }

    await navigate(["/"]);
  };

  const cancel = async () => {
    if (!userId.current) return;
    await logoutService.logout(userId.current, "userInitiated");
  };

  if (loading) {
    return (
      <div className="tw-text-center">
        <Icon
          name="bwi-spinner"
          className="bwi-spin bwi-2x tw-text-muted"
          ariaLabel={t("loading")}
        />
      </div>
    );
  }

  return (
    <>
      {organizationName ? (
        <>
          <p>{t("confirmKeyConnectorOrganizationUserDescription")}</p>
          <p className="tw-mb-0 tw-font-bold">{t("organization")}</p>
          <p className="tw-mb-6">{organizationName}</p>
        </>
      ) : (
        <p>{t("verifyYourDomainDescription")}</p>
      )}

      <p className="tw-mb-0 tw-inline-flex tw-items-center tw-font-bold">
        {t("domain")}
        <IconButton
          type="button"
          icon="bwi-info-circle"
          label={t("keyConnectorDomainTooltip")}
          tooltipPosition="above-center"
          size="small"
        />
      </p>
      <p className="tw-mb-6 tw-font-mono">{keyConnectorHostName}</p>

      <div className="tw-flex tw-flex-col tw-gap-2">
        <Button type="button" buttonType="primary" block action={confirm}>
          {t("continueWithLogIn")}
        </Button>
        <Button type="button" buttonType="secondary" block action={cancel}>
          {t("doNotContinue")}
        </Button>
      </div>
    </>
  );
}
