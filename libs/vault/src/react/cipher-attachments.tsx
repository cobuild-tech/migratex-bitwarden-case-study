import { useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getOptionalUserId, getUserId } from "@bitwarden/common/auth/services/account.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherData } from "@bitwarden/common/vault/models/data/cipher.data";
import { Cipher } from "@bitwarden/common/vault/models/domain/cipher";
import { AttachmentView } from "@bitwarden/common/vault/models/view/attachment.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import {
  Button,
  Card,
  Dialog,
  DialogService,
  FileUpload,
  IconButton,
  Item,
  ItemAction,
  ItemContent,
  ProgressBar,
  SubmitForm,
  ToastService,
  useDialogData,
  useDialogRef,
  useSubmitForm,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import {
  AttachmentDialogCloseResult,
  AttachmentDialogResult,
  attachmentUploadError,
  attachmentUploadErrorMessage,
} from "./cipher-form-login-data";
import { DownloadAttachment } from "./download-attachment";
import { TruncatedFilename } from "./leaves";

// ---------------------------------------------------------------------------------------------
// Delete attachment
// ---------------------------------------------------------------------------------------------

/** React port of `app-delete-attachment`. */
export function DeleteAttachment({
  cipherId,
  attachment,
  admin = false,
  onDeletionSuccess,
}: {
  cipherId: string;
  attachment: AttachmentView;
  admin?: boolean;
  onDeletionSuccess?: () => void;
}) {
  const { t } = useI18n();
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const ciphers = useService(CipherService);
  const log = useService(LogService);
  const accounts = useService(AccountService);

  const remove = async () => {
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "deleteAttachment" },
      content: { key: "permanentlyDeleteAttachmentConfirmation" },
      type: "warning",
    });
    if (!confirmed) {
      return;
    }
    try {
      const userId = await firstValueFrom(accounts.activeAccount$.pipe(getOptionalUserId));
      if (userId == null) {
        throw new Error("An active user is expected while deleting an attachment.");
      }
      await ciphers.deleteAttachmentWithServer(cipherId, attachment.id!, userId, admin);
      toast.showToast({ variant: "success", title: "", message: t("deletedAttachment") });
      onDeletionSuccess?.();
    } catch (e) {
      log.error(e);
    }
  };

  return (
    <IconButton
      type="button"
      icon="bwi-trash"
      buttonType="dangerGhost"
      size="small"
      className="tw-border-transparent"
      label={t("deleteAttachmentName", attachment.fileName)}
      action={remove}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// Cipher attachments
// ---------------------------------------------------------------------------------------------

export const ATTACHMENT_FORM_ID = "attachmentForm";

export type AttachmentSubmitState = { loading: boolean; disabled: boolean };

export type CipherAttachmentsProps = {
  cipherId: CipherId;
  organizationId?: OrganizationId;
  admin?: boolean;
  /** `submitBtn`: the outside submit button's loading/disabled state. */
  onSubmitStateChange?: (state: AttachmentSubmitState) => void;
  onUploadStarted?: () => void;
  onUploadSuccess?: () => void;
  onUploadFailed?: () => void;
  onRemoveSuccess?: () => void;
  onCloseButtonPress?: () => void;
};

function LoadingReporter({ onChange }: { onChange: (loading: boolean) => void }): null {
  const loading = !!useSubmitForm()?.loading;
  useEffect(() => onChange(loading), [loading, onChange]);
  return null;
}

/** React port of `app-cipher-attachments`. */
export function CipherAttachments({
  cipherId,
  organizationId,
  admin = false,
  onSubmitStateChange,
  onUploadStarted,
  onUploadSuccess,
  onUploadFailed,
  onRemoveSuccess,
  onCloseButtonPress,
}: CipherAttachmentsProps) {
  const { t } = useI18n();
  const ciphers = useService(CipherService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const accounts = useService(AccountService);
  const api = useService(ApiService);
  const organizations = useService(OrganizationService);

  const [organization, setOrganization] = useState<Organization | null>(null);
  const [cipher, setCipher] = useState<CipherView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const domain = useRef<Cipher | null>(null);
  const userIdRef = useRef<UserId | null>(null);

  useEffect(() => {
    if (!cipherId) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const userId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
      userIdRef.current = userId;
      let org: Organization | null = null;
      if (organizationId && userId) {
        const orgs = await firstValueFrom(organizations.organizations$(userId));
        org = orgs.find((o) => o.id === organizationId) || null;
      }
      let found: Cipher | null = null;
      if (userId) {
        if (admin) {
          // Admin uploads skip the local state upsert, so always fetch fresh data.
          const response = await api.getCipherAdmin(cipherId);
          response.edit = true;
          found = new Cipher(new CipherData(response));
        } else {
          found = (await ciphers.get(cipherId, userId)) ?? null;
        }
      }
      const view = found && userId ? await ciphers.decrypt(found, userId) : null;
      if (!cancelled) {
        setOrganization(org);
        domain.current = found;
        if (view) {
          setCipher(view);
        }
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cipherId, organizationId, admin, accounts, organizations, api, ciphers]);

  const disabled = loaded ? file == null && (cipher?.edit ?? true) : false;
  useEffect(() => {
    onSubmitStateChange?.({ loading, disabled });
  }, [loading, disabled, onSubmitStateChange]);

  const submit = async () => {
    // A user who cannot edit gets a "Close" button.
    if (!(cipher?.edit ?? false)) {
      onCloseButtonPress?.();
      return;
    }
    onUploadStarted?.();

    const error = attachmentUploadError(file, cipher?.attachments);
    if (error === "selectFile" || error === "maxFileSize") {
      toast.showToast({ variant: "error", title: t("errorOccurred"), message: t(error) });
      onUploadFailed?.();
      return;
    }
    const userId = userIdRef.current;
    if (!domain.current || !userId || file == null) {
      return;
    }
    if (error) {
      toast.showToast({ variant: "error", title: t("errorOccurred"), message: t(error) });
      onUploadFailed?.();
      return;
    }

    try {
      setUploadProgress(0);
      domain.current = await ciphers.saveAttachmentWithServer(domain.current, file, userId, admin, {
        onProgress: (p: number) => setUploadProgress(p),
      });
      setCipher(await ciphers.decrypt(domain.current, userId));
      setFile(null);
      toast.showToast({ variant: "success", message: t("attachmentSaved") });
      onUploadSuccess?.();
    } catch (e) {
      log.error(e);
      toast.showToast({ variant: "error", message: attachmentUploadErrorMessage(e, t) });
      onUploadFailed?.();
    } finally {
      setUploadProgress(null);
    }
  };

  const removeAttachment = (attachment: AttachmentView) => {
    if (!cipher?.attachments) {
      return;
    }
    const index = cipher.attachments.indexOf(attachment);
    if (index > -1) {
      cipher.attachments.splice(index, 1);
      setCipher(Object.assign(Object.create(Object.getPrototypeOf(cipher)), cipher));
    }
    onRemoveSuccess?.();
  };

  const fixOldAttachment = (attachment: AttachmentView) => async () => {
    const userId = userIdRef.current;
    if (!attachment.id || !userId || !cipher) {
      toast.showToast({ variant: "error", message: t("errorOccurred") });
      return;
    }
    try {
      const updated = await ciphers.upgradeOldCipherAttachments(cipher, userId, attachment.id);
      setCipher(updated);
      toast.showToast({ variant: "success", message: t("attachmentUpdated") });
      onUploadSuccess?.();
    } catch {
      toast.showToast({ variant: "error", message: t("errorOccurred") });
    }
  };

  const downloadAdmin = !!(admin && organization?.canEditAllCiphers);
  const deleteButton = (attachment: AttachmentView) =>
    cipher?.edit ? (
      <ItemAction>
        <DeleteAttachment
          admin={downloadAdmin}
          cipherId={cipher.id}
          attachment={attachment}
          onDeletionSuccess={() => removeAttachment(attachment)}
        />
      </ItemAction>
    ) : null;

  return (
    <>
      <h2 className="tw-sr-only" id="attachments">
        {t("attachments")}
      </h2>
      {cipher?.attachments && (
        <ul aria-labelledby="attachments" className="tw-list-none tw-pl-0">
          {cipher.attachments.map((attachment) => (
            <li key={attachment.id}>
              {!attachment.hasDecryptionError ? (
                <Item
                  end={
                    <>
                      <ItemAction>
                        {attachment.key != null ? (
                          <DownloadAttachment
                            admin={downloadAdmin}
                            cipher={cipher}
                            attachment={attachment}
                          />
                        ) : (
                          <Button
                            type="button"
                            buttonType="primary"
                            size="small"
                            action={fixOldAttachment(attachment)}
                          >
                            {t("fixEncryption")}
                          </Button>
                        )}
                      </ItemAction>
                      {deleteButton(attachment)}
                    </>
                  }
                >
                  <ItemContent
                    secondary={<span data-testid="file-size">{attachment.sizeName}</span>}
                    defaultTrailing={
                      attachment.key == null ? (
                        <i
                          className="bwi bwi-exclamation-triangle bwi-sm tw-text-muted"
                          title={t("fixEncryptionTooltip")}
                          aria-label={t("fixEncryptionTooltip")}
                        />
                      ) : undefined
                    }
                  >
                    <span data-testid="file-name">
                      <TruncatedFilename filename={attachment.fileName ?? ""} />
                    </span>
                  </ItemContent>
                </Item>
              ) : (
                <Item end={deleteButton(attachment)}>
                  <ItemContent>
                    <span data-testid="file-name" title={t("errorCannotDecrypt")}>
                      {t("errorCannotDecrypt")}
                    </span>
                  </ItemContent>
                </Item>
              )}
            </li>
          ))}
        </ul>
      )}
      <SubmitForm id={ATTACHMENT_FORM_ID} noValidate onSubmit={submit}>
        <LoadingReporter onChange={setLoading} />
        {cipher?.edit && (
          <Card>
            <FileUpload
              label={t("addAttachment")}
              hint={uploadProgress === null ? t("maxFileSizeSansPunctuation") : undefined}
              value={file}
              onChange={setFile}
            />
            {uploadProgress !== null && (
              <ProgressBar value={uploadProgress} className="tw-block tw-mt-2" />
            )}
          </Card>
        )}
      </SubmitForm>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Attachments dialog
// ---------------------------------------------------------------------------------------------

export interface AttachmentsDialogParams {
  cipherId: CipherId;
  canEditCipher?: boolean;
  admin?: boolean;
  organizationId?: OrganizationId;
}

/** React port of `app-vault-attachments-v2` (the attachments dialog). */
export function AttachmentsDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<AttachmentDialogCloseResult>();
  const params = useDialogData<AttachmentsDialogParams>();
  const admin = params.admin ?? false;
  const canEditCipher = params?.canEditCipher ?? false;
  const [submitState, setSubmitState] = useState<AttachmentSubmitState>({
    loading: false,
    disabled: false,
  });
  const uploading = useRef(false);

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (uploading.current) {
        event.preventDefault();
        const message = "Upload in progress. Are you sure you want to leave?";
        event.returnValue = message;
        return message;
      }
      return undefined;
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  const setUploading = (value: boolean) => {
    uploading.current = value;
    ref.setDisableClose(value);
  };

  return (
    <Dialog
      background="alt"
      title={t("addAttachment")}
      footer={
        <Button
          type="submit"
          buttonType="primary"
          form={ATTACHMENT_FORM_ID}
          loading={submitState.loading}
          disabled={submitState.disabled}
        >
          {canEditCipher || admin ? t("upload") : t("close")}
        </Button>
      }
    >
      {params.cipherId && (
        <CipherAttachments
          cipherId={params.cipherId}
          organizationId={params.organizationId}
          admin={admin}
          onSubmitStateChange={setSubmitState}
          onUploadStarted={() => setUploading(true)}
          onUploadSuccess={() => {
            setUploading(false);
            void ref.close({ action: AttachmentDialogResult.Uploaded });
          }}
          onUploadFailed={() => setUploading(false)}
          onRemoveSuccess={() => void ref.close({ action: AttachmentDialogResult.Removed })}
          onCloseButtonPress={() => void ref.close({ action: AttachmentDialogResult.Closed })}
        />
      )}
    </Dialog>
  );
}

/** `AttachmentsV2Component.open(dialogService, params)`. */
export function openAttachmentsDialog(
  dialogService: Pick<DialogService, "open">,
  params: AttachmentsDialogParams,
) {
  return dialogService.open<AttachmentDialogCloseResult, AttachmentsDialogParams>(
    AttachmentsDialog,
    { data: params },
  );
}

/** React opener with the same params and result as the Angular attachments dialog. */
export function useAttachmentsDialog() {
  const dialogs = useService(DialogService);
  return useMemo(
    () => ({ open: (params: AttachmentsDialogParams) => openAttachmentsDialog(dialogs, params) }),
    [dialogs],
  );
}
