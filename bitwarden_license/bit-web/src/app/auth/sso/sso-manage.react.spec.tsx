import { fireEvent, screen, waitFor } from "@testing-library/react";
import { of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { InternalOrganizationServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import {
  MemberDecryptionType,
  OpenIdConnectRedirectBehavior,
  Saml2BindingType,
  Saml2NameIdFormat,
  Saml2SigningBehavior,
  SsoType,
} from "@bitwarden/common/auth/enums/sso";
import { OrganizationSsoResponse } from "@bitwarden/common/auth/models/response/organization-sso.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import { LogService } from "@bitwarden/logging";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { SsoManagePage } from "./sso-manage.react";

jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({ title }: { title: string }) => <header>{title}</header>,
}));

const urls = {
  CallbackPath: "https://example.test/oidc-signin",
  SignedOutCallbackPath: "https://example.test/oidc-signedout",
  SpEntityId: "https://example.test/sp/unique",
  SpEntityIdStatic: "https://example.test/sp/static",
  SpMetadataUrl: "https://example.test/sp/metadata",
  SpAcsUrl: "https://example.test/sp/acs",
};

function response(configType: SsoType = SsoType.OpenIdConnect) {
  return new OrganizationSsoResponse({
    Enabled: true,
    Identifier: "example-sso",
    Data: {
      ConfigType: configType,
      MemberDecryptionType: MemberDecryptionType.MasterPassword,
      KeyConnectorUrl: null,
      Authority: "https://idp.example.test",
      ClientId: "client-id",
      ClientSecret: "client-secret",
      MetadataAddress: "",
      RedirectBehavior: OpenIdConnectRedirectBehavior.RedirectGet,
      GetClaimsFromUserInfoEndpoint: false,
      AdditionalScopes: "",
      AdditionalUserIdClaimTypes: "",
      AdditionalEmailClaimTypes: "",
      AdditionalNameClaimTypes: "",
      AcrValues: "",
      ExpectedReturnAcrValue: "",
      SpUniqueEntityId: true,
      SpNameIdFormat: Saml2NameIdFormat.NotConfigured,
      SpOutboundSigningAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
      SpSigningBehavior: Saml2SigningBehavior.IfIdpWantAuthnRequestsSigned,
      SpMinIncomingSigningAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
      SpWantAssertionsSigned: false,
      SpValidateCertificates: false,
      IdpEntityId: "https://idp.example.test",
      IdpBindingType: Saml2BindingType.HttpRedirect,
      IdpSingleSignOnServiceUrl: "https://idp.example.test/sso",
      IdpSingleLogoutServiceUrl: "",
      IdpX509PublicCert: "certificate",
      IdpOutboundSigningAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
      IdpAllowUnsolicitedAuthnResponse: false,
      IdpDisableOutboundLogoutRequests: false,
      IdpWantAuthnRequestsSigned: false,
    },
    Urls: urls,
  });
}

function setup({
  initial = response(),
  selfHost = false,
  useKeyConnector = false,
  keyConnectorAlive = true,
}: {
  initial?: OrganizationSsoResponse;
  selfHost?: boolean;
  useKeyConnector?: boolean;
  keyConnectorAlive?: boolean;
} = {}) {
  const organization = {
    id: "org-id",
    name: "Test Org",
    useKeyConnector,
    ssoEnabled: false,
  };
  const organizationApi = {
    getSso: jest.fn().mockResolvedValue(initial),
    updateSso: jest.fn().mockImplementation(async (_id, request) => {
      const next = response(request.data.configType);
      next.enabled = request.enabled;
      next.identifier = request.identifier;
      next.data = request.data;
      return next;
    }),
  };
  const organizations = {
    organizations$: jest.fn(() => of([organization])),
    upsert: jest.fn().mockResolvedValue(undefined),
  };
  const keyConnectorCheck = jest.fn(() =>
    keyConnectorAlive ? Promise.resolve() : Promise.reject(new Error("unavailable")),
  );
  const toast = { showToast: jest.fn() };
  const validation = { showError: jest.fn() };
  renderWithServices(
    <SsoManagePage />,
    [
      [ApiService, { getKeyConnectorAlive: keyConnectorCheck }],
      [OrganizationApiServiceAbstraction, organizationApi],
      [InternalOrganizationServiceAbstraction, organizations],
      [AccountService, { activeAccount$: of({ id: "user-id" }) }],
      [
        PlatformUtilsService,
        { isSelfHost: () => selfHost, copyToClipboard: jest.fn(), launchUri: jest.fn() },
      ],
      [
        EnvironmentService,
        { environment$: of({ getWebVaultUrl: () => "https://vault.example.test" }) },
      ],
      [ValidationService, validation],
      [ToastService, toast],
      [LogService, { error: jest.fn() }],
      [
        ConfigService,
        { getFeatureFlag$: (flag: FeatureFlag) => of(flag === FeatureFlag.VFO1Foundation) },
      ],
    ],
    {},
    { organizationId: "org-id" },
  );
  return { organizationApi, organizations, keyConnectorCheck, toast, validation };
}

async function loadedTypeSelect() {
  await screen.findByText("openIdConnectConfig");
  return screen.getByLabelText("type") as HTMLSelectElement;
}

describe("SsoManagePage", () => {
  it("loads the OIDC configuration and callback values", async () => {
    const { organizationApi } = setup();

    expect(await screen.findByDisplayValue("example-sso")).toBeTruthy();
    expect(screen.getByText("openIdConnectConfig")).toBeTruthy();
    expect(screen.getByDisplayValue(urls.CallbackPath)).toBeTruthy();
    expect(screen.getByDisplayValue("https://idp.example.test")).toBeTruthy();
    expect(organizationApi.getSso).toHaveBeenCalledWith("org-id");
  });

  it("switches from OIDC to SAML and renders every required IdP field", async () => {
    setup();
    const type = await loadedTypeSelect();
    fireEvent.change(type, { target: { value: String(SsoType.Saml2) } });

    expect(screen.queryByText("openIdConnectConfig")).toBeNull();
    expect(screen.getByText("samlSpConfig")).toBeTruthy();
    expect(screen.getByText("samlIdpConfig")).toBeTruthy();
    expect(screen.getByText("idpEntityId")).toBeTruthy();
    expect(screen.getByText("idpSingleSignOnServiceUrl")).toBeTruthy();
    expect(screen.getByText("idpX509PublicCert")).toBeTruthy();
  });

  it("switches from SAML to OIDC without losing the loaded OIDC values", async () => {
    setup({ initial: response(SsoType.Saml2) });
    await screen.findByText("samlSpConfig");
    fireEvent.change(screen.getByLabelText("type"), {
      target: { value: String(SsoType.OpenIdConnect) },
    });

    expect(screen.queryByText("samlSpConfig")).toBeNull();
    expect(screen.getByText("openIdConnectConfig")).toBeTruthy();
    expect(screen.getByText("clientId")).toBeTruthy();
  });

  it("requires a type and identifier only while SSO is enabled", async () => {
    setup();
    await loadedTypeSelect();
    fireEvent.change(screen.getByDisplayValue("example-sso"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("type"), { target: { value: String(SsoType.None) } });
    fireEvent.click(document.querySelector<HTMLButtonElement>('button[type="submit"]')!);

    await waitFor(() => expect(screen.getByText("selectionIsRequired")).toBeTruthy());
    expect(screen.getByText("inputRequired")).toBeTruthy();

    fireEvent.click(document.querySelector("#enabled")!);
    fireEvent.click(document.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    await waitFor(() => expect(screen.queryByText("selectionIsRequired")).toBeNull());
  });

  it("submits the selected SAML data and updates the shared organization", async () => {
    const { organizationApi, organizations, toast } = setup({ initial: response(SsoType.Saml2) });
    await screen.findByText("samlSpConfig");
    fireEvent.change(screen.getByDisplayValue("https://idp.example.test"), {
      target: { value: "new-idp-entity" },
    });
    fireEvent.click(document.querySelector<HTMLButtonElement>('button[type="submit"]')!);

    await waitFor(() => expect(organizationApi.updateSso).toHaveBeenCalledTimes(1));
    expect(organizationApi.updateSso.mock.calls[0][1].data.idpEntityId).toBe("new-idp-entity");
    expect(organizations.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ ssoEnabled: true }),
      "user-id",
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "ssoSettingsSaved",
    });
  });

  it("prepopulates and validates the self-hosted Key Connector URL", async () => {
    const { keyConnectorCheck } = setup({ selfHost: true, useKeyConnector: true });
    await loadedTypeSelect();
    fireEvent.click(document.querySelector("#memberDecryptionKey-input")!);

    const input = await screen.findByDisplayValue("https://vault.example.test/key-connector");
    expect(input).toBeTruthy();
    fireEvent.click(screen.getByText("keyConnectorTest").closest("button")!);
    await waitFor(() =>
      expect(keyConnectorCheck).toHaveBeenCalledWith("https://vault.example.test/key-connector"),
    );
    expect(await screen.findByText("keyConnectorTestSuccess")).toBeTruthy();
  });

  it("blocks save when the Key Connector health check fails", async () => {
    const { organizationApi, keyConnectorCheck } = setup({
      selfHost: true,
      useKeyConnector: true,
      keyConnectorAlive: false,
    });
    await loadedTypeSelect();
    fireEvent.click(document.querySelector("#memberDecryptionKey-input")!);
    await screen.findByDisplayValue("https://vault.example.test/key-connector");
    fireEvent.click(document.querySelector<HTMLButtonElement>('button[type="submit"]')!);

    await waitFor(() => expect(keyConnectorCheck).toHaveBeenCalled());
    expect(await screen.findByText("keyConnectorTestFail")).toBeTruthy();
    expect(organizationApi.updateSso).not.toHaveBeenCalled();
  });
});
