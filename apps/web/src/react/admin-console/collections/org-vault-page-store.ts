import {
  BehaviorSubject,
  combineLatest,
  firstValueFrom,
  merge,
  Observable,
  of,
  Subject,
  Subscription,
  zip,
} from "rxjs";
import {
  catchError,
  concatMap,
  debounceTime,
  distinctUntilChanged,
  filter,
  first,
  map,
  shareReplay,
  startWith,
  switchMap,
  take,
} from "rxjs/operators";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  CollectionAdminView,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { getById } from "@bitwarden/common/platform/misc";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { CipherId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SearchService } from "@bitwarden/common/vault/abstractions/search.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import { createFilterFunction } from "@bitwarden/vault/models/filter-function";

import type { ACRoutedVaultFilterModel } from "../../../app/admin-console/organizations/collections/models/ac-routed-vault-filter.model";
import {
  AddAccessStatusType,
  VaultCollectionService,
} from "../../../app/admin-console/organizations/collections/services/vault-collection.service";
import type { GroupView } from "../../../app/admin-console/organizations/core";
import { CollectionDialogTabType } from "../../../app/admin-console/organizations/shared/components/collection-dialog/collection-dialog.models";
import type { VaultItemEvent } from "../../../app/vault/components/vault-items/vault-item-event";

import type { VaultCipherActions, VaultCipherNavigation } from "./vault-cipher-actions";
import type { VaultCollectionActions } from "./vault-collection-actions";

/** `SearchTextDebounceInterval` in the Angular page. */
export const SearchTextDebounceInterval = 200;

export type QueryParams = Readonly<Record<string, string>>;
export type PageNavigate = (
  queryParams: Record<string, string | null>,
  options?: { replaceUrl?: boolean; focusAfterNav?: boolean | string },
) => Promise<unknown>;

export type OrgVaultPageDeps = {
  organizationService: Pick<OrganizationService, "organizations$">;
  userId$: Observable<UserId>;
  /** `RoutedVaultFilterService.filter$` mapped with `toACFilter` (non-null). */
  filter$: Observable<ACRoutedVaultFilterModel>;
  queryParams$: Observable<QueryParams>;
  collectionService: VaultCollectionService;
  groupService: { getAll(orgId: string): Promise<GroupView[]> };
  cipherService: Pick<
    CipherService,
    "getAllFromApiForOrganization" | "getManyFromApiForOrganization"
  >;
  searchService: Pick<SearchService, "isSearchable" | "searchCiphers">;
  restrictedItemTypes: Pick<RestrictedItemTypesService, "restricted$" | "isCipherRestricted">;
  syncService: { fullSync(force: boolean): Promise<unknown> };
  warnings: {
    showInactiveSubscriptionDialog$(org: Organization): Observable<unknown>;
    showSubscribeBeforeFreeTrialEndsDialog$(org: Organization): Observable<unknown>;
  };
  log: { error(...args: unknown[]): void };
  toast: { showToast(options: { variant: "error"; message: string }): void };
  i18n: { t(key: string): string };
  /** Merging, relative navigation of query params (Angular `router.navigate([], { merge })`). */
  navigate: PageNavigate;
};

export type OrgVaultPageConnection = {
  cipherActions: VaultCipherActions;
  collectionActions: VaultCollectionActions;
  /** `VaultBatchBarService`: its `completed$` refreshes, `setConfig` gets the vault context. */
  batchBar: {
    completed$: Observable<void>;
    setConfig(config: {
      isOrgVault: boolean;
      organization: Organization;
      allCollections: CollectionView[];
      hasCiphers: boolean;
      inTrash: boolean;
    }): void;
  };
  /** Opens the decryption-failure dialog (`DecryptionFailureDialogComponent.open`). */
  openDecryptionFailure(cipherIds: CipherId[]): void;
  /** `vaultItemsComponent()?.clearSelection()` */
  clearSelection(): void;
  /** Called for each `cipherActions.navigate$` emission after navigation (focus restore). */
  focusCipher?(cipherId: string): void;
  /** `vaultFilterService.reloadCollections` (when the service has it). */
  reloadFilterCollections?(collections: CollectionAdminView[]): void;
};

/** Allows backwards compatibility with old links that used the original `cipherId` param. */
export const getCipherIdFromParams = (params: QueryParams): string | undefined =>
  params["itemId"] || params["cipherId"];

/**
 * The data side of the org vault `VaultComponent` (constructor + `ngOnInit` streams, event
 * dispatch, deep links), framework-free so the Angular spec ports one-to-one.
 */
export class OrgVaultPageStore {
  readonly organizationId$: Observable<OrganizationId>;
  readonly organization$: Observable<Organization>;
  readonly hideVaultFilter$: Observable<boolean>;
  readonly currentSearchText$: Observable<string | undefined>;
  readonly allGroups$: Observable<GroupView[]>;
  readonly allCiphers$: Observable<CipherView[]>;
  readonly ciphers$: Observable<CipherView[]>;
  readonly loading$: Observable<boolean>;
  readonly isEmpty$: Observable<boolean>;
  private readonly refreshing = new BehaviorSubject<boolean>(true);
  private readonly processingEvent = new BehaviorSubject<boolean>(false);
  readonly isRefreshing$ = this.refreshing.asObservable();
  readonly processingEvent$ = this.processingEvent.asObservable();

  private readonly refresh$ = new Subject<void>();
  private readonly searchText$ = new Subject<string>();
  private prevCipherId: string | undefined;
  private clearSelection: () => void = () => {};

  constructor(private readonly deps: OrgVaultPageDeps) {
    const { filter$, collectionService } = deps;

    this.organizationId$ = filter$.pipe(
      map((f) => f.organizationId as OrganizationId),
      distinctUntilChanged(),
    );

    this.currentSearchText$ = deps.queryParams$.pipe(map((params) => params["search"]));

    this.organization$ = combineLatest([this.organizationId$, deps.userId$]).pipe(
      switchMap(([orgId, userId]) =>
        deps.organizationService.organizations$(userId).pipe(getById(orgId)),
      ),
      filter((organization): organization is Organization => organization != null),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );

    this.hideVaultFilter$ = this.organization$.pipe(
      map((organization) => organization.isProviderUser && !organization.isMember),
    );

    this.allGroups$ = this.organizationId$.pipe(
      switchMap((organizationId) => deps.groupService.getAll(organizationId)),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );

    this.allCiphers$ = this.refresh$.pipe(
      startWith(undefined),
      switchMap(() =>
        combineLatest([this.organization$, deps.restrictedItemTypes.restricted$]).pipe(
          switchMap(async ([organization, restricted]) => {
            // Reset the add-access filter whenever ciphers reload (org switch or refresh).
            collectionService.setAddAccessStatus(AddAccessStatusType.All);

            // Restricted providers (not members) cannot reach the org cipher endpoint.
            if (!organization.isMember && organization.isProviderUser) {
              return [];
            }

            let ciphers: CipherView[];
            if (organization.canEditAllCiphers) {
              ciphers = await deps.cipherService.getAllFromApiForOrganization(organization.id);
              ciphers.forEach((c) => {
                c.edit = true;
                c.viewPassword = true;
              });
            } else {
              ciphers = await deps.cipherService.getManyFromApiForOrganization(organization.id);
            }

            return ciphers.filter(
              (cipher) => !deps.restrictedItemTypes.isCipherRestricted(cipher, restricted),
            );
          }),
        ),
      ),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );

    this.ciphers$ = combineLatest([
      this.allCiphers$,
      filter$,
      this.currentSearchText$,
      collectionService.showCollectionAccessRestricted$,
      deps.userId$,
      this.organizationId$,
    ]).pipe(
      filter(([ciphers, f]) => ciphers != undefined && f != undefined),
      concatMap(
        async ([
          ciphers,
          f,
          searchText,
          showCollectionAccessRestricted,
          userId,
          organizationId,
        ]) => {
          if (f.collectionId === undefined && f.type === undefined) {
            return [];
          }
          if (showCollectionAccessRestricted) {
            // Ciphers in several collections may still be in allCiphers$; hide them here.
            return [];
          }
          const filterFunction = createFilterFunction(f);
          if (await deps.searchService.isSearchable(searchText as string)) {
            const searched = await deps.searchService.searchCiphers<CipherView>(
              userId,
              organizationId,
              searchText as string,
              ciphers,
            );
            return searched.filter(filterFunction);
          }
          return ciphers.filter(filterFunction);
        },
      ),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );

    const firstLoadComplete$ = zip([
      this.organization$,
      filter$,
      collectionService.allCollections$,
      this.allGroups$,
      this.ciphers$,
      collectionService.collections$,
      collectionService.selectedCollection$,
      collectionService.showCollectionAccessRestricted$,
    ]).pipe(
      map(() => true),
      startWith(false),
      take(2),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );

    this.loading$ = combineLatest([this.refreshing, this.processingEvent, firstLoadComplete$]).pipe(
      map(([refreshing, processing, loaded]) => refreshing || processing || !loaded),
    );

    this.isEmpty$ = combineLatest([this.ciphers$, collectionService.collections$]).pipe(
      map(([ciphers, collections]) => collections.length === 0 && ciphers?.length === 0),
    );
  }

  /** The Angular constructor's billing subscription plus `ngOnInit`. Returns the teardown. */
  connect(conn: OrgVaultPageConnection): () => void {
    const { deps } = this;
    const subs = new Subscription();
    this.clearSelection = conn.clearSelection;

    // Billing warnings
    subs.add(
      this.organization$
        .pipe(
          switchMap((organization) =>
            merge(
              deps.warnings.showInactiveSubscriptionDialog$(organization),
              deps.warnings.showSubscribeBeforeFreeTrialEndsDialog$(organization),
            ),
          ),
        )
        .subscribe(),
    );

    const firstSetup$ = combineLatest([this.organization$, deps.queryParams$]).pipe(
      first(),
      switchMap(async ([organization]) => {
        if (!organization.canEditAnyCollection) {
          await deps.syncService.fullSync(false);
        }
      }),
      catchError((error: unknown) => {
        deps.log.error("Failed during firstSetup$:", error);
        return of();
      }),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );

    subs.add(conn.cipherActions.refresh$.subscribe(() => this.refresh()));
    subs.add(conn.collectionActions.refresh$.subscribe(() => this.refresh()));
    subs.add(conn.batchBar.completed$.subscribe(() => this.refresh()));
    subs.add(
      combineLatest([
        this.organization$,
        deps.collectionService.allCollections$,
        this.ciphers$,
        deps.filter$,
      ]).subscribe(([organization, allCollections, ciphers, f]) =>
        conn.batchBar.setConfig({
          isOrgVault: true,
          organization,
          allCollections,
          hasCiphers: ciphers.length > 0,
          inTrash: f.type === "trash",
        }),
      ),
    );

    subs.add(
      conn.cipherActions.navigate$.subscribe((nav: VaultCipherNavigation) => {
        // Angular passes `state.focusAfterNav: "#cipher-btn-<id>"`; without it the router focus
        // manager would move focus to <main> after `focusCipher` ran.
        const focusAfterNav = nav.focusCipherId ? `#cipher-btn-${nav.focusCipherId}` : undefined;
        void deps.navigate(nav.queryParams, { replaceUrl: true, focusAfterNav }).then(() => {
          if (nav.focusCipherId) {
            conn.focusCipher?.(nav.focusCipherId);
          }
        });
      }),
    );

    subs.add(
      this.searchText$.pipe(debounceTime(SearchTextDebounceInterval)).subscribe(
        (searchText) =>
          void deps.navigate(
            { search: Utils.isNullOrEmpty(searchText) ? null : searchText },
            // As Angular: typing in search must not move focus to <main>.
            { replaceUrl: true, focusAfterNav: false },
          ),
      ),
    );

    const allCipherMap$ = this.allCiphers$.pipe(
      map((ciphers) => Object.fromEntries(ciphers.map((c) => [c.id, c]))),
    );

    // Deep link to a cipher (`?itemId=` / legacy `?cipherId=`, optional `&action=`).
    subs.add(
      firstSetup$
        .pipe(
          switchMap(() => combineLatest([deps.queryParams$, allCipherMap$])),
          filter(() => !conn.cipherActions.hasOpenDialog),
          switchMap(async ([qParams, allCiphersMap]) => {
            const cipherId = getCipherIdFromParams(qParams);
            if (!cipherId) {
              this.prevCipherId = undefined;
              return;
            }
            if (cipherId === this.prevCipherId) {
              return;
            }
            this.prevCipherId = cipherId;

            const cipher = allCiphersMap[cipherId];
            if (cipher) {
              const action = qParams["action"] ?? "view";
              if (action == "showFailedToDecrypt") {
                conn.openDecryptionFailure([cipherId as CipherId]);
                await deps.navigate(
                  { itemId: null, cipherId: null, action: null },
                  { replaceUrl: true },
                );
                return;
              }
              if (action === "view") {
                await conn.cipherActions.viewCipherById(cipher);
              } else {
                await conn.cipherActions.editCipher(cipher, false);
              }
            } else {
              deps.toast.showToast({ variant: "error", message: deps.i18n.t("unknownCipher") });
              await deps.navigate({ cipherId: null, itemId: null });
            }
          }),
        )
        .subscribe(),
    );

    // Deep link to a cipher's events (`?viewEvents=`).
    subs.add(
      firstSetup$
        .pipe(
          switchMap(() => combineLatest([deps.queryParams$, this.organization$, this.allCiphers$])),
          switchMap(async ([qParams, organization, allCiphers]) => {
            const cipherId = qParams["viewEvents"];
            if (!cipherId) {
              return;
            }
            const cipher = allCiphers.find((c) => c.id === cipherId);
            if (organization.useEvents && cipher != undefined) {
              await conn.cipherActions.viewEvents(cipher);
            } else {
              deps.toast.showToast({ variant: "error", message: deps.i18n.t("unknownCipher") });
              await deps.navigate({ viewEvents: null });
            }
          }),
        )
        .subscribe(),
    );

    // Push the loaded collections back into the VaultFilterService (Angular FIXME kept).
    subs.add(
      firstSetup$
        .pipe(switchMap(() => deps.collectionService.allCollections$))
        .subscribe((allCollections) => {
          conn.reloadFilterCollections?.(allCollections);
          this.refreshing.next(false);
        }),
    );

    return () => {
      subs.unsubscribe();
      this.clearSelection = () => {};
    };
  }

  setSearchText(searchText: string): void {
    this.searchText$.next(searchText);
  }

  setAddAccessStatus(status: AddAccessStatusType): void {
    this.deps.collectionService.setAddAccessStatus(status);
  }

  refresh(): void {
    this.refreshing.next(true);
    this.refresh$.next();
    this.deps.collectionService.reload();
    this.clearSelection();
  }

  /** `onVaultItemsEvent`: dispatch a table event to the action services. */
  async onVaultItemsEvent(
    event: VaultItemEvent<CipherView>,
    cipherActions: VaultCipherActions,
    collectionActions: VaultCollectionActions,
  ): Promise<void> {
    this.processingEvent.next(true);
    try {
      const organization = await firstValueFrom(this.organization$);
      switch (event.type) {
        case "viewAttachments":
          await cipherActions.editCipherAttachments(event.item);
          break;
        case "clone":
          await cipherActions.cloneCipher(event.item);
          break;
        case "restore":
          if (event.items.length === 1) {
            await cipherActions.restore(event.items[0]);
          } else {
            await cipherActions.bulkRestore(event.items);
          }
          break;
        case "delete": {
          const ciphers = event.items
            .filter((i) => i.collection === undefined)
            .map((i) => i.cipher)
            .filter((c): c is CipherView => c != null);
          const collections = event.items
            .filter((i) => i.cipher === undefined)
            .map((i) => i.collection)
            .filter((c): c is CollectionView => c != null);
          if (ciphers.length === 1 && collections.length === 0) {
            await cipherActions.deleteCipher(ciphers[0]);
          } else if (ciphers.length === 0 && collections.length === 1) {
            await collectionActions.deleteCollection(collections[0] as CollectionAdminView);
          } else {
            await cipherActions.bulkDelete(ciphers, collections, organization);
          }
          break;
        }
        case "copyField":
          await cipherActions.copy(event.item, event.field);
          break;
        case "editCollection":
          await collectionActions.editCollection(
            event.item as CollectionAdminView,
            CollectionDialogTabType.Info,
            event.readonly,
          );
          break;
        case "viewCollectionAccess":
          await collectionActions.editCollection(
            event.item as CollectionAdminView,
            CollectionDialogTabType.Access,
            event.readonly,
            event.initialPermission,
          );
          break;
        case "assignToCollections":
          await cipherActions.bulkAssignToCollections(event.items);
          break;
        case "viewEvents":
          await cipherActions.viewEvents(event.item);
          break;
        case "editCipher":
          await cipherActions.editCipher(event.item);
          break;
      }
    } finally {
      this.processingEvent.next(false);
    }
  }
}
