import { combineLatest, Observable, Subscription } from "rxjs";
import {
  distinctUntilChanged,
  filter,
  map,
  shareReplay,
  startWith,
  switchMap,
  take,
} from "rxjs/operators";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { cipherInScope, VaultScope } from "@bitwarden/vault/models/vault-scope";

import { ItemDeepLink, ItemDeepLinkAction } from "../../utils/item-deep-link";

import { deepLinkKey, selectionScopeKey, vaultNextBatchConfig } from "./vault-next-page-data";

type C = CipherViewLike;

export type VaultNextPageDeps = {
  userId$: Observable<UserId>;
  cipherService: {
    cipherListViews$(userId: UserId): Observable<C[] | null>;
    failedToDecryptCiphers$(userId: UserId): Observable<C[] | null>;
  };
  restrictedItemTypes: {
    restricted$: Observable<unknown>;
    isCipherRestricted(cipher: C, restricted: never): boolean;
  };
  folderService: { folderViews$(userId: UserId): Observable<FolderView[]> };
  collectionService: { decryptedCollections$(userId: UserId): Observable<CollectionView[]> };
  organizationService: { memberOrganizations$(userId: UserId): Observable<Organization[]> };
  policyAppliesToUser$: (userId: UserId) => Observable<boolean>;
  showSubscriptionEndedMessaging$: (userId: UserId) => Observable<boolean>;
};

/** What `connect()` drives: the page's scope, URL deep link and the Angular item actions. */
export type VaultNextPageConnection = {
  scope$: Observable<VaultScope>;
  /** `itemDeepLinkFrom(queryParamMap)` */
  deepLink$: Observable<ItemDeepLink | undefined>;
  /** `WebVaultItemActionsService.itemDialogOpen` */
  dialogOpen$: Observable<boolean>;
  itemActions: {
    editById(id: CipherId): Promise<unknown>;
    cloneById(id: CipherId): Promise<unknown>;
    viewById(id: CipherId): Promise<unknown>;
    showDecryptionFailure(id: CipherId): Promise<unknown>;
  };
  batchBar: {
    setConfig(config: ReturnType<typeof vaultNextBatchConfig>): void;
    clearSelection(): void;
  };
  openDecryptionFailure(cipherIds: CipherId[]): void;
  /** `webVaultPromptService.conditionallyPromptUser()` (`ngOnInit`). */
  promptUser(): void;
};

/**
 * The data side of `VaultNextComponent`, framework-free so its spec runs without React. The page
 * narrows the streams to the scope in render (see `vault-next-page-data.ts`).
 */
export class VaultNextPageStore {
  /** Onboarding prompts open once per page, like Angular's `ngOnInit`, not once per `connect()`. */
  private prompted = false;
  /** Every visible item in every state, minus restricted types. Emits once decrypted. */
  readonly allCiphers$: Observable<C[]>;
  /** Items that failed to decrypt (`cipherListViews$` drops them). */
  readonly failedCiphers$: Observable<C[]>;
  /** Folders without the "no folder" pseudo-folder (the table has its own sentinel). */
  readonly folders$: Observable<FolderView[]>;
  readonly collections$: Observable<CollectionView[]>;
  readonly organizations$: Observable<Organization[]>;
  readonly orgRequiresDataOwnership$: Observable<boolean>;
  /** Read once, as `take(1)` in Angular. */
  readonly subscriptionEndedMessaging$: Observable<boolean>;

  private dispatched: string | undefined;

  constructor(private readonly deps: VaultNextPageDeps) {
    const { userId$ } = deps;
    const shared = <T>(o: Observable<T>) => o.pipe(shareReplay({ refCount: true, bufferSize: 1 }));

    this.allCiphers$ = shared(
      userId$.pipe(
        switchMap((userId) =>
          combineLatest([
            deps.cipherService.cipherListViews$(userId).pipe(filter((c): c is C[] => c != null)),
            deps.restrictedItemTypes.restricted$,
          ]),
        ),
        map(([ciphers, restricted]) =>
          ciphers.filter(
            (c) => !deps.restrictedItemTypes.isCipherRestricted(c, restricted as never),
          ),
        ),
      ),
    );
    this.failedCiphers$ = shared(
      userId$.pipe(
        switchMap((userId) => deps.cipherService.failedToDecryptCiphers$(userId)),
        filter((c): c is C[] => c != null),
      ),
    );
    this.folders$ = shared(
      userId$.pipe(
        switchMap((userId) => deps.folderService.folderViews$(userId)),
        map((folders) => folders.filter((f) => f.id != null && f.id !== "")),
      ),
    );
    this.collections$ = shared(
      userId$.pipe(switchMap((userId) => deps.collectionService.decryptedCollections$(userId))),
    );
    this.organizations$ = shared(
      userId$.pipe(switchMap((userId) => deps.organizationService.memberOrganizations$(userId))),
    );
    this.orgRequiresDataOwnership$ = userId$.pipe(
      switchMap((userId) => deps.policyAppliesToUser$(userId)),
    );
    this.subscriptionEndedMessaging$ = userId$.pipe(
      switchMap((userId) => deps.showSubscriptionEndedMessaging$(userId)),
      take(1),
    );
  }

  /** Starts the page's side effects; returns the teardown. */
  connect(c: VaultNextPageConnection): () => void {
    const sub = new Subscription();
    if (!this.prompted) {
      this.prompted = true;
      c.promptUser();
    }

    // Opens once per visit, naming only the failures the scope in view can show.
    sub.add(
      combineLatest([this.failedCiphers$, c.scope$])
        .pipe(
          map(([ciphers, scope]) => ciphers.filter((cipher) => cipherInScope(cipher, scope))),
          filter((ciphers) => ciphers.length > 0),
          take(1),
        )
        .subscribe((ciphers) => c.openDecryptionFailure(ciphers.map((x) => x.id as CipherId))),
    );

    // `configureBatchBar`
    sub.add(
      combineLatest([this.collections$.pipe(startWith([] as CollectionView[])), c.scope$])
        .pipe(
          switchMap(([collections, scope]) =>
            this.allCiphers$.pipe(
              startWith([] as C[]),
              switchMap((all) =>
                this.failedCiphers$.pipe(
                  startWith([] as C[]),
                  map((failed) =>
                    vaultNextBatchConfig(
                      collections,
                      [...failed, ...all].some((x) => cipherInScope(x, scope)),
                      scope,
                    ),
                  ),
                ),
              ),
            ),
          ),
        )
        .subscribe((config) => c.batchBar.setConfig(config)),
    );

    // `clearSelectionOnScopeChange`: compared by value; the first scope only records.
    let lastKey: string | undefined;
    sub.add(
      c.scope$.pipe(map(selectionScopeKey), distinctUntilChanged()).subscribe((key) => {
        if (lastKey !== undefined && lastKey !== key) {
          c.batchBar.clearSelection();
        }
        lastKey = key;
      }),
    );

    // `openDeepLinkedItem`: waits for decryption and a closed dialog; dispatches each link once.
    const loading$ = this.allCiphers$.pipe(
      map(() => false),
      startWith(true),
      distinctUntilChanged(),
    );
    sub.add(
      combineLatest([c.deepLink$, loading$, c.dialogOpen$, this.failedCiphers$.pipe(startWith([]))])
        .pipe(
          map(([link, loading, dialogOpen, failed]) =>
            this.nextDeepLink(link, loading, dialogOpen, failed as C[]),
          ),
          filter((x): x is { link: ItemDeepLink; failed: boolean } => x != null),
        )
        .subscribe(({ link, failed }) => void this.dispatch(c, link, failed)),
    );

    return () => sub.unsubscribe();
  }

  /** The deep link to dispatch now, if any (updates the dispatched-once memory). */
  private nextDeepLink(
    link: ItemDeepLink | undefined,
    loading: boolean,
    dialogOpen: boolean,
    failed: C[],
  ): { link: ItemDeepLink; failed: boolean } | undefined {
    if (link == null) {
      this.dispatched = undefined;
      return undefined;
    }
    if (loading || dialogOpen) {
      return undefined;
    }
    const key = deepLinkKey(link);
    if (this.dispatched === key) {
      return undefined;
    }
    this.dispatched = key;
    return { link, failed: failed.some((x) => x.id === link.cipherId) };
  }

  private async dispatch(
    c: VaultNextPageConnection,
    link: ItemDeepLink,
    failed: boolean,
  ): Promise<void> {
    if (failed) {
      await c.itemActions.showDecryptionFailure(link.cipherId);
      return;
    }
    switch (link.action) {
      case ItemDeepLinkAction.Edit:
        await c.itemActions.editById(link.cipherId);
        break;
      case ItemDeepLinkAction.Clone:
        await c.itemActions.cloneById(link.cipherId);
        break;
      case ItemDeepLinkAction.ShowFailedToDecrypt:
        await c.itemActions.showDecryptionFailure(link.cipherId);
        break;
      case ItemDeepLinkAction.View:
        await c.itemActions.viewById(link.cipherId);
        break;
    }
  }
}
