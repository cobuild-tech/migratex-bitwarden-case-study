import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { CipherId, CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import {
  ALL_ITEMS_SCOPE,
  MY_ITEMS_ROUTE,
  VaultNavItemType,
  VaultScope,
  VaultScopeType,
  VaultsNavViewModel,
} from "@bitwarden/vault";

import {
  activeCiphersOf,
  addCollectionOrganizationId,
  addItemDialogData,
  canCreateCollectionsFor,
  deepLinkKey,
  defaultCollectionIdFor,
  emptyVaultFacts,
  myVaultItemCountOf,
  scopedCiphersOf,
  scopedCollectionIdFor,
  scopedCollectionsOf,
  scopedOrganizationIdFor,
  scopedOrganizationsOf,
  selectionScopeKey,
  showItemCreationFor,
  showScopeBreadcrumbs,
  vaultNextBatchConfig,
} from "./vault-next-page-data";

const userId = "user-1" as UserId;
const orgId = "1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c8d" as OrganizationId;
const otherOrgId = "9a8b7c6d-5e4f-4a3b-8c2d-1e2f3a4b5c6d" as OrganizationId;
const folderId = "aaaa2222-bbbb-4ccc-8ddd-eeee11112222" as CollectionId;
const myItemsId = "aaaa3333-bbbb-4ccc-8ddd-eeee11112222" as CollectionId;

const MY_VAULT: VaultScope = { type: VaultScopeType.MyVault };
const TRASH: VaultScope = { type: VaultScopeType.Trash };
const ARCHIVE: VaultScope = { type: VaultScopeType.Archive };
const ORG: VaultScope = { type: VaultScopeType.Organization, organizationId: orgId };
const FOLDER: VaultScope = { ...ORG, collectionId: folderId };
const SENTINEL: VaultScope = { ...ORG, collectionId: MY_ITEMS_ROUTE };

const cipher = (id: string, overrides: Partial<CipherView> = {}) =>
  Object.assign(new CipherView(), {
    id,
    name: id,
    type: CipherType.Login,
    organizationId: null,
    collectionIds: [],
    ...overrides,
  });
const ids = (list: { id: string }[]) => list.map((c) => c.id);

const collection = (id: string, organizationId: OrganizationId, name = id) =>
  new CollectionView({ id: id as CollectionId, organizationId, name });

const org = (id: OrganizationId, name: string, overrides: Partial<Organization> = {}) =>
  ({
    id,
    name,
    canCreateNewCollections: false,
    isProviderUser: false,
    ...overrides,
  }) as Organization;

const nav: VaultsNavViewModel = {
  vaults: [
    {
      id: userId,
      label: "myVault",
      icon: "bwi-user",
      type: VaultNavItemType.Personal,
      enabled: true,
    },
    {
      id: orgId,
      label: "Acme",
      icon: "bwi-business",
      type: VaultNavItemType.Organization,
      defaultUserCollectionId: myItemsId,
      enabled: true,
    },
  ],
  organizationDataOwnership: true,
};

describe("vault-next-page-data", () => {
  const personal = cipher("personal");
  const inOrg = cipher("in-org", { organizationId: orgId, collectionIds: [folderId] });
  const inOtherOrg = cipher("in-other-org", { organizationId: otherOrgId });
  const trashed = cipher("trashed", { deletedDate: new Date() });
  const archived = cipher("archived", { archivedDate: new Date() });
  const all = [personal, inOrg, inOtherOrg, trashed, archived];

  describe("ciphers", () => {
    it("All items shows every vault's active items", () => {
      expect(ids(scopedCiphersOf([], all, ALL_ITEMS_SCOPE))).toEqual([
        "personal",
        "in-org",
        "in-other-org",
      ]);
    });

    it("My vault shows only individually owned items", () => {
      expect(ids(scopedCiphersOf([], all, MY_VAULT))).toEqual(["personal"]);
    });

    it("Trash and Archive show their items from every vault", () => {
      expect(ids(scopedCiphersOf([], all, TRASH))).toEqual(["trashed"]);
      expect(ids(scopedCiphersOf([], all, ARCHIVE))).toEqual(["archived"]);
    });

    it("an organization vault shows only that organization's items", () => {
      expect(ids(scopedCiphersOf([], all, ORG))).toEqual(["in-org"]);
    });

    it("a shared folder keeps only the drilled-into folder's items", () => {
      const elsewhere = cipher("elsewhere", { organizationId: orgId, collectionIds: [myItemsId] });
      expect(ids(scopedCiphersOf([], [inOrg, elsewhere], FOLDER))).toEqual(["in-org"]);
    });

    it("lists failed items first and scopes them by organization", () => {
      const failedPersonal = cipher("failed-personal", { decryptionFailure: true });
      const failedOrg = cipher("failed-org", { decryptionFailure: true, organizationId: orgId });
      expect(
        ids(scopedCiphersOf([failedPersonal, failedOrg], [personal], ALL_ITEMS_SCOPE)),
      ).toEqual(["failed-personal", "failed-org", "personal"]);
      expect(ids(scopedCiphersOf([failedPersonal, failedOrg], [], MY_VAULT))).toEqual([
        "failed-personal",
      ]);
    });

    it("activeCiphers keeps the account's active items across every vault", () => {
      expect(ids(activeCiphersOf(all))).toEqual(["personal", "in-org", "in-other-org"]);
    });

    it("counts active My vault items for the Vault chip", () => {
      expect(myVaultItemCountOf(activeCiphersOf(all))).toBe(1);
    });
  });

  describe("collections and organizations", () => {
    const collections = [collection("a", orgId), collection("b", otherOrgId)];
    const orgs = [org(orgId, "Acme"), org(otherOrgId, "Other")];

    it("All items, Trash and Archive keep every vault's", () => {
      for (const scope of [ALL_ITEMS_SCOPE, TRASH, ARCHIVE]) {
        expect(scopedCollectionsOf(collections, scope)).toHaveLength(2);
        expect(scopedOrganizationsOf(orgs, scope)).toHaveLength(2);
      }
    });

    it("the personal vault offers none", () => {
      expect(scopedCollectionsOf(collections, MY_VAULT)).toEqual([]);
      expect(scopedOrganizationsOf(orgs, MY_VAULT)).toEqual([]);
    });

    it("an organization vault narrows to that organization, even drilled into a folder", () => {
      expect(ids(scopedCollectionsOf(collections, ORG))).toEqual(["a"]);
      expect(ids(scopedCollectionsOf(collections, FOLDER))).toEqual(["a"]);
      expect(ids(scopedOrganizationsOf(orgs, ORG))).toEqual([orgId]);
    });
  });

  describe("scope facts", () => {
    it("scopes the search index to an organization vault only", () => {
      expect(scopedOrganizationIdFor(ORG)).toBe(orgId);
      expect(scopedOrganizationIdFor(ALL_ITEMS_SCOPE)).toBeUndefined();
    });

    it("prefills a real shared folder, not the my-items sentinel", () => {
      expect(scopedCollectionIdFor(FOLDER)).toBe(folderId);
      expect(scopedCollectionIdFor(SENTINEL)).toBeUndefined();
      expect(scopedCollectionIdFor(ORG)).toBeUndefined();
    });

    it("defaultCollectionId: only for an org vault whose nav carries one", () => {
      expect(defaultCollectionIdFor(MY_VAULT, nav)).toBeUndefined();
      expect(defaultCollectionIdFor(ORG, nav)).toBe(myItemsId);
      expect(
        defaultCollectionIdFor(
          { type: VaultScopeType.Organization, organizationId: otherOrgId },
          nav,
        ),
      ).toBeUndefined();
    });

    it("shows breadcrumbs only for a shared folder", () => {
      expect(showScopeBreadcrumbs(FOLDER, nav)).toBe(true);
      expect(showScopeBreadcrumbs(ORG, nav)).toBe(false);
      expect(showScopeBreadcrumbs({ ...ORG, collectionId: myItemsId }, nav)).toBe(false);
    });

    it("offers Import and New item everywhere but Trash and Archive", () => {
      expect(showItemCreationFor(ALL_ITEMS_SCOPE)).toBe(true);
      expect(showItemCreationFor(MY_VAULT)).toBe(true);
      expect(showItemCreationFor(ORG)).toBe(true);
      expect(showItemCreationFor(TRASH)).toBe(false);
      expect(showItemCreationFor(ARCHIVE)).toBe(false);
    });

    it("gates the empty-state facts by item creation", () => {
      expect(emptyVaultFacts(TRASH, nav, [])).toEqual({
        organizationName: undefined,
        hasMultipleVaults: false,
        sharedFolderName: undefined,
      });
      expect(emptyVaultFacts(ORG, nav, []).hasMultipleVaults).toBe(true);
      expect(emptyVaultFacts(ORG, nav, []).organizationName).toBe("Acme");
    });
  });

  describe("canCreateCollections", () => {
    const eligible = org(orgId, "Acme", { canCreateNewCollections: true });

    it("is false with no organizations or none eligible", () => {
      expect(canCreateCollectionsFor(ALL_ITEMS_SCOPE, [])).toBe(false);
      expect(canCreateCollectionsFor(ALL_ITEMS_SCOPE, [org(orgId, "Acme")])).toBe(false);
    });

    it("is true when an organization allows it", () => {
      expect(canCreateCollectionsFor(ALL_ITEMS_SCOPE, [eligible])).toBe(true);
      expect(canCreateCollectionsFor(ORG, [eligible])).toBe(true);
    });

    it("is false for a provider user", () => {
      expect(
        canCreateCollectionsFor(ALL_ITEMS_SCOPE, [
          org(orgId, "Acme", { canCreateNewCollections: true, isProviderUser: true }),
        ]),
      ).toBe(false);
    });

    it("is false for My vault, Trash and Archive", () => {
      for (const scope of [MY_VAULT, TRASH, ARCHIVE]) {
        expect(canCreateCollectionsFor(scope, [eligible])).toBe(false);
      }
    });
  });

  describe("batch bar", () => {
    const collections = [collection(folderId, orgId)];

    it("feeds the vault context with the unscoped collections", () => {
      expect(vaultNextBatchConfig(collections, true, ALL_ITEMS_SCOPE)).toEqual({
        isOrgVault: false,
        allCollections: collections,
        hasCiphers: true,
        inTrash: false,
        activeCollectionId: undefined,
      });
    });

    it("reports trash", () => {
      expect(vaultNextBatchConfig([], false, TRASH).inTrash).toBe(true);
    });

    it("names the drilled-into folder, and none for a whole vault or the sentinel", () => {
      expect(vaultNextBatchConfig(collections, true, FOLDER).activeCollectionId).toBe(folderId);
      expect(vaultNextBatchConfig(collections, true, ORG).activeCollectionId).toBeUndefined();
      expect(vaultNextBatchConfig(collections, true, SENTINEL).activeCollectionId).toBeUndefined();
    });

    it("keys the selection by type and organization", () => {
      expect(selectionScopeKey(ORG)).toBe(selectionScopeKey(FOLDER));
      expect(selectionScopeKey(ORG)).not.toBe(selectionScopeKey(MY_VAULT));
    });
  });

  describe("toolbar", () => {
    it("offers only items from the empty state", () => {
      expect(addItemDialogData("empty", true)).toEqual({
        canCreateCipher: true,
        canCreateSshKey: true,
        canCreateFolder: false,
        canCreateCollection: false,
      });
    });

    it("adds folders and allowed collections from the toolbar", () => {
      expect(addItemDialogData("toolbar", true)).toMatchObject({
        canCreateFolder: true,
        canCreateCollection: true,
      });
      expect(addItemDialogData("toolbar", false).canCreateCollection).toBe(false);
    });

    it("defaults the collection org to the scoped one, else the first eligible by name", () => {
      const byName = (a: Organization, b: Organization) => a.name.localeCompare(b.name);
      const orgs = [
        org(otherOrgId, "Zeta", { canCreateNewCollections: true }),
        org(orgId, "Acme", { canCreateNewCollections: true }),
      ];
      expect(addCollectionOrganizationId(orgs, otherOrgId, byName)).toBe(otherOrgId);
      expect(addCollectionOrganizationId(orgs, undefined, byName)).toBe(orgId);
      expect(addCollectionOrganizationId([org(orgId, "Acme")], orgId, byName)).toBeUndefined();
    });

    it("keys a deep link by item and action", () => {
      expect(deepLinkKey({ cipherId: "c" as CipherId, action: "edit" })).toBe("c:edit");
    });
  });
});
