import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { CipherListView } from "@bitwarden/sdk-internal";

import { VaultScopeType } from "../models/vault-scope";

import {
  actionsColumnWidth,
  availableCipherTypes,
  buildNestedFolders,
  buildNestedSharedFolders,
  collectionNameMap,
  compareChips,
  folderChips,
  groupedSharedFolders,
  isCellActivation,
  matchesChipFilters,
  MY_VAULT,
  nameMap,
  nestedFolderOptions,
  NO_FOLDER,
  normalizeFilterValues,
  organizationTileMap,
  sharedFolderChips,
  sortByName,
  VAULT_COLUMNS,
  vaultChipState,
  vaultIconTile,
  vaultName,
  visibleColumns,
} from "./vault-items-table-data";

const t = (key: string) => key;

function cipherView(overrides: Partial<CipherView> = {}): CipherView {
  const cipher = new CipherView();
  cipher.id = "cipher-1";
  cipher.name = "Amazon";
  cipher.type = CipherType.Login;
  Object.assign(cipher, overrides);
  return cipher;
}

function cipherListView(overrides: Partial<CipherListView> = {}): CipherListView {
  return {
    id: "cipher-1",
    name: "Amazon",
    subtitle: "derek@example.com",
    type: { login: { fido2Credentials: 0, hasTotp: false, totp: undefined } },
    favorite: false,
    collectionIds: [],
    copyableFields: [],
    ...overrides,
  } as unknown as CipherListView;
}

function org(id: string, name: string, overrides: Partial<Organization> = {}): Organization {
  return Object.assign(new Organization(), {
    id,
    name,
    enabled: true,
    productTierType: ProductTierType.Enterprise,
    ...overrides,
  });
}

function collection(id: string, name: string, organizationId = "org-1"): CollectionView {
  return { id, name, organizationId } as unknown as CollectionView;
}

function folder(id: string, name: string): FolderView {
  return Object.assign(new FolderView(), { id, name });
}

const baseState = {
  ciphers: [] as CipherView[],
  organizations: [] as Organization[],
  collections: [] as CollectionView[],
  folders: [] as FolderView[],
  orgRequiresDataOwnership: false,
  myVaultItemCount: 0,
};

describe("vault-items-table-data", () => {
  describe("filtering", () => {
    const login = cipherView({ id: "a", type: CipherType.Login });
    const note = cipherView({ id: "b", type: CipherType.SecureNote, favorite: true });

    it("matches everything when no filter is active", () => {
      expect([login, note].filter((c) => matchesChipFilters(c, {}, undefined))).toHaveLength(2);
    });

    it("filters by cipher type for a CipherView", () => {
      expect(matchesChipFilters(note, { type: CipherType.SecureNote }, undefined)).toBe(true);
      expect(matchesChipFilters(login, { type: CipherType.SecureNote }, undefined)).toBe(false);
    });

    it("filters by cipher type for a CipherListView", () => {
      expect(matchesChipFilters(cipherListView(), { type: CipherType.Login }, undefined)).toBe(
        true,
      );
      expect(matchesChipFilters(cipherListView(), { type: CipherType.Card }, undefined)).toBe(
        false,
      );
    });

    it("filters to favorites only when the toggle is on", () => {
      expect(matchesChipFilters(login, { favorites: true }, undefined)).toBe(false);
      expect(matchesChipFilters(note, { favorites: true }, undefined)).toBe(true);
    });

    it("filters to the My items collection only when the toggle is on", () => {
      const mine = cipherView({
        organizationId: "org-1" as never,
        collectionIds: ["mine"] as never,
      });
      expect(matchesChipFilters(mine, { myItems: true }, "mine")).toBe(true);
      expect(matchesChipFilters(login, { myItems: true }, "mine")).toBe(false);
    });

    it("matches every vault value, ORs across them, and uses MY_VAULT for the individual vault", () => {
      const orgItem = cipherView({ organizationId: "org-1" as never });
      expect(matchesChipFilters(orgItem, { vault: [] }, undefined)).toBe(true);
      expect(matchesChipFilters(orgItem, { vault: ["org-2", "org-1"] }, undefined)).toBe(true);
      expect(matchesChipFilters(login, { vault: [MY_VAULT] }, undefined)).toBe(true);
      expect(matchesChipFilters(orgItem, { vault: [MY_VAULT] }, undefined)).toBe(false);
    });

    it("ORs shared folders and folders, with NO_FOLDER matching unfiled items", () => {
      const filed = cipherView({ folderId: "f1" });
      expect(matchesChipFilters(filed, { folder: ["f2", "f1"] }, undefined)).toBe(true);
      expect(matchesChipFilters(login, { folder: [NO_FOLDER] }, undefined)).toBe(true);
      expect(matchesChipFilters(filed, { folder: [NO_FOLDER] }, undefined)).toBe(false);
      const shared = cipherView({
        organizationId: "org-1" as never,
        collectionIds: ["c1"] as never,
      });
      expect(matchesChipFilters(shared, { sharedFolder: ["c2", "c1"] }, undefined)).toBe(true);
      expect(matchesChipFilters(shared, { sharedFolder: ["c2"] }, undefined)).toBe(false);
    });

    it("requires every active filter to match", () => {
      expect(
        matchesChipFilters(note, { type: CipherType.SecureNote, favorites: true }, undefined),
      ).toBe(true);
      expect(matchesChipFilters(note, { type: CipherType.Login, favorites: true }, undefined)).toBe(
        false,
      );
    });
  });

  describe("normalizeFilterValues (URL param normalization)", () => {
    it("wraps a scalar multi-select value in an array", () => {
      expect(normalizeFilterValues({ vault: "org-1", sharedFolder: "c1", folder: "f1" })).toEqual({
        vault: ["org-1"],
        sharedFolder: ["c1"],
        folder: ["f1"],
      });
    });

    it("leaves single-value keys alone", () => {
      expect(normalizeFilterValues({ type: 1, favorites: true })).toEqual({
        type: 1,
        favorites: true,
      });
    });
  });

  describe("availableCipherTypes", () => {
    it("offers only the types present, in the client's order", () => {
      const ciphers = [
        cipherView({ type: CipherType.SecureNote }),
        cipherView({ type: CipherType.Login }),
      ];
      expect(
        availableCipherTypes(ciphers, [CipherType.Login, CipherType.Card, CipherType.SecureNote]),
      ).toEqual([CipherType.Login, CipherType.SecureNote]);
      expect(availableCipherTypes(ciphers, [CipherType.SecureNote])).toEqual([
        CipherType.SecureNote,
      ]);
    });
  });

  describe("chip state", () => {
    it("disables Favorites, My folders and Shared folders when they have nothing to offer", () => {
      const state = vaultChipState({ ...baseState, ciphers: [cipherView()] });
      expect(state.noFavorites).toBe(true);
      expect(state.noFolders).toBe(true);
      expect(state.noSharedFolderOptions).toBe(true);
    });

    it("disables Shared folders when org ciphers exist but no collections are provided", () => {
      const ciphers = [cipherView({ organizationId: "org-1" as never })];
      expect(vaultChipState({ ...baseState, ciphers }).noSharedFolderOptions).toBe(true);
      expect(
        vaultChipState({ ...baseState, ciphers, collections: [collection("c1", "A")] })
          .noSharedFolderOptions,
      ).toBe(false);
    });

    it("shows My items only on an organization's whole-vault page with a My items collection", () => {
      const scope = { type: VaultScopeType.Organization, organizationId: "org-1" } as never;
      expect(vaultChipState({ ...baseState, scope, defaultCollectionId: "mine" }).showMyItems).toBe(
        true,
      );
      expect(vaultChipState({ ...baseState, scope }).showMyItems).toBe(false);
      expect(
        vaultChipState({
          ...baseState,
          scope: { ...(scope as object), collectionId: "c1" } as never,
          defaultCollectionId: "mine",
        }).showMyItems,
      ).toBe(false);
    });

    it("includes enabled organizations sorted, hiding disabled ones from the chip", () => {
      const state = vaultChipState({
        ...baseState,
        organizations: [org("b", "Beta"), org("a", "Alpha"), org("z", "Zed", { enabled: false })],
      });
      expect(state.sortedOrganizations.map((o) => o.name)).toEqual(["Alpha", "Beta"]);
    });

    it("keeps the Vault column when the only organization is disabled", () => {
      const state = vaultChipState({
        ...baseState,
        ciphers: [cipherView()],
        organizations: [org("z", "Zed", { enabled: false })],
      });
      expect(state.showVaults).toBe(false);
      expect(state.showVaultColumn).toBe(true);
    });

    it("offers My vault when the view is unscoped, and not when scoped or under data ownership", () => {
      const organizations = [org("a", "Alpha")];
      const orgOnly = [cipherView({ organizationId: "a" as never })];
      expect(
        vaultChipState({ ...baseState, organizations, ciphers: orgOnly }).showMyVaultOption,
      ).toBe(true);
      expect(
        vaultChipState({ ...baseState, organizations, scopedOrganizationId: "a" })
          .showMyVaultOption,
      ).toBe(false);
      expect(
        vaultChipState({ ...baseState, organizations, orgRequiresDataOwnership: true })
          .showMyVaultOption,
      ).toBe(false);
    });

    describe("My vault items outside the scope", () => {
      const scope = { type: VaultScopeType.Organization, organizationId: "a" } as never;
      const organizations = [org("a", "Alpha")];
      const input = {
        ...baseState,
        scope,
        organizations,
        scopedOrganizationId: "a",
        orgRequiresDataOwnership: true,
        ciphers: [cipherView({ organizationId: "a" as never })],
      };

      it("hides the Vault chip when My vault is empty", () => {
        expect(vaultChipState(input).showVaults).toBe(false);
      });

      it("keeps the chip and its My vault option without the Vault column, counting the account's items", () => {
        const state = vaultChipState({ ...input, myVaultItemCount: 3 });
        expect(state.showVaults).toBe(true);
        expect(state.showMyVaultOption).toBe(true);
        expect(state.showVaultColumn).toBe(false);
        expect(state.myVaultOptionCount).toBe(3);
        expect(state.myVaultOutsideScope).toBe(true);
      });

      it("does not apply without data ownership", () => {
        const state = vaultChipState({
          ...input,
          orgRequiresDataOwnership: false,
          myVaultItemCount: 3,
        });
        expect(state.myVaultOutsideScope).toBe(false);
        expect(state.myVaultOptionCount).toBeUndefined();
      });
    });

    it("shows Shared folders only when organizations are provided", () => {
      expect(
        vaultChipState({ ...baseState, ciphers: [cipherView({ organizationId: "a" as never })] })
          .showSharedFolders,
      ).toBe(false);
      expect(
        vaultChipState({ ...baseState, organizations: [org("a", "A")] }).showSharedFolders,
      ).toBe(true);
    });

    it("groups shared folders only past 10 collections", () => {
      const ten = Array.from({ length: 10 }, (_, i) => collection(`c${i}`, `C${i}`));
      expect(vaultChipState({ ...baseState, collections: ten }).groupSharedFolders).toBe(false);
      expect(
        vaultChipState({ ...baseState, collections: [...ten, collection("x", "X")] })
          .groupSharedFolders,
      ).toBe(true);
    });
  });

  describe("visibleColumns", () => {
    it("drops Vault and Shared folders when hidden, keeping the configured order", () => {
      expect(visibleColumns(VAULT_COLUMNS, false, false)).toEqual(["name", "myFolders", "actions"]);
      expect(visibleColumns(VAULT_COLUMNS, true, true)).toEqual([...VAULT_COLUMNS]);
    });
  });

  describe("resolving display names", () => {
    const names = nameMap([org("org-1", "Acme")]);

    it("labels the individual vault, resolves an organization, and falls back for an unknown one", () => {
      expect(vaultName(cipherView(), names, t)).toBe("myVault");
      expect(vaultName(cipherView({ organizationId: "org-1" as never }), names, t)).toBe("Acme");
      expect(vaultName(cipherView({ organizationId: "nope" as never }), names, t)).toBe(
        "organization",
      );
    });

    it("resolves shared folder chips by name order, dropping unknown ids", () => {
      const map = collectionNameMap([collection("c1", "Zeta"), collection("c2", "Alpha")]);
      const chips = sharedFolderChips(
        cipherView({ organizationId: "o" as never, collectionIds: ["c1", "gone", "c2"] as never }),
        map,
      );
      expect(chips.map((c) => c.label)).toEqual(["Alpha", "Zeta"]);
      expect(chips[0]).toEqual({
        id: "c2",
        label: "Alpha",
        variant: "subtle",
        startIcon: "bwi-shared-folder",
      });
    });

    it("labels a nested shared folder chip by its own name", () => {
      const map = collectionNameMap([collection("c1", "Parent/Child")]);
      expect(
        sharedFolderChips(
          cipherView({ organizationId: "o" as never, collectionIds: ["c1"] as never }),
          map,
        )[0].label,
      ).toBe("Child");
    });

    it("resolves the folder as a single-entry chip list", () => {
      const map = nameMap([folder("f1", "Work")]);
      expect(folderChips(cipherView({ folderId: "f1" }), map).map((c) => c.label)).toEqual([
        "Work",
      ]);
      expect(folderChips(cipherView(), map)).toEqual([]);
    });

    it("tints My vault with the avatar color and falls back to the business tile", () => {
      const tiles = organizationTileMap([
        org("f", "Fam", { productTierType: ProductTierType.Families }),
      ]);
      expect(vaultIconTile(cipherView(), tiles, "#123456")).toEqual({
        icon: "bwi-user",
        color: "#123456",
      });
      expect(
        vaultIconTile(cipherView({ organizationId: "f" as never }), tiles, undefined).icon,
      ).toBe("bwi-family");
      expect(
        vaultIconTile(cipherView({ organizationId: "x" as never }), tiles, undefined).icon,
      ).toBe("bwi-business");
    });
  });

  describe("sorting", () => {
    it("orders by first chip name, with no membership after named ones", () => {
      const a = [{ id: "1", label: "A" }];
      const b = [{ id: "2", label: "B" }];
      expect(compareChips(a, b)).toBeLessThan(0);
      expect(compareChips([], a)).toBe(1);
      expect(compareChips(a, [])).toBe(-1);
      expect(compareChips([], [])).toBe(0);
      expect(compareChips(a, [{ id: "3", label: "A" }])).toBe(0);
    });

    it("orders rows by name whatever order the host passes them in", () => {
      const rows = [
        cipherView({ name: "b" }),
        cipherView({ name: "a" }),
        cipherView({ name: "c" }),
      ];
      expect(sortByName(rows).map((r) => r.name)).toEqual(["a", "b", "c"]);
    });
  });

  describe("nesting", () => {
    it("builds nested shared folders regardless of input order, sorted globally", () => {
      const tree = buildNestedSharedFolders([
        collection("c2", "Parent/Child"),
        collection("b", "Beta", "org-2"),
        collection("c1", "Parent"),
      ]);
      expect(tree.map((n) => n.label)).toEqual(["Beta", "Parent"]);
      expect(tree[1].options?.map((n) => n.label)).toEqual(["Child"]);
    });

    it("labels a nested collection by its own name when its parent is unavailable", () => {
      expect(buildNestedSharedFolders([collection("c", "Missing/Child")])[0].label).toBe("Child");
    });

    it("never nests collections belonging to different organizations together", () => {
      const tree = buildNestedSharedFolders([
        collection("p", "Parent", "org-1"),
        collection("c", "Parent/Child", "org-2"),
      ]);
      expect(tree[0].options?.length ?? 0).toBe(0);
    });

    it("groups shared folders by organization, sorted, with a fallback label", () => {
      const groups = groupedSharedFolders(
        [collection("z", "Zed", "o2"), collection("a", "Apple", "o2"), collection("x", "X", "o9")],
        nameMap([org("o2", "Beta")]),
        t,
      );
      expect(groups.map((g) => g.name)).toEqual(["Beta", "organization"]);
      expect(groups[0].collections.map((c) => c.label)).toEqual(["Apple", "Zed"]);
    });

    it("builds nested folders and pins None first", () => {
      const folders = [folder("2", "Parent/Child"), folder("1", "Parent")];
      expect(buildNestedFolders(folders)[0].options?.map((n) => n.label)).toEqual(["Child"]);
      expect(nestedFolderOptions(folders, t)[0]).toEqual({
        value: NO_FOLDER,
        label: "noneFolder",
        options: [],
      });
    });
  });

  describe("isCellActivation", () => {
    const base = {
      button: 0,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      target: document.createElement("div"),
    };

    it("accepts a plain primary click on a non-interactive target", () => {
      expect(isCellActivation(base)).toBe(true);
    });

    it("ignores modifier and non-primary clicks", () => {
      expect(isCellActivation({ ...base, metaKey: true })).toBe(false);
      expect(isCellActivation({ ...base, shiftKey: true })).toBe(false);
      expect(isCellActivation({ ...base, button: 1 })).toBe(false);
    });

    it("leaves interactive descendants to their own handlers", () => {
      const button = document.createElement("button");
      const inner = document.createElement("span");
      button.appendChild(inner);
      expect(isCellActivation({ ...base, target: inner })).toBe(false);
    });
  });

  it("sizes the actions column for the copy presentation", () => {
    expect(actionsColumnWidth("collapsed")).toBe("160px");
    expect(actionsColumnWidth("expanded")).toBe("240px");
  });
});
