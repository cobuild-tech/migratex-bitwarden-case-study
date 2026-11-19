import { useRef, useState } from "react";

import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationApiKeyType } from "@bitwarden/common/admin-console/enums";
import { OrganizationApiKeyRequest } from "@bitwarden/common/admin-console/models/request/organization-api-key.request";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { VerificationWithSecret } from "@bitwarden/common/auth/types/verification";
import { Button, Callout, Dialog, useDialogData, useDialogRef } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { UserVerificationFormInput } from "@bitwarden/web-vault/react/auth/user-verification-form-input";

import type { ScimApiKeyDialogData, ScimApiKeyDialogResult } from "./scim-api-key-dialog.component";

/** React port of `ScimApiKeyDialogComponent`; verification and API-key requests are unchanged. */
export function ScimApiKeyDialog() {
  const { t } = useI18n();
  const data = useDialogData<ScimApiKeyDialogData>();
  const dialogRef = useDialogRef<ScimApiKeyDialogResult>();
  const userVerification = useService(UserVerificationService);
  const organizationApi = useService(OrganizationApiServiceAbstraction);
  const verification = useRef<VerificationWithSecret | null>(null);
  const [invalidSecret, setInvalidSecret] = useState(false);
  const [validationRequest, setValidationRequest] = useState(0);

  const submit = async () => {
    if (verification.current?.secret == null) {
      setValidationRequest((value) => value + 1);
      return;
    }

    const request = await userVerification.buildRequest<OrganizationApiKeyRequest>(
      verification.current,
      OrganizationApiKeyRequest,
    );
    request.type = OrganizationApiKeyType.Scim;

    const response = data.isRotation
      ? await organizationApi.rotateApiKey(data.organizationId, request)
      : await organizationApi.getOrCreateApiKey(data.organizationId, request);

    await dialogRef.close({ apiKey: response.apiKey });
  };

  return (
    <Dialog
      title={t(data.titleKey)}
      footer={
        <>
          <Button type="button" buttonType={data.isRotation ? "danger" : "primary"} action={submit}>
            {t(data.isRotation ? "rotateKey" : "viewApiKey")}
          </Button>
          <Button type="button" buttonType="secondary" onClick={(): void => void dialogRef.close()}>
            {t("close")}
          </Button>
        </>
      }
    >
      {data.isRotation && <Callout type="warning">{t("rotateScimKeyWarning")}</Callout>}
      <UserVerificationFormInput
        onChange={(value) => {
          verification.current = value;
        }}
        invalidSecret={invalidSecret}
        onInvalidSecretChange={setInvalidSecret}
        validationRequest={validationRequest}
        onPasteSubmit={() => void submit()}
      />
    </Dialog>
  );
}
