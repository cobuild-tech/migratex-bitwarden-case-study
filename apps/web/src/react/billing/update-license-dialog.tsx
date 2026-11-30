import { FormEvent, useState } from "react";
import { firstValueFrom } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import {
  Button,
  Dialog,
  FileUpload,
  Hint,
  Label,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { UpdateLicenseDialogResult } from "../../app/billing/shared/update-license-types";

export type UpdateLicenseDialogData = {
  fromUserSubscriptionPage?: boolean;
  organizationId?: string;
};

/** React port of `UpdateLicenseDialogComponent`. */
export function UpdateLicenseDialog() {
  const data = useDialogData<UpdateLicenseDialogData>();
  const ref = useDialogRef<UpdateLicenseDialogResult>();
  const { t } = useI18n();
  const api = useService(ApiService);
  const organizations = useService(OrganizationApiServiceAbstraction);
  const accounts = useService(AccountService);
  const profile = useService(BillingAccountProfileStateService);
  const toast = useService(ToastService);
  const [file, setFile] = useState<File | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) {
      toast.showToast({ variant: "error", title: t("errorOccurred"), message: t("selectFile") });
      return;
    }
    const body = new FormData();
    body.append("license", file);
    if (data.organizationId) await organizations.updateLicense(data.organizationId, body);
    else await api.postAccountLicense(body);
    await api.refreshIdentityToken();
    if (!data.organizationId) {
      const account = await firstValueFrom(accounts.activeAccount$);
      if (account) {
        const fromOrganization = await firstValueFrom(
          profile.hasPremiumFromAnyOrganization$(account.id),
        );
        await profile.setHasPremium(true, fromOrganization, account.id);
      }
    }
    toast.showToast({ variant: "success", title: null, message: t("licenseUploadSuccess") });
    await ref.close(UpdateLicenseDialogResult.Updated);
  };

  return (
    <form onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t(data.fromUserSubscriptionPage ? "uploadLicense" : "uploadLicenseFile")}
        footer={
          <>
            <Button type="submit" buttonType="primary" disabled={!file}>
              {t("upload")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close(UpdateLicenseDialogResult.Cancelled)}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        <p className="tw-mb-4">{t("uploadLicenseFileDesc", "bitwarden_license.json")}</p>
        <FileUpload
          accept=".json"
          value={file}
          onChange={setFile}
          label={
            <Label>
              {t(
                data.fromUserSubscriptionPage
                  ? "uploadYourPremiumLicenseFile"
                  : "uploadYourLicenseFile",
              )}
            </Label>
          }
          hint={<Hint>{t("maxFileSizeSansPunctuation")}</Hint>}
        />
      </Dialog>
    </form>
  );
}
