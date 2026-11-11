import {
  CollectionAccessSelectionView,
  CollectionAdminView,
  CollectionView,
  Unassigned,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import type { VaultItem } from "@bitwarden/vault";

import { GroupView } from "../../../app/admin-console/organizations/core";

import {
  buildItems,
  canAssignCollections,
  canEditCipher,
  canManageCollection,
  cipherPermissionText,
  cipherPermissionTooltip,
  cipherRowRules,
  cipherShowCheckbox,
  CipherPermissionContext,
  CipherRowFlags,
  collectionPermissionText,
  collectionPermissionTooltip,
  collectionQueryParams,
  collectionShowAddAccess,
  editableItems,
  optionsColumnWidthClass,
  sortByGroups,
  sortByName,
  sortByPermissions,
  sortedEditableItems,
} from "./vault-items-data";

const i18n = { t: (key: string) => key };

const ctx = (over: Partial<CipherPermissionContext> = {}): CipherPermissionContext => ({
  allOrganizations: [],
  allCollections: [],
  viewingOrgVault: false,
  showAdminActions: false,
  ...over,
});

const flags = (over: Partial<CipherRowFlags> = {}): CipherRowFlags => ({
  viewingOrgVault: false,
  userCanArchive: true,
  canEditCipher: true,
  canAssignCollections: true,
  cloneable: true,
  enforceOrgDataOwnershipPolicy: false,
  useEvents: false,
  hasOrganizations: true,
  ...over,
});

function login(over: Partial<CipherView> = {}): CipherView {
  const cipher = new CipherView();
  cipher.id = "cipher-1";
  cipher.name = "Test Cipher";
  cipher.type = CipherType.Login;
  cipher.login = new LoginView();
  cipher.deletedDate = null as unknown as Date;
  cipher.archivedDate = null as unknown as Date;
  Object.assign(cipher, over);
  return cipher;
}

function collection(id: string, over: Partial<CollectionAdminView> = {}) {
  const c = new CollectionAdminView({
    id: id as CollectionId,
    organizationId: "org-1" as OrganizationId,
    name: id,
  });
  Object.assign(c, over);
  return c;
}

describe("optionsColumnWidthClass", () => {
  it("reserves room for the quick copy icons when they are shown", () => {
    expect(optionsColumnWidthClass(true)).toBe("tw-w-48");
  });

  it("reserves room for the combined copy and launch actions", () => {
    expect(optionsColumnWidthClass(false)).toBe("tw-w-32");
  });
});

describe("selectable items (editableItems)", () => {
  it("excludes partial (PAM-gated) ciphers so they cannot be selected or bulk-acted", () => {
    const normal = { id: "normal", partial: false } as unknown as CipherViewLike;
    const partial = { id: "partial", partial: true } as unknown as CipherViewLike;
    const items = buildItems([], [normal, partial], () => false);

    const editable = editableItems(items, ctx()).map((item) => item.cipher);
    expect(editable).toContain(normal);
    expect(editable).not.toContain(partial);
  });

  it("drops restricted ciphers and puts collections first", () => {
    const a = login({ id: "a" });
    const b = login({ id: "b" });
    const items = buildItems([collection("k")], [a, b], (c) => c.id === "b");
    expect(items).toEqual([{ collection: expect.anything() }, { cipher: a }]);
  });

  it("selects collections the user can edit or delete, never Unassigned", () => {
    const org = { id: "org-1", canEditAnyCollection: true } as unknown as Organization;
    const editable = collection("k", { canEdit: () => true, canDelete: () => false } as never);
    const unassigned = collection(Unassigned);
    const items = buildItems([editable, unassigned], [], () => false);
    expect(editableItems(items, ctx({ allOrganizations: [org] }))).toEqual([
      { collection: editable },
    ]);
  });
});

describe("cipher permissions", () => {
  const org = (over: object) => ({ id: "org-1", permissions: {}, ...over }) as Organization;

  it("canEditCipher: personal items always, org items by edit or admin edit-all in org vault", () => {
    expect(canEditCipher(login(), ctx())).toBe(true);
    const orgCipher = login({ organizationId: "org-1", edit: false });
    expect(canEditCipher(orgCipher, ctx())).toBe(false);
    expect(
      canEditCipher(
        orgCipher,
        ctx({ allOrganizations: [org({ canEditAllCiphers: true })], viewingOrgVault: true }),
      ),
    ).toBe(true);
    expect(canEditCipher(login({ organizationId: "org-1", edit: true }), ctx())).toBe(true);
  });

  it("canAssignCollections needs an editable collection unless admin in the org vault", () => {
    const cipher = login({ organizationId: "org-1", edit: true, viewPassword: true });
    expect(canAssignCollections(cipher, ctx())).toBe(false);
    expect(
      canAssignCollections(cipher, ctx({ allCollections: [collection("k", { readOnly: false })] })),
    ).toBe(true);
  });

  it("canManageCollection: admin rules, then the active collection, then any managed one", () => {
    const unassignedCipher = login({ organizationId: "org-1", collectionIds: [] });
    expect(
      canManageCollection(
        unassignedCipher,
        ctx({
          showAdminActions: true,
          allOrganizations: [org({ canEditUnmanagedCollections: true })],
        }),
      ),
    ).toBe(true);

    const cipher = login({ organizationId: "org-1", collectionIds: ["k" as CollectionId] });
    expect(
      canManageCollection(cipher, ctx({ activeCollection: collection("x", { manage: true }) })),
    ).toBe(true);
    expect(
      canManageCollection(cipher, ctx({ allCollections: [collection("k", { manage: true })] })),
    ).toBe(true);
    expect(
      canManageCollection(cipher, ctx({ allCollections: [collection("k", { manage: false })] })),
    ).toBe(false);
  });
});

describe("cipher row rules", () => {
  it("showAssignToCollections: true for an archived item, false when deleted, unassignable or no orgs", () => {
    const archived = login({ organizationId: "org-1", archivedDate: new Date() });
    expect(cipherRowRules(archived, flags()).showAssignToCollections).toBe(true);
    expect(
      cipherRowRules(login({ deletedDate: new Date() }), flags()).showAssignToCollections,
    ).toBe(false);
    expect(
      cipherRowRules(archived, flags({ canAssignCollections: false })).showAssignToCollections,
    ).toBe(false);
    expect(
      cipherRowRules(archived, flags({ hasOrganizations: false })).showAssignToCollections,
    ).toBe(false);
  });

  it("showFavorite: individual vault only, not deleted, not archived without archive rights", () => {
    expect(cipherRowRules(login(), flags()).showFavorite).toBe(true);
    expect(cipherRowRules(login(), flags({ viewingOrgVault: true })).showFavorite).toBe(false);
    expect(cipherRowRules(login({ deletedDate: new Date() }), flags()).showFavorite).toBe(false);
    expect(
      cipherRowRules(login({ archivedDate: new Date() }), flags({ userCanArchive: false }))
        .showFavorite,
    ).toBe(false);
  });

  it("archive/unarchive never show in the org vault", () => {
    const archived = login({ archivedDate: new Date() });
    expect(cipherRowRules(login(), flags()).showArchiveButton).toBe(true);
    expect(cipherRowRules(archived, flags()).showUnArchiveButton).toBe(true);
    expect(cipherRowRules(archived, flags({ viewingOrgVault: true })).showUnArchiveButton).toBe(
      false,
    );
  });

  it("showClone is off for archived items without archive rights or under data ownership", () => {
    const archived = login({ archivedDate: new Date() });
    expect(cipherRowRules(archived, flags()).showClone).toBe(true);
    expect(cipherRowRules(archived, flags({ userCanArchive: false })).showClone).toBe(false);
    expect(cipherRowRules(archived, flags({ enforceOrgDataOwnershipPolicy: true })).showClone).toBe(
      false,
    );
    expect(cipherRowRules(login(), flags({ cloneable: false })).showClone).toBe(false);
  });

  it("isPartial reflects the cipher's partial flag", () => {
    expect(cipherRowRules(login({ partial: true } as never), flags()).isPartial).toBe(true);
    expect(cipherRowRules(login(), flags()).isPartial).toBe(false);
  });

  it("showCheckbox in the org vault needs edit-all or edit + view password", () => {
    const org = { canEditAllCiphers: false } as Organization;
    expect(cipherShowCheckbox(login(), false, org)).toBe(true);
    expect(cipherShowCheckbox(login({ edit: true, viewPassword: false }), true, org)).toBe(false);
    expect(cipherShowCheckbox(login({ edit: true, viewPassword: true }), true, org)).toBe(true);
  });
});

describe("permission text", () => {
  const assigned = (id: string, access: Partial<CollectionAdminView>) =>
    collection(id, { assigned: true, ...access });

  it("personal or unassigned ciphers read Manage", () => {
    expect(cipherPermissionText(login(), [], i18n, false)).toBe("manageCollection");
    expect(cipherPermissionText(login(), [], i18n, true)).toBe("manage");
  });

  it("uses the highest permission and lists each collection in the tooltip", () => {
    const cipher = login({
      organizationId: "org-1",
      collectionIds: ["a", "b"] as CollectionId[],
    });
    const collections = [
      assigned("a", { readOnly: true, hidePasswords: false }),
      assigned("b", { readOnly: false, hidePasswords: false }),
    ];
    expect(cipherPermissionText(cipher, collections, i18n, false)).toBe("editItems");
    expect(cipherPermissionTooltip(cipher, collections, i18n, false)).toBe(
      "a: viewItems\nb: editItems",
    );
    expect(cipherPermissionTooltip(cipher, collections.slice(0, 1), i18n, false)).toBeUndefined();
  });

  it("reads No access without an assigned collection", () => {
    const cipher = login({ organizationId: "org-1", collectionIds: ["a"] as CollectionId[] });
    expect(cipherPermissionText(cipher, [], i18n, false)).toBe("noAccess");
  });

  it("collection rows: Unassigned edit, assigned permission, else No access", () => {
    const org = { canEditUnassignedCiphers: true } as Organization;
    expect(collectionPermissionText(collection(Unassigned), org, i18n, false)).toBe("editItems");
    expect(collectionPermissionText(assigned("a", { manage: true }), undefined, i18n, false)).toBe(
      "manageCollection",
    );
    expect(collectionPermissionText(collection("a"), undefined, i18n, false)).toBe("noAccess");
    expect(collectionPermissionTooltip(collection(Unassigned), i18n, true)).toBe(
      "sharedFolderAdminConsoleManaged",
    );
    expect(collectionPermissionTooltip(collection("a"), i18n, false)).toBe("");
  });

  it("add access shows for unmanaged collections the admin can edit", () => {
    const org = {
      allowAdminAccessToAllCollectionItems: false,
      canEditUnmanagedCollections: true,
    } as Organization;
    expect(collectionShowAddAccess(collection("a", { unmanaged: true }), org)).toBe(true);
    expect(collectionShowAddAccess(collection("a", { unmanaged: false }), org)).toBe(false);
    expect(collectionShowAddAccess(collection(Unassigned, { unmanaged: true }), org)).toBe(false);
    expect(
      collectionShowAddAccess(
        new CollectionView({
          id: "a" as CollectionId,
          organizationId: "org-1" as OrganizationId,
          name: "a",
        }),
        org,
      ),
    ).toBe(false);
  });

  it("collection query params use the terminology's key and null the other", () => {
    expect(collectionQueryParams("a", false)).toEqual({ collectionId: "a", sharedFolderId: null });
    expect(collectionQueryParams("a", true)).toEqual({ sharedFolderId: "a", collectionId: null });
  });
});

describe("sorting", () => {
  const item = (name: string, kind: "c" | "k" = "c"): VaultItem<CipherViewLike> =>
    kind === "c" ? { cipher: login({ id: name, name }) } : { collection: collection(name) };

  it("sortByName keeps collections first and compares names", () => {
    const items = [item("b"), item("z", "k"), item("a")];
    expect(items.sort(sortByName).map((i) => (i.cipher ?? i.collection)!.name)).toEqual([
      "z",
      "a",
      "b",
    ]);
  });

  it("sortByGroups orders by first group name, collections without groups last", () => {
    const groups = [
      new GroupView({ id: "g1", organizationId: "org-1", name: "Alpha" }),
      new GroupView({ id: "g2", organizationId: "org-1", name: "Beta" }),
    ];
    const withGroups = (id: string, ids: string[]) =>
      ({
        collection: collection(id, {
          groups: ids.map((g) => ({ id: g }) as CollectionAccessSelectionView),
        }),
      }) as VaultItem<CipherViewLike>;
    const items = [withGroups("none", []), withGroups("b", ["g2"]), withGroups("a", ["g1"])];
    expect(items.sort(sortByGroups(groups)).map((i) => i.collection!.id)).toEqual([
      "a",
      "b",
      "none",
    ]);
  });

  it("sortByPermissions ranks by permission, then name", () => {
    const managed = { collection: collection("m", { assigned: true, manage: true }) };
    const viewOnly = { collection: collection("v", { assigned: true, readOnly: true }) };
    const sort = sortByPermissions<CipherViewLike>([], []);
    // Ascending comparator; the table applies `desc` by default.
    expect(sort(managed, viewOnly)).toBeGreaterThan(0);
  });

  it("sortedEditableItems applies the table's sort and direction", () => {
    const items = [item("a"), item("c"), item("b")];
    const names = (list: VaultItem<CipherViewLike>[]) => list.map((i) => i.cipher!.name);
    expect(names(sortedEditableItems(items, undefined))).toEqual(["a", "c", "b"]);
    expect(names(sortedEditableItems(items, { direction: "desc", fn: sortByName }))).toEqual([
      "c",
      "b",
      "a",
    ]);
  });
});
