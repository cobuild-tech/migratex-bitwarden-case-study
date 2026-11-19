import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationConnectionType } from "@bitwarden/common/admin-console/enums";
import { ScimConfigApi } from "@bitwarden/common/admin-console/models/api/scim-config.api";
import { OrganizationConnectionRequest } from "@bitwarden/common/admin-console/models/request/organization-connection.request";
import { ScimConfigRequest } from "@bitwarden/common/admin-console/models/request/scim-config.request";
import { OrganizationConnectionResponse } from "@bitwarden/common/admin-console/models/response/organization-connection.response";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Callout,
  Card,
  DialogService,
  FormControlCard,
  FormField,
  IconButton,
  Input,
  Link,
  Popover,
  PopoverTrigger,
  Spinner,
  Switch,
  ToastService,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import type { ScimApiKeyDialogData, ScimApiKeyDialogResult } from "./scim-api-key-dialog.component";
import { ScimApiKeyDialog } from "./scim-api-key-dialog.react";
import { ScimBannerService } from "./scim-banner.service";

const maskedApiKey = "••••••••••••••••";

/** React port of the organization SCIM connection settings page. */
export function ScimPage() {
  const { t } = useI18n();
  const { organizationId: organizationIdParam } = useParams();
  const organizationId = organizationIdParam as OrganizationId | undefined;
  const api = useService(ApiService);
  const platform = useService(PlatformUtilsService);
  const environment = useService(EnvironmentService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const banner = useService(ScimBannerService);

  const [loading, setLoading] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [inviteUsers, setInviteUsers] = useState(true);
  const [endpointUrl, setEndpointUrl] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const connectionId = useRef<string | undefined>(undefined);
  const cachedApiKey = useRef<string | undefined>(undefined);
  const bannerSeen$ = useMemo(
    () => (organizationId ? banner.bannerSeen$(organizationId) : of(false)),
    [banner, organizationId],
  );
  const bannerSeen = useObservable(bannerSeen$, false);

  const getEndpointUrl = useCallback(async () => {
    if (!organizationId) return "";
    const currentEnvironment = await firstValueFrom(environment.environment$);
    return `${currentEnvironment.getScimUrl()}/${organizationId}`;
  }, [environment, organizationId]);

  const applyConnection = useCallback(
    async (connection: OrganizationConnectionResponse<ScimConfigApi>) => {
      connectionId.current = connection?.id ?? undefined;
      cachedApiKey.current = undefined;
      setShowKey(false);
      const config = connection?.config;
      setInviteUsers(config != null && (config.inviteUsersAfterProvisioning ?? true));
      if (connection != null && config?.enabled) {
        if (organizationId) await banner.markBannerSeen(organizationId);
        setShowSettings(true);
        setEnabled(true);
        setEndpointUrl(await getEndpointUrl());
        setClientSecret(maskedApiKey);
      } else {
        setShowSettings(false);
        setEnabled(false);
      }
      setLoading(false);
    },
    [banner, getEndpointUrl, organizationId],
  );

  useEffect(() => {
    if (!organizationId) return;
    let current = true;
    void api
      .getOrganizationConnection(organizationId, OrganizationConnectionType.Scim, ScimConfigApi)
      .then((connection) => current && applyConnection(connection));
    return () => {
      current = false;
    };
  }, [api, applyConnection, banner, organizationId]);

  const submit = async (nextEnabled = enabled, nextInviteUsers = inviteUsers) => {
    if (!organizationId) return;
    if (nextEnabled && !showSettings) {
      await banner.markBannerSeen(organizationId);
    }
    const request = new OrganizationConnectionRequest(
      organizationId,
      OrganizationConnectionType.Scim,
      true,
      new ScimConfigRequest(nextEnabled, undefined, nextInviteUsers),
    );
    const response =
      connectionId.current == null
        ? await api.createOrganizationConnection(request, ScimConfigApi)
        : await api.updateOrganizationConnection(request, ScimConfigApi, connectionId.current);
    await applyConnection(response);
    toast.showToast({ variant: "success", message: t("scimSettingsSaved") });
  };

  const getOrFetchApiKey = async (titleKey: string) => {
    if (cachedApiKey.current) return cachedApiKey.current;
    if (!organizationId) return undefined;
    const ref = dialogs.open<ScimApiKeyDialogResult, ScimApiKeyDialogData>(ScimApiKeyDialog, {
      data: { organizationId, titleKey, isRotation: false },
    });
    const result = await firstValueFrom(ref.closed);
    if (result?.apiKey) cachedApiKey.current = result.apiKey;
    return result?.apiKey;
  };

  const toggleApiKey = async () => {
    if (showKey) {
      setShowKey(false);
      setClientSecret(maskedApiKey);
      return;
    }
    const apiKey = await getOrFetchApiKey("viewScimApiKey");
    if (!apiKey) return;
    setEndpointUrl(await getEndpointUrl());
    setClientSecret(apiKey);
    setShowKey(true);
  };

  const copyUrl = async () => {
    platform.copyToClipboard(await getEndpointUrl());
    toast.showToast({ message: t("valueCopied", t("scimUrl")), variant: "success" });
  };

  const copyKey = async () => {
    const apiKey = await getOrFetchApiKey("copyScimKey");
    if (!apiKey) return;
    platform.copyToClipboard(apiKey);
    toast.showToast({ message: t("valueCopied", t("scimApiKey")), variant: "success" });
  };

  const rotateKey = async () => {
    if (!organizationId) return;
    const ref = dialogs.open<ScimApiKeyDialogResult, ScimApiKeyDialogData>(ScimApiKeyDialog, {
      data: { organizationId, titleKey: "rotateScimKey", isRotation: true },
    });
    const result = await firstValueFrom(ref.closed);
    if (!result?.apiKey) return;
    cachedApiKey.current = result.apiKey;
    setEndpointUrl(await getEndpointUrl());
    setClientSecret(result.apiKey);
    setShowKey(true);
    toast.showToast({ variant: "success", message: t("scimApiKeyRotated") });
  };

  const inviteHelp = (
    <Popover title={t("scimInviteUsersAfterProvisioningHelpTitle")}>
      {t("scimInviteUsersAfterProvisioningHelpBody")}
      <div className="tw-mt-4">
        <Link href="https://bitwarden.com/help/about-scim/" target="_blank" rel="noreferrer">
          {t("learnMore")}
        </Link>
      </div>
    </Popover>
  );

  return (
    <>
      <WebHeader title={t("scimV2")} />
      {!showSettings && !bannerSeen && (
        <Callout type="info">{t("scimProvisioningBannerInfo")}</Callout>
      )}
      <Card>
        {loading ? (
          <div>
            <Spinner /> <span className="tw-sr-only">{t("loading")}</span>
          </div>
        ) : (
          <>
            <div className="tw-flex tw-items-start tw-justify-between tw-gap-6">
              <div>
                <Typography as="h2" variant="h2" className="tw-mb-3">
                  {t("scim")}
                </Typography>
                <Typography as="p" variant="body1" className="tw-mb-0" id="scim-description">
                  {t("scimDescriptionV2")}{" "}
                  <Link
                    target="_blank"
                    rel="noreferrer"
                    endIcon="bwi-external-link"
                    href="https://bitwarden.com/help/about-scim/"
                  >
                    {t("scimLearnMore")}
                  </Link>
                </Typography>
              </div>
              <label className="tw-shrink-0 tw-mt-1">
                <span className="tw-sr-only">{t("scim")}</span>
                <Switch
                  id="scim-switch"
                  selected={enabled}
                  aria-describedby="scim-description"
                  onChange={(value) => {
                    setEnabled(value);
                    void submit(value, inviteUsers);
                  }}
                />
              </label>
            </div>
            <div className="tw-mt-6" hidden={!showSettings}>
              <FormField
                label={t("scimUrl")}
                readOnly
                suffix={
                  <IconButton
                    type="button"
                    icon="bwi-clone"
                    label={t("copyScimUrl")}
                    action={copyUrl}
                  />
                }
              >
                <Input type="text" value={endpointUrl} readOnly />
              </FormField>
              <FormField
                label={t("scimApiKey")}
                hint={t("scimApiKeyHelperText")}
                readOnly
                suffix={[
                  <IconButton
                    key="visibility"
                    type="button"
                    icon={showKey ? "bwi-eye-slash" : "bwi-eye"}
                    label={t("toggleVisibility")}
                    action={toggleApiKey}
                  />,
                  <IconButton
                    key="copy"
                    type="button"
                    icon="bwi-clone"
                    label={t("copyScimKey")}
                    action={copyKey}
                  />,
                  <IconButton
                    key="rotate"
                    type="button"
                    icon="bwi-generate"
                    label={t("rotateScimKey")}
                    action={rotateKey}
                  />,
                ]}
              >
                <Input
                  id="clientSecret"
                  type={showKey ? "text" : "password"}
                  value={clientSecret}
                  readOnly
                />
              </FormField>
              <FormControlCard
                label={
                  <>
                    {t("scimInviteUsersAfterProvisioning")}{" "}
                    <PopoverTrigger popover={inviteHelp}>
                      <IconButton
                        type="button"
                        icon="bwi-question-circle"
                        label={t("scimInviteUsersAfterProvisioningHelpTitle")}
                        size="xsmall"
                      />
                    </PopoverTrigger>
                  </>
                }
                hint={t("scimInviteUsersAfterProvisioningHint")}
              >
                <Switch
                  selected={inviteUsers}
                  onChange={(value) => {
                    setInviteUsers(value);
                    void submit(enabled, value);
                  }}
                />
              </FormControlCard>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
