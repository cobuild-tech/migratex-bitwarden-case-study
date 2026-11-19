import { FormEvent, useEffect, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { Button, Callout, FormField, Input, ToastService } from "@bitwarden/react-components";
import { useI18n, useParams, useService } from "@bitwarden/react-core";
import { openUserVerificationPrompt } from "@bitwarden/web-vault/app/auth/shared/components/user-verification";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { SecretsManagerPortingApiService } from "../services/sm-porting-api.service";
import { SecretsManagerPortingService } from "../services/sm-porting.service";

/** React route for `#/sm/:organizationId/settings/export`. */
export function SecretsManagerExportPage() {
  const { t } = useI18n();
  const { organizationId = "" } = useParams();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const angularDialogs = useService(AngularDialogService);
  const api = useService(SecretsManagerPortingApiService);
  const porting = useService(SecretsManagerPortingService);
  const downloads = useService(FileDownloadService);
  const toast = useService(ToastService);
  const [organizationName, setOrganizationName] = useState("");

  useEffect(() => {
    let current = true;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const organization = await firstValueFrom(
        organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
      );
      if (current) setOrganizationName(organization?.name ?? "");
    })();
    return () => {
      current = false;
    };
  }, [accounts, organizationId, organizations]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const verification = openUserVerificationPrompt(angularDialogs, {
      data: {
        confirmDescription: "exportSecretsWarningDesc",
        confirmButtonText: "exportVerb",
        modalTitle: "confirmSecretsExport",
      },
    });
    if (!verification || !(await firstValueFrom(verification.closed))) return;

    const exportData = await api.export(organizationId);
    const fileName = await porting.getFileName(null, "json");
    downloads.download({
      fileName,
      blobData: exportData,
      blobOptions: { type: "text/plain" },
    });
    toast.showToast({ variant: "success", title: null, message: t("dataExportSuccess") });
  };

  return (
    <>
      <WebHeader title={t("exportNoun")} />
      <form onSubmit={(event) => void submit(event)}>
        <Callout
          type="info"
          title={t("exportingOrganizationSecretDataTitle")}
          className="tw-my-4 tw-max-w-xl"
        >
          {t("exportingOrganizationSecretDataDescription", organizationName)}
        </Callout>
        {/* Angular: a disabled native `<select bitInput>` with `Validators.required`. */}
        <FormField label={t("fileFormat")} className="tw-max-w-sm" required>
          <Input as="select" value="0" disabled>
            <option value="0">Bitwarden (json)</option>
          </Input>
        </FormField>
        <Button type="submit" buttonType="primary" formButton>
          {t("exportVerb")}
        </Button>
      </form>
    </>
  );
}
