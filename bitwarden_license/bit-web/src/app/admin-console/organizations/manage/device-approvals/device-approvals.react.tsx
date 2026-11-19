import { formatDate } from "@angular/common";
import { useCallback, useEffect, useRef, useState } from "react";

import { DevicesIcon } from "@bitwarden/assets/svg";
import { OrganizationAuthRequestService } from "@bitwarden/bit-common/admin-console/auth-requests/organization-auth-request.service";
import { PendingAuthRequestWithFingerprintView } from "@bitwarden/bit-common/admin-console/auth-requests/pending-auth-request-with-fingerprint.view";
import { PendingAuthRequestView } from "@bitwarden/bit-common/admin-console/auth-requests/pending-auth-request.view";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  IconButton,
  Menu,
  MenuItem,
  MenuTrigger,
  Spinner,
  StatusLockup,
  Svg,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
  ToastService,
} from "@bitwarden/react-components";
import { useI18n, useParams, useService } from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

/** React port of the organization device-approval request page. */
export function DeviceApprovalsPage() {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const { organizationId: organizationIdParam } = useParams();
  const organizationId = organizationIdParam as OrganizationId | undefined;
  const authRequests = useService(OrganizationAuthRequestService);
  const log = useService(LogService);
  const validation = useService(ValidationService);
  const toast = useService(ToastService);

  const [requests, setRequests] = useState<PendingAuthRequestWithFingerprintView[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionInProgress, setActionInProgress] = useState(false);
  const actionInProgressRef = useRef(false);
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    if (!organizationId) return;
    const sequence = ++loadSequence.current;
    setLoading(true);
    try {
      const values = await authRequests.listPendingRequestsWithFingerprint(organizationId);
      if (sequence === loadSequence.current) setRequests(values);
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [authRequests, organizationId]);

  useEffect(() => {
    void load();
    return () => {
      loadSequence.current++;
    };
  }, [load]);

  const runAction = async (
    action: () => Promise<void>,
    message: string,
    variant: "success" | "error",
  ) => {
    if (actionInProgressRef.current) return;
    actionInProgressRef.current = true;
    setActionInProgress(true);
    try {
      await action();
      void load();
      toast.showToast({ variant, message });
    } catch (error: unknown) {
      log.error(String(error));
      validation.showError(error);
    } finally {
      actionInProgressRef.current = false;
      setActionInProgress(false);
    }
  };

  const approveRequest = (request: PendingAuthRequestView) => {
    if (!organizationId) return;
    void runAction(
      () => authRequests.approvePendingRequest(organizationId, request),
      t("loginRequestApproved"),
      "success",
    );
  };

  const denyRequest = (requestId: string) => {
    if (!organizationId) return;
    void runAction(
      () => authRequests.denyPendingRequests(organizationId, requestId),
      t("loginRequestDenied"),
      "error",
    );
  };

  const approveAllRequests = () => {
    if (!organizationId || requests.length === 0) return;
    void runAction(
      () => authRequests.approvePendingRequests(organizationId, requests),
      t("allLoginRequestsApproved"),
      "success",
    );
  };

  const denyAllRequests = () => {
    if (!organizationId || requests.length === 0) return;
    void runAction(
      () => authRequests.denyPendingRequests(organizationId, ...requests.map(({ id }) => id)),
      t("allLoginRequestsDenied"),
      "error",
    );
  };

  const bulkMenu = (
    <Menu ariaLabel={t("options")}>
      <MenuItem
        disabled={actionInProgress}
        start={<i className="bwi bwi-fw bwi-check" aria-hidden="true" />}
        onClick={approveAllRequests}
      >
        {t("approveAllRequests")}
      </MenuItem>
      <MenuItem
        disabled={actionInProgress}
        variant="danger"
        start={<i className="bwi bwi-fw bwi-close" aria-hidden="true" />}
        onClick={denyAllRequests}
      >
        {t("denyAllRequests")}
      </MenuItem>
    </Menu>
  );

  return (
    <>
      <WebHeader
        title={t("deviceApprovals")}
        titleSuffix={
          loading || actionInProgress ? (
            <>
              <Spinner className="tw-text-muted" aria-hidden="true" />
              <span className="tw-sr-only">{t("loading")}</span>
            </>
          ) : undefined
        }
      />

      <p>{t("deviceApprovalsDesc")}</p>

      <Table
        data={requests}
        header={
          <tr>
            <TableHeaderCell>{t("member")}</TableHeaderCell>
            <TableHeaderCell>{t("deviceInfo")}</TableHeaderCell>
            <TableHeaderCell>{t("time")}</TableHeaderCell>
            <TableHeaderCell className="tw-w-10">
              <MenuTrigger menu={bulkMenu}>
                <IconButton type="button" icon="bwi-ellipsis-v" size="small" label={t("options")} />
              </MenuTrigger>
            </TableHeaderCell>
          </tr>
        }
      >
        {(rows) =>
          rows.map((request) => (
            <TableRow key={request.id} alignContent="top">
              <TableCell className="tw-flex-col">
                <div>{request.email}</div>
                <code className="tw-text-sm">{request.fingerprintPhrase}</code>
              </TableCell>
              <TableCell className="tw-flex-col">
                <div>{request.requestDeviceType}</div>
                <div className="tw-text-sm">{request.requestIpAddress}</div>
              </TableCell>
              <TableCell className="tw-flex-col tw-text-muted">
                {formatDate(request.creationDate, "medium", i18n.translationLocale)}
              </TableCell>
              <TableCell className="tw-align-middle">
                <MenuTrigger
                  menu={
                    <Menu ariaLabel={t("options")}>
                      <MenuItem
                        disabled={actionInProgress}
                        start={<i className="bwi bwi-fw bwi-check" aria-hidden="true" />}
                        onClick={() => approveRequest(request)}
                      >
                        {t("approveRequest")}
                      </MenuItem>
                      <MenuItem
                        disabled={actionInProgress}
                        variant="danger"
                        start={<i className="bwi bwi-fw bwi-close" aria-hidden="true" />}
                        onClick={() => denyRequest(request.id)}
                      >
                        {t("denyRequest")}
                      </MenuItem>
                    </Menu>
                  }
                >
                  <IconButton
                    type="button"
                    icon="bwi-ellipsis-v"
                    size="small"
                    label={t("options")}
                  />
                </MenuTrigger>
              </TableCell>
            </TableRow>
          ))
        }
      </Table>

      {!loading && requests.length === 0 && (
        <StatusLockup
          className="tw-text-main"
          graphic={<Svg content={DevicesIcon} />}
          title={t("noDeviceRequests")}
          description={t("noDeviceRequestsDesc")}
        />
      )}
    </>
  );
}
