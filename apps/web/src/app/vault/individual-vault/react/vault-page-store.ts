import {
  BehaviorSubject,
  combineLatest,
  firstValueFrom,
  Observable,
  Subject,
  Subscription,
} from "rxjs";
import {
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

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { getNestedCollectionTree } from "@bitwarden/common/admin-console/utils";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { createFilterFunction } from "@bitwarden/vault/models/filter-function";
import { RoutedVaultFilterModel } from "@bitwarden/vault/models/routed-vault-filter.model";

import {
  canCreateCollections,
  collectionNodesForFilter,
  getCipherIdFromParams,
  searchCollections,
  selectedCollectionFor,
  VaultQueryParams,
} from "./vault-page-data";

/** `SearchTextDebounceInterval` in `@bitwarden/common/vault/services/search.service`. */
export const SEARCH_DEBOUNCE_MS = 200;

export type VaultPageNavigate = (
  queryParams: Record<string, string | null>,
  options?: { replaceUrl?: boolean; focusAfterNav?: boolean | string },
) => Promise<unknown>;

type C = CipherViewLike;

export type VaultPageDeps = {
  userId$: Observable<UserId>;
  /** `RoutedVaultFilterService.filter$`. */
  filter$: Observable<RoutedVaultFilterModel>;
  queryParams$: Observable<VaultQueryParams>;
  organizations$: Observable<Organization[]>;
  collectionService: { decryptedCollections$(userId: UserId): Observable<CollectionView[]> };
  cipherService: {
    cipherListViewsWithPartials$(userId: UserId): Observable<C[] | null>;
    failedToDecryptCiphers$(userId: UserId): Observable<C[] | null>;
    get(id: string, userId: UserId): Promise<unknown>;
  };
  restrictedItemTypes: {
    restricted$: Observable<unknown>;
    isCipherRestricted(cipher: C, restricted: never): boolean;
  };
  searchService: {
    isSearchable(text: string | undefined): Promise<boolean>;
    searchCiphers<T extends C>(
      userId: UserId,
      filter: null,
      query: string,
      ciphers: T[],
    ): Promise<T[]>;
  };
  billing: { hasPremiumFromAnySource$(userId: UserId): Observable<boolean> };
  syncService: { fullSync(force: boolean): Promise<unknown> };
  warnings: { showInactiveSubscriptionDialog$(org: Organization): Observable<unknown> };
  navigate: VaultPageNavigate;
};

/** What the page shows; set together on every data emission, as the Angular fields were. */
export type VaultPageViewModel = {
  filter: RoutedVaultFilterModel;
  canAccessPremium: boolean;
  allCollections: CollectionView[];
  allOrganizations: Organization[];
  ciphers: C[];
  collections: CollectionView[];
  selectedCollection: TreeNode<CollectionView> | undefined;
  canCreateCollections: boolean;
  isEmpty: boolean;
};

/** The action side the store's deep links and refresh hooks call into. */
export type VaultPageConnection = {
  actions: {
    readonly hasOpenDialog: boolean;
    cloneCipherById(id: string): Promise<unknown>;
    viewCipherById(id: string): Promise<unknown>;
    editCipherId(id: string, cloneMode?: boolean): Promise<unknown>;
    handleUnknownCipher(): Promise<unknown>;
  };
  batchBar: {
    completed$: Observable<unknown>;
    setConfig(config: {
      isOrgVault: boolean;
      allCollections: CollectionView[];
      hasCiphers: boolean;
      inTrash: boolean;
    }): void;
  };
  openDecryptionFailure(cipherIds: CipherId[]): void;
  /** `vaultItemsComponent()?.clearSelection()` */
  clearSelection(): void;
  /** `BroadcasterService`: a successful `syncCompleted` refreshes. */
  broadcaster: {
    id: string;
    service: {
      subscribe(id: string, listener: (message: any) => void): void;
      unsubscribe(id: string): void;
    };
  };
  /** `webVaultPromptService.conditionallyPromptUser()` */
  promptUser(): void;
  /** `vaultFilterService.clearOrganizationFilter()` on destroy. */
  onDestroy(): void;
};

/**
 * The data side of the legacy personal `VaultComponent` (`ngOnInit` streams, deep links, refresh),
 * framework-free so its spec runs without React.
 */
export class VaultPageStore {
  readonly currentSearchText$: Observable<string | undefined>;
  readonly ciphers$: Observable<C[]>;
  readonly collections$: Observable<CollectionView[]>;
  readonly selectedCollection$: Observable<TreeNode<CollectionView> | undefined>;
  readonly allCollections$: Observable<CollectionView[]>;

  private readonly vm = new BehaviorSubject<VaultPageViewModel | undefined>(undefined);
  private readonly refreshingSubject = new BehaviorSubject<boolean>(false);
  readonly viewModel$ = this.vm.asObservable();
  readonly refreshing$ = this.refreshingSubject.asObservable();

  private readonly refresh$ = new Subject<void>();
  private readonly searchText$ = new Subject<string>();
  private clearSelection: () => void = () => {};
  /** Onboarding prompts open once per page, like Angular's `ngOnInit`, not once per `connect()`. */
  private prompted = false;

  constructor(private readonly deps: VaultPageDeps) {
    const { userId$, filter$ } = deps;
    this.currentSearchText$ = deps.queryParams$.pipe(map((p) => p["search"]));

    this.allCollections$ = userId$.pipe(
      switchMap((userId) => deps.collectionService.decryptedCollections$(userId)),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );
    const nested$ = this.allCollections$.pipe(map((c) => getNestedCollectionTree(c)));

    // The vault list is the only surface that renders PAM-gated ("partial") rows.
    const allowedCiphers$ = userId$.pipe(
      switchMap((userId) =>
        combineLatest([
          deps.cipherService
            .cipherListViewsWithPartials$(userId)
            .pipe(filter((c): c is C[] => c !== null)),
          deps.restrictedItemTypes.restricted$,
        ]),
      ),
      map(([ciphers, restricted]) =>
        ciphers.filter((c) => !deps.restrictedItemTypes.isCipherRestricted(c, restricted as never)),
      ),
    );

    this.ciphers$ = combineLatest([
      allowedCiphers$,
      filter$,
      this.currentSearchText$,
      userId$,
    ]).pipe(
      filter(([ciphers, f]) => ciphers != undefined && f != undefined),
      concatMap(async ([ciphers, f, searchText, userId]) => {
        const failed =
          (await firstValueFrom(deps.cipherService.failedToDecryptCiphers$(userId))) ?? [];
        const filterFunction = createFilterFunction(f);
        // Ciphers that failed to decrypt go to the top of the list.
        const all = [...failed, ...ciphers];
        if (await deps.searchService.isSearchable(searchText)) {
          const results = await deps.searchService.searchCiphers(
            userId,
            null,
            searchText as string,
            all,
          );
          return results.filter(filterFunction);
        }
        return all.filter(filterFunction);
      }),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );

    this.collections$ = combineLatest([nested$, filter$, this.currentSearchText$]).pipe(
      filter(([collections, f]) => collections != undefined && f != undefined),
      concatMap(async ([collections, f, searchText]) => {
        const nodes = collectionNodesForFilter(collections, f);
        if (nodes.length > 0 && (await deps.searchService.isSearchable(searchText))) {
          return searchCollections(nodes, searchText as string);
        }
        return nodes.map((n) => n.node);
      }),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );

    this.selectedCollection$ = combineLatest([nested$, filter$]).pipe(
      filter(([collections, f]) => collections != undefined && f != undefined),
      map(([collections, f]) => selectedCollectionFor(collections, f)),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );
  }

  get viewModel(): VaultPageViewModel | undefined {
    return this.vm.value;
  }

  /** `ngOnInit` + `ngOnDestroy`. Returns the teardown. */
  connect(conn: VaultPageConnection): () => void {
    const { deps } = this;
    const subs = new Subscription();
    this.clearSelection = conn.clearSelection;

    const firstSetup$ = combineLatest([deps.queryParams$, deps.userId$]).pipe(
      first(),
      switchMap(async ([params]) => {
        await deps.syncService.fullSync(false);
        const cipherId = getCipherIdFromParams(params);
        if (!cipherId) {
          return;
        }
        // As Angular, this awaits the dialog: the list loads once a deep-linked dialog closes.
        if (params["action"] === "clone") {
          await conn.actions.cloneCipherById(cipherId);
        } else if (params["action"] === "view") {
          await conn.actions.viewCipherById(cipherId);
        } else if (params["action"] === "edit") {
          await conn.actions.editCipherId(cipherId);
        }
      }),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );

    conn.broadcaster.service.subscribe(
      conn.broadcaster.id,
      (message: { command?: string; successfully?: boolean }) => {
        if (message.command === "syncCompleted" && message.successfully) {
          this.refresh();
        }
      },
    );
    subs.add(() => conn.broadcaster.service.unsubscribe(conn.broadcaster.id));

    subs.add(
      this.searchText$
        .pipe(debounceTime(SEARCH_DEBOUNCE_MS), distinctUntilChanged())
        .subscribe(
          (searchText) =>
            void deps.navigate(
              { search: Utils.isNullOrEmpty(searchText) ? null : searchText },
              { replaceUrl: true, focusAfterNav: false },
            ),
        ),
    );

    // Deep link to a cipher (`?itemId=` / legacy `?cipherId=`, optional `&action=`).
    subs.add(
      firstSetup$
        .pipe(
          switchMap(() => combineLatest([deps.queryParams$, deps.userId$])),
          filter(() => !conn.actions.hasOpenDialog),
          switchMap(async ([params, userId]) => {
            const cipherId = getCipherIdFromParams(params);
            if (!cipherId) {
              return;
            }
            if (!(await deps.cipherService.get(cipherId, userId))) {
              await conn.actions.handleUnknownCipher();
              return;
            }
            const action = params["action"] ?? "view";
            if (action === "showFailedToDecrypt") {
              conn.openDecryptionFailure([cipherId as CipherId]);
              await deps.navigate(
                { itemId: null, cipherId: null, action: null },
                { replaceUrl: true },
              );
              return;
            }
            if (action === "view") {
              await conn.actions.viewCipherById(cipherId);
            } else {
              await conn.actions.editCipherId(cipherId);
            }
          }),
        )
        .subscribe(),
    );

    subs.add(
      firstSetup$
        .pipe(
          switchMap(() => deps.userId$),
          switchMap((userId) => deps.cipherService.failedToDecryptCiphers$(userId)),
          filter((c): c is C[] => c != null),
          map((ciphers) => ciphers.filter((c) => !CipherViewLikeUtils.isDeleted(c))),
          filter((ciphers) => ciphers.length > 0),
          take(1),
        )
        .subscribe((ciphers) => conn.openDecryptionFailure(ciphers.map((c) => c.id as CipherId))),
    );

    subs.add(
      deps.organizations$
        .pipe(
          filter((orgs) => orgs.length === 1),
          map((orgs) => orgs[0]),
          switchMap((org) => deps.warnings.showInactiveSubscriptionDialog$(org)),
        )
        .subscribe(),
    );

    subs.add(
      firstSetup$
        .pipe(
          switchMap(() => this.refresh$.pipe(startWith(undefined))),
          switchMap(() => {
            this.refreshingSubject.next(true);
            return combineLatest([
              deps.filter$,
              deps.userId$.pipe(switchMap((u) => deps.billing.hasPremiumFromAnySource$(u))),
              this.allCollections$,
              deps.organizations$,
              this.ciphers$,
              this.collections$,
              this.selectedCollection$,
            ]);
          }),
        )
        .subscribe(
          ([
            f,
            canAccessPremium,
            allCollections,
            allOrganizations,
            ciphers,
            collections,
            selectedCollection,
          ]) => {
            this.vm.next({
              filter: f,
              canAccessPremium,
              allCollections,
              allOrganizations,
              ciphers,
              collections,
              selectedCollection,
              canCreateCollections: canCreateCollections(allOrganizations ?? []),
              isEmpty: collections?.length === 0 && ciphers?.length === 0,
            });
            this.refreshingSubject.next(false);
          },
        ),
    );

    if (!this.prompted) {
      this.prompted = true;
      conn.promptUser();
    }

    subs.add(conn.batchBar.completed$.subscribe(() => this.refresh()));
    subs.add(
      combineLatest([
        this.allCollections$,
        this.ciphers$.pipe(map((c) => c.length > 0)),
        deps.filter$,
      ]).subscribe(([allCollections, hasCiphers, f]) =>
        conn.batchBar.setConfig({
          isOrgVault: false,
          allCollections,
          hasCiphers,
          inTrash: f.type === "trash",
        }),
      ),
    );

    return () => {
      subs.unsubscribe();
      this.clearSelection = () => {};
      conn.onDestroy();
    };
  }

  setSearchText(searchText: string): void {
    this.searchText$.next(searchText);
  }

  refresh(): void {
    this.refresh$.next();
    this.clearSelection();
  }
}
