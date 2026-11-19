import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AvailableRegionsService } from "@bitwarden/common/platform/abstractions/available-regions.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService, ScrollLayoutService } from "@bitwarden/components";
import { ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { SmLandingApiService } from "../../app/secrets-manager/secrets-manager-landing/sm-landing-api.service";

import {
  EnvironmentSelectorPage,
  FamiliesForEnterpriseSetupPage,
  ImportShellWebPage,
  RequestSmAccessPage,
} from "./leftover-pages";

const organizationPlansProps: { current?: Record<string, unknown> } = {};
jest.mock("../billing/organization-plans", () => ({
  OrganizationPlans: (props: Record<string, unknown>) => {
    organizationPlansProps.current = props;
    return <div data-testid="organization-plans" />;
  },
}));
jest.mock("../web-header", () => ({
  WebHeader: ({ title }: { title: string }) => <header data-testid="web-header">{title}</header>,
}));
jest.mock("../angular-router-outlet", () => ({
  AngularRouterOutlet: () => <div data-testid="angular-router-outlet" />,
}));

const progressProps: { current?: { step: number } } = {};
jest.mock("@bitwarden/importer-react", () => ({
  ImportShellProgress: (props: { step: number }) => {
    progressProps.current = props;
    return <div data-testid="import-progress" />;
  },
}));

type Services = Map<unknown, unknown>;

function renderWithin(
  page: React.ReactElement,
  services: Services,
  options: { params?: Record<string, string>; query?: Record<string, string> } = {},
) {
  const navigate = jest.fn().mockResolvedValue(true);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      if (!services.has(token)) throw new Error(`Missing service: ${token.name}`);
      return services.get(token) as T;
    },
    getOptional: <T,>() => null as T | null,
  };
  const view = render(
    <ServicesProvider locator={locator}>
      <NavigationProvider
        navigation={{
          navigate,
          params$: of(options.params ?? {}),
          queryParams$: of(options.query ?? {}),
        }}
      >
        {page}
      </NavigationProvider>
    </ServicesProvider>,
  );
  return { ...view, navigate };
}

const i18n = { t: (key: string, value?: string) => (value ? `${key}:${value}` : key) };

describe("EnvironmentSelectorPage", () => {
  it("preserves the current hash in links to the other cloud region", () => {
    const us = { key: "US", domain: "bitwarden.com", urls: { webVault: "http://localhost" } };
    const eu = {
      key: "EU",
      domain: "bitwarden.eu",
      urls: { webVault: "https://vault.bitwarden.eu" },
    };
    window.location.hash = "#/login?email=user%40example.com";
    const { container } = renderWithin(
      <EnvironmentSelectorPage />,
      new Map([
        [I18nService, i18n],
        [PlatformUtilsService, { isSelfHost: () => false }],
        [EnvironmentService, { availableRegions: () => [us, eu] }],
        [AvailableRegionsService, { availableRegions$: of([us, eu]) }],
      ]),
    );

    fireEvent.click(container.querySelector("button")!);
    const euLink = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[bitmenuitem]")).find(
      (item) => item.textContent?.includes("bitwarden.eu"),
    );
    expect(euLink?.getAttribute("href")).toBe(
      "https://vault.bitwarden.eu/#/login?email=user%40example.com",
    );
  });
});

describe("RequestSmAccessPage", () => {
  it("sends users without an enabled organization to organization creation", async () => {
    const { navigate } = renderWithin(
      <RequestSmAccessPage />,
      new Map([
        [I18nService, i18n],
        [AccountService, { activeAccount$: of({ id: "user-1" }) }],
        [OrganizationService, { organizations$: () => of([{ enabled: false }]) }],
        [SmLandingApiService, { requestSMAccessFromAdmins: jest.fn() }],
        [ToastService, { showToast: jest.fn() }],
      ]),
    );

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/create-organization"));
  });
});

describe("FamiliesForEnterpriseSetupPage", () => {
  it("prevalidates the token and opens the sponsored Families create flow", async () => {
    const prevalidate = jest.fn().mockResolvedValue({
      isTokenValid: true,
      isFreeFamilyPolicyEnabled: false,
      sponsoringOrganizationName: "Acme",
    });
    renderWithin(
      <FamiliesForEnterpriseSetupPage />,
      new Map([
        [I18nService, i18n],
        [ApiService, { postPreValidateSponsorshipToken: prevalidate }],
        [AccountService, { activeAccount$: of({ id: "user-1" }) }],
        [ConfigService, { getFeatureFlag$: () => of(true) }],
        [OrganizationService, { organizations$: () => of([]) }],
        [SyncService, { fullSync: jest.fn().mockResolvedValue(true) }],
        [ValidationService, { showError: jest.fn() }],
        [DialogService, {}],
        [ToastService, { showToast: jest.fn() }],
        [LogService, { info: jest.fn(), warning: jest.fn(), error: jest.fn() }],
      ]),
      { query: { token: "valid-token" } },
    );

    await waitFor(() => expect(prevalidate).toHaveBeenCalledWith("valid-token"));
    await waitFor(() => expect(organizationPlansProps.current).toBeDefined());
    expect(organizationPlansProps.current).toMatchObject({ acceptingSponsorship: true });
  });
});

describe("ImportShellWebPage", () => {
  it("renders the legacy child outlet at step two for an import type", () => {
    window.location.hash = "#/tools/import/keeper";
    const { getByTestId } = renderWithin(
      <ImportShellWebPage />,
      new Map([
        [I18nService, i18n],
        [ScrollLayoutService, {}],
      ]),
      { params: { importType: "keeper" } },
    );

    expect(progressProps.current?.step).toBe(2);
    expect(getByTestId("angular-router-outlet")).toBeTruthy();

    act(() => {
      window.location.hash = "#/tools/import";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
  });
});
