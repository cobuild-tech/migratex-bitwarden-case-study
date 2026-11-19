import { DatadogConfiguration } from "@bitwarden/bit-common/dirt/organization-integrations/models/configuration/datadog-configuration";
import { HecConfiguration } from "@bitwarden/bit-common/dirt/organization-integrations/models/configuration/hec-configuration";
import { Integration } from "@bitwarden/bit-common/dirt/organization-integrations/models/integration";
import { HecTemplate } from "@bitwarden/bit-common/dirt/organization-integrations/models/integration-configuration-config/configuration-template/hec-template";
import {
  BitForm,
  Button,
  Dialog,
  DialogService,
  FormField,
  IconButton,
  Input,
  Validators,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { IntegrationDialogResultStatus } from "../integration-dialog-result-status";

import type {
  DatadogConnectDialogParams,
  DatadogConnectDialogResult,
} from "./connect-dialog-datadog.component";
import type {
  HecConnectDialogParams,
  HecConnectDialogResult,
} from "./connect-dialog-hec.component";
import type {
  ConnectViaHecTokenDialogParams,
  ConnectViaHecTokenDialogResult,
} from "./connect-via-hec-token-dialog.component";

type Values = { url: string; secret: string; index: string };
type Result = DatadogConnectDialogResult | HecConnectDialogResult | ConnectViaHecTokenDialogResult;
type Kind = "datadog" | "hec" | "hec-token";

function configuration(settings: Integration, kind: Kind) {
  if (kind === "datadog") {
    const config = settings.organizationIntegration?.getConfiguration<DatadogConfiguration>();
    return { url: config?.uri ?? "", secret: config?.apiKey ?? "", index: "", connected: !!config };
  }
  const config = settings.organizationIntegration?.getConfiguration<HecConfiguration>();
  const template =
    settings.organizationIntegration?.integrationConfiguration?.[0]?.getTemplate<HecTemplate>();
  return {
    url: config?.uri ?? "",
    secret: config?.token ?? "",
    index: kind === "hec" ? (template?.index ?? "") : "",
    connected: !!config,
  };
}

function ConnectDialog({ kind }: { kind: Kind }) {
  const { t } = useI18n();
  const data = useDialogData<{ settings: Integration }>();
  const ref = useDialogRef<Result>();
  const dialogs = useService(DialogService);
  const initial = configuration(data.settings, kind);
  const form = useBitForm<Values>({ defaultValues: initial });
  const url = useBitField({
    control: form.control,
    name: "url",
    validators: [Validators.required, Validators.minLength(7)],
  });
  const secret = useBitField({
    control: form.control,
    name: "secret",
    validators: [Validators.required],
  });
  const index = useBitField({
    control: form.control,
    name: "index",
    validators: kind === "hec" ? [Validators.required] : [],
  });

  const result = (
    status:
      typeof IntegrationDialogResultStatus.Edited | typeof IntegrationDialogResultStatus.Delete,
  ) => {
    const values = form.getValues();
    const common = {
      integrationSettings: data.settings,
      url: values.url || "",
      service: data.settings.name || "",
      success: status,
    };
    if (kind === "datadog") return { ...common, apiKey: values.secret || "" };
    if (kind === "hec-token") return { ...common, token: values.secret || "" };
    return { ...common, bearerToken: values.secret || "", index: values.index || "" };
  };

  const submit = async () => {
    // Parity: Datadog/HEC forms carried a hidden required `service` control set to the name.
    const serviceMissing = kind !== "hec-token" && !data.settings.name;
    if (!(await form.trigger()) || serviceMissing) {
      form.markAllAsTouched();
      return;
    }
    await ref.close(result(IntegrationDialogResultStatus.Edited));
  };
  const remove = async () => {
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "deleteItem" },
      content: { key: "deleteItemConfirmation" },
      type: "warning",
    });
    if (confirmed) await ref.close(result(IntegrationDialogResultStatus.Delete));
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        title={t("connectIntegrationButtonDesc", data.settings.name)}
        footer={
          <>
            <Button type="submit" buttonType="primary">
              {t(initial.connected ? "update" : "save")}
            </Button>
            <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
              {t("cancel")}
            </Button>
            {initial.connected && (
              <div className="tw-ml-auto">
                <IconButton
                  type="button"
                  icon="bwi-trash"
                  buttonType="dangerGhost"
                  label={t("delete")}
                  action={remove}
                />
              </div>
            )}
          </>
        }
      >
        <div className="tw-flex tw-flex-col tw-gap-4">
          <FormField
            label={t(kind === "hec-token" ? "httpEventCollectorUrl" : "url")}
            control={url.control}
          >
            <Input {...url.field} placeholder={data.settings.urlHelperLinkText ?? ""} />
          </FormField>
          <FormField
            label={t(
              kind === "datadog"
                ? "apiKey"
                : kind === "hec-token"
                  ? "httpEventCollectorToken"
                  : "bearerToken",
            )}
            hint={kind === "hec" || kind === "datadog" ? t("apiKey") : undefined}
            control={secret.control}
          >
            <Input {...secret.field} type="password" />
          </FormField>
          {kind === "hec" && (
            <FormField label={t("index")} hint={t("repositoryNameHint")} control={index.control}>
              <Input {...index.field} />
            </FormField>
          )}
        </div>
      </Dialog>
    </BitForm>
  );
}

export function ConnectDatadogDialog() {
  return <ConnectDialog kind="datadog" />;
}

export function ConnectHecDialog() {
  return <ConnectDialog kind="hec" />;
}

export function ConnectViaHecTokenDialog() {
  return <ConnectDialog kind="hec-token" />;
}

export function openReactDatadogConnectDialog(
  dialogs: DialogService,
  data: DatadogConnectDialogParams,
) {
  return dialogs.open<DatadogConnectDialogResult, DatadogConnectDialogParams>(
    ConnectDatadogDialog,
    { data },
  );
}

export function openReactHecConnectDialog(dialogs: DialogService, data: HecConnectDialogParams) {
  return dialogs.open<HecConnectDialogResult, HecConnectDialogParams>(ConnectHecDialog, { data });
}

export function openReactHecTokenConnectDialog(
  dialogs: DialogService,
  data: ConnectViaHecTokenDialogParams,
) {
  return dialogs.open<ConnectViaHecTokenDialogResult, ConnectViaHecTokenDialogParams>(
    ConnectViaHecTokenDialog,
    { data },
  );
}
