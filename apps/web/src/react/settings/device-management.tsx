import { useEffect, useState } from "react";
import { firstValueFrom } from "rxjs";

import { AuthRequestServiceAbstraction } from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DeviceManagementComponentServiceAbstraction } from "@bitwarden/angular/auth/device-management/device-management-component.service.abstraction";
import { getDeviceLastActivityDateI18nKey } from "@bitwarden/angular/auth/device-management/utils/get-device-last-activity-date-i18n-key.func";
import { DevicesServiceAbstraction } from "@bitwarden/common/auth/abstractions/devices/devices.service.abstraction";
import { DevicePendingAuthRequest } from "@bitwarden/common/auth/abstractions/devices/responses/device.response";
import { DeviceView } from "@bitwarden/common/auth/abstractions/devices/views/device.view";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { PendingAuthRequestsStateService } from "@bitwarden/common/auth/services/auth-request-answering/pending-auth-requests.state";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { DeviceType, DeviceTypeMetadata } from "@bitwarden/common/enums";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import {
  Badge,
  Button,
  Dialog,
  DialogService,
  Icon,
  Item,
  ItemContent,
  ItemGroup,
  Spinner,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { LogService } from "@bitwarden/logging";

type DeviceRow = {
  id: string;
  displayName: string;
  firstLogin: Date;
  icon: string;
  isCurrentDevice: boolean;
  isTrusted: boolean;
  pendingAuthRequest: DevicePendingAuthRequest | null;
  recentlyActiveText: string;
};
const deviceIcon = (type: DeviceType): string => {
  const icons: Record<string, string> = {
    webApp: "bwi-browser",
    desktop: "bwi-desktop",
    mobile: "bwi-mobile",
    cli: "bwi-cli",
    extension: "bwi-puzzle",
    sdk: "bwi-desktop",
  };
  return icons[DeviceTypeMetadata[type]?.category] ?? "bwi-desktop";
};

function LoginApprovalDialog() {
  const { t } = useI18n();
  const { notificationId } = useDialogData<{ notificationId: string }>();
  const ref = useDialogRef<boolean>();
  const api = useService(ApiService);
  const accounts = useService(AccountService);
  const authRequests = useService(AuthRequestServiceAbstraction);
  const devices = useService(DevicesServiceAbstraction);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const validation = useService(ValidationService);
  const [request, setRequest] = useState<Awaited<ReturnType<ApiService["getAuthRequest"]>> | null>(
    null,
  );
  const [email, setEmail] = useState("");
  const [fingerprint, setFingerprint] = useState("");
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const next = await api.getAuthRequest(notificationId);
        const account = await firstValueFrom(accounts.activeAccount$);
        if (!next || !account?.email || !active) return;
        setRequest(next);
        setEmail(account.email);
        setFingerprint(
          await authRequests.getFingerprintPhrase(
            account.email,
            Utils.fromB64ToArray(next.publicKey),
          ),
        );
      } catch (caught) {
        validation.showError(caught);
        log.error("LoginApprovalDialog: getAuthRequest error", caught);
      }
    })();
    return () => {
      active = false;
    };
  }, [accounts, api, authRequests, log, notificationId, validation]);
  const respond = async (approve: boolean) => {
    if (!request) return;
    const fresh = await api.getAuthRequest(notificationId);
    if (fresh.requestApproved || fresh.responseDate != null) {
      toast.showToast({ variant: "info", message: t("thisRequestIsNoLongerValid") });
    } else {
      const response = await authRequests.approveOrDenyAuthRequest(approve, request);
      toast.showToast({
        variant: response.requestApproved ? "success" : "info",
        message: response.requestApproved
          ? t(
              "loginRequestApprovedForEmailOnDevice",
              email,
              devices.getReadableDeviceTypeName(response.requestDeviceTypeValue),
            )
          : t("youDeniedLoginAttemptFromAnotherDevice"),
      });
    }
    await ref.close(approve);
  };
  return (
    <Dialog
      title={t("loginRequest")}
      footer={
        <>
          <Button
            type="button"
            buttonType="primary"
            disabled={!request}
            action={() => respond(true)}
          >
            {t("confirmAccess")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            disabled={!request}
            action={() => respond(false)}
          >
            {t("denyAccess")}
          </Button>
        </>
      }
    >
      {!request ? (
        <div className="tw-flex tw-justify-center">
          <Spinner />
        </div>
      ) : (
        <>
          <p>{t("accessAttemptBy", email)}</p>
          <div>
            <strong>{t("fingerprintPhraseHeader")}</strong>
            <p className="tw-text-code">{fingerprint}</p>
          </div>
          <div>
            <strong>{t("deviceType")}</strong>
            <p>{devices.getReadableDeviceTypeName(request.requestDeviceTypeValue)}</p>
          </div>
          <div>
            <strong>{t("location")}</strong>
            <p className="tw-capitalize">
              {request.requestCountryName} ({request.requestIpAddress})
            </p>
          </div>
        </>
      )}
    </Dialog>
  );
}

/** React port of personal device management. */
export function PersonalDeviceManagementPage() {
  const { t } = useI18n();
  const devicesService = useService(DevicesServiceAbstraction);
  const config = useService(ConfigService);
  const componentConfig = useService(DeviceManagementComponentServiceAbstraction);
  const validation = useService(ValidationService);
  const i18n = useService(I18nService);
  const dialogs = useService(DialogService);
  const accounts = useService(AccountService);
  const pending = useService(PendingAuthRequestsStateService);
  const [rows, setRows] = useState<DeviceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showRecentlyActive, setShowRecentlyActive] = useState(false);
  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const recent = await config.getFeatureFlag(FeatureFlag.PM4516_DevicesLastActivityDate);
        const [devices, currentDevice] = await Promise.all([
          firstValueFrom(devicesService.getDevices$()),
          firstValueFrom(devicesService.getCurrentDevice$()),
        ]);
        if (!current || !devices || !currentDevice) return;
        setShowRecentlyActive(recent);
        setRows(
          devices.flatMap((device: DeviceView) => {
            if (!device.id || device.type == null || !device.creationDate) {
              validation.showError(
                new Error(
                  t(
                    !device.id
                      ? "deviceIdMissing"
                      : device.type == null
                        ? "deviceTypeMissing"
                        : "deviceCreationDateMissing",
                  ),
                ),
              );
              return [];
            }
            const last = device.lastActivityDate ? new Date(device.lastActivityDate) : null;
            const activityKey = getDeviceLastActivityDateI18nKey(last);
            return [
              {
                id: device.id,
                displayName: devicesService.getReadableDeviceTypeName(device.type),
                firstLogin: new Date(device.creationDate),
                icon: deviceIcon(device.type),
                isCurrentDevice: device.id === currentDevice.id,
                isTrusted: device.isTrusted ?? false,
                pendingAuthRequest: device.devicePendingAuthRequest ?? null,
                recentlyActiveText: activityKey ? i18n.t(activityKey) : "",
              },
            ];
          }),
        );
      } catch (caught) {
        validation.showError(caught);
      } finally {
        if (current) setLoading(false);
      }
    })();
    return () => {
      current = false;
    };
  }, [config, devicesService, i18n, t, validation]);
  const date = (value: Date) =>
    new Intl.DateTimeFormat(i18n.translationLocale, {
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(value);
  const answer = async (request: DevicePendingAuthRequest | null) => {
    if (!request) return;
    const dialog = dialogs.open(LoginApprovalDialog, { data: { notificationId: request.id } });
    const result = await firstValueFrom(dialog.closed);
    if (typeof result === "boolean") {
      setRows((items) =>
        items.map((item) =>
          item.pendingAuthRequest?.id === request.id ? { ...item, pendingAuthRequest: null } : item,
        ),
      );
      await pending.clear(await firstValueFrom(accounts.activeAccount$.pipe(getUserId)));
    }
  };
  const deviceName = (device: DeviceRow) =>
    device.pendingAuthRequest ? (
      <button
        type="button"
        className="tw-border-0 tw-bg-transparent tw-text-primary-600"
        onClick={() => void answer(device.pendingAuthRequest)}
      >
        {device.displayName}
      </button>
    ) : (
      device.displayName
    );
  if (loading)
    return (
      <div className="tw-flex tw-justify-center tw-p-4">
        <Spinner />
      </div>
    );
  return (
    <>
      {componentConfig.showHeaderInformation() && (
        <div className="tw-mt-6 tw-mb-2 tw-pb-2.5">
          <h1>{t("devices")}</h1>
          <p>{t("deviceListDescriptionTemp")}</p>
        </div>
      )}
      <div className="tw-hidden md:tw-block">
        <Table>
          <thead>
            <TableRow>
              <TableHeaderCell>{t("device")}</TableHeaderCell>
              <TableHeaderCell>
                {t(showRecentlyActive ? "recentlyActive" : "loginStatus")}
              </TableHeaderCell>
              <TableHeaderCell>{t("firstLogin")}</TableHeaderCell>
            </TableRow>
          </thead>
          <tbody>
            {rows.map((device) => (
              <TableRow key={device.id}>
                <TableCell>
                  <div className="tw-flex tw-gap-2 tw-items-center">
                    <Icon name={device.icon as never} />
                    <div>
                      {deviceName(device)}
                      {device.isTrusted && (
                        <div className="tw-text-sm tw-text-muted">{t("trusted")}</div>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="tw-flex tw-gap-1">
                    {device.isCurrentDevice && (
                      <Badge variant="primary">{t("currentSession")}</Badge>
                    )}
                    {device.pendingAuthRequest && (
                      <Badge variant="warning">{t("requestPending")}</Badge>
                    )}
                    {showRecentlyActive &&
                      !device.isCurrentDevice &&
                      !device.pendingAuthRequest &&
                      device.recentlyActiveText}
                  </div>
                </TableCell>
                <TableCell>{date(device.firstLogin)}</TableCell>
              </TableRow>
            ))}
          </tbody>
        </Table>
      </div>
      <div className="md:tw-hidden">
        <ItemGroup>
          {rows.map((device) => (
            <Item key={device.id}>
              <ItemContent>
                <div>
                  <span>{deviceName(device)}</span>
                  <div className="tw-text-sm tw-text-muted">
                    {device.isTrusted && <div>{t("trusted")}</div>}
                    {device.isCurrentDevice && (
                      <Badge variant="primary">{t("currentSession")}</Badge>
                    )}
                    {device.pendingAuthRequest && (
                      <Badge variant="warning">{t("requestPending")}</Badge>
                    )}
                    <div>
                      <strong>{t("firstLogin")}:</strong> {date(device.firstLogin)}
                    </div>
                  </div>
                </div>
              </ItemContent>
            </Item>
          ))}
        </ItemGroup>
      </div>
    </>
  );
}
