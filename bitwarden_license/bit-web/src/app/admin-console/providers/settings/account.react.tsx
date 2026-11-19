import { useEffect, useState } from "react";

import { UserVerificationDialogComponent } from "@bitwarden/auth/angular";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { ProviderApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/provider/provider-api.service.abstraction";
import { ProviderUpdateRequest } from "@bitwarden/common/admin-console/models/request/provider/provider-update.request";
import { ProviderResponse } from "@bitwarden/common/admin-console/models/response/provider/provider.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService as AngularDialogService, ToastService } from "@bitwarden/components";
import {
  Avatar,
  BitForm,
  Button,
  Container,
  FormField,
  Input,
  Validators,
  useBitField,
  useBitForm,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useParams, useService } from "@bitwarden/react-core";
import { DangerZone } from "@bitwarden/web-vault/react/settings/account";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

type ProviderAccountForm = { providerName: string; providerBillingEmail: string };

/**
 * React port of the provider `AccountComponent` (`#/providers/:providerId/settings/account`).
 *
 * Parity quirks kept on purpose:
 * - Angular binds `[disabled]="selfHosted"` on reactive `formControlName` inputs, which only logs
 *   a dev warning, so the inputs are never disabled. They stay editable here too.
 * - The danger zone (and its delete button) renders even while loading or after a load failure.
 * - Delete navigates to `/` even when the delete request fails (the error is only logged).
 */
export function ProviderAccountPage() {
  const { providerId = "" } = useParams();
  return <ProviderAccount key={providerId} providerId={providerId} />;
}

function ProviderAccount({ providerId }: { providerId: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const api = useService(ApiService);
  const providerApi = useService(ProviderApiServiceAbstraction);
  const sync = useService(SyncService);
  const log = useService(LogService);
  const i18n = useService(I18nService);
  const angularDialogs = useService(AngularDialogService);
  const toast = useService(ToastService);

  const [loading, setLoading] = useState(true);
  const [provider, setProvider] = useState<ProviderResponse>();

  const form = useBitForm<ProviderAccountForm>({
    mode: "all",
    defaultValues: { providerName: "", providerBillingEmail: "" },
  });
  const providerName = useBitField({ control: form.control, name: "providerName" });
  const providerBillingEmail = useBitField({
    control: form.control,
    name: "providerBillingEmail",
    validators: [Validators.email],
  });

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await providerApi.getProvider(providerId);
        if (!active) return;
        setProvider(response);
        form.reset({
          providerName: response.name,
          providerBillingEmail: response.billingEmail,
        });
      } catch (e) {
        log.error(`Handled exception: ${e}`);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // Loads once per provider id, like the Angular `switchMap` over the parent params.
  }, [providerApi, log, providerId]);

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) return;
    const values = form.getValues();
    const request = new ProviderUpdateRequest({
      name: values.providerName,
      businessName: values.providerName,
      billingEmail: values.providerBillingEmail,
    });
    await providerApi.putProvider(providerId, request);
    await sync.fullSync(true);
    setProvider(await providerApi.getProvider(providerId));
    toast.showToast({ variant: "success", title: null, message: i18n.t("providerUpdated") });
  };

  const verifyUser = async () => {
    const result = await UserVerificationDialogComponent.open(angularDialogs, {
      title: "deleteProvider",
      bodyText: "deleteProviderConfirmation",
      confirmButtonOptions: { text: "deleteProvider", type: "danger" },
    });
    if (result.userAction === "cancel") return false;
    return !!result.verificationSuccess;
  };

  const deleteProvider = async () => {
    const providerClients = await api.getProviderClients(providerId);
    if (providerClients.data != null && providerClients.data.length > 0) {
      // Angular reads `this.provider.name` unguarded; a missing provider throws the same way.
      const name = provider!.name;
      await angularDialogs.openSimpleDialog({
        title: { key: "deleteProviderName", placeholders: [name] },
        content: { key: "deleteProviderWarningDescription", placeholders: [name] },
        acceptButtonText: { key: "ok" },
        cancelButtonText: { key: "close" },
        type: "danger",
      });
      return;
    }

    if (!(await verifyUser())) return;

    try {
      await providerApi.deleteProvider(providerId);
      toast.showToast({
        variant: "success",
        title: i18n.t("providerDeleted"),
        message: i18n.t("providerDeletedDesc"),
      });
    } catch (e) {
      log.error(e);
    }
    await navigate("/");
  };

  return (
    <>
      <WebHeader title={t("myProvider")} />
      <Container>
        {loading && (
          <div>
            <i
              className="bwi bwi-spinner bwi-spin tw-text-muted"
              title={t("loading")}
              aria-hidden="true"
            ></i>
            <span className="tw-sr-only">{t("loading")}</span>
          </div>
        )}
        {provider && !loading && (
          <BitForm form={form} onSubmit={submit}>
            <div className="tw-grid tw-grid-cols-12 tw-gap-4">
              <div className="tw-col-span-6">
                <FormField label={t("providerName")} control={providerName.control}>
                  <Input
                    type="text"
                    {...providerName.field}
                    value={providerName.field.value ?? ""}
                  />
                </FormField>
                <FormField label={t("billingEmail")} control={providerBillingEmail.control}>
                  <Input
                    type="text"
                    {...providerBillingEmail.field}
                    value={providerBillingEmail.field.value ?? ""}
                  />
                </FormField>
              </div>
              <div className="tw-col-span-6">
                <Avatar text={provider.name} id={provider.id} size="2xl" />
              </div>
            </div>
            <Button formButton type="submit" buttonType="primary">
              {t("save")}
            </Button>
          </BitForm>
        )}

        <DangerZone>
          <Button type="button" buttonType="danger" onClick={(): void => void deleteProvider()}>
            {t("deleteProvider")}
          </Button>
        </DangerZone>
      </Container>
    </>
  );
}
