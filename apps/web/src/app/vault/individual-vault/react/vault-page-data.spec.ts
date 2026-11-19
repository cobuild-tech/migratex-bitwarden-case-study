import {
  DeactivatedOrg,
  EmptyTrash,
  FavoritesIcon,
  ItemTypes,
  NoResults,
} from "@bitwarden/assets/svg";
import { CollectionView, Unassigned } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { EventType } from "@bitwarden/common/dirt/event-logs";
import { CipherRepromptType } from "@bitwarden/common/vault/enums/cipher-reprompt-type";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { All, RoutedVaultFilterModel, VaultItem } from "@bitwarden/vault";

import {
  addCipherCollectionId,
  addCipherInitialValues,
  addCipherOrganizationId,
  assignableCollections,
  assignOrganizationId,
  bulkRestoreToastKey,
  canCreateCipherIn,
  canCreateCollections,
  collectionAfterDelete,
  collectionEligibleOrganizations,
  collectionNodesForFilter,
  COPY_FIELDS,
  defaultCollectionOrganizationId,
  filterOrganizationId,
  focusAfterNavFor,
  getCipherIdFromParams,
  needsReprompt,
  restoreToastKey,
  searchCollections,
  selectedCollectionFor,
  splitDeleteItems,
  vaultEmptyState,
} from "./vault-page-data";

/** Test filters use plain string ids. */
const rf = (f: object) => f as RoutedVaultFilterModel;

const org = (id: string, overrides: Partial<Organization> = {}) =>
  ({
    id,
    name: id,
    enabled: true,
    canCreateNewCollections: true,
    isProviderUser: false,
    ...overrides,
  }) as Organization;

const collection = (id: string, name: string, organizationId = "org-1") =>
  ({ id, name, organizationId }) as unknown as CollectionView;

function tree(): TreeNode<CollectionView>[] {
  const a = new TreeNode(collection("a", "Alpha"), null as never, "Alpha");
  const a1 = new TreeNode(collection("a1", "Alpha child"), a, "Alpha child");
  a.children = [a1];
  const b = new TreeNode(collection("b", "Beta", "org-2"), null as never, "Beta");
  return [a, b];
}

describe("vault-page-data", () => {
  it("reads the cipher id from itemId, then legacy cipherId", () => {
    expect(getCipherIdFromParams({ itemId: "1", cipherId: "2" })).toBe("1");
    expect(getCipherIdFromParams({ cipherId: "2" })).toBe("2");
    expect(getCipherIdFromParams({})).toBeUndefined();
  });

  describe("vaultEmptyState", () => {
    it("shows the suspended org state without Add", () => {
      expect(
        vaultEmptyState("x", { organizationId: "org-1" } as never, [
          org("org-1", { enabled: false }),
        ]),
      ).toEqual({
        title: "organizationIsSuspended",
        description: "organizationIsSuspendedDesc",
        icon: DeactivatedOrg,
        showAddCipherBtn: false,
      });
    });

    it("shows no search results while searching", () => {
      const state = vaultEmptyState("abc", {}, []);
      expect(state.title).toBe("noSearchResults");
      expect(state.icon).toBe(NoResults);
      expect(state.showAddCipherBtn).toBe(true);
    });

    it.each([
      ["trash", "noItemsInTrash", EmptyTrash],
      ["favorites", "emptyFavorites", FavoritesIcon],
      ["archive", "noItemsInArchive", ItemTypes],
    ])("shows the %s state without Add", (type, title, icon) => {
      const state = vaultEmptyState(undefined, { type } as never, []);
      expect(state).toMatchObject({ title, icon, showAddCipherBtn: false });
    });

    it("shows the empty vault with Add", () => {
      expect(vaultEmptyState(undefined, {}, [])).toEqual({
        title: "noItemsInVault",
        description: "emptyVaultDescription",
        icon: ItemTypes,
        showAddCipherBtn: true,
      });
    });
  });

  it("can create collections only in a non-provider org that allows it", () => {
    expect(canCreateCollections([org("a", { canCreateNewCollections: false })])).toBe(false);
    expect(canCreateCollections([org("a", { isProviderUser: true })])).toBe(false);
    expect(canCreateCollections([org("a")])).toBe(true);
    expect(collectionEligibleOrganizations([org("a"), org("b", { isProviderUser: true })])).toEqual(
      [org("a")],
    );
  });

  it("maps My vault and no org to null", () => {
    expect(filterOrganizationId({ organizationId: "MyVault" })).toBeNull();
    expect(filterOrganizationId({ organizationId: null })).toBeNull();
    expect(filterOrganizationId({ organizationId: "org-1" })).toBe("org-1");
  });

  it("resolves the add-cipher org from the selected collection first", () => {
    const [a] = tree();
    expect(addCipherOrganizationId(a, rf({ organizationId: "org-9" }))).toBe("org-1");
    expect(addCipherOrganizationId(undefined, rf({ organizationId: "org-9" }))).toBe("org-9");
    expect(addCipherOrganizationId(undefined, rf({ organizationId: "MyVault" }))).toBeNull();
  });

  it("blocks creating a cipher only in a suspended org", () => {
    const orgs = [org("on"), org("off", { enabled: false })];
    expect(canCreateCipherIn(orgs, "on")).toBe(true);
    expect(canCreateCipherIn(orgs, "off")).toBe(false);
    expect(canCreateCipherIn(orgs, null)).toBe(true);
  });

  it("pre-selects the filtered collection unless it is All collections", () => {
    expect(addCipherCollectionId({ collectionId: "AllCollections" })).toBeNull();
    expect(addCipherCollectionId({ collectionId: "c1" })).toBe("c1");
    expect(addCipherInitialValues({ folderId: "f1" }, "org-1", "c1")).toEqual({
      organizationId: "org-1",
      collectionIds: ["c1"],
      folderId: "f1",
    });
  });

  describe("defaultCollectionOrganizationId (addCollection)", () => {
    const eligible = [org("org-1"), org("org-2")];

    it("defaults to the active filter's organization", () => {
      expect(defaultCollectionOrganizationId(eligible, { organizationId: "org-2" }, [])).toBe(
        "org-2",
      );
    });

    it("falls back to the first eligible org for My vault", () => {
      expect(defaultCollectionOrganizationId(eligible, { organizationId: "MyVault" }, [])).toBe(
        "org-1",
      );
    });

    it("falls back to the first eligible org with no org filter", () => {
      expect(defaultCollectionOrganizationId(eligible, { organizationId: null }, [])).toBe("org-1");
    });

    it("falls back when the filtered org cannot create collections", () => {
      const onlyFirst = collectionEligibleOrganizations([
        org("org-1"),
        org("org-2", { canCreateNewCollections: false }),
      ]);
      expect(defaultCollectionOrganizationId(onlyFirst, { organizationId: "org-2" }, [])).toBe(
        "org-1",
      );
    });

    it("derives the org from the filtered collection", () => {
      expect(
        defaultCollectionOrganizationId(eligible, { collectionId: "c" }, [
          collection("c", "C", "org-2"),
        ]),
      ).toBe("org-2");
    });
  });

  describe("collections for the filter", () => {
    it("lists nothing outside a collection filter or in Unassigned", () => {
      expect(collectionNodesForFilter(tree(), rf({}))).toEqual([]);
      expect(collectionNodesForFilter(tree(), rf({ collectionId: Unassigned }))).toEqual([]);
    });

    it("lists the org's top-level nodes, or all, for All", () => {
      expect(
        collectionNodesForFilter(tree(), rf({ collectionId: All, organizationId: "org-2" })).map(
          (n) => n.node.id,
        ),
      ).toEqual(["b"]);
      expect(collectionNodesForFilter(tree(), rf({ collectionId: All }))).toHaveLength(2);
    });

    it("lists the selected collection's children", () => {
      expect(
        collectionNodesForFilter(tree(), rf({ collectionId: "a" })).map((n) => n.node.id),
      ).toEqual(["a1"]);
    });

    it("searches every level by name (2+ characters)", () => {
      expect(searchCollections(tree(), "child").map((c) => c.id)).toEqual(["a1"]);
      expect(searchCollections(tree(), "x")).toHaveLength(3);
      expect(searchCollections([], "child")).toEqual([]);
    });

    it("selects the filtered collection node", () => {
      expect(selectedCollectionFor(tree(), rf({ collectionId: All }))).toBeUndefined();
      expect(selectedCollectionFor(tree(), rf({ collectionId: Unassigned }))).toBeUndefined();
      expect(selectedCollectionFor(tree(), rf({ collectionId: "a1" }))?.node.id).toBe("a1");
    });

    it("navigates to the parent after deleting the collection in view", () => {
      const a1 = tree()[0].children[0];
      expect(collectionAfterDelete(a1, "a1")).toEqual({ navigateAway: true, parentId: "a" });
      expect(collectionAfterDelete(a1, "x")).toEqual({ navigateAway: false, parentId: "a" });
      expect(collectionAfterDelete(undefined, "x")).toEqual({
        navigateAway: false,
        parentId: null,
      });
    });
  });

  it("splits delete rows into ciphers and collections", () => {
    const cipher = { id: "c" } as CipherView;
    const col = collection("k", "K");
    const items = [{ cipher }, { collection: col }] as VaultItem<CipherView>[];
    expect(splitDeleteItems(items)).toEqual({ ciphers: [cipher], collections: [col] });
  });

  it("resolves the assign org and its collections", () => {
    const ciphers = [{ organizationId: undefined }, { organizationId: "org-2" }] as never;
    expect(assignOrganizationId({ organizationId: "org-1" }, ciphers)).toBe("org-1");
    expect(assignOrganizationId({}, ciphers)).toBe("org-2");
    const all = [collection("a", "A"), collection("b", "B", "org-2")];
    expect(assignableCollections("org-2", [org("org-2")], all).map((c) => c.id)).toEqual(["b"]);
    expect(assignableCollections("MyVault", [org("org-2")], all)).toEqual([]);
  });

  it("reprompts only when a cipher has reprompt on", () => {
    expect(needsReprompt([{ reprompt: CipherRepromptType.None }])).toBe(false);
    expect(needsReprompt([{ reprompt: CipherRepromptType.Password }])).toBe(true);
  });

  it("picks the restore toasts", () => {
    const archived = { archivedDate: new Date(), isArchived: true } as unknown as CipherView;
    const plain = { archivedDate: null, isArchived: false } as unknown as CipherView;
    expect(restoreToastKey(archived)).toBe("archivedItemRestored");
    expect(restoreToastKey(plain)).toBe("restoredItem");
    expect(bulkRestoreToastKey([archived, plain])).toBe("restoredItems");
    expect(bulkRestoreToastKey([archived])).toBe("archivedItemsRestored");
  });

  it("maps copy fields to reprompt name, label and event", () => {
    expect(COPY_FIELDS.username).toEqual({ aType: "Username", typeI18nKey: "username" });
    expect(COPY_FIELDS.password.event).toBe(EventType.Cipher_ClientCopiedPassword);
    expect(COPY_FIELDS.totp).toEqual({
      aType: "TOTP",
      typeI18nKey: "verificationCodeTotp",
      event: EventType.Cipher_ClientCopiedHiddenField,
    });
  });

  it("builds the focus target for a cipher", () => {
    expect(focusAfterNavFor("1")).toBe("#cipher-btn-1");
    expect(focusAfterNavFor()).toBeUndefined();
  });
});
