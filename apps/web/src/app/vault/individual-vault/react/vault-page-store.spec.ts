import { BehaviorSubject, of, Subject } from "rxjs";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { RoutedVaultFilterModel } from "@bitwarden/vault";

import { VaultQueryParams } from "./vault-page-data";
import { SEARCH_DEBOUNCE_MS, VaultPageConnection, VaultPageStore } from "./vault-page-store";

const USER = "user-1" as UserId;
const flush = () => new Promise((r) => setTimeout(r, 0));

function cipher(id: string, extra: Partial<CipherView> = {}): CipherView {
  return Object.assign(new CipherView(), { id, name: id, ...extra });
}

function setup(params: VaultQueryParams = {}, organizations: Organization[] = []) {
  const queryParams$ = new BehaviorSubject<VaultQueryParams>(params);
  const filter$ = new BehaviorSubject<RoutedVaultFilterModel>({});
  const ciphers$ = new BehaviorSubject<CipherView[] | null>([cipher("a"), cipher("b")]);
  const failed$ = new BehaviorSubject<CipherView[] | null>(null);
  const navigate = jest.fn().mockResolvedValue(true);
  const cipherGet = jest.fn().mockResolvedValue(cipher("a"));
  const fullSync = jest.fn().mockResolvedValue(true);
  const inactiveDialog = jest.fn().mockReturnValue(of(undefined));
  const isSearchable = jest.fn(async (t?: string) => !!t && t.length > 1);
  const searchCiphers = jest.fn(async (_u, _f, q: string, list: CipherView[]) =>
    list.filter((c) => c.name.includes(q)),
  );

  const store = new VaultPageStore({
    userId$: of(USER),
    filter$,
    queryParams$,
    organizations$: of(organizations),
    collectionService: { decryptedCollections$: () => of([] as CollectionView[]) },
    cipherService: {
      cipherListViewsWithPartials$: () => ciphers$,
      failedToDecryptCiphers$: () => failed$,
      get: cipherGet,
    },
    restrictedItemTypes: { restricted$: of([]), isCipherRestricted: () => false },
    searchService: { isSearchable, searchCiphers: searchCiphers as never },
    billing: { hasPremiumFromAnySource$: () => of(true) },
    syncService: { fullSync },
    warnings: { showInactiveSubscriptionDialog$: inactiveDialog },
    navigate,
  });

  let syncListener: ((m: unknown) => void) | undefined;
  const completed$ = new Subject<void>();
  const conn = {
    actions: {
      hasOpenDialog: false as boolean,
      cloneCipherById: jest.fn().mockResolvedValue(undefined),
      viewCipherById: jest.fn().mockResolvedValue(undefined),
      editCipherId: jest.fn().mockResolvedValue(undefined),
      handleUnknownCipher: jest.fn().mockResolvedValue(undefined),
    },
    batchBar: { completed$, setConfig: jest.fn() },
    openDecryptionFailure: jest.fn(),
    clearSelection: jest.fn(),
    broadcaster: {
      id: "VaultPage",
      service: {
        subscribe: jest.fn((_id: string, l: (m: unknown) => void) => (syncListener = l)),
        unsubscribe: jest.fn(),
      },
    },
    promptUser: jest.fn(),
    onDestroy: jest.fn(),
  } satisfies VaultPageConnection;

  return {
    store,
    conn,
    queryParams$,
    filter$,
    ciphers$,
    failed$,
    navigate,
    cipherGet,
    fullSync,
    inactiveDialog,
    completed$,
    sync: (m: unknown) => syncListener?.(m),
  };
}

describe("VaultPageStore", () => {
  it("syncs, then loads the view model", async () => {
    const t = setup();
    const disconnect = t.store.connect(t.conn);
    await flush();

    expect(t.fullSync).toHaveBeenCalledWith(false);
    expect(t.store.viewModel?.ciphers.map((c) => c.id)).toEqual(["a", "b"]);
    expect(t.store.viewModel?.isEmpty).toBe(false);
    expect(t.store.viewModel?.canAccessPremium).toBe(true);
    expect(t.conn.promptUser).toHaveBeenCalledTimes(1);
    disconnect();
    // A re-run of the page's connect effect must not stack another welcome dialog.
    t.store.connect(t.conn)();
    expect(t.conn.promptUser).toHaveBeenCalledTimes(1);
    expect(t.conn.onDestroy).toHaveBeenCalled();
    expect(t.conn.broadcaster.service.unsubscribe).toHaveBeenCalledWith("VaultPage");
  });

  it.each([
    ["clone", "cloneCipherById"],
    ["view", "viewCipherById"],
    ["edit", "editCipherId"],
  ] as const)("opens %s from the action query param on init", async (action, method) => {
    const t = setup({ action, itemId: "a" });
    t.store.connect(t.conn);
    await flush();
    expect(t.conn.actions[method]).toHaveBeenCalledWith("a");
  });

  it.each([
    ["view", "viewCipherById"],
    ["edit", "editCipherId"],
    ["clone", "editCipherId"],
  ] as const)("opens %s when the query param changes", async (action, method) => {
    const t = setup({});
    t.store.connect(t.conn);
    await flush();
    expect(t.conn.actions[method]).not.toHaveBeenCalled();

    t.queryParams$.next({ action, cipherId: "a" });
    await flush();
    expect(t.conn.actions[method]).toHaveBeenCalledWith("a");
  });

  it("defaults the action to view", async () => {
    const t = setup();
    t.store.connect(t.conn);
    await flush();
    t.queryParams$.next({ itemId: "a" });
    await flush();
    expect(t.conn.actions.viewCipherById).toHaveBeenCalledWith("a");
  });

  it("skips query params while a dialog is open", async () => {
    const t = setup();
    t.store.connect(t.conn);
    await flush();
    t.conn.actions.hasOpenDialog = true;
    t.queryParams$.next({ itemId: "a" });
    await flush();
    expect(t.conn.actions.viewCipherById).not.toHaveBeenCalled();
  });

  it("reports an unknown cipher", async () => {
    const t = setup();
    t.cipherGet.mockResolvedValue(undefined);
    t.store.connect(t.conn);
    await flush();
    t.queryParams$.next({ itemId: "zzz" });
    await flush();
    expect(t.conn.actions.handleUnknownCipher).toHaveBeenCalled();
  });

  it("opens the decryption failure dialog for showFailedToDecrypt and clears the params", async () => {
    const t = setup();
    t.store.connect(t.conn);
    await flush();
    t.queryParams$.next({ itemId: "a", action: "showFailedToDecrypt" });
    await flush();
    expect(t.conn.openDecryptionFailure).toHaveBeenCalledWith(["a"]);
    expect(t.navigate).toHaveBeenCalledWith(
      { itemId: null, cipherId: null, action: null },
      { replaceUrl: true },
    );
  });

  it("opens the decryption failure dialog once for non-deleted failed ciphers", async () => {
    const t = setup();
    t.failed$.next([cipher("x", { deletedDate: new Date() }), cipher("y")]);
    t.store.connect(t.conn);
    await flush();
    t.failed$.next([cipher("z")]);
    await flush();
    expect(t.conn.openDecryptionFailure).toHaveBeenCalledTimes(1);
    expect(t.conn.openDecryptionFailure).toHaveBeenCalledWith(["y"]);
    // Failed ciphers (read when the list loads) go to the top; the deleted one is filtered out.
    expect(t.store.viewModel?.ciphers.map((c) => c.id)).toEqual(["y", "a", "b"]);
  });

  it("shows the inactive subscription dialog for a single org only", async () => {
    const one = setup({}, [{ id: "o" } as Organization]);
    one.store.connect(one.conn);
    await flush();
    expect(one.inactiveDialog).toHaveBeenCalledTimes(1);

    const two = setup({}, [{ id: "o" } as Organization, { id: "p" } as Organization]);
    two.store.connect(two.conn);
    await flush();
    expect(two.inactiveDialog).not.toHaveBeenCalled();
  });

  it("refreshes and clears the selection on a successful sync and a batch completion", async () => {
    const t = setup();
    t.store.connect(t.conn);
    await flush();
    t.sync({ command: "syncCompleted", successfully: false });
    expect(t.conn.clearSelection).not.toHaveBeenCalled();
    t.sync({ command: "syncCompleted", successfully: true });
    expect(t.conn.clearSelection).toHaveBeenCalledTimes(1);
    t.completed$.next();
    expect(t.conn.clearSelection).toHaveBeenCalledTimes(2);
  });

  it("feeds the batch bar config", async () => {
    const t = setup();
    t.store.connect(t.conn);
    await flush();
    t.filter$.next({ type: "trash" });
    await flush();
    expect(t.conn.batchBar.setConfig).toHaveBeenLastCalledWith({
      isOrgVault: false,
      allCollections: [],
      // The trash filter hides the (non-deleted) ciphers.
      hasCiphers: false,
      inTrash: true,
    });
  });

  it("debounces search into the URL without moving focus", async () => {
    jest.useFakeTimers();
    try {
      const t = setup();
      t.store.connect(t.conn);
      t.store.setSearchText("a");
      t.store.setSearchText("ab");
      jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
      expect(t.navigate).toHaveBeenCalledTimes(1);
      expect(t.navigate).toHaveBeenCalledWith(
        { search: "ab" },
        { replaceUrl: true, focusAfterNav: false },
      );
      t.store.setSearchText("");
      jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
      expect(t.navigate).toHaveBeenLastCalledWith(
        { search: null },
        { replaceUrl: true, focusAfterNav: false },
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("filters ciphers by the search query param", async () => {
    const t = setup({ search: "b" });
    t.store.connect(t.conn);
    await flush();
    // One character is not searchable: everything shows.
    expect(t.store.viewModel?.ciphers).toHaveLength(2);
    t.ciphers$.next([cipher("bb"), cipher("cc")]);
    t.queryParams$.next({ search: "bb" });
    await flush();
    expect(t.store.viewModel?.ciphers.map((c) => c.id)).toEqual(["bb"]);
  });
});
