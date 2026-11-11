import {
  CollectionTypes,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import {
  assignableCollections,
  assignmentCounts,
  assignOrgIcon,
  assignSubmitButtonKey,
  canAccessDefaultCollection,
  canDeleteCollections,
  collectionAssignmentToastKey,
  collectionDeleteDialogCopy,
  collectionSelectItem,
  collectionsDeletedToastKey,
  deletedItemsToastKey,
  deleteFolderCopy,
  folderNameErrors,
  folderSavedMessageKey,
  initialAssignSelection,
  itemDeleteContent,
  itemDeleteTitle,
  movedItemsToastKey,
  orgCollectionsForTransfer,
  readOnlyCollectionNames,
  transferWarningSegments,
  transferWarningText,
} from "./collection-folder-dialogs-data";

// Same i18n fake as the Angular spec: keys and args joined with spaces.
const t = (...keys: Array<string | number | undefined>) => keys.join(" ");
const compare = (a: string, b: string) => a.localeCompare(b);

function collection(
  id: string,
  name: string,
  opts: Partial<CollectionView> & { editable?: boolean } = {},
): CollectionView {
  const c = new CollectionView({
    id: id as CollectionId,
    organizationId: (opts.organizationId ?? "org-id") as OrganizationId,
    name,
  });
  c.readOnly = opts.readOnly ?? false;
  c.manage = opts.manage ?? false;
  if (opts.type !== undefined) {
    c.type = opts.type;
  }
  return c;
}

function cipher(id: string, collectionIds: string[], extra: Partial<CipherView> = {}) {
  const c = new CipherView();
  c.id = id;
  c.collectionIds = collectionIds as CollectionId[];
  c.edit = true;
  Object.assign(c, extra);
  return c;
}

const editCollection = collection("collection-id", "Editable Collection", { manage: true });
const readOnly1 = collection("read-only-collection-id", "Read Only Collection", {
  readOnly: true,
});
const readOnly2 = collection("read-only-collection-id-2", "Read Only Collection 2", {
  readOnly: true,
});
const sharedCollection = collection("shared-collection-id", "Shared Collection", {
  type: CollectionTypes.SharedCollection,
});
sharedCollection.assigned = true;
const defaultCollection = collection("default-collection-id", "Default Collection", {
  manage: true,
  type: CollectionTypes.DefaultUserCollection,
});
const org = {
  id: "org-id",
  name: "Test Org",
  productTierType: ProductTierType.Enterprise,
} as Organization;

describe("assign collections rules (AssignCollectionsComponent)", () => {
  describe("read only collections", () => {
    const params = {
      ciphers: [cipher("cipher-id", [readOnly1.id])],
      availableCollections: [editCollection, readOnly1, readOnly2],
    };

    it("names the read-only collections the cipher is in", () => {
      expect(readOnlyCollectionNames(params, org)).toEqual(["Read Only Collection"]);
    });

    it("does not offer read only collections", () => {
      expect(assignableCollections(params, org).map((c) => collectionSelectItem(c, false))).toEqual(
        [
          {
            icon: "bwi-collection-shared",
            id: editCollection.id,
            labelName: editCollection.name,
            listName: editCollection.name,
          },
        ],
      );
    });
  });

  describe("default collections", () => {
    const c1 = cipher("cipher-id-1", [editCollection.id, sharedCollection.id]);
    const c2 = cipher("cipher-id-2", [defaultCollection.id]);
    const c3 = cipher("cipher-id-3", [defaultCollection.id]);
    const c4 = cipher("cipher-id-4", []);

    it('hides the "Default Collection" if any cipher is in a shared collection', () => {
      const ids = assignableCollections(
        {
          ciphers: [c1, c2],
          availableCollections: [editCollection, sharedCollection, defaultCollection],
        },
        org,
      ).map((c) => c.id);
      expect(ids).toEqual([editCollection.id, sharedCollection.id]);
    });

    it('shows the "Default Collection" if no ciphers are in a shared collection', () => {
      const ids = assignableCollections(
        {
          ciphers: [c2, c3],
          availableCollections: [editCollection, sharedCollection, defaultCollection],
        },
        org,
      ).map((c) => c.id);
      expect(ids).toEqual([editCollection.id, sharedCollection.id, defaultCollection.id]);
    });

    it('shows the "Default Collection" for a singular unassigned cipher', () => {
      const ids = assignableCollections(
        {
          ciphers: [c4],
          availableCollections: [readOnly1, sharedCollection, defaultCollection],
        },
        org,
      ).map((c) => c.id);
      expect(ids).toEqual([sharedCollection.id, defaultCollection.id]);
    });

    it("canAccessDefaultCollection is true only when every cipher is unassigned or in a default", () => {
      const all = [editCollection, sharedCollection, defaultCollection];
      expect(canAccessDefaultCollection([c2, c4], all)).toBe(true);
      expect(canAccessDefaultCollection([c1, c2], all)).toBe(false);
    });

    it("transfer list keeps only the picked org's non-read-only collections", () => {
      const other = collection("other", "Other", { organizationId: "org-2" });
      const ids = orgCollectionsForTransfer(
        [editCollection, readOnly1, defaultCollection, other],
        "org-id" as OrganizationId,
        [c4],
      ).map((c) => c.id);
      expect(ids).toEqual([editCollection.id, defaultCollection.id]);
    });
  });

  describe("selection", () => {
    const items = [editCollection, sharedCollection].map((c) => collectionSelectItem(c, false));

    it("preselects a single cipher's collections, then the active collection, sorted", () => {
      const active = collection("active", "Active");
      const selected = initialAssignSelection(
        {
          ciphers: [cipher("c", [sharedCollection.id, editCollection.id])],
          activeCollection: active,
        },
        items,
        false,
        compare,
      );
      expect(selected.map((s) => s.labelName)).toEqual([
        "Active",
        "Editable Collection",
        "Shared Collection",
      ]);
    });

    it("does not preselect from several ciphers", () => {
      expect(
        initialAssignSelection(
          { ciphers: [cipher("a", [editCollection.id]), cipher("b", [])] },
          items,
          false,
          compare,
        ),
      ).toEqual([]);
    });

    it("uses the shared-folder icon with VFO1", () => {
      expect(collectionSelectItem(sharedCollection, true).icon).toBe("bwi-shared-folder");
      expect(collectionSelectItem(defaultCollection, true).icon).toBe("bwi-user");
    });
  });

  describe("counts (initializeItems)", () => {
    const personal = cipher("p", [], { organizationId: null as unknown as string });
    const orgEditable = cipher("e", [], { organizationId: "org-id" });
    const orgReadOnly = cipher("r", [], { organizationId: "org-id", edit: false });

    it("treats every cipher as personal without an org", () => {
      expect(assignmentCounts([personal, orgEditable], undefined)).toMatchObject({
        editableItemCount: 2,
        personalItemsCount: 2,
        readonlyItemCount: 0,
      });
    });

    it("filters non-editable ciphers unless the org can edit all", () => {
      expect(
        assignmentCounts([personal, orgEditable, orgReadOnly], { canEditAllCiphers: false }),
      ).toMatchObject({
        totalItemCount: 3,
        editableItemCount: 2,
        personalItemsCount: 1,
        readonlyItemCount: 1,
      });
      expect(
        assignmentCounts([orgEditable, orgReadOnly], { canEditAllCiphers: true }),
      ).toMatchObject({ editableItemCount: 2, readonlyItemCount: 0 });
    });
  });

  describe("getOrgIcon", () => {
    it.each([
      [ProductTierType.Free, "bwi-family"],
      [ProductTierType.Families, "bwi-family"],
      [ProductTierType.Teams, "bwi-business"],
      [ProductTierType.Enterprise, "bwi-business"],
      [ProductTierType.TeamsStarter, "bwi-business"],
      [99 as ProductTierType, "bwi-business"],
    ])("returns the icon for product tier %s", (tier, icon) => {
      expect(assignOrgIcon(tier)).toBe(icon);
    });
  });

  describe("transferWarningSegments", () => {
    it("splits the plural sentence around the org name", () => {
      expect(transferWarningSegments(t, false, "Acme", 3)).toEqual({
        italicize: true,
        before: "personalItemsWithOrgTransferWarningPlural 3 ",
        orgName: "Acme",
        after: "",
      });
    });

    it("splits the singular sentence around the org name", () => {
      expect(transferWarningSegments(t, false, "Acme", 1)).toEqual({
        italicize: true,
        before: "personalItemWithOrgTransferWarningSingular ",
        orgName: "Acme",
        after: "",
      });
    });

    it("returns one plain segment without an org name", () => {
      expect(transferWarningSegments(t, false, "", 3)).toEqual({
        italicize: false,
        text: "personalItemsTransferWarningPlural 3",
      });
    });
  });

  describe.each([false, true])("terminology (VFO1 %s)", (vfo1) => {
    it("transferWarningText uses the org-name keys when an org name is present", () => {
      expect(transferWarningText(t, vfo1, "Acme", 3)).toBe(
        "personalItemsWithOrgTransferWarningPlural 3 Acme",
      );
      expect(transferWarningText(t, vfo1, "Acme", 1)).toBe(
        "personalItemWithOrgTransferWarningSingular Acme",
      );
    });

    it("transferWarningText without an org name", () => {
      expect(transferWarningText(t, vfo1, "", 3)).toBe(
        vfo1 ? "personalItemsVaultTransferWarningPlural 3" : "personalItemsTransferWarningPlural 3",
      );
      expect(transferWarningText(t, vfo1, "", 1)).toBe(
        vfo1 ? "personalItemVaultTransferWarningSingular" : "personalItemTransferWarningSingular",
      );
    });

    it("submit button label", () => {
      expect(assignSubmitButtonKey(vfo1, 1)).toBe(vfo1 ? "transferAndAdd" : "assign");
      expect(assignSubmitButtonKey(vfo1, 0)).toBe(vfo1 ? "add" : "assign");
    });

    it.each([
      [1, 1, "itemMovedToCollection", "itemAddedToSharedFolder"],
      [1, 2, "itemMovedToCollections", "itemAddedToSharedFolders"],
      [2, 1, "itemsMovedToCollection", "itemsAddedToSharedFolder"],
      [2, 2, "itemsMovedToCollections", "itemsAddedToSharedFolders"],
      // moveToOrganization with 0 collections uses the plural-collection key.
      [1, 0, "itemMovedToCollections", "itemAddedToSharedFolders"],
    ])("toast key for %i ciphers / %i collections", (ciphers, cols, legacy, next) => {
      expect(collectionAssignmentToastKey(ciphers, cols, vfo1)).toBe(vfo1 ? next : legacy);
    });
  });
});

describe("bulk delete rules", () => {
  it.each([
    [false, 1, "deletedItem"],
    [false, 2, "deletedItems"],
    [true, 1, "permanentlyDeletedItem"],
    [true, 2, "permanentlyDeletedItems"],
  ])("item toast (permanent %s, %i)", (permanent, count, key) => {
    expect(deletedItemsToastKey(permanent, count)).toBe(key);
  });

  it("adapter titles and content", () => {
    expect(itemDeleteTitle(false, 1)).toEqual({ key: "deleteItem" });
    expect(itemDeleteTitle(true, 1)).toEqual({ key: "deleteItemPermanently" });
    expect(itemDeleteTitle(false, 3)).toEqual({ key: "deleteItemsCount", placeholders: [3] });
    expect(itemDeleteTitle(true, 3)).toEqual({
      key: "deleteItemsPermanentlyCount",
      placeholders: [3],
    });
    expect(itemDeleteContent(true, 1)).toEqual({ key: "deleteItemPermanentlyDesc" });
    expect(itemDeleteContent(true, 2)).toEqual({ key: "deleteItemsPermanentlyDesc" });
    expect(itemDeleteContent(false, 1)).toEqual({ key: "deleteItemDesc" });
    expect(itemDeleteContent(false, 2)).toEqual({ key: "deleteItemsDesc" });
  });

  it("collection confirmation copy and toast", () => {
    expect(collectionDeleteDialogCopy(1, false)).toEqual({
      title: { key: "deleteCollection" },
      content: { key: "deleteCollectionDesc" },
    });
    expect(collectionDeleteDialogCopy(2, false)).toEqual({
      title: { key: "deleteCollectionsCount", placeholders: [2] },
      content: { key: "deleteCollectionsDesc" },
    });
    expect(collectionDeleteDialogCopy(2, true)).toEqual({
      title: { key: "deleteSharedFoldersCount", placeholders: [2] },
      content: { key: "deleteSharedFoldersKeepItemsDesc" },
    });
    expect(collectionsDeletedToastKey(1, false)).toBe("collectionDeleted");
    expect(collectionsDeletedToastKey(2, false)).toBe("collectionsDeleted");
    expect(collectionsDeletedToastKey(1, true)).toBe("sharedFolderDeleted");
    expect(collectionsDeletedToastKey(2, true)).toBe("sharedFoldersDeleted");
  });

  describe("canDeleteCollections", () => {
    const deletable = { canDelete: () => true, organizationId: "o1" } as unknown as CollectionView;
    const blocked = { canDelete: () => false, organizationId: "o2" } as unknown as CollectionView;
    const o1 = { id: "o1" } as Organization;
    const o2 = { id: "o2" } as Organization;

    it("checks every collection against the org vault's organization", () => {
      expect(canDeleteCollections([deletable], o1, undefined)).toBe(true);
      expect(canDeleteCollections([deletable, blocked], o1, undefined)).toBe(false);
    });

    it("checks per organization from the individual vault", () => {
      expect(canDeleteCollections([deletable], undefined, [o1, o2])).toBe(true);
      expect(canDeleteCollections([deletable, blocked], undefined, [o1, o2])).toBe(false);
    });

    it("returns undefined without any org context (delete skipped)", () => {
      expect(canDeleteCollections([deletable], undefined, undefined)).toBeUndefined();
    });
  });
});

describe("move and folder rules", () => {
  it("move toast", () => {
    expect(movedItemsToastKey(1)).toBe("movedItem");
    expect(movedItemsToastKey(2)).toBe("movedItems");
  });

  it("folder name: required without VFO1, trimmed with VFO1", () => {
    expect(folderNameErrors("", false, t)).toEqual({ required: true });
    expect(folderNameErrors("  ", false, t)).toBeNull();
    expect(folderNameErrors("  ", true, t)).toEqual({
      folderNameRequired: { message: "enterAName" },
    });
    expect(folderNameErrors("x", true, t)).toBeNull();
  });

  it("saved toast key", () => {
    expect(folderSavedMessageKey(false, "add")).toBe("editedFolder");
    expect(folderSavedMessageKey(false, "edit")).toBe("editedFolder");
    expect(folderSavedMessageKey(true, "add")).toBe("addedFolder");
    expect(folderSavedMessageKey(true, "edit")).toBe("folderEdited");
  });

  it("delete-folder copy names one folder or counts several", () => {
    const tm = (key: string, ...args: Array<string | number | undefined>) =>
      key === "deleteFolderDescription" ? `Delete ${args[0]} now?` : t(key, ...args);
    expect(deleteFolderCopy({ folderName: "Work" }, tm)).toEqual({
      title: "deleteFolder",
      folderName: "Work",
      before: "Delete ",
      after: " now?",
    });
    expect(deleteFolderCopy({ count: 3 }, tm)).toEqual({
      title: "deleteFoldersCount 3",
      before: "deleteFoldersDescription",
      after: "",
    });
  });
});
