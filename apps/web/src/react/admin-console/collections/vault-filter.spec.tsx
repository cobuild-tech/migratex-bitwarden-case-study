import { act, fireEvent, screen } from "@testing-library/react";
import { mock, MockProxy } from "jest-mock-extended";
import { createElement } from "react";
import { BehaviorSubject, firstValueFrom, Observable, of } from "rxjs";

import { Unassigned } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import {
  RestrictedCipherType,
  RestrictedItemTypesService,
} from "@bitwarden/common/vault/services/restricted-item-types.service";
import {
  CipherTypeFilter,
  CollectionFilter,
  VaultFilterServiceAbstraction,
  VaultFilterType,
} from "@bitwarden/vault";

import { ACRoutedVaultFilterModel } from "../../../app/admin-console/organizations/collections/models/ac-routed-vault-filter.model";
import { renderWithServices } from "../../billing/billing-test-utils";

import { VaultFilter, VaultFilterProps } from "./vault-filter";
import {
  collectionFilterTree$,
  filterNodeQueryParams,
  isFilterNodeSelected,
  searchPlaceholderKey,
  typeFilterTree$,
} from "./vault-filter-data";

const USER_ID = "user-1" as UserId;
const ORG_ID = "org-1" as OrganizationId;
const COLLECTION_ID = "col-1" as CollectionId;

function cipherViewStub(params: {
  type: CipherType;
  organizationId?: OrganizationId | string;
  deletedDate?: Date;
}): CipherView {
  const c = new CipherView();
  c.type = params.type;
  c.organizationId = (params.organizationId as OrganizationId) ?? null;
  c.deletedDate = params.deletedDate ?? null;
  return c;
}

/** `getByRole` needs a full `getComputedStyle`, which the web test setup stubs. */
const button = (label: string) => document.querySelector<HTMLButtonElement>(`[title="${label}"]`);

describe("org VaultFilter (React)", () => {
  let vaultFilterService: MockProxy<VaultFilterServiceAbstraction>;
  let restrictedSubject: BehaviorSubject<RestrictedCipherType[]>;
  let collapsed$: BehaviorSubject<Set<string>>;

  beforeEach(() => {
    vaultFilterService = mock<VaultFilterServiceAbstraction>();
    vaultFilterService.buildTypeTree.mockImplementation((head, array) => {
      const headNode = new TreeNode<CipherTypeFilter>(head, null);
      array?.forEach((filter: CipherTypeFilter) => {
        headNode.children.push(new TreeNode<CipherTypeFilter>(filter, headNode, filter.name));
      });
      return of(headNode);
    });
    collapsed$ = new BehaviorSubject(new Set<string>());
    vaultFilterService.collapsedFilterNodes$ = collapsed$;
    // The bridge's collection tree: All collections > Unassigned (null) + COLLECTION_ID.
    const bridgeRoot = new TreeNode<CollectionFilter>({ id: "AllCollections" } as never, null);
    bridgeRoot.children.push(
      new TreeNode<CollectionFilter>({ id: COLLECTION_ID } as never, bridgeRoot),
      new TreeNode<CollectionFilter>({ id: null } as never, bridgeRoot),
    );
    vaultFilterService.collectionTree$ = of(bridgeRoot);
    vaultFilterService.cipherTypeFilters$ = of([
      { id: "favorites", name: "favorites", type: "favorites", icon: "bwi-star" },
      { id: "login", name: "typeLogin", type: CipherType.Login, icon: "bwi-globe" },
      { id: "card", name: "typeCard", type: CipherType.Card, icon: "bwi-credit-card" },
      { id: "bankAccount", name: "bankAccount", type: CipherType.BankAccount, icon: "bwi-bank" },
      { id: "identity", name: "typeIdentity", type: CipherType.Identity, icon: "bwi-id-card" },
      { id: "note", name: "typeSecureNote", type: CipherType.SecureNote, icon: "bwi-sticky-note" },
      { id: "sshKey", name: "typeSshKey", type: CipherType.SshKey, icon: "bwi-key" },
    ]);
    vaultFilterService.setCollapsedFilterNodes.mockResolvedValue(undefined);
    restrictedSubject = new BehaviorSubject<RestrictedCipherType[]>([]);
  });

  describe("typeFilterTree$ (addTypeFilter)", () => {
    const ids = async (ciphers$: Observable<CipherView[]>) => {
      const tree = await firstValueFrom(
        typeFilterTree$(vaultFilterService, restrictedSubject, ciphers$, ORG_ID),
      );
      return tree.children.map((c) => c.node.id);
    };

    it("shows all non-favorites type filters when ciphers$ emits empty", async () => {
      const result = await ids(of([]));
      expect(result).toEqual(
        expect.arrayContaining(["login", "card", "identity", "note", "sshKey"]),
      );
      expect(result).not.toContain("favorites");
    });

    it("hides a type restricted by all orgs regardless of ciphers", async () => {
      restrictedSubject.next([{ cipherType: CipherType.Card, allowViewOrgIds: [] }]);
      const result = await ids(
        of([cipherViewStub({ type: CipherType.Card, organizationId: ORG_ID })]),
      );
      expect(result).not.toContain("card");
      expect(result).toContain("login");
    });

    describe("when a type is restricted but some orgs allow it", () => {
      beforeEach(() => {
        restrictedSubject.next([{ cipherType: CipherType.Card, allowViewOrgIds: [ORG_ID] }]);
      });

      it("shows the type when ciphers$ emits a matching org cipher", async () => {
        expect(
          await ids(of([cipherViewStub({ type: CipherType.Card, organizationId: ORG_ID })])),
        ).toContain("card");
      });

      it("hides the type for a cipher in a different org", async () => {
        expect(
          await ids(of([cipherViewStub({ type: CipherType.Card, organizationId: "other-org" })])),
        ).not.toContain("card");
      });

      it("hides the type for a deleted cipher", async () => {
        const deleted = cipherViewStub({
          type: CipherType.Card,
          organizationId: ORG_ID,
          deletedDate: new Date("2025-06-01"),
        });
        expect(await ids(of([deleted]))).not.toContain("card");
      });

      it("hides the type for a cipher with no organizationId", async () => {
        expect(await ids(of([cipherViewStub({ type: CipherType.Card })]))).not.toContain("card");
      });

      it("updates reactively when ciphers$ emits a new value", async () => {
        const ciphers = new BehaviorSubject<CipherView[]>([]);
        const tree$ = typeFilterTree$(vaultFilterService, restrictedSubject, ciphers, ORG_ID);
        const get = async () => (await firstValueFrom(tree$)).children.map((c) => c.node.id);

        expect(await get()).not.toContain("card");
        ciphers.next([cipherViewStub({ type: CipherType.Card, organizationId: ORG_ID })]);
        expect(await get()).toContain("card");
      });
    });
  });

  describe("searchPlaceholderKey", () => {
    const f = (p: Partial<ACRoutedVaultFilterModel>): ACRoutedVaultFilterModel => ({
      organizationId: ORG_ID,
      ...p,
    });

    it("returns 'searchCollection' for a selected collection with VFO1 off", () => {
      expect(searchPlaceholderKey(f({ collectionId: COLLECTION_ID }), false)).toBe(
        "searchCollection",
      );
    });

    it("returns 'searchSharedFolder' for a selected collection with VFO1 on", () => {
      expect(searchPlaceholderKey(f({ collectionId: COLLECTION_ID }), true)).toBe(
        "searchSharedFolder",
      );
    });

    it("maps trash, types and the default", () => {
      expect(searchPlaceholderKey(f({ type: "trash" }), false)).toBe("searchTrash");
      expect(searchPlaceholderKey(f({ type: "login" }), false)).toBe("searchLogin");
      expect(searchPlaceholderKey(f({ type: "note" }), false)).toBe("searchSecureNote");
      expect(searchPlaceholderKey(f({ type: "driversLicense" }), false)).toBe(
        "searchDriversLicense",
      );
      expect(searchPlaceholderKey(f({ type: "all" }), false)).toBe("searchVault");
      // No type and no collection: the bridge selects "All collections" (Angular parity).
      expect(searchPlaceholderKey(f({}), false)).toBe("searchCollection");
    });
  });

  describe("collectionFilterTree$ (addCollectionFilter)", () => {
    it("names the node 'collections' with VFO1 off", async () => {
      const tree = await firstValueFrom(collectionFilterTree$(vaultFilterService, false));
      expect(tree.node.name).toBe("collections");
      expect(tree.children[0].node.name).toBe("Collections");
      expect(tree.children[0].node.icon).toBe("bwi-collection-shared");
    });

    it("names the node 'sharedFolders' with VFO1 on", async () => {
      const tree = await firstValueFrom(collectionFilterTree$(vaultFilterService, true));
      expect(tree.node.name).toBe("sharedFolders");
      expect(tree.children[0].node.name).toBe("Shared folders");
      expect(tree.children[0].node.icon).toBe("bwi-shared-folder");
    });
  });

  describe("selection and navigation helpers", () => {
    const filter = (p: Partial<ACRoutedVaultFilterModel>) => ({ organizationId: ORG_ID, ...p });

    it("selects nodes from the routed filter like the bridge", () => {
      expect(isFilterNodeSelected("AllCollections", filter({}))).toBe(true);
      expect(isFilterNodeSelected("AllCollections", filter({ collectionId: COLLECTION_ID }))).toBe(
        true,
      );
      expect(isFilterNodeSelected("AllCollections", filter({ type: "all" }))).toBe(false);
      expect(isFilterNodeSelected("AllItems", filter({ type: "all" }))).toBe(true);
      expect(isFilterNodeSelected("login", filter({ type: "login" }))).toBe(true);
      expect(isFilterNodeSelected("trash", filter({ type: "trash" }))).toBe(true);
      expect(isFilterNodeSelected("trash", filter({}))).toBe(false);
    });

    it("selects Collections only when the bridge finds the collection node (unknown id: none)", () => {
      const tree = new TreeNode<VaultFilterType>(
        { id: "AllCollections", name: "c" } as never,
        null,
      );
      const known = new TreeNode<VaultFilterType>({ id: COLLECTION_ID, name: "k" } as never, tree);
      const unassigned = new TreeNode<VaultFilterType>({ id: null, name: "u" } as never, tree);
      tree.children.push(known, unassigned);
      const sel = (f: Parameters<typeof filter>[0]) =>
        isFilterNodeSelected("AllCollections", filter(f), tree);
      expect(sel({})).toBe(true);
      expect(sel({ collectionId: COLLECTION_ID })).toBe(true);
      expect(sel({ collectionId: Unassigned })).toBe(true);
      expect(sel({ collectionId: "not-in-tree" as never })).toBe(false);
      expect(sel({ type: "card" })).toBe(false);
      // createLegacyFilterForAdminConsole sets both nodes when a type and a collection are set.
      expect(sel({ type: "card", collectionId: COLLECTION_ID })).toBe(true);
    });

    it("writes the createRoute query params", () => {
      expect(filterNodeQueryParams("AllItems", false)).toEqual({
        collectionId: null,
        sharedFolderId: null,
        folderId: null,
        organizationId: null,
        vaultId: null,
        type: "all",
      });
      expect(filterNodeQueryParams("card", true)).toMatchObject({ type: "card" });
      expect(filterNodeQueryParams("trash", false)).toMatchObject({ type: "trash" });
      expect(filterNodeQueryParams("AllCollections", false)).toMatchObject({
        type: null,
        collectionId: null,
      });
    });
  });

  describe("component", () => {
    const organization = { id: ORG_ID } as Organization;

    async function setup(props: Partial<VaultFilterProps> = {}, vfo1 = false) {
      const onSearchTextChange = jest.fn();
      let result!: ReturnType<typeof renderWithServices>;
      await act(async () => {
        result = renderWithServices(
          createElement(VaultFilter, {
            organization,
            filter: { organizationId: ORG_ID },
            onSearchTextChange,
            ...props,
          }),
          [
            [VaultFilterServiceAbstraction, vaultFilterService],
            [RestrictedItemTypesService, { restricted$: restrictedSubject }],
            [AccountService, mockAccountServiceWith(USER_ID)],
            [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
          ],
        );
      });
      return { ...result, onSearchTextChange };
    }

    it("shows a spinner until the organization is known", async () => {
      const { container } = await setup({ organization: undefined });
      expect(container.querySelector(".bwi-spinner")).not.toBeNull();
      expect(vaultFilterService.setOrganizationFilter).not.toHaveBeenCalled();
    });

    it("sets the org filter and keeps Collections expanded (buildAllFilters wiring)", async () => {
      collapsed$.next(new Set(["AllCollections", "AllItems"]));
      await setup();

      expect(vaultFilterService.setOrganizationFilter).toHaveBeenCalledWith(organization);
      expect(vaultFilterService.setCollapsedFilterNodes).toHaveBeenCalledWith(
        new Set(["AllItems"]),
        USER_ID,
      );
    });

    it("renders the sections without favorites", async () => {
      await setup();

      expect(screen.getByText("filters")).toBeTruthy();
      expect(button("filter: allItems")).not.toBeNull();
      expect(button("filter: typeLogin")).not.toBeNull();
      expect(button("filter: favorites")).toBeNull();
      expect(button("filter: Collections")).not.toBeNull();
      expect(button("filter: trash")).not.toBeNull();
    });

    it("marks the search with appAutofocus so the router focus manager leaves focus alone", async () => {
      await setup();
      // queryForAutofocusDescendents(main) uses "[appAutofocus], [bitAutofocus]".
      expect(document.querySelectorAll("[appAutofocus], [bitAutofocus]")).toHaveLength(1);
      expect(document.querySelector("[appAutofocus] input")).not.toBeNull();
    });

    it("navigates with the bridge query params on click", async () => {
      const { navigate } = await setup();

      fireEvent.click(button("filter: typeCard")!);
      expect(navigate).toHaveBeenLastCalledWith([], {
        relative: true,
        queryParams: filterNodeQueryParams("card", false),
        queryParamsHandling: "merge",
        // RoutedVaultFilterService.createRoute: focus stays on the filter (no jump to <main>).
        focusAfterNav: false,
      });

      fireEvent.click(button("filter: allItems")!);
      expect(navigate.mock.calls.at(-1)[1].queryParams.type).toBe("all");

      fireEvent.click(button("filter: Collections")!);
      expect(navigate.mock.calls.at(-1)[1].queryParams.type).toBeNull();
    });

    it("marks the active node from the URL", async () => {
      const { container } = await setup({ filter: { organizationId: ORG_ID, type: "trash" } });
      const active = container.querySelectorAll("li.active");
      expect(active).toHaveLength(1);
      expect(active[0].textContent).toContain("trash");
    });

    it("marks Collections active for a known collection and not for an unknown one", async () => {
      const activeCollections = async (collectionId: string) => {
        const { container, unmount } = await setup({
          filter: { organizationId: ORG_ID, collectionId: collectionId as CollectionId },
        });
        const active = [...container.querySelectorAll("li.active")].map((li) => li.textContent);
        unmount();
        return active.some((text) => /collections/i.test(text ?? ""));
      };
      expect(await activeCollections(COLLECTION_ID)).toBe(true);
      expect(await activeCollections("not-in-tree")).toBe(false);
    });

    it("toggles collapse of the type section", async () => {
      await setup();
      await act(async () => {
        fireEvent.click(button("toggleCollapse: allItems")!);
      });
      expect(vaultFilterService.setCollapsedFilterNodes).toHaveBeenLastCalledWith(
        new Set(["AllItems"]),
        USER_ID,
      );
    });

    it("hides the type options when the section is collapsed", async () => {
      collapsed$.next(new Set(["AllItems"]));
      await setup();
      expect(button("filter: typeLogin")).toBeNull();
      expect(button("filter: allItems")).not.toBeNull();
    });

    it("uses the placeholder for the filter and reports search text", async () => {
      const { container, onSearchTextChange } = await setup({
        filter: { organizationId: ORG_ID, type: "login" },
        searchText: "abc",
      });
      const input = container.querySelector<HTMLInputElement>("input[type=search]")!;
      expect(input.placeholder).toBe("searchLogin");
      expect(input.value).toBe("abc");

      fireEvent.input(input, { target: { value: "abcd" } });
      fireEvent.change(input, { target: { value: "abcd" } });
      expect(onSearchTextChange).toHaveBeenCalledWith("abcd");
    });

    it("uses shared-folder terms with VFO1 on", async () => {
      await setup({}, true);
      expect(button("filter: Shared folders")).not.toBeNull();
    });
  });
});
