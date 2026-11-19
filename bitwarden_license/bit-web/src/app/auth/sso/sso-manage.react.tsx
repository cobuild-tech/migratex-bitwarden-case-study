import { ChangeEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FieldPath } from "react-hook-form";
import { firstValueFrom } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import {
  getOrganizationById,
  InternalOrganizationServiceAbstraction,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { OrganizationData } from "@bitwarden/common/admin-console/models/data/organization.data";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import {
  MemberDecryptionType,
  OpenIdConnectRedirectBehavior,
  Saml2BindingType,
  Saml2NameIdFormat,
  Saml2SigningBehavior,
  SsoType,
} from "@bitwarden/common/auth/enums/sso";
import { SsoConfigApi } from "@bitwarden/common/auth/models/api/sso-config.api";
import { OrganizationSsoRequest } from "@bitwarden/common/auth/models/request/organization-sso.request";
import { OrganizationSsoResponse } from "@bitwarden/common/auth/models/response/organization-sso.response";
import { SsoConfigView } from "@bitwarden/common/auth/models/view/sso-config.view";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  BitForm,
  Button,
  Callout,
  Checkbox,
  ErrorSummary,
  FormControl,
  FormControlGroup,
  FormField,
  IconButton,
  Input,
  Link,
  PasswordInputToggle,
  RadioButton,
  Spinner,
  ToastService,
  Typography,
  ValidatorFn,
  Validators,
  UseBitFieldReturn,
  useBitField,
  useBitForm,
  useCopyClick,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useParams, useService } from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";
import { LogService } from "@bitwarden/logging";

import { validSsoType } from "./sso-validation";

const defaultSigningAlgorithm = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";

type OpenIdValues = SsoConfigView["openId"];
type SamlValues = SsoConfigView["saml"];
type SsoFormValues = {
  enabled: boolean;
  ssoIdentifier: string;
  configType: SsoType;
  memberDecryptionType: MemberDecryptionType;
  keyConnectorUrl: string;
  openId: OpenIdValues;
  saml: SamlValues;
};

type SsoUrls = {
  callbackPath: string;
  signedOutCallbackPath: string;
  spEntityId: string;
  spEntityIdStatic: string;
  spMetadataUrl: string;
  spAcsUrl: string;
};

const defaultValues: SsoFormValues = {
  enabled: false,
  ssoIdentifier: "",
  configType: SsoType.None,
  memberDecryptionType: MemberDecryptionType.MasterPassword,
  keyConnectorUrl: "",
  openId: {
    authority: "",
    clientId: "",
    clientSecret: "",
    metadataAddress: null as never,
    redirectBehavior: OpenIdConnectRedirectBehavior.RedirectGet,
    getClaimsFromUserInfoEndpoint: null as never,
    additionalScopes: null as never,
    additionalUserIdClaimTypes: null as never,
    additionalEmailClaimTypes: null as never,
    additionalNameClaimTypes: null as never,
    acrValues: null as never,
    expectedReturnAcrValue: null as never,
  },
  saml: {
    spUniqueEntityId: true,
    spNameIdFormat: Saml2NameIdFormat.NotConfigured,
    spOutboundSigningAlgorithm: defaultSigningAlgorithm,
    spSigningBehavior: Saml2SigningBehavior.IfIdpWantAuthnRequestsSigned,
    spMinIncomingSigningAlgorithm: defaultSigningAlgorithm,
    spWantAssertionsSigned: null as never,
    spValidateCertificates: null as never,
    idpEntityId: "",
    idpBindingType: Saml2BindingType.HttpRedirect,
    idpSingleSignOnServiceUrl: "",
    idpSingleLogoutServiceUrl: null as never,
    idpX509PublicCert: "",
    idpOutboundSigningAlgorithm: defaultSigningAlgorithm,
    idpAllowUnsolicitedAuthnResponse: null as never,
    idpAllowOutboundLogoutRequests: true,
    idpWantAuthnRequestsSigned: null as never,
  },
};

function responseValues(response: OrganizationSsoResponse): SsoFormValues {
  const view = new SsoConfigView(response);
  return {
    ...defaultValues,
    enabled: view.enabled ?? defaultValues.enabled,
    ssoIdentifier: view.ssoIdentifier ?? defaultValues.ssoIdentifier,
    configType: view.configType ?? defaultValues.configType,
    memberDecryptionType: view.memberDecryptionType ?? defaultValues.memberDecryptionType,
    keyConnectorUrl: view.keyConnectorUrl ?? defaultValues.keyConnectorUrl,
    openId: { ...defaultValues.openId, ...(view.openId ?? {}) },
    saml: { ...defaultValues.saml, ...(view.saml ?? {}) },
  };
}

function stripSpaces(event: ChangeEvent<HTMLInputElement>, onChange: (value: string) => void) {
  onChange(event.target.value.replace(/\s+/g, ""));
}

function AppLink({ children, destination }: { children: ReactNode; destination: string }) {
  const navigate = useNavigate();
  return (
    <Link
      as="button"
      type="button"
      onClick={() => {
        void navigate(destination, { relative: true });
      }}
    >
      {children}
    </Link>
  );
}

/** React port of the organization SSO settings page. */
export function SsoManagePage() {
  const { t } = useI18n();
  const { organizationId: organizationIdParam } = useParams();
  const organizationId = organizationIdParam as OrganizationId | undefined;
  const api = useService(ApiService);
  const platform = useService(PlatformUtilsService);
  const environment = useService(EnvironmentService);
  const organizations = useService(InternalOrganizationServiceAbstraction);
  const account = useService(AccountService);
  const organizationApi = useService(OrganizationApiServiceAbstraction);
  const toast = useService(ToastService);
  const validation = useService(ValidationService);
  const log = useService(LogService);
  const config = useService(ConfigService);
  const showKeyConnectorOptions = platform.isSelfHost();
  const vfo1Enabled = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]),
    false,
  );

  const form = useBitForm<SsoFormValues>({ mode: "all", defaultValues });
  const enabled = useBitField({ control: form.control, name: "enabled" });
  const enabledValue = form.watch("enabled");
  const configTypeValue = form.watch("configType");
  const memberDecryptionTypeValue = form.watch("memberDecryptionType");
  const keyConnectorUrlValue = form.watch("keyConnectorUrl");
  const spUniqueEntityIdValue = form.watch("saml.spUniqueEntityId");

  const typeValidator = useMemo<ValidatorFn>(
    () =>
      ({ value }) =>
        validSsoType(value as SsoType)
          ? null
          : { validSsoTypeRequired: { message: t("selectionIsRequired") } },
    [t],
  );
  const identifier = useBitField({
    control: form.control,
    name: "ssoIdentifier",
    validators: enabledValue ? [Validators.maxLength(50), Validators.required] : [],
  });
  const configType = useBitField({
    control: form.control,
    name: "configType",
    validators: enabledValue ? [typeValidator] : [],
  });
  const memberDecryptionType = useBitField({
    control: form.control,
    name: "memberDecryptionType",
  });

  const [keyConnectorInvalid, setKeyConnectorInvalid] = useState(false);
  const [keyConnectorPending, setKeyConnectorPending] = useState(false);
  const [haveTestedKeyConnector, setHaveTestedKeyConnector] = useState(false);
  const keyConnectorValidator = useMemo<ValidatorFn>(
    () =>
      ({ value }) =>
        keyConnectorInvalid
          ? { invalidUrl: { message: t("keyConnectorTestFail") } }
          : Validators.required({ value }),
    [keyConnectorInvalid, t],
  );
  const keyConnectorUrl = useBitField({
    control: form.control,
    name: "keyConnectorUrl",
    validators:
      showKeyConnectorOptions && memberDecryptionTypeValue === MemberDecryptionType.KeyConnector
        ? [keyConnectorValidator]
        : [],
  });
  const keyConnectorControl = keyConnectorInvalid
    ? {
        ...keyConnectorUrl.control,
        status: "INVALID" as const,
        touched: true,
        errors: { invalidUrl: { message: t("keyConnectorTestFail") } },
      }
    : keyConnectorUrl.control;

  const oidc = configTypeValue === SsoType.OpenIdConnect;
  const saml = configTypeValue === SsoType.Saml2;
  const authority = useBitField({
    control: form.control,
    name: "openId.authority",
    validators: oidc ? [Validators.required] : [],
  });
  const clientId = useBitField({
    control: form.control,
    name: "openId.clientId",
    validators: oidc ? [Validators.required] : [],
  });
  const clientSecret = useBitField({
    control: form.control,
    name: "openId.clientSecret",
    validators: oidc ? [Validators.required] : [],
  });
  const metadataAddress = useBitField({ control: form.control, name: "openId.metadataAddress" });
  const redirectBehavior = useBitField({
    control: form.control,
    name: "openId.redirectBehavior",
    validators: oidc ? [Validators.required] : [],
  });
  const getClaims = useBitField({
    control: form.control,
    name: "openId.getClaimsFromUserInfoEndpoint",
  });
  const additionalScopes = useBitField({ control: form.control, name: "openId.additionalScopes" });
  const additionalUserId = useBitField({
    control: form.control,
    name: "openId.additionalUserIdClaimTypes",
  });
  const additionalEmail = useBitField({
    control: form.control,
    name: "openId.additionalEmailClaimTypes",
  });
  const additionalName = useBitField({
    control: form.control,
    name: "openId.additionalNameClaimTypes",
  });
  const acrValues = useBitField({ control: form.control, name: "openId.acrValues" });
  const expectedAcr = useBitField({
    control: form.control,
    name: "openId.expectedReturnAcrValue",
  });

  const spUniqueEntityId = useBitField({
    control: form.control,
    name: "saml.spUniqueEntityId",
  });
  const spNameIdFormat = useBitField({ control: form.control, name: "saml.spNameIdFormat" });
  const spOutboundAlgorithm = useBitField({
    control: form.control,
    name: "saml.spOutboundSigningAlgorithm",
  });
  const spSigningBehavior = useBitField({
    control: form.control,
    name: "saml.spSigningBehavior",
  });
  const spMinAlgorithm = useBitField({
    control: form.control,
    name: "saml.spMinIncomingSigningAlgorithm",
  });
  const spWantAssertions = useBitField({
    control: form.control,
    name: "saml.spWantAssertionsSigned",
  });
  const spValidateCertificates = useBitField({
    control: form.control,
    name: "saml.spValidateCertificates",
  });
  const idpEntityId = useBitField({
    control: form.control,
    name: "saml.idpEntityId",
    validators: saml ? [Validators.required] : [],
  });
  const idpBindingType = useBitField({ control: form.control, name: "saml.idpBindingType" });
  const idpSsoUrl = useBitField({
    control: form.control,
    name: "saml.idpSingleSignOnServiceUrl",
    validators: saml ? [Validators.required] : [],
  });
  const idpLogoutUrl = useBitField({
    control: form.control,
    name: "saml.idpSingleLogoutServiceUrl",
  });
  const idpCertificate = useBitField({
    control: form.control,
    name: "saml.idpX509PublicCert",
    validators: saml ? [Validators.required] : [],
  });
  const idpOutboundAlgorithm = useBitField({
    control: form.control,
    name: "saml.idpOutboundSigningAlgorithm",
  });
  const idpAllowLogout = useBitField({
    control: form.control,
    name: "saml.idpAllowOutboundLogoutRequests",
  });
  const idpSignRequests = useBitField({
    control: form.control,
    name: "saml.idpWantAuthnRequestsSigned",
  });

  const [loading, setLoading] = useState(true);
  const [organization, setOrganization] = useState<Organization | undefined>();
  const [urls, setUrls] = useState<SsoUrls>({
    callbackPath: "",
    signedOutCallbackPath: "",
    spEntityId: "",
    spEntityIdStatic: "",
    spMetadataUrl: "",
    spAcsUrl: "",
  });
  const [showOpenIdCustomizations, setShowOpenIdCustomizations] = useState(false);
  const configuredKeyConnectorUrl = useRef<string | null>(null);
  const loadQueue = useRef(Promise.resolve());
  const memberChangeSequence = useRef(0);
  const { reset } = form;

  const applyResponse = useCallback(
    (response: OrganizationSsoResponse) => {
      configuredKeyConnectorUrl.current = response.data?.keyConnectorUrl ?? null;
      reset(responseValues(response));
      setKeyConnectorInvalid(false);
      setHaveTestedKeyConnector(false);
      setUrls({
        callbackPath: response.urls.callbackPath ?? "",
        signedOutCallbackPath: response.urls.signedOutCallbackPath ?? "",
        spEntityId: response.urls.spEntityId ?? "",
        spEntityIdStatic: response.urls.spEntityIdStatic ?? "",
        spMetadataUrl: response.urls.spMetadataUrl ?? "",
        spAcsUrl: response.urls.spAcsUrl ?? "",
      });
    },
    [reset],
  );

  useEffect(() => {
    if (!organizationId) return;
    let current = true;
    setLoading(true);
    loadQueue.current = loadQueue.current.then(async () => {
      try {
        const userId = await firstValueFrom(getUserId(account.activeAccount$));
        const org = await firstValueFrom(
          organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
        );
        const response = await organizationApi.getSso(organizationId);
        if (!current) return;
        setOrganization(org);
        applyResponse(response);
      } catch (error) {
        log.error("Error loading SSO configuration: ", error);
        validation.showError(error);
      } finally {
        if (current) setLoading(false);
      }
    });
    return () => {
      current = false;
      memberChangeSequence.current++;
    };
  }, [account, applyResponse, log, organizationApi, organizationId, organizations, validation]);

  const changeMemberDecryption = async (value: MemberDecryptionType) => {
    memberDecryptionType.field.onChange(value);
    setHaveTestedKeyConnector(false);
    setKeyConnectorInvalid(false);
    const sequence = ++memberChangeSequence.current;
    if (!showKeyConnectorOptions || value !== MemberDecryptionType.KeyConnector) {
      form.setValue("keyConnectorUrl", "", { shouldValidate: true, shouldDirty: true });
      return;
    }
    if (configuredKeyConnectorUrl.current) {
      form.setValue("keyConnectorUrl", configuredKeyConnectorUrl.current, {
        shouldValidate: true,
        shouldDirty: true,
      });
      return;
    }
    const env = await firstValueFrom(environment.environment$);
    if (sequence !== memberChangeSequence.current) return;
    form.setValue("keyConnectorUrl", `${env.getWebVaultUrl()}/key-connector`, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const testKeyConnector = async (force = false): Promise<boolean> => {
    if (!force && haveTestedKeyConnector) return !keyConnectorInvalid;
    if (!keyConnectorUrlValue.trim()) return false;
    setKeyConnectorPending(true);
    setKeyConnectorInvalid(false);
    try {
      await api.getKeyConnectorAlive(keyConnectorUrlValue);
      return true;
    } catch {
      setKeyConnectorInvalid(true);
      keyConnectorUrl.field.onBlur();
      return false;
    } finally {
      setHaveTestedKeyConnector(true);
      setKeyConnectorPending(false);
    }
  };

  const submit = async () => {
    form.markAllAsTouched();
    if (memberDecryptionTypeValue === MemberDecryptionType.KeyConnector) {
      setHaveTestedKeyConnector(false);
      if (!(await testKeyConnector(true))) {
        readOutErrors(1);
        return;
      }
    }
    if (!(await form.trigger())) {
      readOutErrors();
      return;
    }
    if (!organizationId) return;

    const values = form.getValues();
    const request = new OrganizationSsoRequest();
    request.enabled = values.enabled;
    request.identifier = values.ssoIdentifier === "" ? null! : values.ssoIdentifier;
    request.data = SsoConfigApi.fromView(values as SsoConfigView);
    const response = await organizationApi.updateSso(organizationId, request);
    applyResponse(response);

    const userId = await firstValueFrom(getUserId(account.activeAccount$));
    const currentOrganization = await firstValueFrom(
      organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
    );
    if (currentOrganization) {
      const updated: OrganizationData = {
        ...currentOrganization,
        ssoEnabled: request.enabled,
        ssoMemberDecryptionType: request.data.memberDecryptionType,
      };
      await organizations.upsert(updated, userId);
    }
    toast.showToast({ variant: "success", message: t("ssoSettingsSaved") });
  };

  const signingAlgorithms = [
    "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    "http://www.w3.org/2001/04/xmldsig-more#rsa-sha384",
    "http://www.w3.org/2001/04/xmldsig-more#rsa-sha512",
  ];
  const allControls = {
    enabled: enabled.control,
    identifier: identifier.control,
    configType: configType.control,
    memberDecryptionType: memberDecryptionType.control,
    keyConnectorUrl: keyConnectorControl,
    openId: {
      authority: authority.control,
      clientId: clientId.control,
      clientSecret: clientSecret.control,
      redirectBehavior: redirectBehavior.control,
    },
    saml: {
      idpEntityId: idpEntityId.control,
      idpSingleSignOnServiceUrl: idpSsoUrl.control,
      idpX509PublicCert: idpCertificate.control,
    },
  };

  function readOutErrors(minimumCount = 0) {
    const count = (controls: Record<string, unknown>): number =>
      Object.values(controls).reduce<number>((total, control) => {
        if (control && typeof control === "object" && "status" in control) {
          return total + Object.keys((control as { errors?: object | null }).errors ?? {}).length;
        }
        return total + count((control ?? {}) as Record<string, unknown>);
      }, 0);
    const errorCount = Math.max(count(allControls), minimumCount);
    const element = document.createElement("div");
    element.className = "tw-sr-only";
    element.id = "srErrorCount";
    element.setAttribute("aria-live", "polite");
    element.innerText = `${t("error")}: ${t(
      errorCount === 1 ? "formErrorSummarySingle" : "formErrorSummaryPlural",
      errorCount.toString(),
    )}`;
    document.getElementById("srErrorCount")?.remove();
    document.body.append(element);
  }

  return (
    <>
      <WebHeader title={t("singleSignOn")} />
      {loading ? (
        <div>
          <Spinner className="tw-text-muted" aria-hidden="true" />
          <span className="tw-sr-only">{t("loading")}</span>
        </div>
      ) : (
        <BitForm form={form} onSubmit={submit}>
          <p>
            {t("ssoPolicyHelpStart")}{" "}
            <AppLink destination="../policies">{t("ssoPolicyHelpAnchor")}</AppLink>{" "}
            {t("ssoPolicyHelpEnd")}
          </p>

          <FormControl label={t("allowSso")} hint={t("allowSsoDesc")}>
            <Checkbox
              {...enabled.field}
              id="enabled"
              checked={enabled.field.value}
              control={enabled.control}
            />
          </FormControl>

          <FormField
            label={t("ssoIdentifier")}
            controlId="ssoIdentifier"
            control={identifier.control}
            hint={
              <>
                {t("ssoIdentifierHint")}{" "}
                <AppLink destination="../domain-verification">
                  {t("claimedDomainsLearnMore")}
                </AppLink>
              </>
            }
          >
            <Input {...identifier.field} type="text" value={identifier.field.value ?? ""} />
          </FormField>

          <FormControlGroup
            as="bit-radio-group"
            block
            label={t("memberDecryptionOption")}
            value={memberDecryptionType.field.value}
            onChange={(value) => void changeMemberDecryption(value as MemberDecryptionType)}
            onBlur={memberDecryptionType.field.onBlur}
            control={memberDecryptionType.control}
          >
            <RadioButton
              id="memberDecryptionPass"
              value={MemberDecryptionType.MasterPassword}
              label={t("masterPass")}
            />
            {showKeyConnectorOptions && (
              <RadioButton
                id="memberDecryptionKey"
                value={MemberDecryptionType.KeyConnector}
                disabled={!organization?.useKeyConnector}
                label={
                  <>
                    {t("keyConnector")}{" "}
                    <Link
                      href="https://bitwarden.com/help/about-key-connector/"
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t("learnMore")}
                      startIcon="bwi-question-circle"
                    />
                  </>
                }
                hint={
                  <>
                    {t("memberDecryptionKeyConnectorDescStart")}{" "}
                    <AppLink destination="../policies">
                      {t("memberDecryptionKeyConnectorDescLink")}
                    </AppLink>{" "}
                    {t("memberDecryptionKeyConnectorDescEnd")}
                  </>
                }
              />
            )}
            <RadioButton
              id="memberDecryptionTde"
              value={MemberDecryptionType.TrustedDeviceEncryption}
              label={t("trustedDevices")}
              hint={
                vfo1Enabled ? (
                  <>
                    {t("memberDecryptionOptionTdeDescPart1")}{" "}
                    <AppLink destination="../policies">
                      {t("memberDecryptionOptionTdeDescVfo1Link1")}
                    </AppLink>
                    {t("memberDecryptionOptionTdeDescVfo1Part2")}{" "}
                    <AppLink destination="../policies">
                      {t("memberDecryptionOptionTdeDescVfo1Link2")}
                    </AppLink>
                    {t("memberDecryptionOptionTdeDescVfo1Part3")}{" "}
                    <AppLink destination="../policies">
                      {t("memberDecryptionOptionTdeDescVfo1Link3")}
                    </AppLink>{" "}
                    {t("memberDecryptionOptionTdeDescVfo1Part4")}
                  </>
                ) : (
                  <>
                    {t("memberDecryptionOptionTdeDescPart1")}{" "}
                    <AppLink destination="../policies">
                      {t("memberDecryptionOptionTdeDescLink1")}
                    </AppLink>{" "}
                    {t("memberDecryptionOptionTdeDescPart2")}{" "}
                    <AppLink destination="../policies">
                      {t("memberDecryptionOptionTdeDescLink2")}
                    </AppLink>{" "}
                    {t("memberDecryptionOptionTdeDescPart3")}{" "}
                    <AppLink destination="../policies">
                      {t("memberDecryptionOptionTdeDescLink3")}
                    </AppLink>{" "}
                    {t("memberDecryptionOptionTdeDescPart4")}
                  </>
                )
              }
            />
          </FormControlGroup>

          {showKeyConnectorOptions &&
            memberDecryptionTypeValue === MemberDecryptionType.KeyConnector && (
              <>
                <Callout type="warning">{t("keyConnectorWarning")}</Callout>
                <FormField
                  label={t("keyConnectorUrl")}
                  controlId="keyConnectorUrl"
                  required
                  control={keyConnectorControl}
                  suffix={
                    <Link
                      as="button"
                      type="button"
                      disabled={!keyConnectorUrlValue.trim()}
                      onClick={() => void testKeyConnector()}
                    >
                      {keyConnectorPending ? (
                        <Spinner aria-label={t("loading")} />
                      ) : (
                        t("keyConnectorTest")
                      )}
                    </Link>
                  }
                  hint={
                    haveTestedKeyConnector && !keyConnectorInvalid ? (
                      <small className="tw-text-success-600" aria-live="polite">
                        <i className="bwi bwi-check-circle" aria-hidden="true" />{" "}
                        {t("keyConnectorTestSuccess")}
                      </small>
                    ) : undefined
                  }
                >
                  <Input
                    {...keyConnectorUrl.field}
                    type="text"
                    required
                    value={keyConnectorUrl.field.value ?? ""}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => {
                      setHaveTestedKeyConnector(false);
                      setKeyConnectorInvalid(false);
                      stripSpaces(event, keyConnectorUrl.field.onChange);
                    }}
                  />
                </FormField>
              </>
            )}

          <hr className="tw-mb-4" />
          <FormField label={t("type")} control={configType.control} controlId="configType">
            <Input
              as="select"
              value={configType.field.value}
              onChange={(event) => configType.field.onChange(Number(event.target.value))}
              onBlur={configType.field.onBlur}
            >
              <option value={SsoType.None} disabled>
                {t("selectType")}
              </option>
              <option value={SsoType.OpenIdConnect}>OpenID Connect</option>
              <option value={SsoType.Saml2}>SAML 2.0</option>
            </Input>
          </FormField>

          {oidc && (
            <section>
              <Typography as="h2" variant="h2">
                {t("openIdConnectConfig")}
              </Typography>
              <ReadonlyField label={t("callbackPath")} value={urls.callbackPath} />
              <ReadonlyField
                label={t("signedOutCallbackPath")}
                value={urls.signedOutCallbackPath}
              />
              <FormField label={t("authority")} control={authority.control} controlId="authority">
                <Input
                  {...authority.field}
                  type="text"
                  value={authority.field.value ?? ""}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    stripSpaces(event, authority.field.onChange)
                  }
                />
              </FormField>
              <FormField label={t("clientId")} control={clientId.control} controlId="clientId">
                <Input
                  {...clientId.field}
                  type="text"
                  value={clientId.field.value ?? ""}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    stripSpaces(event, clientId.field.onChange)
                  }
                />
              </FormField>
              <FormField
                label={t("clientSecret")}
                controlId="clientSecret"
                control={clientSecret.control}
                suffix={<PasswordInputToggle type="button" />}
              >
                <Input
                  {...clientSecret.field}
                  type="password"
                  value={clientSecret.field.value ?? ""}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    stripSpaces(event, clientSecret.field.onChange)
                  }
                />
              </FormField>
              <FormField
                label={t("metadataAddress")}
                controlId="metadataAddress"
                hint={t("openIdAuthorityRequired")}
                control={metadataAddress.control}
              >
                <Input
                  {...metadataAddress.field}
                  type="text"
                  value={metadataAddress.field.value ?? ""}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    stripSpaces(event, metadataAddress.field.onChange)
                  }
                />
              </FormField>
              <EnumSelect
                label={t("oidcRedirectBehavior")}
                field={redirectBehavior}
                options={[
                  [OpenIdConnectRedirectBehavior.RedirectGet, "Redirect GET"],
                  [OpenIdConnectRedirectBehavior.FormPost, "Form POST"],
                ]}
              />
              <FormControl label={t("getClaimsFromUserInfoEndpoint")}>
                <Checkbox
                  {...getClaims.field}
                  id="getClaimsFromUserInfoEndpoint"
                  checked={getClaims.field.value ?? false}
                  control={getClaims.control}
                />
              </FormControl>
              <div
                className="tw-flex tw-flex-row tw-items-center tw-my-3 tw-text-main hover:tw-cursor-pointer"
                onClick={() => setShowOpenIdCustomizations((value) => !value)}
              >
                <Typography
                  as="h3"
                  variant="h3"
                  className="tw-mb-0 tw-mr-2 tw-font-normal tw-uppercase"
                  id="customizations-header"
                >
                  {t("openIdOptionalCustomizations")}
                </Typography>
                <Link
                  as="button"
                  type="button"
                  role="button"
                  aria-controls="customizations"
                  aria-expanded={showOpenIdCustomizations}
                  aria-labelledby="customizations-header"
                  startIcon={showOpenIdCustomizations ? "bwi-angle-down" : "bwi-angle-right"}
                  onClick={(event) => {
                    event.stopPropagation();
                    setShowOpenIdCustomizations((value) => !value);
                  }}
                />
              </div>
              <div id="customizations" hidden={!showOpenIdCustomizations}>
                <TextField
                  label={t("additionalScopes")}
                  field={additionalScopes}
                  hint={t("separateMultipleWithComma")}
                />
                <TextField
                  label={t("additionalUserIdClaimTypes")}
                  field={additionalUserId}
                  hint={t("separateMultipleWithComma")}
                />
                <TextField
                  label={t("additionalEmailClaimTypes")}
                  field={additionalEmail}
                  hint={t("separateMultipleWithComma")}
                />
                <TextField
                  label={t("additionalNameClaimTypes")}
                  field={additionalName}
                  hint={t("separateMultipleWithComma")}
                />
                <TextField label={t("acrValues")} field={acrValues} hint="acr_values" />
                <TextField
                  label={t("expectedReturnAcrValue")}
                  field={expectedAcr}
                  hint="acr_validaton"
                />
              </div>
            </section>
          )}

          {saml && (
            <section>
              <Typography as="h2" variant="h2">
                {t("samlSpConfig")}
              </Typography>
              <FormControl label={t("spUniqueEntityId")} hint={t("spUniqueEntityIdDesc")}>
                <Checkbox
                  {...spUniqueEntityId.field}
                  id="spUniqueEntityId"
                  checked={spUniqueEntityId.field.value ?? false}
                  control={spUniqueEntityId.control}
                />
              </FormControl>
              <ReadonlyField
                label={t("spEntityId")}
                value={spUniqueEntityIdValue ? urls.spEntityId : urls.spEntityIdStatic}
              />
              <ReadonlyField
                label={t("spMetadataUrl")}
                value={urls.spMetadataUrl}
                launch={() => platform.launchUri(urls.spMetadataUrl)}
              />
              <ReadonlyField label={t("spAcsUrl")} value={urls.spAcsUrl} />
              <EnumSelect
                label={t("spNameIdFormat")}
                field={spNameIdFormat}
                options={[
                  [Saml2NameIdFormat.NotConfigured, "Not Configured"],
                  [Saml2NameIdFormat.Unspecified, "Unspecified"],
                  [Saml2NameIdFormat.EmailAddress, "Email Address"],
                  [Saml2NameIdFormat.X509SubjectName, "X.509 Subject Name"],
                  [Saml2NameIdFormat.WindowsDomainQualifiedName, "Windows Domain Qualified Name"],
                  [Saml2NameIdFormat.KerberosPrincipalName, "Kerberos Principal Name"],
                  [Saml2NameIdFormat.EntityIdentifier, "Entity Identifier"],
                  [Saml2NameIdFormat.Persistent, "Persistent"],
                  [Saml2NameIdFormat.Transient, "Transient"],
                ]}
              />
              <StringSelect
                label={t("spOutboundSigningAlgorithm")}
                field={spOutboundAlgorithm}
                options={signingAlgorithms}
              />
              <EnumSelect
                label={t("spSigningBehavior")}
                field={spSigningBehavior}
                options={[
                  [
                    Saml2SigningBehavior.IfIdpWantAuthnRequestsSigned,
                    "If IdP Wants Authn Requests Signed",
                  ],
                  [Saml2SigningBehavior.Always, "Always"],
                  [Saml2SigningBehavior.Never, "Never"],
                ]}
              />
              <StringSelect
                label={t("spMinIncomingSigningAlgorithm")}
                field={spMinAlgorithm}
                options={signingAlgorithms}
              />
              <CheckField
                id="spWantAssertionsSigned"
                label={t("spWantAssertionsSigned")}
                field={spWantAssertions}
              />
              <CheckField
                id="spValidateCertificates"
                label={t("spValidateCertificates")}
                field={spValidateCertificates}
              />

              <Typography as="h2" variant="h2">
                {t("samlIdpConfig")}
              </Typography>
              <TextField label={t("idpEntityId")} field={idpEntityId} />
              <EnumSelect
                label={t("idpBindingType")}
                field={idpBindingType}
                options={[
                  [Saml2BindingType.HttpRedirect, "Redirect"],
                  [Saml2BindingType.HttpPost, "HTTP POST"],
                ]}
              />
              <TextField label={t("idpSingleSignOnServiceUrl")} field={idpSsoUrl} strip />
              <TextField label={t("idpSingleLogoutServiceUrl")} field={idpLogoutUrl} strip />
              <FormField
                label={t("idpX509PublicCert")}
                control={idpCertificate.control}
                controlId="saml.idpX509PublicCert"
              >
                <Input
                  {...idpCertificate.field}
                  as="textarea"
                  rows={6}
                  value={idpCertificate.field.value ?? ""}
                />
              </FormField>
              <StringSelect
                label={t("idpOutboundSigningAlgorithm")}
                field={idpOutboundAlgorithm}
                options={signingAlgorithms}
              />
              <CheckField
                id="idpAllowOutboundLogoutRequests"
                label={t("idpAllowOutboundLogoutRequests")}
                field={idpAllowLogout}
              />
              <CheckField
                id="idpWantAuthnRequestsSigned"
                label={t("idpSignAuthenticationRequests")}
                field={idpSignRequests}
              />
            </section>
          )}

          <Button type="submit" buttonType="primary" formButton>
            {t("save")}
          </Button>
          <ErrorSummary controls={allControls} />
        </BitForm>
      )}
    </>
  );
}

type BitField<TName extends FieldPath<SsoFormValues>> = UseBitFieldReturn<SsoFormValues, TName>;

function TextField<TName extends FieldPath<SsoFormValues>>({
  label,
  field,
  hint,
  strip = false,
}: {
  label: string;
  field: BitField<TName>;
  hint?: ReactNode;
  strip?: boolean;
}) {
  return (
    <FormField label={label} hint={hint} control={field.control} controlId={field.field.name}>
      <Input
        {...field.field}
        type="text"
        value={(field.field.value as string | null | undefined) ?? ""}
        onChange={
          strip
            ? (event: ChangeEvent<HTMLInputElement>) => stripSpaces(event, field.field.onChange)
            : field.field.onChange
        }
      />
    </FormField>
  );
}

function CheckField<TName extends FieldPath<SsoFormValues>>({
  id,
  label,
  field,
}: {
  id: string;
  label: string;
  field: BitField<TName>;
}) {
  return (
    <FormControl label={label}>
      <Checkbox
        {...field.field}
        id={id}
        checked={(field.field.value as boolean | null | undefined) ?? false}
        control={field.control}
      />
    </FormControl>
  );
}

function EnumSelect<TName extends FieldPath<SsoFormValues>>({
  label,
  field,
  options,
}: {
  label: string;
  field: BitField<TName>;
  options: Array<[number, string]>;
}) {
  return (
    <FormField label={label} control={field.control} controlId={field.field.name}>
      <Input
        as="select"
        value={field.field.value as number}
        onChange={(event) => field.field.onChange(Number(event.target.value))}
        onBlur={field.field.onBlur}
      >
        {options.map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </Input>
    </FormField>
  );
}

function StringSelect<TName extends FieldPath<SsoFormValues>>({
  label,
  field,
  options,
}: {
  label: string;
  field: BitField<TName>;
  options: string[];
}) {
  return (
    <FormField label={label} control={field.control} controlId={field.field.name}>
      <Input
        as="select"
        value={(field.field.value as string | null | undefined) ?? ""}
        onChange={field.field.onChange}
        onBlur={field.field.onBlur}
      >
        {options.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </Input>
    </FormField>
  );
}

function ReadonlyField({
  label,
  value,
  launch,
}: {
  label: string;
  value: string;
  launch?: () => void;
}) {
  const { t } = useI18n();
  const copy = useCopyClick({ value });
  return (
    <FormField
      label={label}
      readOnly
      suffix={[
        ...(launch
          ? [
              <IconButton
                key="launch"
                type="button"
                icon="bwi-external-link"
                label={t("launch")}
                action={launch}
              />,
            ]
          : []),
        <IconButton
          key="copy"
          type="button"
          icon="bwi-clone"
          label={t("copyValue")}
          action={copy}
        />,
      ]}
    >
      <Input type="text" value={value} readOnly />
    </FormField>
  );
}
