import { firstValueFrom } from "rxjs";

import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import {
  Button,
  DialogService,
  Link,
  SimpleDialog,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import {
  LeaveConfirmationDialogParams,
  LeaveConfirmationDialogResult,
  LeaveConfirmationDialogResultType,
} from "../components/vault-items-transfer/leave-confirmation-dialog.types";
import {
  TransferItemsDialogParams,
  TransferItemsDialogResult,
  TransferItemsDialogResultType,
} from "../components/vault-items-transfer/transfer-items-dialog.types";

export const TRANSFER_OWNERSHIP_HELP_URL = "https://bitwarden.com/help/transfer-ownership/";

function useOpenLearnMore() {
  const platformUtils = useService(PlatformUtilsService);
  return (event: { preventDefault(): void }) => {
    event.preventDefault();
    platformUtils.launchUri(TRANSFER_OWNERSHIP_HELP_URL);
  };
}

/** React port of `TransferItemsDialogComponent`. Closes with Accepted or Declined. */
export function TransferItemsDialog() {
  const { t } = useI18n();
  const { organizationName } = useDialogData<TransferItemsDialogParams>();
  const ref = useDialogRef<TransferItemsDialogResultType>();
  const openLearnMore = useOpenLearnMore();

  return (
    <SimpleDialog
      hideIcon
      title={t("transferItemsToOrganizationTitle", organizationName)}
      content={
        <>
          <p>
            {t("transferItemsToOrganizationDescription", organizationName)}{" "}
            <Link
              href="#"
              onClick={openLearnMore}
              endIcon="bwi-external-link"
              aria-label={t("openTransferItemsHelpArticle")}
            >
              {t("learnMore")}
            </Link>
          </p>
          <p className="tw-mb-0">{t("transferItemsToOrganizationAction")}</p>
        </>
      }
      footer={
        <>
          <Button
            buttonType="primary"
            onClick={(): void => void ref.close(TransferItemsDialogResult.Accepted)}
          >
            {t("acceptTransfer")}
          </Button>
          <Link
            as="button"
            type="button"
            linkType="primary"
            className="tw-mt-1 tw-self-center tw-text-sm"
            onClick={(): void => void ref.close(TransferItemsDialogResult.Declined)}
          >
            {t("declineAndLeave")}
          </Link>
        </>
      }
    />
  );
}

/** React port of `LeaveConfirmationDialogComponent`. Closes with Confirmed or Back. */
export function LeaveConfirmationDialog() {
  const { t } = useI18n();
  const { organizationName } = useDialogData<LeaveConfirmationDialogParams>();
  const ref = useDialogRef<LeaveConfirmationDialogResultType>();
  const openLearnMore = useOpenLearnMore();

  return (
    <SimpleDialog
      icon={
        <i
          className="bwi bwi-exclamation-triangle tw-text-warning tw-text-3xl"
          aria-hidden="true"
        />
      }
      title={t("leaveConfirmationDialogTitle")}
      content={
        <>
          <p>{t("leaveConfirmationDialogContentOne")}</p>
          <p className="tw-mb-0">{t("leaveConfirmationDialogContentTwo")}</p>
        </>
      }
      footer={
        <>
          <Button
            buttonType="danger"
            onClick={(): void => void ref.close(LeaveConfirmationDialogResult.Confirmed)}
          >
            {t("leaveConfirmationDialogConfirmButton", organizationName)}
          </Button>
          <Button
            buttonType="secondary"
            onClick={(): void => void ref.close(LeaveConfirmationDialogResult.Back)}
          >
            {t("goBack")}
          </Button>
          <Link href="#" onClick={openLearnMore} className="tw-self-center tw-text-sm">
            {t("howToManageMyVault")}
            <i className="bwi bwi-external-link tw-ml-1" aria-hidden="true" />
          </Link>
        </>
      }
    />
  );
}

/** `TransferItemsDialogComponent.open`: centered, not closable by Escape or backdrop. */
export function openTransferItemsDialog(
  dialogService: DialogService,
  data: TransferItemsDialogParams,
): Promise<TransferItemsDialogResultType | undefined> {
  const ref = dialogService.open<TransferItemsDialogResultType, TransferItemsDialogParams>(
    TransferItemsDialog,
    { data, centerPosition: true, disableClose: true },
  );
  return firstValueFrom(ref.closed);
}

/** `LeaveConfirmationDialogComponent.open`: centered, not closable by Escape or backdrop. */
export function openLeaveConfirmationDialog(
  dialogService: DialogService,
  data: LeaveConfirmationDialogParams,
): Promise<LeaveConfirmationDialogResultType | undefined> {
  const ref = dialogService.open<LeaveConfirmationDialogResultType, LeaveConfirmationDialogParams>(
    LeaveConfirmationDialog,
    { data, centerPosition: true, disableClose: true },
  );
  return firstValueFrom(ref.closed);
}
