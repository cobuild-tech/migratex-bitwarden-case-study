import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, lastValueFrom, map, of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  OrganizationApiKeyType,
  OrganizationConnectionType,
} from "@bitwarden/common/admin-console/enums";
import { OrganizationConnectionRequest } from "@bitwarden/common/admin-console/models/request/organization-connection.request";
import { OrganizationApiKeyRequest } from "@bitwarden/common/admin-console/models/request/organization-api-key.request";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { OrganizationConnectionResponse } from "@bitwarden/common/admin-console/models/response/organization-connection.response";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { ApiKeyResponse } from "@bitwarden/common/auth/models/response/api-key.response";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { Verification } from "@bitwarden/common/auth/types/verification";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { BillingSyncConfigApi } from "@bitwarden/common/billing/models/api/billing-sync-config.api";
import { BillingSyncConfigRequest } from "@bitwarden/common/billing/models/request/billing-sync-config.request";
import { SubscriptionResponse } from "@bitwarden/common/billing/models/response/subscription.response";
import { SelfHostedOrganizationSubscriptionView } from "@bitwarden/common/billing/models/view/self-hosted-organization-subscription.view";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import {
  Badge,
  BaseCard,
  BitForm,
  Button,
  Callout,
  Container,
  CopyClick,
  Dialog,
  DialogService,
  FileUpload,
  FormControlGroup,
  FormField,
  IconButton,
  Input,
  Label,
  Link,
  RadioButton,
  Section,
  ToastService,
  Typography,
  Validators,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useParams, useService } from "@bitwarden/react-core";

import { SubscriptionHiddenComponent } from "../../app/billing/organizations/subscription-hidden.component";
import { UpdateLicenseDialogComponent } from "../../app/billing/shared/update-license-dialog.component";
import { UpdateLicenseDialogResult } from "../../app/billing/shared/update-license-types";
import { AngularComponentHost } from "../angular-component-host";
import { UserVerificationFormInput } from "../auth/user-verification-form-input";
import { WebHeader } from "../web-header";

import { formatBillingDate } from "./billing-format";
import { hasPremiumPersonally$, redirectWhilePremium } from "./premium-redirect";
import { PricingCard } from "./pricing-card";

export function Spinner() {
  const { t } = useI18n();
  return (
    <>
      <i
        className="bwi bwi-spinner bwi-spin tw-text-muted"
        title={t("loading")}
        aria-hidden="true"
      ></i>
      <span className="tw-sr-only">{t("loading")}</span>
    </>
  );
}

const LicenseOptions = { Sync: 0, Upload: 1 } as const;

export type DownloadLicenseDialogResult = "cancelled" | "downloaded";

/** React port of `DownloadLicenceDialogComponent`. */
export function DownloadLicenseDialog() {
  const { t } = useI18n();
  const { organizationId } = useDialogData<{ organizationId: string }>();
  const ref = useDialogRef<DownloadLicenseDialogResult>();
  const organizations = useService(OrganizationApiServiceAbstraction);
  const downloads = useService(FileDownloadService);
  const form = useBitForm<{ installationId: string }>({
    mode: "all",
    defaultValues: { installationId: "" },
  });
  const installationId = useBitField({
    control: form.control,
    name: "installationId",
    validators: [Validators.required],
  });
  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) return;
    const license = await organizations.getLicense(
      organizationId,
      form.getValues("installationId"),
    );
    downloads.download({
      fileName: "bitwarden_organization_license.json",
      blobData: JSON.stringify(license, null, 2),
    });
    await ref.close("downloaded");
  };
  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={t("downloadLicense")}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t("submit")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              formButton
              onClick={(): void => void ref.close("cancelled")}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        <div className="tw-grid tw-grid-cols-12 tw-gap-4">
          <FormField
            className="tw-col-span-8"
            controlId="installationId"
            label={
              <Label>
                {t("enterInstallationId")}
                <Link
                  className="tw-ml-auto"
                  target="_blank"
                  rel="noreferrer"
                  title={t("learnMore")}
                  href="https://bitwarden.com/help/licensing-on-premise/#organization-account-sharing"
                  startIcon="bwi-question-circle"
                />
              </Label>
            }
            control={installationId.control}
          >
            <Input id="installationId" type="text" autoFocus {...installationId.field} />
          </FormField>
        </div>
      </Dialog>
    </BitForm>
  );
}

export type BillingSyncKeyDialogData = {
  entityId: string;
  existingConnectionId?: string;
  billingSyncKey?: string;
  setParentConnection: (
    connection: OrganizationConnectionResponse<BillingSyncConfigApi> | null,
  ) => void;
};

/** React port of the self-hosted `BillingSyncKeyComponent`. */
export function BillingSyncKeyDialog() {
  const { t } = useI18n();
  const data = useDialogData<BillingSyncKeyDialogData>();
  const ref = useDialogRef();
  const api = useService(ApiService);
  const log = useService(LogService);
  const [connectionId, setConnectionId] = useState(data.existingConnectionId);
  const form = useBitForm<{ billingSyncKey: string }>({
    mode: "all",
    defaultValues: { billingSyncKey: data.billingSyncKey ?? "" },
  });
  const key = useBitField({
    control: form.control,
    name: "billingSyncKey",
    validators: [Validators.required],
  });
  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) return;
    try {
      const request = new OrganizationConnectionRequest(
        data.entityId,
        OrganizationConnectionType.CloudBillingSync,
        true,
        new BillingSyncConfigRequest(form.getValues("billingSyncKey")),
      );
      const response = connectionId
        ? await api.updateOrganizationConnection(request, BillingSyncConfigApi, connectionId)
        : await api.createOrganizationConnection(request, BillingSyncConfigApi);
      setConnectionId(response.id);
      data.setParentConnection(response);
      await ref.close();
    } catch (error) {
      log.error(error);
    }
  };
  const deleteConnection = async () => {
    // Quirk kept: Angular exposes delete for a new connection and sends an undefined id.
    await api.deleteOrganizationConnection(connectionId as string);
    data.setParentConnection(null);
    await ref.close();
  };
  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={t("manageBillingTokenSync")}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t("save")}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close()}>
              {t("cancel")}
            </Button>
            <IconButton
              className="tw-ml-auto"
              type="button"
              buttonType="dangerGhost"
              icon="bwi-trash"
              formButton
              action={deleteConnection}
              label={t("delete")}
            />
          </>
        }
      >
        <Typography as="p" variant="body1">
          {t("billingSyncKeyDesc")}
        </Typography>
        <FormField label={t("billingSyncKey")} control={key.control} controlId="billingSyncKey">
          <Input id="billingSyncKey" type="text" autoFocus autoComplete="off" {...key.field} />
        </FormField>
      </Dialog>
    </BitForm>
  );
}

export type BillingSyncApiKeyDialogData = { organizationId: string; hasBillingToken: boolean };

/** React port of the cloud-side `BillingSyncApiKeyComponent`, reusable by Packages D and E. */
export function BillingSyncApiKeyDialog() {
  const { t } = useI18n();
  const data = useDialogData<BillingSyncApiKeyDialogData>();
  const ref = useDialogRef();
  const verificationService = useService(UserVerificationService);
  const api = useService(ApiService);
  const organizations = useService(OrganizationApiServiceAbstraction);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const locale$ = useMemo(() => i18n.locale$ ?? of("en-US"), [i18n]);
  const locale = useObservable(locale$, "en-US");
  const [hasBillingToken, setHasBillingToken] = useState(data.hasBillingToken);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [validationRequest, setValidationRequest] = useState(0);
  const [invalidSecret, setInvalidSecret] = useState(false);
  const [showRotateScreen, setShowRotateScreen] = useState(false);
  const [key, setKey] = useState<{
    secret: string;
    revision?: Date;
    lastSync?: Date;
    daysBetween: number;
  }>();
  const load = async (response: ApiKeyResponse) => {
    const status = await api.getSponsorshipSyncStatus(data.organizationId);
    setKey({
      secret: response.apiKey,
      revision: response.revisionDate,
      lastSync: status.lastSyncDate,
      daysBetween: response.revisionDate
        ? Math.round(Math.abs(new Date().getTime() - response.revisionDate.getTime()) / 86_400_000)
        : 0,
    });
    setHasBillingToken(true);
  };
  const submit = async () => {
    setValidationRequest((value) => value + 1);
    if (!verification) return;
    try {
      const request = await verificationService.buildRequest(
        verification,
        OrganizationApiKeyRequest,
      );
      request.type = OrganizationApiKeyType.BillingSync;
      const response = showRotateScreen
        ? await organizations.rotateApiKey(data.organizationId, request)
        : await organizations.getOrCreateApiKey(data.organizationId, request);
      await load(response);
      if (showRotateScreen) {
        setShowRotateScreen(false);
        toast.showToast({
          variant: "success",
          title: null,
          message: t("billingSyncApiKeyRotated"),
        });
      }
    } catch (error) {
      log.error(error);
      throw error;
    }
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Dialog
        title={t(hasBillingToken ? "viewBillingToken" : "generateBillingToken")}
        footer={
          <>
            {(!key || showRotateScreen) && (
              <Button type="submit" buttonType="primary" formButton>
                {t(
                  showRotateScreen ? "rotateToken" : hasBillingToken ? "continue" : "generateToken",
                )}
              </Button>
            )}
            {!showRotateScreen && (
              <Button type="button" onClick={(): void => void ref.close()}>
                {t("close")}
              </Button>
            )}
            {showRotateScreen && (
              <Button type="button" onClick={() => setShowRotateScreen(false)}>
                {t("cancel")}
              </Button>
            )}
            {key && !showRotateScreen && (
              <Button type="button" onClick={() => setShowRotateScreen(true)}>
                {t("rotateToken")}
              </Button>
            )}
          </>
        }
      >
        {!key && (
          <UserVerificationFormInput
            onChange={setVerification}
            invalidSecret={invalidSecret}
            onInvalidSecretChange={setInvalidSecret}
            requestOtpOnMount={false}
            validationRequest={validationRequest}
          />
        )}
        {key && showRotateScreen && (
          <>
            <Typography as="p" variant="body1">
              {t("rotateBillingSyncTokenTitle")}
            </Typography>
            <Callout type="warning">{t("rotateBillingSyncTokenWarning")}</Callout>
          </>
        )}
        {key && !showRotateScreen && (
          <>
            <Typography as="p" variant="body1">
              {t("copyPasteBillingSync")}
            </Typography>
            <FormField
              label={t("billingSyncKey")}
              readOnly
              suffix={
                <CopyClick value={key.secret} valueLabel={t("billingSyncKey")} showToast>
                  <IconButton type="button" icon="bwi-clone" label={t("copyValue")} />
                </CopyClick>
              }
            >
              <Input
                id="clientSecret"
                type="text"
                value={key.secret}
                className="tw-font-mono"
                readOnly
              />
            </FormField>
            {key.lastSync && key.revision && key.lastSync > key.revision && (
              <div className="tw-mt-2 tw-text-sm tw-text-muted">
                <b className="tw-font-medium">{t("lastSync")}:</b>{" "}
                {formatBillingDate(key.lastSync, "medium", locale)}
              </div>
            )}
            {key.lastSync && key.revision && key.lastSync <= key.revision && (
              <div className="tw-mt-2 tw-text-sm tw-text-danger">
                <i className="bwi bwi-error" />{" "}
                {t(
                  key.daysBetween === 1 ? "awaitingSyncSingular" : "awaitingSyncPlural",
                  key.daysBetween,
                )}
              </div>
            )}
          </>
        )}
      </Dialog>
    </form>
  );
}

function OrganizationLicenseUpload({
  organizationId,
  showAutomaticSyncAndManualUpload,
  onUpdated,
}: {
  organizationId: string;
  showAutomaticSyncAndManualUpload: boolean;
  onUpdated: () => void;
}) {
  const { t } = useI18n();
  const api = useService(ApiService);
  const organizations = useService(OrganizationApiServiceAbstraction);
  const toast = useService(ToastService);
  const [file, setFile] = useState<File | null>(null);
  const [productTier, setProductTier] = useState<ProductTierType>();
  useEffect(() => {
    let current = true;
    void organizations.get(organizationId).then((organization) => {
      if (current) setProductTier(organization.plan.productTier);
    });
    return () => {
      current = false;
    };
  }, [organizationId, organizations]);
  const submit = async () => {
    // Angular adds a required group validator for every tier except Families. Families reaches the
    // explicit no-file toast instead; preserve that unusual split.
    if (!file) {
      if (productTier === ProductTierType.Families) {
        toast.showToast({ variant: "error", title: t("errorOccurred"), message: t("selectFile") });
      }
      return;
    }
    const data = new FormData();
    data.append("license", file);
    await organizations.updateLicense(organizationId, data);
    await api.refreshIdentityToken();
    toast.showToast({ variant: "success", title: null, message: t("licenseUploadSuccess") });
    onUpdated();
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <FileUpload
        value={file}
        onChange={setFile}
        label={
          <span className={!showAutomaticSyncAndManualUpload ? "tw-sr-only" : undefined}>
            {t("licenseFile")}
          </span>
        }
        hint={t("licenseFileDesc", "bitwarden_organization_license.json")}
      />
      <div className="tw-flex tw-gap-2 tw-mt-4">
        <Button type="submit" buttonType="primary" formButton>
          {t("submit")}
        </Button>
      </div>
    </form>
  );
}

/** React route page for the self-hosted organization subscription. */
export function SelfHostedOrganizationSubscriptionPage() {
  const { t } = useI18n();
  const { organizationId = "" } = useParams();
  const accounts = useService(AccountService);
  const organizationService = useService(OrganizationService);
  const organizationApi = useService(OrganizationApiServiceAbstraction);
  const api = useService(ApiService);
  const environment = useService(EnvironmentService);
  const messages = useService(MessagingService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const locale$ = useMemo(() => i18n.locale$ ?? of("en-US"), [i18n]);
  const locale = useObservable(locale$, "en-US");
  const [cloudWebVaultUrl, setCloudWebVaultUrl] = useState("");
  const [organization, setOrganization] = useState<Organization>();
  const [subscription, setSubscription] = useState<SelfHostedOrganizationSubscriptionView>();
  const [connection, setConnection] =
    useState<OrganizationConnectionResponse<BillingSyncConfigApi> | null>();
  const [updateMethod, setUpdateMethod] = useState<number>(LicenseOptions.Upload);
  const [disableLicenseSyncControl, setDisableLicenseSyncControl] = useState(false);
  const disableLicenseSyncControlRef = useRef(false);
  const [firstLoaded, setFirstLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  const firstLoadedRef = useRef(false);

  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
    const userOrg = await firstValueFrom(
      organizationService.organizations$(userId).pipe(getOrganizationById(organizationId)),
    );
    setOrganization(userOrg);
    if (userOrg.canViewSubscription) {
      setSubscription(
        new SelfHostedOrganizationSubscriptionView(
          await organizationApi.getSubscription(organizationId),
        ),
      );
    }
    loadingRef.current = false;
    setLoading(false);
  }, [accounts, organizationApi, organizationId, organizationService]);

  const loadConnection = useCallback(async () => {
    let disabled = disableLicenseSyncControlRef.current;
    if (!firstLoadedRef.current) {
      disabled = !(await api.getCloudCommunicationsEnabled());
      disableLicenseSyncControlRef.current = disabled;
      setDisableLicenseSyncControl(disabled);
    }
    if (disabled) return;
    const loaded = await api.getOrganizationConnection(
      organizationId,
      OrganizationConnectionType.CloudBillingSync,
      BillingSyncConfigApi,
    );
    setConnection(loaded);
    setUpdateMethod(loaded?.enabled ? LicenseOptions.Sync : LicenseOptions.Upload);
  }, [api, organizationId]);

  useEffect(() => {
    let current = true;
    void firstValueFrom(environment.cloudWebVaultUrl$).then(async (url) => {
      if (!current) return;
      setCloudWebVaultUrl(url);
      await load();
      if (!current) return;
      await loadConnection();
      if (!current) return;
      firstLoadedRef.current = true;
      setFirstLoaded(true);
    });
    return () => {
      current = false;
    };
  }, [environment, load, loadConnection]);

  const licenseUploaded = () => {
    void load();
    messages.send("updatedOrgLicense");
  };
  const manageBillingSync = () => {
    dialogs.open(BillingSyncKeyDialog, {
      data: {
        entityId: organizationId,
        existingConnectionId: connection?.id,
        billingSyncKey: connection?.config?.billingSyncKey,
        setParentConnection: (
          next: OrganizationConnectionResponse<BillingSyncConfigApi> | null,
        ) => {
          setConnection(next);
          setUpdateMethod(next?.enabled ? LicenseOptions.Sync : LicenseOptions.Upload);
        },
      },
    });
  };
  const syncLicense = async () => {
    setUpdateMethod(LicenseOptions.Sync);
    await organizationApi.selfHostedSyncLicense(organizationId);
    void load();
    await loadConnection();
    messages.send("updatedOrgLicense");
    toast.showToast({ variant: "success", title: null, message: t("licenseSyncSuccess") });
  };

  const showAutomaticSyncAndManualUpload =
    organization?.productTierType !== ProductTierType.Families;
  const showAsExpired = subscription?.hasSeparateGracePeriod
    ? subscription.isExpiredWithoutGracePeriod
    : subscription?.isExpiredAndOutsideGracePeriod;
  const expiration = subscription?.hasSeparateGracePeriod
    ? subscription.expirationWithoutGracePeriod
    : subscription?.expirationWithGracePeriod;

  return (
    <>
      <WebHeader title="" />
      <Container>
        {!firstLoaded && loading && <Spinner />}
        {firstLoaded && organization && !organization.canViewSubscription && (
          <AngularComponentHost
            component={SubscriptionHiddenComponent}
            inputs={{ providerName: organization.providerName }}
          />
        )}
        {subscription && firstLoaded && organization && (
          <>
            <dl className="tw-mb-2">
              <dt>{t("billingPlan")}</dt>
              <dd>{subscription.planName}</dd>
              {connection?.id && (
                <>
                  <dt>{t("lastLicenseSync")}</dt>
                  <dd>
                    {connection.config?.lastLicenseSync
                      ? formatBillingDate(connection.config.lastLicenseSync, "medium", locale)
                      : t("never")}
                  </dd>
                </>
              )}
              <dt>
                <span className={showAsExpired ? "tw-text-danger" : undefined}>
                  {t("subscriptionExpiration")}
                </span>{" "}
                <a
                  href="https://bitwarden.com/help/licensing-on-premise/#update-organization-license"
                  target="_blank"
                  title={t("licensePaidFeaturesHelp")}
                  rel="noreferrer"
                >
                  <i className="bwi bwi-question-circle" aria-hidden="true" />
                  <span className="tw-sr-only">{t("licensePaidFeaturesHelp")}</span>
                </a>
              </dt>
              {subscription.hasExpiration ? (
                <dd className={showAsExpired ? "tw-text-danger" : undefined}>
                  {formatBillingDate(expiration, "mediumDate", locale)}
                  {subscription.hasSeparateGracePeriod && !subscription.isInTrial && (
                    <div className="tw-text-muted tw-break-words tw-whitespace-normal tw-max-w-fit tw-inline-block">
                      {t(
                        "selfHostGracePeriodHelp",
                        formatBillingDate(
                          subscription.expirationWithGracePeriod,
                          "mediumDate",
                          locale,
                        ),
                      )}
                    </div>
                  )}
                </dd>
              ) : (
                <dd>{t("neverExpires")}</dd>
              )}
            </dl>
            <Button
              as="a"
              buttonType="secondary"
              href={cloudWebVaultUrl}
              target="_blank"
              rel="noreferrer"
              className="tw-mb-4"
            >
              {t("launchCloudSubscription")}
            </Button>
            <FormControlGroup
              as="bit-radio-group"
              name="updateMethod"
              value={updateMethod}
              onChange={(value) => setUpdateMethod(value as number)}
              block
            >
              <Typography as="h2" variant="h2" className="tw-mt-5">
                {t("licenseAndBillingManagement")}
              </Typography>
              {showAutomaticSyncAndManualUpload && (
                <RadioButton
                  id="automatic-sync"
                  value={LicenseOptions.Sync}
                  disabled={disableLicenseSyncControl}
                  label={
                    <Label>
                      {t("automaticSync")}{" "}
                      <Link
                        href="https://bitwarden.com/help/families-for-enterprise-self-hosted/"
                        target="_blank"
                        rel="noreferrer"
                        startIcon="bwi-question-circle"
                      >
                        <span className="tw-sr-only">{t("billingSyncHelp")}</span>
                      </Link>
                    </Label>
                  }
                  hint={t("automaticBillingSyncDesc")}
                />
              )}
              {updateMethod === LicenseOptions.Sync && (
                <div className="tw-mt-6 tw-flex tw-gap-2">
                  <Button type="button" buttonType="secondary" onClick={manageBillingSync}>
                    {t("manageBillingTokenSync")}
                  </Button>
                  <Button
                    type="button"
                    buttonType="primary"
                    action={syncLicense}
                    disabled={!connection?.enabled}
                  >
                    {t("syncLicense")}
                  </Button>
                </div>
              )}
              {showAutomaticSyncAndManualUpload && (
                <RadioButton
                  id="manual-upload"
                  value={LicenseOptions.Upload}
                  className="tw-mt-6"
                  label={<Label>{t("manualUpload")}</Label>}
                  hint={t("manualBillingTokenUploadDesc")}
                />
              )}
              {updateMethod === LicenseOptions.Upload && (
                <>
                  {!showAutomaticSyncAndManualUpload && (
                    <Label className="tw-mb-6 tw-block">
                      {t("licenseAndBillingManagementDesc")}
                    </Label>
                  )}
                  {showAutomaticSyncAndManualUpload && (
                    <Typography as="h3" variant="h3" className="tw-font-medium tw-mt-6">
                      {t("uploadLicense")}
                    </Typography>
                  )}
                  <OrganizationLicenseUpload
                    organizationId={organizationId}
                    showAutomaticSyncAndManualUpload={showAutomaticSyncAndManualUpload}
                    onUpdated={licenseUploaded}
                  />
                </>
              )}
            </FormControlGroup>
          </>
        )}
      </Container>
    </>
  );
}

/** `true` when `expiration` parses to a date in the future (`isActive` computed). */
export function isLicenseActive(expiration: string | null | undefined, now = new Date()): boolean {
  if (!expiration) {
    return false;
  }
  const expirationDate = new Date(expiration);
  return !isNaN(expirationDate.getTime()) && expirationDate > now;
}

/**
 * React port of `SelfHostedAccountSubscriptionComponent`,
 * `#/settings/subscription/user-subscription` when self-hosted. `canMatch` and
 * `hasPremiumPersonallyGuard` stay on the route.
 */
export function SelfHostedAccountSubscriptionPage() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const api = useService(ApiService);
  const angularDialogs = useService(AngularDialogService);
  const environment = useService(EnvironmentService);
  const i18n = useService(I18nService);

  const account = useObservable(accounts.activeAccount$, undefined);
  const locale$ = useMemo(() => i18n.locale$ ?? of(""), [i18n]);
  const locale = useObservable(locale$, "");
  const cloudSubscriptionUrl$ = useMemo(
    () => environment.cloudWebVaultUrl$.pipe(map((url) => `${url}/#/settings/subscription`)),
    [environment],
  );
  const cloudSubscriptionUrl = useObservable(cloudSubscriptionUrl$, "");

  // `resource()`: loads on every account change and on `reload()`; `isLoading` covers reloads.
  // `loading` is derived: it is true until the load for the current account and reload token
  // has settled.
  const [reloadToken, setReloadToken] = useState(0);
  const loadKey = `${account?.id ?? ""}:${reloadToken}`;
  const [loaded, setLoaded] = useState<{
    key: string;
    subscription: SubscriptionResponse | null;
  } | null>(null);
  useEffect(() => {
    let current = true;
    const load = account ? api.getUserSubscription() : Promise.resolve(null);
    load.then(
      (value) => {
        if (current) setLoaded({ key: loadKey, subscription: value });
      },
      // Angular's resource errors here and its template throws; this shows the card without
      // an expiration instead (a recorded difference).
      () => {
        if (current) setLoaded({ key: loadKey, subscription: null });
      },
    );
    return () => {
      current = false;
    };
  }, [account, api, loadKey]);
  const loading = loaded?.key !== loadKey;
  // `resource.value()` keeps the previous value while reloading.
  const subscription = loaded?.subscription ?? null;

  const expiration = subscription?.expiration ?? null;
  const active = isLicenseActive(expiration);

  const updateLicense = async () => {
    const dialogRef = UpdateLicenseDialogComponent.open(angularDialogs, {
      data: { fromUserSubscriptionPage: true },
    });
    const result = await lastValueFrom(dialogRef.closed, { defaultValue: undefined });
    if (result === UpdateLicenseDialogResult.Updated) {
      setReloadToken((token) => token + 1);
    }
  };

  if (loading) {
    return <Spinner />;
  }

  return (
    <>
      <div className="tw-mt-10 tw-text-center tw-pb-4">
        <Typography as="h1" variant="h1" className="tw-my-0">
          {t("youHavePremium")}
        </Typography>
        <Typography as="p" variant="body1" className="tw-text-muted tw-mb-4 tw-mt-2">
          {t("viewAndManagePremiumSubscription")}
        </Typography>
      </div>

      <div className="tw-flex tw-justify-center">
        <BaseCard className="tw-w-[800px] tw-p-4 sm:tw-p-6">
          <div className="tw-flex tw-flex-col tw-gap-5">
            <div className="tw-flex tw-items-center tw-justify-between">
              <div>
                <Typography as="h2" variant="h2" className="tw-font-semibold tw-mb-0">
                  {t("premiumMembership")}
                </Typography>
              </div>
              {active && <Badge variant="success">{t("active")}</Badge>}
            </div>

            {expiration && (
              <Typography as="p" variant="body1" className="tw-m-0">
                {t("youNeedToUpdateLicenseFile")}{" "}
                <strong>{formatBillingDate(expiration, "MMMM d, y", locale)}</strong>.
              </Typography>
            )}

            <div className="tw-flex tw-gap-4">
              <Button
                type="button"
                buttonType="secondary"
                onClick={(): void => void updateLicense()}
              >
                {t("updateLicense")}
              </Button>
              <Button
                as="a"
                buttonType="secondary"
                href={cloudSubscriptionUrl}
                target="_blank"
                rel="noreferrer"
                endIcon="bwi-external-link"
              >
                {t("launchCloudSubscriptionSentenceCase")}
              </Button>
            </div>
          </div>
        </BaseCard>
      </div>
    </>
  );
}

/**
 * React port of `SelfHostedPremiumComponent`, `#/settings/subscription/premium` when
 * self-hosted.
 */
export function SelfHostedPremiumPage() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const billingProfile = useService(BillingAccountProfileStateService);
  const angularDialogs = useService(AngularDialogService);
  const environment = useService(EnvironmentService);
  const toast = useService(ToastService);
  const config = useService(ConfigService);
  const navigate = useNavigate();

  // `Vfo1TerminologyService.enabled`: the VFO1Foundation flag, `false` until it emits.
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);

  const cloudPremiumPageUrl$ = useMemo(
    () =>
      environment.cloudWebVaultUrl$.pipe(map((url) => `${url}/#/settings/subscription/premium`)),
    [environment],
  );
  // Angular builds the same URL for the Families button.
  const cloudFamiliesPageUrl$ = cloudPremiumPageUrl$;

  const premium$ = useMemo(
    () => hasPremiumPersonally$(accounts, billingProfile),
    [accounts, billingProfile],
  );
  const showUpgradeView$ = useMemo(() => premium$.pipe(map((has) => !has)), [premium$]);
  // `| async` is null until the first emission, which hides the section.
  const showUpgradeView = useObservable<boolean | null>(showUpgradeView$, null);

  const navigateToSubscription = useCallback(
    () => navigate(["../user-subscription"], { relative: true }),
    [navigate],
  );

  useEffect(() => {
    const subscription = redirectWhilePremium(premium$, navigateToSubscription);
    return () => subscription.unsubscribe();
  }, [premium$, navigateToSubscription]);

  const premiumFeatures = [
    t("builtInAuthenticator"),
    t("secureFileStorage"),
    t("emergencyAccess"),
    t("breachMonitoring"),
    t("andMoreFeatures"),
  ];
  const familiesFeatures = [
    t("premiumAccounts"),
    t("familiesUnlimitedSharing"),
    t(vfo1 ? "familiesUnlimitedSharedFolders" : "familiesUnlimitedCollections"),
    t("familiesSharedStorage"),
  ];

  const openUploadLicenseDialog = async () => {
    const dialogRef = UpdateLicenseDialogComponent.open(angularDialogs);
    const result = await lastValueFrom(dialogRef.closed, { defaultValue: undefined });
    if (result === UpdateLicenseDialogResult.Updated) {
      toast.showToast({ variant: "success", title: "", message: t("premiumUpdated") });
      await navigateToSubscription();
    }
  };

  // The URL always has a suffix, so the "not configured" branch never runs; kept for parity.
  const openCloudUrl = async (url$: typeof cloudPremiumPageUrl$) => {
    const url = await firstValueFrom(url$);
    if (!url) {
      toast.showToast({ variant: "error", title: "", message: t("cloudUrlNotConfigured") });
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="tw-max-w-3xl tw-mx-auto">
      {showUpgradeView && (
        <Section>
          <div className="tw-mt-10 tw-mb-4 tw-text-center">
            <Badge variant="secondary" truncate={false}>
              {t("bitwardenFreeplanMessage")}
            </Badge>
          </div>

          <div className="tw-text-center tw-rounded">
            <h1 className="tw-mt-2 tw-text-4xl">{t("upgradeCompleteSecurity")}</h1>
            <p className="tw-text-sm tw-text-muted tw-mb-6 tw-mt-4">
              {t("individualUpgradeDescriptionMessage")}
            </p>
          </div>

          <div className="tw-bg-secondary-100 tw-p-4 tw-rounded-lg tw-border tw-border-secondary-300 tw-mb-6">
            <p className="tw-font-semibold tw-mb-0.5">{t("alreadyHaveSubscriptionQuestion")}</p>
            <p className="tw-text-sm tw-text-muted tw-mb-0.5">
              {t(
                vfo1
                  ? "alreadyHaveSubscriptionSelfHostedMessageV3"
                  : "alreadyHaveSubscriptionSelfHostedMessage",
              )}
            </p>
            {/* An `a[bitLink]` with no href, as in Angular. */}
            <Link
              linkType="primary"
              onClick={(): void => void openUploadLicenseDialog()}
              className="tw-cursor-pointer tw-text-sm"
              endIcon="bwi-angle-right"
            >
              {t("uploadYourLicenseFile")}
            </Link>
          </div>

          <div className="tw-grid tw-grid-cols-1 md:tw-grid-cols-2 tw-gap-6 tw-mt-6 tw-justify-center">
            <div>
              <PricingCard
                tagline={t("planDescPremium")}
                button={{
                  type: "primary",
                  text: t("upgradeToPremium"),
                  icon: { type: "bwi-external-link", position: "after" },
                }}
                features={premiumFeatures}
                onButtonClick={() => void openCloudUrl(cloudPremiumPageUrl$)}
                title={
                  <Typography as="h3" variant="h3" className="tw-m-0">
                    {t("premium")}
                  </Typography>
                }
              />
            </div>
            <div>
              <PricingCard
                tagline={t("planDescFamiliesV2")}
                button={{
                  type: "secondary",
                  text: t("upgradeToFamilies"),
                  icon: { type: "bwi-external-link", position: "after" },
                }}
                features={familiesFeatures}
                onButtonClick={() => void openCloudUrl(cloudFamiliesPageUrl$)}
                title={
                  <Typography as="h3" variant="h3" className="tw-m-0">
                    {t("families")}
                  </Typography>
                }
              />
            </div>
          </div>

          <div className="tw-text-center tw-mt-6">
            <Link
              linkType="primary"
              href="https://bitwarden.com/pricing/"
              target="_blank"
              rel="noopener noreferrer"
              endIcon="bwi-external-link"
            >
              {t("viewAllPlans")}
            </Link>
          </div>
        </Section>
      )}
    </div>
  );
}
