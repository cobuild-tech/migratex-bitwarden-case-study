import { useEffect, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { UserId } from "@bitwarden/common/types/guid";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { ToastService } from "@bitwarden/react-components";
import { Button, DialogService, Icon, IconButton } from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";

/** React route port of the Key Connector `RemovePasswordComponent`. */
export function RemovePasswordPage() {
  const { t } = useI18n();
  const navigate = useNavigate();

  const accountService = useService(AccountService);
  const dialogService = useService(DialogService);
  const i18nService = useService(I18nService);
  const keyConnectorService = useService(KeyConnectorService);
  const logService = useService(LogService);
  const organizationApiService = useService(OrganizationApiServiceAbstraction);
  const syncService = useService(SyncService);
  const toastService = useService(ToastService);

  const [loading, setLoading] = useState(true);
  const [organization, setOrganization] = useState<Organization>();
  const [keyConnectorHostName, setKeyConnectorHostName] = useState("");
  const activeUserId = useRef<UserId | undefined>(undefined);

  const init = async () => {
    const activeAccount = await firstValueFrom(accountService.activeAccount$);
    if (activeAccount == null) {
      logService.info(
        "[Key Connector remove password] No active account found, redirecting to login.",
      );
      await navigate(["/"]);
      return;
    }
    activeUserId.current = activeAccount.id;

    await syncService.fullSync(false);

    const managingOrganization = await keyConnectorService.getManagingOrganization(
      activeAccount.id,
    );
    if (managingOrganization == null) {
      logService.info(
        "[Key Connector remove password] No organization found, redirecting to login.",
      );
      await navigate(["/"]);
      return;
    }

    setOrganization(managingOrganization);
    setKeyConnectorHostName(Utils.getHostname(managingOrganization.keyConnectorUrl));
    setLoading(false);
  };
  const initRef = useRef(init);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void initRef.current();
  }, []);

  const handleActionError = (error: unknown) => {
    const message = error instanceof ErrorResponse || error instanceof Error ? error.message : "";
    toastService.showToast({
      variant: "error",
      title: i18nService.t("errorOccurred"),
      message,
    });
  };

  const convert = async () => {
    if (!organization || !activeUserId.current) return;

    try {
      await keyConnectorService.migrateUser(organization.keyConnectorUrl, activeUserId.current);
      toastService.showToast({
        variant: "success",
        message: i18nService.t("organizationVerified"),
      });
      await navigate(["/"]);
    } catch (error) {
      handleActionError(error);
    }
  };

  const leave = async () => {
    if (!organization) return;

    const confirmed = await dialogService.openSimpleDialog({
      title: { key: "leaveOrganization" },
      content: { key: "leaveOrganizationContent" },
      type: "warning",
      acceptButtonText: { key: "leaveNow" },
      cancelButtonText: { key: "cancel" },
    });
    if (!confirmed) return;

    try {
      await organizationApiService.leave(organization.id);
      toastService.showToast({
        variant: "success",
        message: i18nService.t("leftOrganization"),
      });
      await navigate(["/"]);
    } catch (error) {
      handleActionError(error);
    }
  };

  if (loading || !organization) {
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
      <p>{t("removeMasterPasswordForOrgUserKeyConnector")}</p>
      <p className="tw-mb-0 tw-font-bold">{t("organization")}</p>
      <p className="tw-mb-6">{organization.name}</p>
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
        <Button type="button" buttonType="primary" block action={convert}>
          {t("continueWithLogIn")}
        </Button>
        <Button type="button" buttonType="secondary" block action={leave}>
          {t("doNotContinue")}
        </Button>
      </div>
    </>
  );
}
