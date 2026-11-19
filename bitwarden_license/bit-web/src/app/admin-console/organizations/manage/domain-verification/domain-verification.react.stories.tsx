import type { Meta, StoryObj } from "@storybook/react-vite";
import { BehaviorSubject, of } from "rxjs";
import { action } from "storybook/actions";

import { OrgDomainApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain-api.service.abstraction";
import { OrgDomainServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain.service.abstraction";
import { OrganizationDomainResponse } from "@bitwarden/common/admin-console/abstractions/organization-domain/responses/organization-domain.response";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { DomainVerificationPage } from "./domain-verification.react";

const domain = (overrides: Partial<OrganizationDomainResponse> = {}) =>
  new OrganizationDomainResponse({
    id: "domain-1",
    organizationId: "org-story-1",
    txt: "bw=abc123",
    domainName: "example.com",
    lastCheckedDate: "2026-01-01T12:00:00.000Z",
    ...overrides,
  });

const defaultDomains = [
  domain(),
  domain({ id: "domain-2", domainName: "claimed.example.com", verifiedDate: "2026-01-05" }),
];

function locatorFor(values: OrganizationDomainResponse[]): ServiceLocator {
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key, translationLocale: "en-US" }],
    [
      ConfigService,
      { getFeatureFlag$: (flag: FeatureFlag) => of(flag === FeatureFlag.VFO1Foundation) },
    ],
    [AccountService, { activeAccount$: of({ id: "user-story-1" }) }],
    [PolicyService, { policies$: () => of([]) }],
    [
      OrgDomainServiceAbstraction,
      { orgDomains$: new BehaviorSubject(values), copyDnsTxt: action("copyDnsTxt") },
    ],
    [
      OrgDomainApiServiceAbstraction,
      {
        getAllByOrgId: async () => values,
        verify: async (_orgId: string, id: string) => values.find((item) => item.id === id),
        getByOrgIdAndOrgDomainId: async (_orgId: string, id: string) =>
          values.find((item) => item.id === id),
        delete: action("delete"),
      },
    ],
    [DialogService, { open: action("open"), openSimpleDialog: async () => true }],
    [ValidationService, { showError: action("showError") }],
    [ToastService, { showToast: action("showToast") }],
  ]);
  return {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T | undefined) ?? null,
  };
}

const meta = {
  title: "Admin Console/Organizations/Domain Verification (React)",
  component: DomainVerificationPage,
  decorators: [
    (Story, { parameters }) => (
      <ServicesProvider locator={locatorFor(parameters.domains ?? defaultDomains)}>
        <NavigationProvider
          navigation={{
            navigate: async () => true,
            params$: of({ organizationId: "org-story-1" }),
            queryParams$: of({}),
          }}
        >
          <Story />
        </NavigationProvider>
      </ServicesProvider>
    ),
  ],
} satisfies Meta<typeof DomainVerificationPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { parameters: { domains: [] } };
