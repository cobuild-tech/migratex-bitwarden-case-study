import { useCallback, useEffect, useMemo, useRef } from "react";
import { BehaviorSubject, filter, firstValueFrom, map } from "rxjs";

import { NoResults } from "@bitwarden/assets/svg";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  CollectionAdminView,
  Unassigned,
} from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SearchService } from "@bitwarden/common/vault/abstractions/search.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import {
  Button,
  Callout,
  DialogService,
  Icon,
  StatusLockup,
  Svg,
  ToastService,
  Toggle,
  ToggleGroup,
  Tooltip,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { CipherFormConfigService } from "@bitwarden/vault/cipher-form/abstractions/cipher-form-config.service";
import { VaultFilter as VaultFilterModel } from "@bitwarden/vault/models/vault-filter.model";
import { VaultFilterService as VaultFilterServiceAbstraction } from "@bitwarden/vault/abstractions/vault-filter.service";
import { RoutedVaultFilterBridgeService } from "@bitwarden/vault/services/routed-vault-filter-bridge.service";
import { RoutedVaultFilterService } from "@bitwarden/vault/services/routed-vault-filter.service";
import { VaultBatchBarService } from "@bitwarden/vault/services/vault-batch-bar.service";
import {
  openAddItemDialog,
  openDecryptionFailureDialog,
  VaultBatchBar,
} from "@bitwarden/vault-react";
import { OrganizationWarningsService } from "@bitwarden/web-vault/app/billing/organizations/warnings/services/organization-warnings.service";

import { toACFilter } from "../../../app/admin-console/organizations/collections/models/ac-routed-vault-filter.model";
import {
  AddAccessStatusType,
  VaultCollectionService,
} from "../../../app/admin-console/organizations/collections/services/vault-collection.service";
import { GroupApiService } from "../../../app/admin-console/organizations/core/services/group/group-api.service";
import { CollectionDialogTabType } from "../../../app/admin-console/organizations/shared/components/collection-dialog/collection-dialog.models";
import type { VaultItemEvent } from "../../../app/vault/components/vault-items/vault-item-event";
import {
  OrganizationFreeTrialWarning,
  OrganizationResellerRenewalWarning,
} from "../../billing/billing-warnings";
import { VaultItems } from "../../vault/vault-items";
import { VaultItemsHandle } from "../../vault/vault-items/vault-items";

import { CollectionAccessRestricted } from "./collection-access-restricted";
import { OrgVaultPageStore, QueryParams } from "./org-vault-page-store";
import { useVaultCipherActions } from "./vault-cipher-actions";
import { useVaultCollectionActions } from "./vault-collection-actions";
import { VaultFilter } from "./vault-filter";
import { VaultHeader } from "./vault-header";

/**
 * React port of the org vault `VaultComponent` (`organizations/:organizationId/vault`). The page
 * services (`RoutedVaultFilterService`, `VaultCollectionService`, `VaultBatchBarService`, …) are
 * the Angular component's providers, bound by the route (package h).
 */
export function OrgVaultPage() {
  const { t } = useI18n();
  const routedFilter = useService(RoutedVaultFilterService);
  const bridge = useService(RoutedVaultFilterBridgeService);
  const collectionService = useService(VaultCollectionService);
  const vaultFilterService = useService(VaultFilterServiceAbstraction);
  const batchBar = useService(VaultBatchBarService<CipherView>);
  // The route host's child injector, which holds `organizationVaultReactProviders`.
  const formConfigService = useService(CipherFormConfigService);
  const accountService = useService(AccountService);
  const organizationService = useService(OrganizationService);
  const cipherService = useService(CipherService);
  const searchService = useService(SearchService);
  const restrictedItemTypes = useService(RestrictedItemTypesService);
  const syncService = useService(SyncService);
  const groupService = useService(GroupApiService);
  const warnings = useService(OrganizationWarningsService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const platformUtils = useService(PlatformUtilsService);
  const dialogs = useService(DialogService);
  const navigateTo = useNavigate();

  // The Angular page reads `route.queryParams`; React gets the same values from the hook.
  const queryParams = useQueryParams();
  const queryParams$ = useMemo(() => new BehaviorSubject<QueryParams>(queryParams), []); // eslint-disable-line react-hooks/exhaustive-deps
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

  const filter$ = useMemo(
    () => routedFilter.filter$.pipe(map(toACFilter), filter(Boolean)),
    [routedFilter],
  );

  const store = useMemo(
    () =>
      new OrgVaultPageStore({
        organizationService,
        userId$: accountService.activeAccount$.pipe(getUserId),
        filter$,
        queryParams$,
        collectionService,
        groupService,
        cipherService,
        searchService,
        restrictedItemTypes,
        syncService,
        warnings,
        log,
        toast,
        i18n,
        navigate,
      }),
    [
      organizationService,
      accountService,
      filter$,
      queryParams$,
      collectionService,
      groupService,
      cipherService,
      searchService,
      restrictedItemTypes,
      syncService,
      warnings,
      log,
      toast,
      i18n,
      navigate,
    ],
  );

  const cipherActions = useVaultCipherActions({
    organization$: store.organization$,
    filter$,
    activeFilter$: bridge.activeFilter$,
    editableCollections$: collectionService.editableCollections$,
    formConfigService,
  });
  const collectionActions = useVaultCollectionActions({
    organization$: store.organization$,
    selectedCollection$: collectionService.selectedCollection$,
    navigate,
  });

  const itemsRef = useRef<VaultItemsHandle>(null);
  useEffect(
    () =>
      store.connect({
        cipherActions,
        collectionActions,
        batchBar,
        openDecryptionFailure: (cipherIds) => openDecryptionFailureDialog(dialogs, { cipherIds }),
        clearSelection: () => itemsRef.current?.clearSelection(),
        focusCipher: (id) => document.getElementById(`cipher-btn-${id}`)?.focus(),
        reloadFilterCollections: (collections) =>
          vaultFilterService.reloadCollections?.(collections),
      }),
    [store, cipherActions, collectionActions, batchBar, dialogs, vaultFilterService],
  );

  const organization = useObservable(store.organization$, undefined);
  const selectedCollection = useObservable(collectionService.selectedCollection$, undefined);
  const currentFilter = useObservable(filter$, undefined);
  const refreshing = useObservable(store.isRefreshing$, true);
  const loading = useObservable(store.loading$, true);
  const searchText = useObservable(store.currentSearchText$, undefined);
  const hideVaultFilters = useObservable(store.hideVaultFilter$, false);
  const ciphers = useObservable(store.ciphers$, undefined);
  const collections = useObservable(collectionService.collections$, undefined);
  const allCollections = useObservable(collectionService.allCollections$, undefined);
  const allGroups = useObservable(store.allGroups$, undefined);
  const isEmpty = useObservable(store.isEmpty$, false);
  const showRestricted = useObservable(collectionService.showCollectionAccessRestricted$, false);
  const showAddAccessToggle = useObservable(collectionService.showAddAccessToggle$, false);
  const addAccessStatus = useObservable(collectionService.addAccessStatus$, undefined);
  const activeFilter = useObservable(bridge.activeFilter$, new VaultFilterModel());

  // As in the Angular template: the batch action injects the page-level providers
  // (`VaultBatchBarService`, the dialog tokens), so it is created under the page's injector.
  const batchAction = <VaultBatchBar inLayoutFooter />;
  if (!organization) {
    return batchAction;
  }

  const selectedNode = selectedCollection?.node;
  const editCollection = (tab: CollectionDialogTabType, readonly: boolean): void =>
    void collectionActions.editCollection(selectedNode as CollectionAdminView, tab, readonly);
  const addCipher = (type?: CipherType): void => void cipherActions.addCipher(type);

  const openAddItem = async () => {
    const org = await firstValueFrom(store.organization$);
    const ref = openAddItemDialog(dialogs, {
      canCreateCipher: org?.enabled ?? true,
      canCreateFolder: false,
      canCreateCollection: org?.canCreateNewCollections ?? false,
      canCreateSshKey: false,
    });
    const result = await firstValueFrom(ref.closed, { defaultValue: undefined });
    if (!result) {
      return;
    }
    if (result.result === "cipher") {
      await cipherActions.addCipher(result.cipherType);
    } else if (result.result === "collection") {
      await collectionActions.addCollection();
    }
  };

  const navigateToPaymentMethod = (): void =>
    void navigateTo(["organizations", organization.id, "billing", "payment-details"], {
      state: { launchPaymentModalAutomatically: true },
    });

  const showAddItemButton =
    currentFilter &&
    currentFilter.type !== "trash" &&
    currentFilter.collectionId !== Unassigned &&
    (!selectedNode || selectedNode.canEditItems(organization));

  return (
    <>
      {!refreshing && (
        <>
          <OrganizationFreeTrialWarning
            organization={organization}
            onClick={navigateToPaymentMethod}
          />
          <OrganizationResellerRenewalWarning organization={organization} />
        </>
      )}

      {currentFilter && (
        <VaultHeader
          filter={currentFilter}
          loading={refreshing}
          organization={organization}
          collection={selectedCollection}
          searchText={searchText}
          onAddCipher={addCipher}
          onAddCollection={() => void collectionActions.addCollection()}
          onEditCollection={({ tab, readonly }) => editCollection(tab, readonly)}
          onDeleteCollection={() =>
            void collectionActions.deleteCollection(selectedNode as CollectionAdminView)
          }
          onSearchTextChange={(text) => store.setSearchText(text)}
          onOpenAddItemDialog={() => void openAddItem()}
        />
      )}

      <div className="tw-flex tw-flex-row tw-flex-1 -tw-mx-2.5">
        {!hideVaultFilters && currentFilter && (
          <div className="tw-basis-1/4 tw-max-w-1/4 tw-px-2.5">
            <VaultFilter
              organization={organization}
              filter={currentFilter}
              searchText={searchText}
              ciphers$={store.allCiphers$}
              onSearchTextChange={(text) => store.setSearchText(text)}
            />
          </div>
        )}

        <div
          className={
            (hideVaultFilters ? "tw-w-full" : "tw-w-3/4") +
            " tw-flex tw-flex-col tw-min-h-0 tw-px-2.5"
          }
        >
          {showAddAccessToggle && activeFilter.selectedCollectionNode && (
            <ToggleGroup<AddAccessStatusType>
              className="tw-self-start"
              selected={addAccessStatus ?? AddAccessStatusType.All}
              onSelectedChange={(value) => store.setAddAccessStatus(value)}
              label={t("addAccessFilter")}
            >
              <Toggle value={AddAccessStatusType.All}>{t("all")}</Toggle>
              <Toggle value={AddAccessStatusType.AddAccess}>{t("addAccess")}</Toggle>
            </ToggleGroup>
          )}

          {activeFilter.isDeleted && (
            <Callout type="warning">
              {t(
                platformUtils.isSelfHost()
                  ? "trashCleanupWarningSelfHosted"
                  : "trashCleanupWarning",
              )}
            </Callout>
          )}

          {currentFilter && (
            <div className="tw-flex-1 tw-min-h-0">
              <VaultItems<CipherView>
                ref={itemsRef}
                selection={batchBar.selection}
                ciphers={ciphers}
                collections={collections}
                allCollections={allCollections}
                allOrganizations={[organization]}
                allGroups={allGroups}
                disabled={loading}
                showOwner={false}
                showPermissionsColumn
                showCollections={currentFilter.type !== undefined}
                showGroups={
                  organization.useGroups &&
                  ((currentFilter.type === undefined && currentFilter.collectionId === undefined) ||
                    currentFilter.collectionId !== undefined)
                }
                useEvents={organization.canAccessEventLogs}
                showAdminActions
                viewingOrgVault
                addAccessStatus={addAccessStatus}
                addAccessToggle={showAddAccessToggle}
                activeCollection={selectedNode}
                onEvent={(event: VaultItemEvent<CipherView>) =>
                  void store.onVaultItemsEvent(event, cipherActions, collectionActions)
                }
              />
            </div>
          )}

          {!refreshing &&
            isEmpty &&
            (!showRestricted ? (
              <StatusLockup
                graphic={<Svg content={NoResults} />}
                title={<span className="tw-block">{t("noItemsInList")}</span>}
                button={
                  showAddItemButton ? (
                    <Tooltip content={organization.enabled ? "" : t("organizationIsSuspended")}>
                      <Button
                        type="button"
                        buttonType="secondary"
                        disabled={!organization.enabled}
                        onClick={() => addCipher()}
                      >
                        {t("addItem")}
                      </Button>
                    </Tooltip>
                  ) : undefined
                }
              />
            ) : (
              <CollectionAccessRestricted
                canEditCollection={selectedNode?.canEdit(organization)}
                canViewCollectionInfo={selectedNode?.canViewCollectionInfo(organization)}
                onViewCollection={({ tab, readonly }) => editCollection(tab, readonly)}
              />
            ))}

          {refreshing && (
            <div className="tw-mt-6 tw-flex tw-h-full tw-flex-col tw-items-center tw-justify-start">
              <Icon
                name="bwi-spinner"
                className="bwi-spin tw-text-muted"
                ariaLabel={t("loading")}
              />
            </div>
          )}
        </div>
      </div>

      {batchAction}
    </>
  );
}
