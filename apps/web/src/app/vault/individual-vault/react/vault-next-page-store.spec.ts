import { mock } from "jest-mock-extended";
import { BehaviorSubject, firstValueFrom, of, Subject } from "rxjs";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { CipherId, CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { ALL_ITEMS_SCOPE, VaultScope, VaultScopeType } from "@bitwarden/vault";

import { ItemDeepLink } from "../../utils/item-deep-link";

import { VaultNextPageConnection, VaultNextPageStore } from "./vault-next-page-store";

const userId = "user-1" as UserId;
const orgId = "1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c8d" as OrganizationId;
const otherOrgId = "9a8b7c6d-5e4f-4a3b-8c2d-1e2f3a4b5c6d" as OrganizationId;
const folderId = "aaaa2222-bbbb-4ccc-8ddd-eeee11112222" as CollectionId;
const cipherId = "cccc1111-dddd-4eee-8fff-000011112222" as CipherId;

const cipher = (id: string, overrides: Partial<CipherView> = {}) =>
  Object.assign(new CipherView(), { id, name: id, type: CipherType.Login, ...overrides });
const failed = (id: string, overrides: Partial<CipherView> = {}) =>
  cipher(id, { decryptionFailure: true, ...overrides });

function setup() {
  const ciphers$ = new Subject<CipherView[] | null>();
  const failed$ = new BehaviorSubject<CipherView[]>([]);
  const folders$ = new BehaviorSubject<FolderView[]>([]);
  const collections$ = new BehaviorSubject<CollectionView[]>([]);
  const isCipherRestricted = jest.fn().mockReturnValue(false);
  const subscriptionEnded$ = new Subject<boolean>();

  const store = new VaultNextPageStore({
    userId$: of(userId),
    cipherService: {
      cipherListViews$: () => ciphers$,
      failedToDecryptCiphers$: () => failed$,
    },
    restrictedItemTypes: { restricted$: of([]), isCipherRestricted },
    folderService: { folderViews$: () => folders$ },
    collectionService: { decryptedCollections$: () => collections$ },
    organizationService: { memberOrganizations$: () => of([]) },
    policyAppliesToUser$: () => of(true),
    showSubscriptionEndedMessaging$: () => subscriptionEnded$,
  });

  const scope$ = new BehaviorSubject<VaultScope>(ALL_ITEMS_SCOPE);
  const deepLink$ = new BehaviorSubject<ItemDeepLink | undefined>(undefined);
  const dialogOpen$ = new BehaviorSubject(false);
  const itemActions = mock<VaultNextPageConnection["itemActions"]>();
  itemActions.editById.mockResolvedValue(undefined);
  itemActions.cloneById.mockResolvedValue(undefined);
  itemActions.viewById.mockResolvedValue(undefined);
  itemActions.showDecryptionFailure.mockResolvedValue(undefined);
  const batchBar = { setConfig: jest.fn(), clearSelection: jest.fn() };
  const openDecryptionFailure = jest.fn();
  const promptUser = jest.fn();

  const connect = () =>
    store.connect({
      scope$,
      deepLink$,
      dialogOpen$,
      itemActions,
      batchBar,
      openDecryptionFailure,
      promptUser,
    });

  return {
    store,
    connect,
    ciphers$,
    failed$,
    folders$,
    collections$,
    isCipherRestricted,
    subscriptionEnded$,
    scope$,
    deepLink$,
    dialogOpen$,
    itemActions,
    batchBar,
    openDecryptionFailure,
    promptUser,
  };
}

describe("VaultNextPageStore", () => {
  it("starts the onboarding prompts on connect", () => {
    const s = setup();
    s.connect();
    expect(s.promptUser).toHaveBeenCalledTimes(1);
  });

  it("does not reopen the onboarding prompts when the page reconnects", () => {
    const s = setup();
    s.connect()();
    s.connect();
    expect(s.promptUser).toHaveBeenCalledTimes(1);
  });

  describe("ciphers", () => {
    it("ignores the null emitted before the first decrypt", async () => {
      const s = setup();
      const seen: unknown[] = [];
      s.store.allCiphers$.subscribe((c) => seen.push(c));
      s.ciphers$.next(null);
      expect(seen).toEqual([]);
      s.ciphers$.next([cipher("a")]);
      expect(seen).toHaveLength(1);
    });

    it("drops restricted items", async () => {
      const s = setup();
      s.isCipherRestricted.mockImplementation((c: CipherView) => c.id === "restricted");
      const result = firstValueFrom(s.store.allCiphers$);
      s.ciphers$.next([cipher("visible"), cipher("restricted")]);
      expect((await result).map((c) => c.id)).toEqual(["visible"]);
    });

    it("drops the empty-id pseudo-folder", async () => {
      const s = setup();
      s.folders$.next([
        Object.assign(new FolderView(), { id: "f", name: "F" }),
        Object.assign(new FolderView(), { id: "", name: "No folder" }),
      ]);
      expect((await firstValueFrom(s.store.folders$)).map((f) => f.id)).toEqual(["f"]);
    });

    it("reads the subscription-ended flag once", () => {
      const s = setup();
      const seen: boolean[] = [];
      s.store.subscriptionEndedMessaging$.subscribe((v) => seen.push(v));
      s.subscriptionEnded$.next(true);
      s.subscriptionEnded$.next(false);
      expect(seen).toEqual([true]);
    });
  });

  describe("decryption failures", () => {
    it("opens the dialog with every failed item id", () => {
      const s = setup();
      s.connect();
      s.failed$.next([failed("failed-1"), failed("failed-2")]);
      expect(s.openDecryptionFailure).toHaveBeenCalledWith(["failed-1", "failed-2"]);
    });

    it("does not open when every item decrypted", () => {
      const s = setup();
      s.connect();
      s.ciphers$.next([cipher("a")]);
      expect(s.openDecryptionFailure).not.toHaveBeenCalled();
    });

    it("ignores a trashed failure off the Trash page, and names it on it", () => {
      const s = setup();
      s.connect();
      s.failed$.next([failed("trashed", { deletedDate: new Date() })]);
      expect(s.openDecryptionFailure).not.toHaveBeenCalled();
      s.scope$.next({ type: VaultScopeType.Trash });
      expect(s.openDecryptionFailure).toHaveBeenCalledWith(["trashed"]);
    });

    it("ignores an active failure on the Archive page and names an archived one", () => {
      const s = setup();
      s.scope$.next({ type: VaultScopeType.Archive });
      s.connect();
      s.failed$.next([failed("active")]);
      expect(s.openDecryptionFailure).not.toHaveBeenCalled();
      s.failed$.next([failed("archived", { archivedDate: new Date() })]);
      expect(s.openDecryptionFailure).toHaveBeenCalledWith(["archived"]);
    });

    it("names only the failures the scoped vault shows", () => {
      const s = setup();
      s.scope$.next({ type: VaultScopeType.MyVault });
      s.connect();
      s.failed$.next([failed("personal"), failed("in-org", { organizationId: orgId })]);
      expect(s.openDecryptionFailure).toHaveBeenCalledWith(["personal"]);
    });

    it("opens only once per visit", () => {
      const s = setup();
      s.connect();
      s.failed$.next([failed("f")]);
      s.failed$.next([failed("f")]);
      expect(s.openDecryptionFailure).toHaveBeenCalledTimes(1);
    });
  });

  describe("bulk actions", () => {
    it("feeds the batch bar the vault context and whether the scope has items", () => {
      const s = setup();
      const collections = [new CollectionView({ id: folderId, organizationId: orgId, name: "F" })];
      s.collections$.next(collections);
      s.connect();
      s.ciphers$.next([cipher("a")]);
      expect(s.batchBar.setConfig).toHaveBeenLastCalledWith({
        isOrgVault: false,
        allCollections: collections,
        hasCiphers: true,
        inTrash: false,
        activeCollectionId: undefined,
      });
      s.scope$.next({
        type: VaultScopeType.Organization,
        organizationId: orgId,
        collectionId: folderId,
      });
      expect(s.batchBar.setConfig).toHaveBeenLastCalledWith(
        expect.objectContaining({ hasCiphers: false, activeCollectionId: folderId }),
      );
      s.scope$.next({ type: VaultScopeType.Trash });
      expect(s.batchBar.setConfig).toHaveBeenLastCalledWith(
        expect.objectContaining({ inTrash: true }),
      );
    });

    it("clears the selection when the scope moves elsewhere, not on first render or re-emit", () => {
      const s = setup();
      s.connect();
      expect(s.batchBar.clearSelection).not.toHaveBeenCalled();
      s.scope$.next({ type: VaultScopeType.AllItems });
      expect(s.batchBar.clearSelection).not.toHaveBeenCalled();
      s.scope$.next({ type: VaultScopeType.Organization, organizationId: orgId });
      expect(s.batchBar.clearSelection).toHaveBeenCalledTimes(1);
      s.scope$.next({
        type: VaultScopeType.Organization,
        organizationId: orgId,
        collectionId: folderId,
      });
      expect(s.batchBar.clearSelection).toHaveBeenCalledTimes(1);
      s.scope$.next({ type: VaultScopeType.Organization, organizationId: otherOrgId });
      expect(s.batchBar.clearSelection).toHaveBeenCalledTimes(2);
    });

    it("stops on teardown", () => {
      const s = setup();
      const teardown = s.connect();
      teardown();
      s.scope$.next({ type: VaultScopeType.Trash });
      expect(s.batchBar.clearSelection).not.toHaveBeenCalled();
    });
  });

  describe("item deep links", () => {
    const link = (action: ItemDeepLink["action"]): ItemDeepLink => ({ cipherId, action });

    it("waits for the items to decrypt", () => {
      const s = setup();
      s.connect();
      s.deepLink$.next(link("view"));
      expect(s.itemActions.viewById).not.toHaveBeenCalled();
      s.ciphers$.next([]);
      expect(s.itemActions.viewById).toHaveBeenCalledWith(cipherId);
    });

    it.each([
      ["edit", "editById"],
      ["clone", "cloneById"],
      ["view", "viewById"],
      ["showFailedToDecrypt", "showDecryptionFailure"],
    ] as const)("dispatches %s to %s", (action, method) => {
      const s = setup();
      s.connect();
      s.ciphers$.next([]);
      s.deepLink$.next(link(action));
      expect(s.itemActions[method]).toHaveBeenCalledWith(cipherId);
    });

    it("reports a decryption failure for a failed item, whatever the action", () => {
      const s = setup();
      s.failed$.next([failed(cipherId)]);
      s.connect();
      s.ciphers$.next([]);
      s.deepLink$.next(link("edit"));
      expect(s.itemActions.showDecryptionFailure).toHaveBeenCalledWith(cipherId);
      expect(s.itemActions.editById).not.toHaveBeenCalled();
    });

    it("dispatches a link once, so the params the dialog leaves behind do not reopen it", () => {
      const s = setup();
      s.connect();
      s.ciphers$.next([]);
      s.deepLink$.next(link("view"));
      s.dialogOpen$.next(true);
      s.dialogOpen$.next(false);
      s.deepLink$.next(link("view"));
      expect(s.itemActions.viewById).toHaveBeenCalledTimes(1);
    });

    it("ignores the params the dialog writes while it is open", () => {
      const s = setup();
      s.connect();
      s.ciphers$.next([]);
      s.deepLink$.next(link("view"));
      s.dialogOpen$.next(true);
      s.deepLink$.next(link("edit"));
      expect(s.itemActions.editById).not.toHaveBeenCalled();
    });

    it("opens the item again on a second link to it", () => {
      const s = setup();
      s.connect();
      s.ciphers$.next([]);
      s.deepLink$.next(link("view"));
      s.deepLink$.next(undefined);
      s.deepLink$.next(link("view"));
      expect(s.itemActions.viewById).toHaveBeenCalledTimes(2);
    });
  });
});
