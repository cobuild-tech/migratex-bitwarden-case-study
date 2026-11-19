import type { Meta, StoryObj } from "@storybook/react-vite";
import { of } from "rxjs";
import { action } from "storybook/actions";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { InternalOrganizationServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { MemberDecryptionType, SsoType } from "@bitwarden/common/auth/enums/sso";
import { OrganizationSsoResponse } from "@bitwarden/common/auth/models/response/organization-sso.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { LogService } from "@bitwarden/logging";

import { SsoManagePage } from "./sso-manage.react";

const response = new OrganizationSsoResponse({
  Enabled: true,
  Identifier: "story-sso",
  Data: {
    ConfigType: SsoType.OpenIdConnect,
    MemberDecryptionType: MemberDecryptionType.TrustedDeviceEncryption,
    Authority: "https://idp.example.com",
    ClientId: "storybook-client",
    ClientSecret: "secret",
  },
  Urls: {
    CallbackPath: "https://vault.example.com/oidc-signin",
    SignedOutCallbackPath: "https://vault.example.com/oidc-signedout",
    SpEntityId: "https://vault.example.com/sp",
    SpEntityIdStatic: "https://vault.example.com/sp/static",
    SpMetadataUrl: "https://vault.example.com/sp/metadata",
    SpAcsUrl: "https://vault.example.com/sp/acs",
  },
});

function locatorFor(vfo1: boolean): ServiceLocator {
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key, translationLocale: "en-US" }],
    [
      ConfigService,
      { getFeatureFlag$: (flag: FeatureFlag) => of(flag === FeatureFlag.VFO1Foundation && vfo1) },
    ],
    [AccountService, { activeAccount$: of({ id: "user-story" }) }],
    [
      InternalOrganizationServiceAbstraction,
      {
        organizations$: () => of([{ id: "org-story", useKeyConnector: false }]),
        upsert: action("upsert"),
      },
    ],
    [
      OrganizationApiServiceAbstraction,
      { getSso: async () => response, updateSso: async () => response },
    ],
    [
      PlatformUtilsService,
      { isSelfHost: () => false, copyToClipboard: action("copy"), launchUri: action("launch") },
    ],
    [
      EnvironmentService,
      { environment$: of({ getWebVaultUrl: () => "https://vault.example.com" }) },
    ],
    [ApiService, { getKeyConnectorAlive: action("getKeyConnectorAlive") }],
    [ValidationService, { showError: action("showError") }],
    [ToastService, { showToast: action("showToast") }],
    [LogService, { error: action("error") }],
  ]);
  return {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T | undefined) ?? null,
  };
}

const meta = {
  title: "Admin Console/Auth/SSO Settings (React)",
  component: SsoManagePage,
  decorators: [
    (Story, { parameters }) => (
      <ServicesProvider locator={locatorFor(parameters.vfo1 ?? false)}>
        <NavigationProvider
          navigation={{
            navigate: async () => true,
            params$: of({ organizationId: "org-story" }),
            queryParams$: of({}),
          }}
        >
          <Story />
        </NavigationProvider>
      </ServicesProvider>
    ),
  ],
} satisfies Meta<typeof SsoManagePage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FlagOff: Story = {};
export const FlagOn: Story = { parameters: { vfo1: true } };
