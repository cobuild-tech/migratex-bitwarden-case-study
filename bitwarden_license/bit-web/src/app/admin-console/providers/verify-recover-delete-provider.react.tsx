import { useEffect, useState } from "react";

import { ProviderApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/provider/provider-api.service.abstraction";
import { ProviderVerifyRecoverDeleteRequest } from "@bitwarden/common/admin-console/models/request/provider/provider-verify-recover-delete.request";
import { ToastService } from "@bitwarden/react-components";
import { Button, Callout } from "@bitwarden/react-components";
import { useI18n, useNavigate, useQueryParams, useService } from "@bitwarden/react-core";

import { ProviderRouterButton } from "./provider-accept-flow.react";

/** `verify-recover-delete-provider`: confirms deletion from the emailed provider token. */
export function VerifyRecoverDeleteProviderPage() {
  const api = useService(ProviderApiServiceAbstraction);
  const toast = useService(ToastService);
  const navigate = useNavigate();
  const { t } = useI18n();
  const query = useQueryParams();
  const [initialQuery] = useState(query);
  const valid =
    initialQuery.providerId != null &&
    initialQuery.providerId !== "" &&
    initialQuery.token != null &&
    initialQuery.token !== "" &&
    initialQuery.name != null;

  useEffect(() => {
    if (!valid) void navigate("/");
  }, [navigate, valid]);

  const submit = async () => {
    if (!valid) return;
    await api.providerRecoverDeleteToken(
      initialQuery.providerId,
      new ProviderVerifyRecoverDeleteRequest(initialQuery.token),
    );
    toast.showToast({
      variant: "success",
      title: t("providerDeleted"),
      message: t("providerDeletedDesc"),
    });
    await navigate("/");
  };

  return (
    <>
      <h2 className="tw-text-center tw-mb-4">{t("deleteProvider")}</h2>
      <Callout type="warning">{t("deleteProviderWarning")}</Callout>
      <p className="tw-text-center">
        <strong>{initialQuery.name}</strong>
      </p>
      <p>{t("deleteProviderRecoverConfirmDesc")}</p>
      <hr />
      <div className="tw-flex">
        <Button type="button" buttonType="danger" block disabled={!valid} action={submit}>
          {t("deleteProvider")}
        </Button>
        <ProviderRouterButton to="/login" buttonType="secondary" block className="tw-ml-2 tw-mt-0">
          {t("cancel")}
        </ProviderRouterButton>
      </div>
    </>
  );
}
