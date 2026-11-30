import { useEffect, useMemo, useRef, useState } from "react";
import { BehaviorSubject, lastValueFrom } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import {
  Button,
  Callout,
  DialogService,
  IconTile,
  Link,
  PopoverAnchor,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { vaultScopeHeaderTile } from "@bitwarden/vault/models/vault-icon-tile";
import { vaultScopeTitle, VaultScopeType } from "@bitwarden/vault/models/vault-scope";
import { CipherRowMenuService } from "@bitwarden/vault/services/cipher-row-menu.service";
import { VaultBatchBarService } from "@bitwarden/vault/services/vault-batch-bar.service";
import { EmptyVault } from "@bitwarden/vault/react/empty-vault";
import { NewCipherMenu, openAddItemDialog } from "@bitwarden/vault/react/new-item-menu";
import {
  openAddEditFolderDialog,
  useCoachmarkAnchor,
  useCopyPresentation,
  useSignalValue,
  VaultBreadcrumbs,
  VaultItemsTable,
} from "@bitwarden/vault-react";
import { openDecryptionFailureDialog } from "@bitwarden/vault/react/vault-item-dialog";
import { SharedFolderCardGrid } from "@bitwarden/vault/react/shared-folders";
import { useVaultScope } from "@bitwarden/vault/react/use-vault-scope";
import { VaultBatchBar } from "@bitwarden/vault/react/vault-batch-bar";
import { VaultOrganizationUserNotifications } from "@bitwarden/vault/react/my-folders";

import { openCollectionDialog } from "../../../../react/admin-console/collections/use-vault-collection-dialogs";
import { WebHeader } from "../../../../react/web-header";
import { ImportVaultDialog } from "../../../../react/importer/import-dialog";
import { WebVaultItemActionsService } from "../../services/vault-item-actions.service";
import { WebVaultPromptService } from "../../services/web-vault-prompt.service";
import { itemDeepLinkFrom } from "../../utils/item-deep-link";

import { VaultBanners } from "./vault-banners";
import { VaultOnboarding } from "./vault-onboarding";
import { VaultNextPageActions } from "./vault-next-page-actions";
import {
  activeCiphersOf,
  canCreateCollectionsFor,
  defaultCollectionIdFor,
  emptyVaultFacts,
  myVaultItemCountOf,
  scopedCiphersOf,
  scopedCollectionIdFor,
  scopedCollectionsOf,
  scopedOrganizationIdFor,
  scopedOrganizationsOf,
  showItemCreationFor,
  showScopeBreadcrumbs,
} from "./vault-next-page-data";
import { VaultNextPageStore } from "./vault-next-page-store";

const NO_CIPHERS: CipherViewLike[] = [];
const NO_FOLDERS: FolderView[] = [];
const NO_COLLECTIONS: CollectionView[] = [];
const NO_ORGANIZATIONS: Organization[] = [];

/**
 * React port of `VaultNextComponent` (the VFO1 personal vault: `#/vault`, `:vaultId`, my-items and
 * a drilled-in shared folder). The page services (`WebVaultItemActionsService`,
 * `VaultBatchBarService`, …) are the Angular component's providers, bound by the route
 * (`vaultNextReactProviders`).
 */
export function VaultNextPage() {
  const { t } = useI18n();
  const accountService = useService(AccountService);
  const cipherService = useService(CipherService);
  const restrictedItemTypes = useService(RestrictedItemTypesService);
  const folderService = useService(FolderService);
  const collectionService = useService(CollectionService);
  const organizationService = useService(OrganizationService);
  const policyService = useService(PolicyService);
  const cipherArchiveService = useService(CipherArchiveService);
  const configService = useService(ConfigService);
  const i18nService = useService(I18nService);
  const navigate = useNavigate();
  const dialogService = useService(DialogService);
  const itemActions = useService(WebVaultItemActionsService);
  const promptService = useService(WebVaultPromptService);
  const batchBar = useService(VaultBatchBarService<CipherViewLike>);
  const cipherRowMenu = useService(CipherRowMenuService);
  const copyPresentation = useCopyPresentation();
  const importCoachmark = useCoachmarkAnchor("importData");
  const addItemCoachmark = useCoachmarkAnchor("addItem");

  const { scope, nav, filterScopeKey } = useVaultScope();

  const userId$ = useMemo(() => accountService.activeAccount$.pipe(getUserId), [accountService]);

  const store = useMemo(
    () =>
      new VaultNextPageStore({
        userId$,
        cipherService: cipherService as never,
        restrictedItemTypes: restrictedItemTypes as never,
        folderService,
        collectionService,
        organizationService,
        policyAppliesToUser$: (userId) =>
          policyService.policyAppliesToUser$(PolicyType.OrganizationDataOwnership, userId),
        showSubscriptionEndedMessaging$: (userId) =>
          cipherArchiveService.showSubscriptionEndedMessaging$(userId),
      }),
    [
      userId$,
      cipherService,
      restrictedItemTypes,
      folderService,
      collectionService,
      organizationService,
      policyService,
      cipherArchiveService,
    ],
  );

  const loadedCiphers = useObservable<CipherViewLike[] | undefined>(store.allCiphers$, undefined);
  const failedCiphers = useObservable(store.failedCiphers$, NO_CIPHERS);
  const folders = useObservable(store.folders$, NO_FOLDERS);
  const collections = useObservable(store.collections$, NO_COLLECTIONS);
  const organizations = useObservable(store.organizations$, NO_ORGANIZATIONS);
  const orgRequiresDataOwnership = useObservable(store.orgRequiresDataOwnership$, false);
  const subscriptionEnded = useObservable(store.subscriptionEndedMessaging$, false);
  const dialogOpen = useSignalValue(itemActions.itemDialogOpen);

  const loading = loadedCiphers === undefined;
  const allCiphers = loadedCiphers ?? NO_CIPHERS;
  const activeCiphers = activeCiphersOf(allCiphers);
  const ciphers = scopedCiphersOf(failedCiphers, allCiphers, scope);
  const scopedCollections = scopedCollectionsOf(collections, scope);
  const scopedOrganizations = scopedOrganizationsOf(organizations, scope);
  const scopedOrganizationId = scopedOrganizationIdFor(scope);
  const scopedCollectionId = scopedCollectionIdFor(scope);
  const showItemCreation = showItemCreationFor(scope);
  const canCreateCollections = canCreateCollectionsFor(scope, organizations);
  const facts = emptyVaultFacts(scope, nav, scopedCollections);
  const headerTile = vaultScopeHeaderTile(scope, nav);

  // The Angular page reads its signals; React feeds the values into subjects for the store.
  const queryParams = useQueryParams();
  const deepLink = useMemo(
    () => itemDeepLinkFrom({ get: (name) => queryParams[name] ?? null }),
    [queryParams],
  );
  const [scope$] = useState(() => new BehaviorSubject(scope));
  const [deepLink$] = useState(() => new BehaviorSubject(deepLink));
  const [dialogOpen$] = useState(() => new BehaviorSubject(dialogOpen));
  useEffect(() => scope$.next(scope), [scope, scope$]);
  useEffect(() => deepLink$.next(deepLink), [deepLink, deepLink$]);
  useEffect(() => dialogOpen$.next(dialogOpen), [dialogOpen, dialogOpen$]);

  useEffect(
    () =>
      store.connect({
        scope$,
        deepLink$,
        dialogOpen$,
        itemActions,
        batchBar,
        openDecryptionFailure: (cipherIds) =>
          void openDecryptionFailureDialog(dialogService, { cipherIds }),
        promptUser: () => void promptService.conditionallyPromptUser(),
      }),
    [store, scope$, deepLink$, dialogOpen$, itemActions, batchBar, dialogService, promptService],
  );

  // Read at call time, as the Angular `computed`s are.
  const stateRef = useRef({
    organizations,
    scopedOrganizationId,
    scopedCollectionId,
    canCreateCollections,
  });
  useEffect(() => {
    stateRef.current = {
      organizations,
      scopedOrganizationId,
      scopedCollectionId,
      canCreateCollections,
    };
  });

  const actions = useMemo(
    () =>
      new VaultNextPageActions({
        userId$,
        state: () => stateRef.current,
        addCipher: (type, s) => itemActions.add(type, s),
        openAddItemDialog: (data) =>
          lastValueFrom(openAddItemDialog(dialogService, data).closed, {
            defaultValue: undefined,
          }),
        openFolderDialog: () => void openAddEditFolderDialog(dialogService),
        openCollectionDialog: (params) =>
          lastValueFrom(openCollectionDialog(dialogService, params).closed, {
            defaultValue: undefined,
          }),
        collectionService,
        compareOrganizations: Utils.getSortFunction(i18nService, "name"),
        importUpgrade: () => configService.getFeatureFlag(FeatureFlag.ImportUpgrade),
        navigateToImport: () => navigate(["/tools/import"]),
        openImportDialog: (orgId, collectionId) =>
          void dialogService.open(ImportVaultDialog, {
            data: { defaultOrganizationId: orgId, defaultCollectionId: collectionId },
          }),
      }),
    [userId$, itemActions, dialogService, collectionService, i18nService, configService, navigate],
  );

  const rowActions = useMemo(
    () =>
      cipherRowMenu.getRowActions<CipherViewLike>(collections, {
        edit: (item) => itemActions.edit(item),
        clone: (item) => itemActions.clone(item),
        assignToCollections: (item) => itemActions.assignToCollections(item, collections),
      }),
    [cipherRowMenu, collections, itemActions],
  );

  return (
    <div className="tw-flex tw-flex-col tw-h-full tw-min-h-0">
      <VaultOrganizationUserNotifications />
      <VaultBanners organizations={organizations} />

      <WebHeader
        title={vaultScopeTitle(scope, i18nService, nav) ?? ""}
        breadcrumbs={
          showScopeBreadcrumbs(scope, nav) ? <VaultBreadcrumbs scope={scope} /> : undefined
        }
        titlePrefix={
          !showScopeBreadcrumbs(scope, nav) && headerTile ? (
            <IconTile
              icon={headerTile.icon}
              variant={headerTile.variant ?? "primary"}
              color={headerTile.color}
              emphasis={headerTile.emphasis ?? "subtle"}
              size="sm"
              aria-hidden="true"
            />
          ) : undefined
        }
      />

      {scope.type === VaultScopeType.Archive && subscriptionEnded && (
        <Callout type="subtle" title={t("premiumSubscriptionEnded")}>
          <div>{t("premiumSubscriptionEndedDesc")}</div>
          <Link href="#/settings/subscription/premium">{t("restartPremium")}</Link>
        </Callout>
      )}

      <VaultOnboarding ciphers={activeCiphers} />

      <SharedFolderCardGrid collections={scopedCollections} scope={scope} />

      {/* Remounted per scope: the table reads its filters from the URL once, at mount. */}
      <VaultItemsTable<CipherViewLike>
        key={filterScopeKey}
        ciphers={ciphers}
        loading={loading}
        rowActions={rowActions}
        folders={folders}
        collections={scopedCollections}
        organizations={scopedOrganizations}
        scopedOrganizationId={scopedOrganizationId}
        defaultCollectionId={defaultCollectionIdFor(scope, nav)}
        orgRequiresDataOwnership={orgRequiresDataOwnership}
        myVaultItemCount={myVaultItemCountOf(activeCiphers)}
        itemAction={(item) => itemActions.view(item)}
        copyPresentation={copyPresentation}
        scope={scope}
        renderEmpty={(ctx) => (
          <EmptyVault
            hasItems={ctx.hasItems}
            filterValues={ctx.filterValues}
            scope={scope}
            organizationName={facts.organizationName}
            defaultCollectionId={defaultCollectionIdFor(scope, nav)}
            hasMultipleVaults={facts.hasMultipleVaults}
            sharedFolderName={facts.sharedFolderName}
            onClearSearch={ctx.clearSearch}
            onClearFilters={ctx.clearFilters}
            addItem={
              showItemCreation ? (
                <NewCipherMenu
                  id="vault-next_empty-new-cipher-menu"
                  canCreateCipher
                  canCreateSshKey
                  onCipherAdded={(type) => void actions.addCipher(type)}
                  onAddItemDialog={() => void actions.openAddItemDialog("empty")}
                />
              ) : undefined
            }
          />
        )}
        toolbar={
          <div className="tw-flex tw-items-center tw-gap-3">
            {showItemCreation && (
              <>
                <PopoverAnchor
                  popover={importCoachmark.popover}
                  open={importCoachmark.open}
                  onOpenChange={importCoachmark.onOpenChange}
                  position={importCoachmark.position}
                  closeOnBackdropClick={false}
                  spotlight
                  host={null}
                >
                  <Button
                    id="vault-next_button_import"
                    type="button"
                    buttonType="secondary"
                    startIcon="bwi-download"
                    onClick={(): void => void actions.openImport()}
                  >
                    {t("importNoun")}
                  </Button>
                </PopoverAnchor>
                <NewCipherMenu
                  coachmark={addItemCoachmark}
                  canCreateCipher
                  canCreateSshKey
                  canCreateFolder
                  canCreateCollection={canCreateCollections}
                  onCipherAdded={(type) => void actions.addCipher(type)}
                  onAddItemDialog={() => void actions.openAddItemDialog("toolbar")}
                  onFolderAdded={(): void => actions.addFolder()}
                  onCollectionAdded={() => void actions.addCollection()}
                />
              </>
            )}
          </div>
        }
      />

      <VaultBatchBar />
    </div>
  );
}

VaultNextPage.displayName = "VaultNextPage";
