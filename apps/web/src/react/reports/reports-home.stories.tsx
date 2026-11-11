import type { Meta, StoryObj } from "@storybook/react-vite";
import { of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { OrganizationReportsHomePage } from "./reports-home";

const servicesFor = (vfo1: boolean) =>
  new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key, translationLocale: "en-US" }],
    [AccountService, { activeAccount$: of({ id: "user-1" }) }],
    [
      OrganizationService,
      {
        organizations$: () =>
          of([{ id: "org-123", name: "Acme Corp", productTierType: ProductTierType.Enterprise }]),
      },
    ],
    [
      ConfigService,
      {
        getFeatureFlag: async (flag: FeatureFlag) => flag === FeatureFlag.PasskeyLoginReport,
        getFeatureFlag$: (flag: FeatureFlag) =>
          of(flag === FeatureFlag.VFO1Foundation ? vfo1 : true),
      },
    ],
  ]);
/** `parameters.vfo1` mirrors the Angular story's `featureFlagModes(VFO1Foundation)` globals. */
const locatorFor = (vfo1: boolean): ServiceLocator => {
  const services = servicesFor(vfo1);
  return {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T | undefined) ?? null,
  };
};

const meta = {
  title: "Admin Console/Organizations/Reports/Reports Home (React)",
  component: OrganizationReportsHomePage,
  decorators: [
    (Story, { parameters }) => (
      <ServicesProvider locator={locatorFor(parameters.vfo1 ?? true)}>
        <NavigationProvider
          navigation={{
            navigate: async () => true,
            params$: of({ organizationId: "org-123" }),
            queryParams$: of({}),
          }}
        >
          <Story />
        </NavigationProvider>
      </ServicesProvider>
    ),
  ],
} satisfies Meta<typeof OrganizationReportsHomePage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const FlagOn: Story = { parameters: { vfo1: true } };

export const FlagOff: Story = { parameters: { vfo1: false } };
