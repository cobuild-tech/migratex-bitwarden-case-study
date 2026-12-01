// FIXME: Update this file to be type safe and remove this and next line
// @ts-strict-ignore
import { combineLatest, map, Observable, of, ReplaySubject, startWith, switchMap } from "rxjs";

import {
  canAccessOrgAdmin,
  OrganizationService,
  singleOrganizationPolicyApplies$,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { OrganizationUserType, ProviderType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { AppActivatedRoute, AppParamMap, AppRouter } from "@bitwarden/common/platform/navigation";
import { SyncService } from "@bitwarden/common/platform/sync";
import { BitwardenIcon } from "@bitwarden/components/shared/icon";

export type ProductSwitcherItem = {
  /**
   * Displayed name
   */
  name: string;

  /**
   * Displayed icon
   */
  icon: BitwardenIcon;

  /**
   * Route for items in the `bentoProducts$` section
   */
  appRoute?: string | any[];

  /**
   * Route for items in the `otherProducts$` section
   */
  marketingRoute?: {
    route: string | any[];
    external: boolean;
  };
  /**
   * Route definition for external/internal routes for items in the `otherProducts$` section
   */

  /**
   * Used to apply css styles to show when a button is selected
   */
  isActive?: boolean;

  /**
   * A product switcher item can be shown in the left navigation menu.
   * When shown under the "other" section the content can be overridden.
   */
  otherProductOverrides?: {
    /** Alternative navigation menu name */
    name?: string;
    /** Supporting text that is shown when the product is rendered in the "other" section */
    supportingText?: string;
  };
};

export type ProductSwitcherInput = {
  orgs: Organization[];
  providers: Provider[];
  userHasSingleOrgPolicy: boolean;
  vfo1Enabled: boolean;
  /** The `organizationId` route param, if the active route has one. */
  organizationIdParam: string | null | undefined;
  /** The router url (`AppRouter.url`, "/sm/<id>/..."), used for the active product. */
  url: string;
  platformUtilsService: PlatformUtilsService;
  i18nService: I18nService;
};

/** Builds the product switcher's sections. Pure, so it can be tested without the service. */
export function buildProductSwitcherProducts({
  orgs,
  providers,
  userHasSingleOrgPolicy,
  vfo1Enabled,
  organizationIdParam,
  url,
  platformUtilsService,
  i18nService,
}: ProductSwitcherInput): { bento: ProductSwitcherItem[]; other: ProductSwitcherItem[] } {
  // Sort orgs by name to match the order within the sidebar
  orgs.sort((a, b) => a.name.localeCompare(b.name));

  let routeOrg = orgs.find((o) => o.id === organizationIdParam);

  let organizationIdViaPath: string | null = null;

  if (["/sm/", "/organizations/"].some((path) => url.includes(path))) {
    // Grab the organization ID from the URL
    organizationIdViaPath = url.split("/")[2] ?? null;
  }

  // When the user is already viewing an organization within an application use it as the active route org
  if (organizationIdViaPath && !routeOrg) {
    routeOrg = orgs.find((o) => o.id === organizationIdViaPath);
  }

  // If the active route org doesn't have access to SM, find the first org that does.
  const smOrg =
    routeOrg?.canAccessSecretsManager && routeOrg?.enabled == true
      ? routeOrg
      : orgs.find((o) => o.canAccessSecretsManager && o.enabled == true);

  // If the active route org doesn't have access to AC, find the first org that does.
  const acOrg =
    routeOrg != null && canAccessOrgAdmin(routeOrg)
      ? routeOrg
      : orgs.find((o) => canAccessOrgAdmin(o));

  const providerPortalName =
    providers[0]?.providerType === ProviderType.BusinessUnit
      ? "Business Unit Portal"
      : "Provider Portal";

  const orgsMarketingRoute = platformUtilsService.isSelfHost()
    ? {
        route: "https://bitwarden.com/products/business/",
        external: true,
      }
    : {
        route: "/create-organization",
        external: false,
      };

  // Check if SM ads should be disabled for any organization
  // SM ads are disabled if the user is a regular User (not Admin or Owner)
  // in an organization that has useDisableSMAdsForUsers enabled
  const shouldDisableSMAds = orgs.some(
    (org) => org.useDisableSMAdsForUsers === true && org.type === OrganizationUserType.User,
  );

  const products = {
    pm: {
      name: "Password Manager",
      icon: "bwi-lock",
      appRoute: "/vault",
      marketingRoute: {
        route: "https://bitwarden.com/products/personal/",
        external: true,
      },
      isActive:
        !url.includes("/sm/") && !url.includes("/organizations/") && !url.includes("/providers/"),
    },
    sm: {
      name: "Secrets Manager",
      icon: "bwi-cli",
      appRoute: ["/sm", smOrg?.id],
      marketingRoute: {
        route: "/sm-landing",
        external: false,
      },
      isActive: url.includes("/sm/"),
      otherProductOverrides: {
        name: vfo1Enabled ? i18nService.t("getSecretsManager") : undefined,
        supportingText: i18nService.t("secureYourInfrastructure"),
      },
    },
    ac: {
      name: "Admin Console",
      icon: vfo1Enabled ? "bwi-admin-console" : "bwi-business",
      appRoute: ["/organizations", acOrg?.id],
      marketingRoute: {
        route: "https://bitwarden.com/products/business/",
        external: true,
      },
      isActive: url.includes("/organizations/"),
    },
    provider: {
      name: providerPortalName,
      icon: "bwi-provider",
      appRoute: ["/providers", providers[0]?.id],
      isActive: url.includes("/providers/"),
    },
    orgs: {
      name: "Organizations",
      icon: "bwi-business",
      marketingRoute: orgsMarketingRoute,
      otherProductOverrides: {
        name: "Share your passwords",
        supportingText: i18nService.t("protectYourFamilyOrBusiness"),
      },
    },
  } satisfies Record<string, ProductSwitcherItem>;

  const bento: ProductSwitcherItem[] = [products.pm];
  const other: ProductSwitcherItem[] = [];

  if (smOrg) {
    bento.push(products.sm);
  } else if (!shouldDisableSMAds) {
    // Only show SM in "other" section if ads are not disabled
    other.push(products.sm);
  }

  if (acOrg) {
    bento.push(products.ac);
  } else if (!userHasSingleOrgPolicy && !vfo1Enabled) {
    // Offered only while VFO1 is off — flag-on, "Add plan" in Settings
    // replaces the Organizations entry point.
    other.push(products.orgs);
  }

  if (providers.length > 0) {
    bento.push(products.provider);
  }

  return {
    bento,
    other,
  };
}

/**
 * The product switcher's sections for the current user and route. The url, the `organizationId`
 * route param and the "route changed" trigger come from the app router contract.
 */
export class ProductSwitcherService {
  /**
   * Emits when the sync service has completed a sync
   *
   * Without waiting for a sync to be complete, in accurate product information
   * can be displayed to the user for a brief moment until the sync is complete
   * and all data is available.
   */
  private syncCompleted$ = new ReplaySubject<void>(1);

  organizations$ = this.accountService.activeAccount$.pipe(
    map((a) => a?.id),
    switchMap((id) => this.organizationService.organizations$(id)),
  );

  providers$ = this.accountService.activeAccount$.pipe(
    getUserId,
    switchMap((id) => this.providerService.providers$(id)),
  );

  userHasSingleOrgPolicy$ = this.accountService.activeAccount$.pipe(
    getUserId,
    switchMap((userId) => singleOrganizationPolicyApplies$(userId, this.policyService)),
  );

  shouldShowPremiumUpgradeButton$: Observable<boolean> = this.accountService.activeAccount$.pipe(
    switchMap((account) => {
      if (!account) {
        return of(false);
      }
      return this.billingAccountProfileStateService
        .hasPremiumFromAnySource$(account.id)
        .pipe(map((hasPremium) => !hasPremium));
    }),
  );

  products$: Observable<{
    bento: ProductSwitcherItem[];
    other: ProductSwitcherItem[];
  }>;

  constructor(
    private organizationService: OrganizationService,
    private providerService: ProviderService,
    route: AppActivatedRoute,
    private router: AppRouter,
    private syncService: SyncService,
    private accountService: AccountService,
    private platformUtilsService: PlatformUtilsService,
    private policyService: PolicyService,
    private i18nService: I18nService,
    private billingAccountProfileStateService: BillingAccountProfileStateService,
    configService: ConfigService,
  ) {
    const vfo1Enabled$ = configService.getFeatureFlag$(FeatureFlag.VFO1Foundation);

    /**
     * Product paths are updated when the route changes; the navigation itself isn't needed.
     * Starts with `null` to trigger the initial combineLatest.
     */
    const triggerProductUpdate$: Observable<void> = combineLatest([
      this.syncCompleted$,
      this.router.navigationEnd$.pipe(startWith(null)),
    ]).pipe(map((): void => undefined));

    this.products$ = combineLatest([
      this.organizations$,
      this.providers$,
      this.userHasSingleOrgPolicy$,
      vfo1Enabled$,
      route.paramMap,
      triggerProductUpdate$,
    ]).pipe(
      map(
        ([orgs, providers, userHasSingleOrgPolicy, vfo1Enabled, paramMap]: [
          Organization[],
          Provider[],
          boolean,
          boolean,
          AppParamMap,
          void,
        ]) =>
          buildProductSwitcherProducts({
            orgs,
            providers,
            userHasSingleOrgPolicy,
            vfo1Enabled,
            organizationIdParam: paramMap.get("organizationId"),
            url: this.router.url,
            platformUtilsService: this.platformUtilsService,
            i18nService: this.i18nService,
          }),
      ),
    );

    this.pollUntilSynced();
  }

  /** Poll the `syncService` until a sync is completed */
  private pollUntilSynced() {
    const interval = setInterval(async () => {
      const lastSync = await this.syncService.getLastSync();
      if (lastSync !== null) {
        clearInterval(interval);
        this.syncCompleted$.next();
      }
    }, 200);
  }
}
