import { combineLatest, map, Observable, of, ReplaySubject, startWith, switchMap } from "rxjs";

import {
  OrganizationService,
  singleOrganizationPolicyApplies$,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import {
  buildProductSwitcherProducts,
  ProductSwitcherItem,
  ProductSwitcherService,
} from "@bitwarden/web-vault/app/layouts/product-switcher/shared/product-switcher.service";

import { WebRouterRef } from "./web-router-ref";

/**
 * `ProductSwitcherService` on `WebRouterRef`: the same streams and the same
 * `buildProductSwitcherProducts`, but the url, the `organizationId` param and the "route changed"
 * trigger come from React Router instead of the Angular `Router`/`ActivatedRoute`.
 * It does not extend the Angular class because that one builds its streams in field initialisers
 * and calls `inject()`.
 */
export class WebRouterProductSwitcherService implements Pick<
  ProductSwitcherService,
  keyof ProductSwitcherService
> {
  private syncCompleted$ = new ReplaySubject<void>(1);

  organizations$ = this.accountService.activeAccount$.pipe(
    map((a) => a?.id),
    switchMap((id) => this.organizationService.organizations$(id!)),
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

  products$: Observable<{ bento: ProductSwitcherItem[]; other: ProductSwitcherItem[] }>;

  constructor(
    private organizationService: OrganizationService,
    private providerService: ProviderService,
    private routerRef: WebRouterRef,
    private syncService: SyncService,
    private accountService: AccountService,
    private platformUtilsService: PlatformUtilsService,
    private policyService: PolicyService,
    private i18nService: I18nService,
    private billingAccountProfileStateService: BillingAccountProfileStateService,
    configService: ConfigService,
  ) {
    const vfo1Enabled$ = configService.getFeatureFlag$(FeatureFlag.VFO1Foundation);
    // Product paths update when the route changes: the url stream replays the current url first
    // (Angular's `startWith(null)`) and then emits on every change.
    const triggerProductUpdate$ = this.routerRef.url$.pipe(startWith(null));

    this.products$ = combineLatest([
      this.organizations$,
      this.providers$,
      this.userHasSingleOrgPolicy$,
      vfo1Enabled$,
      this.routerRef.params$,
      this.syncCompleted$,
      triggerProductUpdate$,
    ]).pipe(
      map(([orgs, providers, userHasSingleOrgPolicy, vfo1Enabled, params]) =>
        buildProductSwitcherProducts({
          orgs,
          providers,
          userHasSingleOrgPolicy,
          vfo1Enabled,
          organizationIdParam: params["organizationId"],
          url: this.routerRef.url,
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
