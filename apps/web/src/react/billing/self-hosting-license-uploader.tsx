import { ChangeEvent, useState } from "react";
import { firstValueFrom } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationKeysRequest } from "@bitwarden/common/admin-console/models/request/organization-keys.request";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { OrgKey } from "@bitwarden/common/types/key";
import { Button, ToastService } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { EncryptService, LegacyCompatKeyService } from "@bitwarden/legacy-crypto";

export function OrganizationSelfHostingLicenseUploader({
  onLicenseFileUploaded,
}: {
  onLicenseFileUploaded: (organizationId: string) => void;
}) {
  const { t } = useI18n();
  const api = useService(ApiService);
  const accounts = useService(AccountService);
  const config = useService(ConfigService);
  const encrypt = useService(EncryptService);
  const keys = useService(LegacyCompatKeyService);
  const organizations = useService(OrganizationApiServiceAbstraction);
  const sync = useService(SyncService);
  const tokens = useService(TokenService);
  const toast = useService(ToastService);
  const [file, setFile] = useState<File>();
  const [loading, setLoading] = useState(false);
  const select = (event: ChangeEvent<HTMLInputElement>) => setFile(event.target.files?.[0]);
  const submit = async () => {
    if (!file) {
      toast.showToast({ variant: "error", title: t("errorOccurred"), message: t("selectFile") });
      return;
    }
    if (!(await tokens.getEmailVerified())) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("verifyEmailFirst"),
      });
      return;
    }
    setLoading(true);
    try {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const [encryptedOrgKey, orgKey] = await keys.makeOrgKey<OrgKey>(userId);
      const vfo1 = await config.getFeatureFlag(FeatureFlag.VFO1Foundation);
      const collection = await encrypt.encryptString(
        t(vfo1 ? "defaultSharedFolder" : "defaultCollection"),
        orgKey,
      );
      const [publicKey, privateKey] = await keys.makeKeyPair(orgKey);
      const data = new FormData();
      data.append("license", file);
      data.append("key", encryptedOrgKey.encryptedString);
      data.append("collectionName", collection.encryptedString);
      const response = await organizations.createLicense(data);
      await api.refreshIdentityToken();
      await organizations.updateKeys(
        response.id,
        new OrganizationKeysRequest(publicKey, privateKey.encryptedString),
      );
      await api.refreshIdentityToken();
      await sync.fullSync(true);
      onLicenseFileUploaded(response.id);
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="tw-mb-6">
      <p>{t("uploadLicenseFileOrg")}</p>
      <input type="file" accept="application/json,.json" onChange={select} />
      <p className="tw-text-muted">bitwarden_organization_license.json</p>
      <Button
        type="button"
        buttonType="primary"
        disabled={loading}
        onClick={(): void => {
          void submit();
        }}
      >
        {t("submit")}
      </Button>
    </div>
  );
}
