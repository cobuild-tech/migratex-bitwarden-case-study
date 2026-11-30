import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BehaviorSubject, combineLatest, of } from "rxjs";
import { map, switchMap } from "rxjs/operators";

import { CollectionService } from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { EventCollectionService } from "@bitwarden/common/dirt/event-logs";
import { BroadcasterService } from "@bitwarden/common/platform/abstractions/broadcaster.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { SearchService } from "@bitwarden/common/vault/abstractions/search.service";
import { TotpService } from "@bitwarden/common/vault/abstractions/totp.service";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import {
  Button,
  Callout,
  DialogService,
  Link,
  StatusLockup,
  Svg,
  ToastService,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { DefaultCipherFormConfigService } from "@bitwarden/vault/cipher-form/services/default-cipher-form-config.service";
import { VaultFilter as VaultFilterModel } from "@bitwarden/vault/models/vault-filter.model";
import { RoutedVaultFilterBridgeService } from "@bitwarden/vault/services/routed-vault-filter-bridge.service";
import { RoutedVaultFilterService } from "@bitwarden/vault/services/routed-vault-filter.service";
import { VaultBatchBarService } from "@bitwarden/vault/services/vault-batch-bar.service";
import { VaultFilterService as VaultFilterServiceAbstraction } from "@bitwarden/vault/abstractions/vault-filter.service";
import { VAULT_RENDERED_MARK } from "@bitwarden/vault/utils/vault-performance";
import { openDecryptionFailureDialog } from "@bitwarden/vault/react/vault-item-dialog";
import { useVfo1Enabled } from "@bitwarden/vault-react";
import { VaultBatchBar } from "@bitwarden/vault/react/vault-batch-bar";
import { VaultOrganizationUserNotifications } from "@bitwarden/vault/react/my-folders";
import { OrganizationWarningsService } from "@bitwarden/web-vault/app/billing/organizations/warnings/services/organization-warnings.service";

import { VaultItems, VaultItemsHandle } from "../../../../react/vault/vault-items/vault-items";
import { useWebVaultDialogs } from "../../../../react/vault/web-vault-item-dialog";
import { WebVaultPromptService } from "../../services/web-vault-prompt.service";

import { VaultBanners } from "./vault-banners";
import { VaultFilter } from "./vault-filter";
import { VaultHeader } from "./vault-header";
import { VaultOnboarding } from "./vault-onboarding";
import { VaultPageActions } from "./vault-page-actions";
import { vaultEmptyState, VaultQueryParams } from "./vault-page-data";
import { VaultPageStore } from "./vault-page-store";

const BROADCASTER_ID = "VaultPage";

/**
 * React port of the legacy personal vault `VaultComponent` (`#/vault`, `VFO1Foundation` off). The
 * page services (`RoutedVaultFilterService`, `VaultBatchBarService`, …) are the Angular
 * component's providers, bound by the route (`vaultReactProviders`).
 */
export function VaultPage() {
  const { t } = useI18n();
  const routedFilter = useService(RoutedVaultFilterService);
  const bridge = useService(RoutedVaultFilterBridgeService);
  const vaultFilterService = useService(VaultFilterServiceAbstraction);
  const batchBar = useService(VaultBatchBarService<CipherViewLike>);
  const formConfigService = useService(DefaultCipherFormConfigService);
  const promptService = useService(WebVaultPromptService);
  const accountService = useService(AccountService);
  const organizationService = useService(OrganizationService);
  const collectionService = useService(CollectionService);
  const cipherService = useService(CipherService);
  const cipherArchiveService = useService(CipherArchiveService);
  const searchService = useService(SearchService);
  const restrictedItemTypes = useService(RestrictedItemTypesService);
  const billing = useService(BillingAccountProfileStateService);
  const policyService = useService(PolicyService);
  const syncService = useService(SyncService);
  const warnings = useService(OrganizationWarningsService);
  const broadcaster = useService(BroadcasterService);
  const apiService = useService(ApiService);
  const totpService = useService(TotpService);
  const eventCollection = useService(EventCollectionService);
  const messaging = useService(MessagingService);
  const premiumUpgradePrompt = useService(PremiumUpgradePromptService);
  const platformUtils = useService(PlatformUtilsService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const dialogService = useService(DialogService);
  const vaultDialogs = useWebVaultDialogs();
  const vfo1 = useVfo1Enabled();
  const vfo1Ref = useRef(vfo1);
  vfo1Ref.current = vfo1;
  const navigateTo = useNavigate();

  // The Angular page reads `route.queryParams`; React feeds the hook's values into a subject.
  const queryParams = useQueryParams() as VaultQueryParams;
  const [queryParams$] = useState(() => new BehaviorSubject<VaultQueryParams>(queryParams));
  useEffect(() => queryParams$.next(queryParams), [queryParams, queryParams$]);

  const navigate = useCallback(
    (
      params: Record<string, string | null>,
      options?: { replaceUrl?: boolean; focusAfterNav?: boolean | string },
    ) =>
      navigateTo([], {
        relative: true,
        queryParams: params,
        queryParamsHandling: "merge",
        replaceUrl: options?.replaceUrl,
        focusAfterNav: options?.focusAfterNav,
      }),
    [navigateTo],
  );

  const userId$ = useMemo(() => accountService.activeAccount$.pipe(getUserId), [accountService]);
  const organizations$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        map((a) => a?.id),
        switchMap((id) => (id ? organizationService.organizations$(id) : of([]))),
      ),
    [accountService, organizationService],
  );

  const store = useMemo(
    () =>
      new VaultPageStore({
        userId$,
        filter$: routedFilter.filter$,
        queryParams$,
        organizations$,
        collectionService,
        cipherService: cipherService as never,
        restrictedItemTypes: restrictedItemTypes as never,
        searchService: searchService as never,
        billing,
        syncService,
        warnings,
        navigate,
      }),
    [
      userId$,
      routedFilter,
      queryParams$,
      organizations$,
      collectionService,
      cipherService,
      restrictedItemTypes,
      searchService,
      billing,
      syncService,
      warnings,
      navigate,
    ],
  );

  const activeFilterRef = useRef<VaultFilterModel>(new VaultFilterModel());
  const itemsRef = useRef<VaultItemsHandle>(null);

  const actions = useMemo(
    () =>
      new VaultPageActions({
        userId$,
        organizations$,
        state: () => ({ activeFilter: activeFilterRef.current, vm: store.viewModel }),
        refresh: () => store.refresh(),
        navigate,
        navigateTo: (commands) => navigateTo(commands),
        dialogService,
        openItemDialog: (params) => vaultDialogs.item.open(params),
        openAttachments: (params) => vaultDialogs.attachments.open(params),
        reprompt: vaultDialogs.reprompt,
        formConfigService,
        cipherService: cipherService as never,
        cipherArchiveService,
        collectionService: collectionService as never,
        filteredCollections$: vaultFilterService.filteredCollections$,
        apiService,
        syncService,
        totpService,
        eventCollectionService: eventCollection,
        platformUtils,
        messaging: messaging as never,
        premiumUpgradePrompt,
        toast,
        i18n,
        log,
        vfo1: () => vfo1Ref.current,
      }),
    [
      userId$,
      organizations$,
      store,
      navigate,
      navigateTo,
      dialogService,
      vaultDialogs,
      formConfigService,
      cipherService,
      cipherArchiveService,
      collectionService,
      vaultFilterService,
      apiService,
      syncService,
      totpService,
      eventCollection,
      platformUtils,
      messaging,
      premiumUpgradePrompt,
      toast,
      i18n,
      log,
    ],
  );

  useEffect(
    () =>
      store.connect({
        actions,
        batchBar,
        openDecryptionFailure: (cipherIds) =>
          void openDecryptionFailureDialog(dialogService, { cipherIds }),
        clearSelection: () => itemsRef.current?.clearSelection(),
        broadcaster: { id: BROADCASTER_ID, service: broadcaster },
        promptUser: () => void promptService.conditionallyPromptUser(),
        onDestroy: () => vaultFilterService.clearOrganizationFilter(),
      }),
    [store, actions, batchBar, dialogService, broadcaster, promptService, vaultFilterService],
  );

  const activeFilter = useObservable(bridge.activeFilter$, activeFilterRef.current);
  activeFilterRef.current = activeFilter;
  const vm = useObservable(store.viewModel$, undefined);
  const refreshing = useObservable(store.refreshing$, false);
  const routedFilterValue = useObservable(routedFilter.filter$, undefined);
  const searchText = useObservable(store.currentSearchText$, undefined);
  const organizations = useObservable(organizations$, []);

  const userCanArchive = useObservable(
    useMemo(
      () => userId$.pipe(switchMap((u) => cipherArchiveService.userCanArchive$(u))),
      [userId$, cipherArchiveService],
    ),
    false,
  );
  const enforceOrgDataOwnershipPolicy = useObservable(
    useMemo(
      () =>
        userId$.pipe(
          switchMap((u) =>
            policyService.policyAppliesToUser$(PolicyType.OrganizationDataOwnership, u),
          ),
        ),
      [userId$, policyService],
    ),
    false,
  );
  const showSubscriptionEnded = useObservable(
    useMemo(
      () =>
        userId$.pipe(
          switchMap((u) =>
            combineLatest([
              bridge.activeFilter$,
              cipherArchiveService.showSubscriptionEndedMessaging$(u),
            ]).pipe(map(([f, show]) => f.isArchived && show)),
          ),
        ),
      [userId$, bridge, cipherArchiveService],
    ),
    false,
  );

  const performingInitialLoad = vm === undefined;
  // Marks when the first vault list is painted, the end point of unlock/login perf traces.
  useEffect(() => {
    if (!performingInitialLoad) {
      log.mark(VAULT_RENDERED_MARK);
    }
  }, [performingInitialLoad, log]);

  const emptyState = vaultEmptyState(searchText, routedFilterValue, organizations);
  const selectedNode = vm?.selectedCollection?.node;

  return (
    <>
      <VaultOrganizationUserNotifications />
      <VaultBanners organizations={organizations} />

      <VaultHeader
        filter={vm?.filter}
        loading={refreshing && !performingInitialLoad}
        organizations={vm?.allOrganizations}
        canCreateCollections={vm?.canCreateCollections}
        collection={vm?.selectedCollection}
        onAddCipher={(type) => void actions.addCipher(type)}
        onAddCollection={() => void actions.addCollection()}
        onAddFolder={actions.addFolder}
        onEditCollection={({ tab }) =>
          selectedNode && void actions.editCollection(selectedNode, tab)
        }
        onDeleteCollection={() => selectedNode && void actions.deleteCollection(selectedNode)}
        onOpenAddItemDialog={() => void actions.openAddItemDialog()}
      />

      <VaultOnboarding ciphers={vm?.ciphers} />

      <div className="tw-flex tw-flex-row -tw-mx-2.5">
        <div className="tw-basis-1/4 tw-max-w-1/4 tw-px-2.5">
          <VaultFilter
            activeFilter={activeFilter}
            searchText={searchText ?? ""}
            onSearchTextChange={(text) => store.setSearchText(text)}
            onEditFolder={(folder) => void actions.editFolder(folder)}
          />
        </div>
        <div className="tw-basis-3/4 tw-max-w-3/4 tw-px-2.5">
          {activeFilter.isDeleted && (
            <Callout type="warning">
              {t(
                platformUtils.isSelfHost()
                  ? "trashCleanupWarningSelfHosted"
                  : "trashCleanupWarning",
              )}
            </Callout>
          )}

          {showSubscriptionEnded && (
            <Callout type="subtle" title={t("premiumSubscriptionEnded")}>
              <div>{t("premiumSubscriptionEndedDesc")}</div>
              <Link
                href="#"
                onClick={(e: { preventDefault(): void }): void => {
                  e.preventDefault();
                  void actions.navigateToGetPremium();
                }}
              >
                {t("restartPremium")}
              </Link>
            </Callout>
          )}

          <VaultItems<CipherViewLike>
            ref={itemsRef}
            selection={batchBar.selection}
            ciphers={vm?.ciphers}
            collections={vm?.collections}
            allCollections={vm?.allCollections}
            allOrganizations={vm?.allOrganizations}
            disabled={refreshing}
            showOwner
            showCollections={false}
            showGroups={false}
            useEvents={false}
            showAdminActions={false}
            userCanArchive={userCanArchive}
            enforceOrgDataOwnershipPolicy={enforceOrgDataOwnershipPolicy}
            onEvent={(event) => void actions.onEvent(event)}
          />

          {performingInitialLoad && (
            <div className="tw-mt-6 tw-flex tw-h-full tw-flex-col tw-items-center tw-justify-start">
              <i
                className="bwi bwi-spinner bwi-spin tw-text-muted"
                title={t("loading")}
                aria-hidden="true"
              ></i>
              <span className="tw-sr-only">{t("loading")}</span>
            </div>
          )}

          {vm?.isEmpty && !performingInitialLoad && (
            <div
              className="tw-mt-6 tw-flex tw-h-full tw-flex-col tw-items-center tw-justify-start tw-flex-1"
              data-testid="vault-empty-state"
            >
              <StatusLockup
                graphic={<Svg content={emptyState.icon} />}
                title={<div>{t(emptyState.title)}</div>}
                description={<div className="tw-max-w-md">{t(emptyState.description)}</div>}
                button={
                  emptyState.showAddCipherBtn ? (
                    <Button
                      type="button"
                      buttonType="secondary"
                      onClick={(): void => void actions.addCipher()}
                    >
                      {t("addItem")}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          )}
        </div>
      </div>

      <VaultBatchBar />
    </>
  );
}

VaultPage.displayName = "VaultPage";
