import type { Meta, StoryObj } from "@storybook/react-vite";
import { BehaviorSubject, of } from "rxjs";

import { LoginEmailServiceAbstraction } from "@bitwarden/auth/common";
import { AccountApiService } from "@bitwarden/common/auth/abstractions/account-api.service";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { ClientType } from "@bitwarden/common/enums";
import { AvailableRegionsService } from "@bitwarden/common/platform/abstractions/available-regions.service";
import {
  EnvironmentService,
  Region,
} from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DialogService, ToastService } from "@bitwarden/react-components";
import {
  AnonLayoutWrapperDataService,
  NavigationProvider,
  ServiceLocator,
  ServicesProvider,
} from "@bitwarden/react-core";

import { RegistrationStartPage } from "./registration-start";

/** The options of the Angular story's `decorators(...)`, minus the non-web client types. */
type StoryOptions = {
  isSelfHost?: boolean;
  queryParams?: Record<string, string>;
  defaultRegion?: Region;
  initialLoginEmail?: string;
};

const regions = [
  { key: Region.US, domain: "bitwarden.com", urls: {} },
  { key: Region.EU, domain: "bitwarden.eu", urls: {} },
];

const messages: Record<string, string> = {
  creatingAccountOn: "Creating account on",
  emailAddress: "Email address",
  name: "Name",
  receiveMarketingEmails:
    "Get emails from Bitwarden for announcements, advice, and research opportunities.",
  unsubscribe: "Unsubscribe",
  atAnyTime: "at any time.",
  continue: "Continue",
  byContinuingYouAgreeToThe: "By continuing, you agree to the",
  termsOfService: "Terms of Service",
  and: "and",
  privacyPolicy: "Privacy Policy",
  selectPlaceholder: "-- Select --",
  required: "required",
  inputRequired: "Input is required.",
  inputEmail: "Input is not an email address.",
  fieldsNeedAttention: "__$1__ field(s) above need your attention.",
  followTheLinkInTheEmailSentTo: "Follow the link in the email sent to",
  andContinueCreatingYourAccount: "and continue creating your account.",
  noEmail: "No email?",
  goBack: "Go back",
  toEditYourEmailAddress: "to edit your email address.",
};

function locatorFor(options: StoryOptions): ServiceLocator {
  const services = new Map<unknown, unknown>([
    [
      I18nService,
      {
        t: (key: string, ...params: string[]) => {
          let value = messages[key] ?? key;
          params.forEach((p, i) => (value = value.replace(`__$${i + 1}__`, String(p ?? ""))));
          return value;
        },
        translationLocale: "en-US",
      },
    ],
    [
      EnvironmentService,
      {
        environment$: of({ getRegion: () => options.defaultRegion ?? Region.US }),
        availableRegions: () => regions,
        setEnvironment: () => Promise.resolve({}),
      },
    ],
    [AvailableRegionsService, { availableRegions$: of(regions) }],
    [
      PlatformUtilsService,
      { isSelfHost: () => options.isSelfHost ?? false, getClientType: () => ClientType.Web },
    ],
    [
      LoginEmailServiceAbstraction,
      { loginEmail$: new BehaviorSubject<string | null>(options.initialLoginEmail ?? null) },
    ],
    [
      AnonLayoutWrapperDataService,
      { setAnonLayoutWrapperData: () => {}, resetToCachedRouteData: () => {} },
    ],
    [ToastService, { showToast: () => {} }],
    [DialogService, {}],
    [AccountApiService, { registerSendVerificationEmail: () => Promise.resolve(null) }],
    // Returning null keeps the stories on the default title and skips the invite branches.
    [OrganizationInviteService, { getOpenOrgInvite: () => Promise.resolve(null) }],
    [ValidationService, { showError: (): string[] => [] }],
  ]);
  return {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T | undefined) ?? null,
  };
}

const meta = {
  title: "Auth/Registration/Registration Start (React)",
  component: RegistrationStartPage,
  decorators: [
    (Story, { parameters }) => {
      const options = (parameters.registration ?? {}) as StoryOptions;
      return (
        <ServicesProvider locator={locatorFor(options)}>
          <NavigationProvider
            navigation={{
              navigate: async () => true,
              params$: of({}),
              queryParams$: of(options.queryParams ?? {}),
            }}
          >
            <Story />
          </NavigationProvider>
        </ServicesProvider>
      );
    },
  ],
} satisfies Meta<typeof RegistrationStartPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WebUSRegionExample: Story = {
  parameters: { registration: { defaultRegion: Region.US } },
};

export const WebEURegionExample: Story = {
  parameters: { registration: { defaultRegion: Region.EU } },
};

export const WebUSRegionQueryParamsExample: Story = {
  parameters: {
    registration: {
      defaultRegion: Region.US,
      queryParams: { email: "jaredWasHere@bitwarden.com", emailReadonly: "true" },
    },
  },
};

export const WebUSRegionWithInitialLoginEmailExample: Story = {
  parameters: {
    registration: { defaultRegion: Region.US, initialLoginEmail: "example@bitwarden.com" },
  },
};

/** Self-hosted web: no region selector and no marketing checkbox. */
export const WebSelfHostExample: Story = {
  parameters: { registration: { isSelfHost: true } },
};
