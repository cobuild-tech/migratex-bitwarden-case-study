import { FormEvent, useRef, useState } from "react";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { VerificationWithSecret } from "@bitwarden/common/auth/types/verification";
import { SyncService } from "@bitwarden/common/platform/sync";
import {
  Button,
  Callout,
  Dialog,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";

import { UserVerificationFormInput } from "../auth/user-verification-form-input";

export type PurgeVaultDialogData = { organizationId?: string };

/** React port of `PurgeVaultComponent`. */
export function PurgeVaultDialog() {
  const data = useDialogData<PurgeVaultDialogData>();
  const ref = useDialogRef<void>();
  const { t } = useI18n();
  const navigate = useNavigate();
  const api = useService(ApiService);
  const verification = useService(UserVerificationService);
  const sync = useService(SyncService);
  const toast = useService(ToastService);
  const secret = useRef<VerificationWithSecret | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [validationRequest, setValidationRequest] = useState(0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setValidationRequest((value) => value + 1);
    if (!secret.current?.secret) return;
    const request = await verification.buildRequest(secret.current);
    await api.postPurgeCiphers(request, data.organizationId ?? null);
    toast.showToast({ variant: "success", title: null, message: t("vaultPurged") });
    await sync.fullSync(true);
    await navigate(data.organizationId ? `/organizations/${data.organizationId}/vault` : "/vault");
    await ref.close();
  };

  return (
    <form onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t("purgeVault")}
        footer={
          <>
            <Button type="submit" buttonType="danger">
              {t("purgeVault")}
            </Button>
            <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
              {t("close")}
            </Button>
          </>
        }
      >
        <p>{t(data.organizationId ? "purgeOrgVaultDesc" : "purgeVaultDesc")}</p>
        <Callout type="warning">{t("purgeVaultWarning")}</Callout>
        <UserVerificationFormInput
          onChange={(value) => {
            secret.current = value;
          }}
          invalidSecret={invalid}
          onInvalidSecretChange={setInvalid}
          validationRequest={validationRequest}
        />
      </Dialog>
    </form>
  );
}
