import { firstValueFrom } from "rxjs";

import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { StateProvider } from "@bitwarden/common/platform/state";
import { CipherId, EmergencyAccessId, UserId } from "@bitwarden/common/types/guid";
import { CipherSdkService } from "@bitwarden/common/vault/abstractions/cipher-sdk.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { AttachmentView } from "@bitwarden/common/vault/models/view/attachment.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { IconButton, ToastService } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import {
  isCipherAdminGetAttachmentDownloadUrlError,
  isCipherGetAttachmentDownloadUrlError,
} from "@bitwarden/sdk-internal";

type DownloadOptions = { asAdmin?: boolean; emergencyAccessId?: EmergencyAccessId };

export type AttachmentDownloadParams = {
  attachment: AttachmentView;
  cipher: CipherView;
  emergencyAccessId?: EmergencyAccessId;
  admin?: boolean;
};

export type AttachmentDownloadServices = {
  i18nService: I18nService;
  fileDownloadService: FileDownloadService;
  toastService: Pick<ToastService, "showToast">;
  stateProvider: Pick<StateProvider, "activeUserId$">;
  cipherService: Pick<CipherService, "getDecryptedAttachmentBuffer">;
  cipherSdkService: Pick<CipherSdkService, "getAttachmentDownloadUrl">;
};

/**
 * `DownloadAttachmentComponent.download` as a plain function. Decryption goes through the
 * existing `CipherService`; nothing is decrypted or logged here.
 */
export async function downloadAttachment(
  services: AttachmentDownloadServices,
  { attachment, cipher, emergencyAccessId, admin = false }: AttachmentDownloadParams,
): Promise<void> {
  const showErrorToast = () =>
    services.toastService.showToast({
      variant: "error",
      message: services.i18nService.t("errorOccurred"),
    });

  if (!attachment.id || !attachment.fileName) {
    showErrorToast();
    return;
  }
  const userId = await firstValueFrom(services.stateProvider.activeUserId$);
  if (!userId) {
    showErrorToast();
    return;
  }

  const options: DownloadOptions | undefined = admin
    ? { asAdmin: true }
    : emergencyAccessId
      ? { emergencyAccessId }
      : undefined;

  let url: string | undefined;
  try {
    url = await services.cipherSdkService.getAttachmentDownloadUrl(
      cipher.id as CipherId,
      attachment.id,
      userId as UserId,
      options,
    );
  } catch (e) {
    if (
      (isCipherAdminGetAttachmentDownloadUrlError(e) || isCipherGetAttachmentDownloadUrlError(e)) &&
      e.variant === "NotFound"
    ) {
      url = attachment.url;
    } else {
      throw e;
    }
  }
  if (!url) {
    showErrorToast();
    return;
  }

  const response = await fetch(new Request(url, { cache: "no-store" }));
  if (response.status !== 200) {
    showErrorToast();
    return;
  }

  try {
    const decBuf = await services.cipherService.getDecryptedAttachmentBuffer(
      cipher.id as CipherId,
      attachment,
      response,
      userId as UserId,
      // Emergency access forces legacy decryption.
      Boolean(emergencyAccessId),
    );
    services.fileDownloadService.download({
      fileName: attachment.fileName,
      blobData: decBuf as BlobPart,
    });
  } catch {
    showErrorToast();
  }
}

export type DownloadAttachmentProps = AttachmentDownloadParams & {
  /** Kept for parity with the Angular input; the Angular component does not read it either. */
  checkPwReprompt?: boolean;
};

/** React port of `app-download-attachment`. Hidden for attachments that failed to decrypt. */
export function DownloadAttachment({
  attachment,
  cipher,
  emergencyAccessId,
  admin = false,
}: DownloadAttachmentProps) {
  const { t } = useI18n();
  const services: AttachmentDownloadServices = {
    i18nService: useService(I18nService),
    fileDownloadService: useService(FileDownloadService),
    toastService: useService(ToastService),
    stateProvider: useService(StateProvider),
    cipherService: useService(CipherService),
    cipherSdkService: useService(CipherSdkService),
  };

  if (attachment.hasDecryptionError) {
    return null;
  }
  return (
    <IconButton
      type="button"
      icon="bwi-download"
      buttonType="primaryGhost"
      size="small"
      label={t("downloadAttachmentName", attachment.fileName)}
      action={() => downloadAttachment(services, { attachment, cipher, emergencyAccessId, admin })}
    />
  );
}
