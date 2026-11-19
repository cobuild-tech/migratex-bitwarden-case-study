import { mock, MockProxy } from "jest-mock-extended";
import { BehaviorSubject, firstValueFrom, of, Subject } from "rxjs";

import { CollectionAdminView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SearchService } from "@bitwarden/common/vault/abstractions/search.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import type { ACRoutedVaultFilterModel } from "../../../app/admin-console/organizations/collections/models/ac-routed-vault-filter.model";
import { VaultCollectionService } from "../../../app/admin-console/organizations/collections/services/vault-collection.service";
import { CollectionDialogTabType } from "../../../app/admin-console/organizations/shared/components/collection-dialog/collection-dialog.models";

import {
  OrgVaultPageConnection,
  OrgVaultPageDeps,
  OrgVaultPageStore,
  QueryParams,
  SearchTextDebounceInterval,
} from "./org-vault-page-store";
import type { VaultCipherActions } from "./vault-cipher-actions";
import type { VaultCollectionActions } from "./vault-collection-actions";

const USER_ID = "test-user-id" as UserId;
const ORG_A_ID = "org-a" as OrganizationId;
const ORG_B_ID = "org-b" as OrganizationId;

function makeOrg(id: OrganizationId, overrides: Partial<Organization> = {}): Organization {
  return {
    id,
    canEditAllCiphers: true,
    canEditAnyCollection: true,
    isMember: true,
    isProviderUser: false,
    useEvents: false,
    ...overrides,
  } as unknown as Organization;
}

function makeCipher(id: string): CipherView {
  return { id, edit: false, viewPassword: false } as unknown as CipherView;
}

const flush = async () => {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
};

describe("OrgVaultPageStore", () => {
  let filter$: BehaviorSubject<ACRoutedVaultFilterModel>;
  let queryParams$: BehaviorSubject<QueryParams>;
  let orgs$: BehaviorSubject<Organization[]>;
  let cipherService: MockProxy<CipherService>;
  let searchService: MockProxy<SearchService>;
  let collectionService: VaultCollectionService;
  let deps: OrgVaultPageDeps;
  let store: OrgVaultPageStore;
  let cipherActions: VaultCipherActions;
  let collectionActions: VaultCollectionActions;
  let conn: OrgVaultPageConnection;
  let navigate: jest.Mock;
  let teardown: (() => void) | undefined;

  beforeEach(() => {
    filter$ = new BehaviorSubject<ACRoutedVaultFilterModel>({
      organizationId: ORG_A_ID,
    } as ACRoutedVaultFilterModel);
    queryParams$ = new BehaviorSubject<QueryParams>({});
    orgs$ = new BehaviorSubject([makeOrg(ORG_A_ID), makeOrg(ORG_B_ID)]);

    cipherService = mock<CipherService>();
    cipherService.getAllFromApiForOrganization.mockResolvedValue([]);
    cipherService.getManyFromApiForOrganization.mockResolvedValue([]);
    searchService = mock<SearchService>();
    searchService.isSearchable.mockResolvedValue(false);

    collectionService = {
      allCollections$: of([]),
      collections$: of([]),
      selectedCollection$: of(undefined),
      showCollectionAccessRestricted$: of(false),
      showAddAccessToggle$: of(false),
      setAddAccessStatus: jest.fn(),
      reload: jest.fn(),
    } as unknown as VaultCollectionService;

    navigate = jest.fn().mockResolvedValue(true);

    deps = {
      organizationService: { organizations$: () => orgs$ },
      userId$: of(USER_ID),
      filter$,
      queryParams$,
      collectionService,
      groupService: { getAll: jest.fn().mockResolvedValue([]) },
      cipherService,
      searchService,
      restrictedItemTypes: { restricted$: of([]), isCipherRestricted: () => false },
      syncService: { fullSync: jest.fn().mockResolvedValue(undefined) },
      warnings: {
        showInactiveSubscriptionDialog$: jest.fn().mockReturnValue(of(undefined)),
        showSubscribeBeforeFreeTrialEndsDialog$: jest.fn().mockReturnValue(of(undefined)),
      },
      log: { error: jest.fn() },
      toast: { showToast: jest.fn() },
      i18n: { t: (k: string) => k },
      navigate,
    };

    cipherActions = {
      refresh$: new Subject<void>(),
      navigate$: new Subject(),
      hasOpenDialog: false,
      viewCipherById: jest.fn().mockResolvedValue(undefined),
      editCipher: jest.fn().mockResolvedValue(undefined),
      viewEvents: jest.fn().mockResolvedValue(undefined),
      deleteCipher: jest.fn(),
      bulkDelete: jest.fn(),
      restore: jest.fn(),
      bulkRestore: jest.fn(),
      cloneCipher: jest.fn(),
      copy: jest.fn(),
      editCipherAttachments: jest.fn(),
      bulkAssignToCollections: jest.fn(),
    } as unknown as VaultCipherActions;
    collectionActions = {
      refresh$: new Subject<void>(),
      editCollection: jest.fn(),
      deleteCollection: jest.fn(),
      addCollection: jest.fn(),
    } as unknown as VaultCollectionActions;
    conn = {
      cipherActions,
      collectionActions,
      batchBar: { completed$: new Subject<void>(), setConfig: jest.fn() },
      openDecryptionFailure: jest.fn(),
      clearSelection: jest.fn(),
      focusCipher: jest.fn(),
      reloadFilterCollections: jest.fn(),
    };

    store = new OrgVaultPageStore(deps);
  });

  afterEach(() => teardown?.());

  /** Subscribes like the page does: `connect` plus the rendered streams. */
  const mount = async () => {
    teardown = store.connect(conn);
    const sub = store.loading$.subscribe();
    sub.add(store.ciphers$.subscribe());
    const prev = teardown;
    teardown = () => {
      sub.unsubscribe();
      prev();
    };
    await flush();
  };

  // Ported from vault.component.spec.ts (PM-20067 regression guard).
  describe("organization switching", () => {
    it("re-fetches ciphers for the initial organization on load", async () => {
      await mount();
      expect(cipherService.getAllFromApiForOrganization).toHaveBeenCalledWith(ORG_A_ID);
    });

    it("re-fetches ciphers for the new organization when the route switches orgs", async () => {
      await mount();
      filter$.next({ organizationId: ORG_B_ID } as ACRoutedVaultFilterModel);
      await flush();
      expect(cipherService.getAllFromApiForOrganization).toHaveBeenCalledWith(ORG_B_ID);
    });

    it("does not re-fetch when the same organization is emitted again", async () => {
      await mount();
      const before = cipherService.getAllFromApiForOrganization.mock.calls.length;
      filter$.next({ organizationId: ORG_A_ID } as ACRoutedVaultFilterModel);
      await flush();
      expect(cipherService.getAllFromApiForOrganization).toHaveBeenCalledTimes(before);
    });
  });

  describe("isRefreshing$", () => {
    it("starts as true before the first load completes", () => {
      const values: boolean[] = [];
      store.isRefreshing$.subscribe((v) => values.push(v));
      expect(values).toEqual([true]);
    });

    it("becomes false after the first collections load", async () => {
      await mount();
      expect(await firstValueFrom(store.isRefreshing$)).toBe(false);
      expect(conn.reloadFilterCollections).toHaveBeenCalledWith([]);
    });
  });

  describe("ciphers", () => {
    it("uses the managed endpoint and marks ciphers editable when the user can edit all", async () => {
      cipherService.getAllFromApiForOrganization.mockResolvedValue([makeCipher("c1")]);
      filter$.next({ organizationId: ORG_A_ID, type: "all" } as ACRoutedVaultFilterModel);
      await mount();
      const ciphers = await firstValueFrom(store.allCiphers$);
      expect(ciphers[0].edit).toBe(true);
      expect(ciphers[0].viewPassword).toBe(true);
      expect(collectionService.setAddAccessStatus).toHaveBeenCalledWith(0);
    });

    it("uses the assigned endpoint when the user cannot edit all ciphers", async () => {
      orgs$.next([makeOrg(ORG_A_ID, { canEditAllCiphers: false })]);
      await mount();
      expect(cipherService.getManyFromApiForOrganization).toHaveBeenCalledWith(ORG_A_ID);
      expect(cipherService.getAllFromApiForOrganization).not.toHaveBeenCalled();
    });

    it("returns no ciphers for a provider user who is not a member", async () => {
      orgs$.next([makeOrg(ORG_A_ID, { isMember: false, isProviderUser: true })]);
      await mount();
      expect(await firstValueFrom(store.allCiphers$)).toEqual([]);
      expect(await firstValueFrom(store.hideVaultFilter$)).toBe(true);
      expect(cipherService.getManyFromApiForOrganization).not.toHaveBeenCalled();
    });

    it("shows nothing without a collection or type filter", async () => {
      cipherService.getAllFromApiForOrganization.mockResolvedValue([makeCipher("c1")]);
      await mount();
      expect(await firstValueFrom(store.ciphers$)).toEqual([]);
      expect(await firstValueFrom(store.isEmpty$)).toBe(true);
    });

    it("runs the search when the search text is searchable", async () => {
      const c1 = makeCipher("c1");
      cipherService.getAllFromApiForOrganization.mockResolvedValue([c1]);
      searchService.isSearchable.mockResolvedValue(true);
      searchService.searchCiphers.mockResolvedValue([c1]);
      filter$.next({ organizationId: ORG_A_ID, type: "all" } as ACRoutedVaultFilterModel);
      queryParams$.next({ search: "abc" });
      await mount();
      await firstValueFrom(store.ciphers$);
      expect(searchService.searchCiphers).toHaveBeenCalledWith(USER_ID, ORG_A_ID, "abc", [c1]);
    });
  });

  describe("connect", () => {
    it("runs a full sync when the user cannot edit any collection", async () => {
      orgs$.next([makeOrg(ORG_A_ID, { canEditAnyCollection: false })]);
      await mount();
      expect(deps.syncService.fullSync).toHaveBeenCalledWith(false);
    });

    it("subscribes to both billing warning dialogs", async () => {
      await mount();
      expect(deps.warnings.showInactiveSubscriptionDialog$).toHaveBeenCalled();
      expect(deps.warnings.showSubscribeBeforeFreeTrialEndsDialog$).toHaveBeenCalled();
    });

    it("refreshes on action and batch completion, clearing the selection", async () => {
      await mount();
      (collectionService.reload as jest.Mock).mockClear();
      (cipherActions.refresh$ as Subject<void>).next();
      (collectionActions.refresh$ as Subject<void>).next();
      (conn.batchBar.completed$ as Subject<void>).next();
      expect(collectionService.reload).toHaveBeenCalledTimes(3);
      expect(conn.clearSelection).toHaveBeenCalledTimes(3);
    });

    it("sets the batch bar config", async () => {
      filter$.next({ organizationId: ORG_A_ID, type: "trash" } as ACRoutedVaultFilterModel);
      await mount();
      expect(conn.batchBar.setConfig).toHaveBeenCalledWith(
        expect.objectContaining({ isOrgVault: true, hasCiphers: false, inTrash: true }),
      );
    });

    it("navigates for cipher action navigation and focuses the cipher", async () => {
      await mount();
      (cipherActions.navigate$ as Subject<unknown>).next({
        queryParams: { itemId: null },
        focusCipherId: "c1",
      });
      await flush();
      // Angular's configureRouterFocusToCipher: the router focus manager targets the row button.
      expect(navigate).toHaveBeenCalledWith(
        { itemId: null },
        { replaceUrl: true, focusAfterNav: "#cipher-btn-c1" },
      );
      expect(conn.focusCipher).toHaveBeenCalledWith("c1");
    });

    it("debounces search text into the search query param", async () => {
      jest.useFakeTimers();
      try {
        teardown = store.connect(conn);
        store.setSearchText("a");
        store.setSearchText("ab");
        jest.advanceTimersByTime(SearchTextDebounceInterval);
        store.setSearchText("");
        jest.advanceTimersByTime(SearchTextDebounceInterval);
      } finally {
        jest.useRealTimers();
      }
      expect(navigate.mock.calls).toEqual([
        // focusAfterNav: false, as Angular: typing must not move focus to <main>.
        [{ search: "ab" }, { replaceUrl: true, focusAfterNav: false }],
        [{ search: null }, { replaceUrl: true, focusAfterNav: false }],
      ]);
    });
  });

  describe("deep links", () => {
    beforeEach(() => {
      cipherService.getAllFromApiForOrganization.mockResolvedValue([makeCipher("c1")]);
    });

    it("views the cipher from ?itemId= by default, once", async () => {
      queryParams$.next({ itemId: "c1" });
      await mount();
      queryParams$.next({ itemId: "c1", search: "x" });
      await flush();
      expect(cipherActions.viewCipherById).toHaveBeenCalledTimes(1);
    });

    it("edits the cipher from the legacy ?cipherId= with a non-view action", async () => {
      queryParams$.next({ cipherId: "c1", action: "edit" });
      await mount();
      expect(cipherActions.editCipher).toHaveBeenCalledWith(
        expect.objectContaining({ id: "c1" }),
        false,
      );
    });

    it("opens the decryption failure dialog and clears the params", async () => {
      queryParams$.next({ itemId: "c1", action: "showFailedToDecrypt" });
      await mount();
      expect(conn.openDecryptionFailure).toHaveBeenCalledWith(["c1"]);
      expect(navigate).toHaveBeenCalledWith(
        { itemId: null, cipherId: null, action: null },
        { replaceUrl: true },
      );
    });

    it("toasts and clears an unknown cipher", async () => {
      queryParams$.next({ itemId: "nope" });
      await mount();
      expect(deps.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "unknownCipher",
      });
      expect(navigate).toHaveBeenCalledWith({ cipherId: null, itemId: null });
    });

    it("skips while an item dialog is open", async () => {
      (cipherActions as { hasOpenDialog: boolean }).hasOpenDialog = true;
      queryParams$.next({ itemId: "c1" });
      await mount();
      expect(cipherActions.viewCipherById).not.toHaveBeenCalled();
    });

    it("opens events from ?viewEvents= when the org uses events", async () => {
      orgs$.next([makeOrg(ORG_A_ID, { useEvents: true })]);
      queryParams$.next({ viewEvents: "c1" });
      await mount();
      expect(cipherActions.viewEvents).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }));
    });

    it("toasts and clears ?viewEvents= when the org does not use events", async () => {
      queryParams$.next({ viewEvents: "c1" });
      await mount();
      expect(navigate).toHaveBeenCalledWith({ viewEvents: null });
    });
  });

  describe("onVaultItemsEvent", () => {
    const run = (event: unknown) =>
      store.onVaultItemsEvent(event as never, cipherActions, collectionActions);

    it("deletes a single cipher, a single collection, or a mix in bulk", async () => {
      const c = makeCipher("c1");
      const col = { id: "k1" } as unknown as CollectionAdminView;
      await run({ type: "delete", items: [{ cipher: c }] });
      expect(cipherActions.deleteCipher).toHaveBeenCalledWith(c);
      await run({ type: "delete", items: [{ collection: col }] });
      expect(collectionActions.deleteCollection).toHaveBeenCalledWith(col);
      await run({ type: "delete", items: [{ cipher: c }, { collection: col }] });
      expect(cipherActions.bulkDelete).toHaveBeenCalledWith([c], [col], makeOrg(ORG_A_ID));
    });

    it("restores one or many", async () => {
      const a = makeCipher("a");
      const b = makeCipher("b");
      await run({ type: "restore", items: [a] });
      expect(cipherActions.restore).toHaveBeenCalledWith(a);
      await run({ type: "restore", items: [a, b] });
      expect(cipherActions.bulkRestore).toHaveBeenCalledWith([a, b]);
    });

    it("opens the collection dialog on the right tab", async () => {
      const col = { id: "k1" } as unknown as CollectionAdminView;
      await run({ type: "editCollection", item: col, readonly: true });
      expect(collectionActions.editCollection).toHaveBeenCalledWith(
        col,
        CollectionDialogTabType.Info,
        true,
      );
      await run({ type: "viewCollectionAccess", item: col, readonly: false, initialPermission: 2 });
      expect(collectionActions.editCollection).toHaveBeenCalledWith(
        col,
        CollectionDialogTabType.Access,
        false,
        2,
      );
    });

    it("toggles processingEvent$ around the action, even on failure", async () => {
      const values: boolean[] = [];
      store.processingEvent$.subscribe((v) => values.push(v));
      (cipherActions.cloneCipher as jest.Mock).mockRejectedValue(new Error("x"));
      await expect(run({ type: "clone", item: makeCipher("a") })).rejects.toThrow("x");
      expect(values).toEqual([false, true, false]);
    });
  });
});
