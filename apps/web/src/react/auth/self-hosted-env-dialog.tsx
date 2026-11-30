import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  EnvironmentService,
  Region,
} from "@bitwarden/common/platform/abstractions/environment.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import {
  Button,
  Dialog,
  FormField,
  Icon,
  Input,
  Link,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

type Urls = {
  baseUrl: string;
  webVaultUrl: string;
  apiUrl: string;
  identityUrl: string;
  iconsUrl: string;
  notificationsUrl: string;
  sendUrl: string;
};
const empty: Urls = {
  baseUrl: "",
  webVaultUrl: "",
  apiUrl: "",
  identityUrl: "",
  iconsUrl: "",
  notificationsUrl: "",
  sendUrl: "",
};

export function SelfHostedEnvironmentDialog() {
  const ref = useDialogRef<boolean>();
  const { t } = useI18n();
  const environment = useService(EnvironmentService);
  const platform = useService(PlatformUtilsService);
  const [urls, setUrls] = useState(empty);
  const [custom, setCustom] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  useEffect(() => {
    void firstValueFrom(environment.globalEnvironment$).then((current) => {
      if (current.getRegion() !== Region.SelfHosted) return;
      const value = current.getUrls();
      setUrls({
        baseUrl: value.base ?? "",
        webVaultUrl: value.webVault ?? "",
        apiUrl: value.api ?? "",
        identityUrl: value.identity ?? "",
        iconsUrl: value.icons ?? "",
        notificationsUrl: value.notifications ?? "",
        sendUrl: value.send ?? "",
      });
    });
  }, [environment]);
  const values = Object.values(urls).filter(Boolean);
  const valid =
    values.length > 0 && (platform.isDev() || values.every((url) => url.startsWith("https://")));
  const field = (key: keyof Urls, label: string, id: string) => (
    <FormField label={t(label)}>
      <Input
        id={id}
        value={urls[key]}
        onChange={(event: ChangeEvent<HTMLInputElement>) =>
          setUrls((current) => ({ ...current, [key]: event.currentTarget.value }))
        }
      />
    </FormField>
  );
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setShowErrors(true);
    if (!valid) return;
    await environment.setEnvironment(Region.SelfHosted, {
      base: urls.baseUrl,
      webVault: urls.webVaultUrl,
      api: urls.apiUrl,
      identity: urls.identityUrl,
      icons: urls.iconsUrl,
      notifications: urls.notificationsUrl,
      send: urls.sendUrl,
    });
    await ref.close(true);
  };
  return (
    <form onSubmit={(event) => void submit(event)}>
      <Dialog
        title="Self-hosted environment"
        footer={
          <>
            <Button type="submit" buttonType="primary">
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close(false)}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        {field("baseUrl", "baseUrl", "self_hosted_env_settings_form_input_base_url")}
        <Link as="button" type="button" onClick={() => setCustom((value) => !value)}>
          <Icon name={custom ? "bwi-angle-down" : "bwi-angle-right"} /> {t("customEnvironment")}
        </Link>
        {custom && (
          <div className="tw-mt-3">
            <p className="tw-text-muted">{t("selfHostedCustomEnvHeader")}</p>
            {field(
              "webVaultUrl",
              "webVaultUrl",
              "self_hosted_env_settings_form_input_web_vault_url",
            )}
            {field("apiUrl", "apiUrl", "self_hosted_env_settings_form_input_api_url")}
            {field(
              "identityUrl",
              "identityUrl",
              "self_hosted_env_settings_form_input_identity_url",
            )}
            {field(
              "notificationsUrl",
              "notificationsUrl",
              "self_hosted_env_settings_form_input_notifications_url",
            )}
            {field("iconsUrl", "iconsUrl", "self_hosted_env_settings_form_input_icons_url")}
            {field("sendUrl", "sendUrl", "self_hosted_env_settings_form_input_send_url")}
          </div>
        )}
        {showErrors && !valid && (
          <span className="tw-block tw-mt-2 tw-text-danger" role="alert">
            <Icon name="bwi-error" />{" "}
            {values.length === 0 ? t("selfHostedEnvFormInvalid") : t("selfHostedEnvMustUseHttps")}
          </span>
        )}
      </Dialog>
    </form>
  );
}
