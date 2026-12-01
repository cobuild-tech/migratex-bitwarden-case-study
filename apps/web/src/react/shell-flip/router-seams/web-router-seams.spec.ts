import { mock, MockProxy } from "jest-mock-extended";
import { BehaviorSubject, of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { Region, Urls } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { PRODUCTION_REGIONS } from "@bitwarden/common/platform/services/default-environment.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { FakeStateProvider, mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
// eslint-disable-next-line no-restricted-imports
import { RouterService } from "@bitwarden/web-vault/app/core/router.service";
import {
  ProductSwitcherItem,
  ProductSwitcherService,
} from "@bitwarden/web-vault/app/layouts/product-switcher/shared/product-switcher.service";
import { WebEnvironmentService } from "@bitwarden/web-vault/app/platform/web-environment.service";

import { WebAppActivatedRoute, WebAppRouter } from "./web-app-router";
import { WebRouterRef } from "./web-router-ref";

const userId = Utils.newGuid() as UserId;

function ref(hash: string) {
  return new WebRouterRef({ location: { hash } } as unknown as Window);
}

describe("WebEnvironmentService on WebAppRouter", () => {
  const baseUrls = {
    base: null,
    api: "https://api.bitwarden.com",
    identity: "https://identity.bitwarden.com",
    icons: "https://icons.bitwarden.net",
    webVault: "https://vault.bitwarden.com",
    notifications: "https://notifications.bitwarden.com",
    events: "https://events.bitwarden.com",
    scim: "https://scim.bitwarden.com",
  } as Urls;

  function create(routerRef: WebRouterRef) {
    const window = mock<Window>();
    window.location = {
      origin: "https://vault.bitwarden.com",
      href: "https://vault.bitwarden.com/#/example",
    } as unknown as Location & string;
    const accountService = mockAccountServiceWith(userId);
    const service = new WebEnvironmentService(
      window,
      new FakeStateProvider(accountService),
      accountService,
      [],
      new WebAppRouter(routerRef),
      { ...baseUrls },
    );
    return { service, window };
  }

  it("throws for self-hosted", async () => {
    const { service } = create(ref(""));
    await expect(service.setEnvironment(Region.SelfHosted)).rejects.toThrow(
      "setEnvironment does not work in web for self-hosted.",
    );
  });

  it("sets the location to the new region and preserves the React Router route and query", async () => {
    const routerRef = ref("#/example");
    jest.spyOn(routerRef, "url", "get").mockReturnValue("/signup?example=1&another=2");
    const { service, window } = create(routerRef);
    const eu = PRODUCTION_REGIONS.find((r) => r.key === Region.EU)!;

    await service.setEnvironment(Region.EU);

    expect(window.location.href).toEqual(eu.urls.webVault + "/#/signup?example=1&another=2");
  });

  it("falls back to the window hash before the router is bound", async () => {
    const { service, window } = create(ref("#/vault?x=1"));
    const eu = PRODUCTION_REGIONS.find((r) => r.key === Region.EU)!;
    await service.setEnvironment(Region.EU);
    expect(window.location.href).toEqual(eu.urls.webVault + "/#/vault?x=1");
  });
});

describe("RouterService on WebAppRouter", () => {
  it("persists, reads and clears the deep-link redirect url, and tracks the previous url", async () => {
    const accountService = mockAccountServiceWith(userId);
    const routerRef = ref("#/vault");
    const navigationEnd = new BehaviorSubject({ url: "/vault" });
    Object.defineProperty(routerRef, "navigationEnd$", { value: navigationEnd.asObservable() });
    const service = new RouterService(
      new WebAppRouter(routerRef),
      new FakeStateProvider(accountService),
    );

    expect(service.getPreviousUrl()).toBe("/vault");
    navigationEnd.next({ url: "/send" });
    expect(service.getPreviousUrl()).toBe("/send");

    await service.persistLoginRedirectUrl("/vault?x=1");
    expect(await service.getAndClearLoginRedirectUrl()).toBe("/vault?x=1");
    expect(await service.getAndClearLoginRedirectUrl()).toBeUndefined();
  });
});

describe("ProductSwitcherService on WebAppRouter", () => {
  let routerRef: WebRouterRef;
  let organizationService: MockProxy<OrganizationService>;
  let providerService: MockProxy<ProviderService>;
  let platformUtilsService: MockProxy<PlatformUtilsService>;

  beforeEach(() => {
    jest.useFakeTimers();
    routerRef = ref("#/");
    organizationService = mock<OrganizationService>();
    providerService = mock<ProviderService>();
    platformUtilsService = mock<PlatformUtilsService>();
    organizationService.organizations$.mockReturnValue(
      of([
        { id: "o1", name: "Org", canAccessSecretsManager: true, enabled: true },
      ] as Organization[]),
    );
    providerService.providers$.mockReturnValue(of([]));
    platformUtilsService.isSelfHost.mockReturnValue(false);
  });

  afterEach(() => jest.useRealTimers());

  function create() {
    const policyService = mock<PolicyService>();
    policyService.policyAppliesToUser$.mockReturnValue(of(false));
    const configService = mock<ConfigService>();
    configService.getFeatureFlag$.mockReturnValue(of(false));
    const syncService = mock<SyncService>();
    syncService.getLastSync.mockResolvedValue(new Date("2024-05-14"));
    const service = new ProductSwitcherService(
      organizationService,
      providerService,
      new WebAppActivatedRoute(routerRef),
      new WebAppRouter(routerRef),
      syncService,
      mockAccountServiceWith(userId),
      platformUtilsService,
      policyService,
      { t: (id: string) => id } as unknown as I18nService,
      mock<BillingAccountProfileStateService>(),
      configService,
    );
    jest.advanceTimersByTime(201);
    return service;
  }

  async function latest(service: ProductSwitcherService) {
    let value: { bento: ProductSwitcherItem[]; other: ProductSwitcherItem[] } | undefined;
    const sub = service.products$.subscribe((v) => (value = v));
    await Promise.resolve();
    sub.unsubscribe();
    return value!;
  }

  it("always includes Password Manager and marks it active on a vault url", async () => {
    const products = await latest(create());
    const pm = products.bento.find((p) => p.name === "Password Manager");
    expect(pm?.isActive).toBe(true);
  });

  it("marks Secrets Manager active from the React Router url and uses the org in the path", async () => {
    jest.spyOn(routerRef, "url", "get").mockReturnValue("/sm/o1/secrets");
    const products = await latest(create());
    const sm = products.bento.find((p) => p.name === "Secrets Manager");
    expect(sm?.isActive).toBe(true);
    expect(sm?.appRoute).toEqual(["/sm", "o1"]);
    expect(products.bento.find((p) => p.name === "Password Manager")?.isActive).toBe(false);
  });
});
