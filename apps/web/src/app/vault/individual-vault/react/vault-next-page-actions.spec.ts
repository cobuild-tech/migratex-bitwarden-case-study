import { of } from "rxjs";

import { CollectionData } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { AddItemDialogResult } from "@bitwarden/vault-react";

import { CollectionDialogAction } from "../../../../react/admin-console/collections/collection-dialog";

import { VaultNextPageActions, VaultNextPageActionsDeps } from "./vault-next-page-actions";

const userId = "user-1" as UserId;
const orgId = "1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c8d" as OrganizationId;
const otherOrgId = "9a8b7c6d-5e4f-4a3b-8c2d-1e2f3a4b5c6d" as OrganizationId;
const folderId = "aaaa2222-bbbb-4ccc-8ddd-eeee11112222" as CollectionId;

const org = (id: OrganizationId, name: string, canCreateNewCollections = true) =>
  ({ id, name, canCreateNewCollections, isProviderUser: false }) as Organization;

function setup(state: Partial<ReturnType<VaultNextPageActionsDeps["state"]>> = {}) {
  const deps = {
    userId$: of(userId),
    state: () => ({
      organizations: [],
      scopedOrganizationId: undefined,
      scopedCollectionId: undefined,
      canCreateCollections: false,
      ...state,
    }),
    addCipher: jest.fn().mockResolvedValue(undefined),
    openAddItemDialog: jest.fn().mockResolvedValue(undefined),
    openFolderDialog: jest.fn(),
    openCollectionDialog: jest.fn().mockResolvedValue(undefined),
    collectionService: { upsert: jest.fn().mockResolvedValue(undefined) },
    compareOrganizations: (a: Organization, b: Organization) => a.name.localeCompare(b.name),
    importUpgrade: jest.fn().mockResolvedValue(false),
    navigateToImport: jest.fn().mockResolvedValue(true),
    openImportDialog: jest.fn(),
  } satisfies VaultNextPageActionsDeps;
  return { deps, actions: new VaultNextPageActions(deps) };
}

describe("VaultNextPageActions", () => {
  describe("adding items", () => {
    it("adds the chosen type, prefilled with the scope", async () => {
      const { deps, actions } = setup({
        scopedOrganizationId: orgId,
        scopedCollectionId: folderId,
      });
      await actions.addCipher(CipherType.Card);
      expect(deps.addCipher).toHaveBeenCalledWith(CipherType.Card, {
        organizationId: orgId,
        collectionId: folderId,
      });
    });

    it("opens the add-item form for the type picked from the dialog", async () => {
      const { deps, actions } = setup({ scopedOrganizationId: orgId });
      deps.openAddItemDialog.mockResolvedValue({
        result: AddItemDialogResult.Cipher,
        cipherType: CipherType.Login,
      });
      await actions.openAddItemDialog("toolbar");
      expect(deps.addCipher).toHaveBeenCalledWith(CipherType.Login, {
        organizationId: orgId,
        collectionId: undefined,
      });
    });

    it("does nothing when the picker is dismissed", async () => {
      const { deps, actions } = setup();
      await actions.openAddItemDialog("empty");
      expect(deps.addCipher).not.toHaveBeenCalled();
    });

    it("offers only items from the empty state, and folders + collections from the toolbar", async () => {
      const { deps, actions } = setup({ canCreateCollections: true });
      await actions.openAddItemDialog("empty");
      expect(deps.openAddItemDialog).toHaveBeenLastCalledWith(
        expect.objectContaining({ canCreateFolder: false, canCreateCollection: false }),
      );
      await actions.openAddItemDialog("toolbar");
      expect(deps.openAddItemDialog).toHaveBeenLastCalledWith(
        expect.objectContaining({ canCreateFolder: true, canCreateCollection: true }),
      );
    });

    it("opens the folder dialog when Folder is picked", async () => {
      const { deps, actions } = setup();
      deps.openAddItemDialog.mockResolvedValue({ result: AddItemDialogResult.Folder });
      await actions.openAddItemDialog("toolbar");
      expect(deps.openFolderDialog).toHaveBeenCalledTimes(1);
    });

    it("opens the collection dialog when Shared folder is picked", async () => {
      const { deps, actions } = setup({ organizations: [org(orgId, "Acme")] });
      deps.openAddItemDialog.mockResolvedValue({ result: AddItemDialogResult.Collection });
      await actions.openAddItemDialog("toolbar");
      expect(deps.openCollectionDialog).toHaveBeenCalledTimes(1);
    });
  });

  describe("addCollection", () => {
    it("does nothing when no organization can create collections", async () => {
      const { deps, actions } = setup({ organizations: [org(orgId, "Acme", false)] });
      await actions.addCollection();
      expect(deps.openCollectionDialog).not.toHaveBeenCalled();
    });

    it("defaults to the scoped organization, with the scoped folder as parent", async () => {
      const { deps, actions } = setup({
        organizations: [org(orgId, "Acme"), org(otherOrgId, "Zeta")],
        scopedOrganizationId: otherOrgId,
        scopedCollectionId: folderId,
      });
      await actions.addCollection();
      expect(deps.openCollectionDialog).toHaveBeenCalledWith({
        organizationId: otherOrgId,
        parentCollectionId: folderId,
        showOrgSelector: true,
        limitNestedCollections: true,
      });
    });

    it("falls back to the first eligible organization", async () => {
      const { deps, actions } = setup({
        organizations: [org(otherOrgId, "Zeta"), org(orgId, "Acme")],
        scopedOrganizationId: "nope" as OrganizationId,
      });
      await actions.addCollection();
      expect(deps.openCollectionDialog).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: orgId }),
      );
    });

    it("upserts a saved collection", async () => {
      const { deps, actions } = setup({ organizations: [org(orgId, "Acme")] });
      deps.openCollectionDialog.mockResolvedValue({
        action: CollectionDialogAction.Saved,
        collection: { id: folderId, organizationId: orgId, name: "F" },
      });
      await actions.addCollection();
      expect(deps.collectionService.upsert).toHaveBeenCalledWith(
        expect.any(CollectionData),
        userId,
      );
    });

    it("does not upsert when dismissed", async () => {
      const { deps, actions } = setup({ organizations: [org(orgId, "Acme")] });
      await actions.addCollection();
      expect(deps.collectionService.upsert).not.toHaveBeenCalled();
    });
  });

  describe("openImport", () => {
    it("opens the legacy dialog with the scope when the flag is off", async () => {
      const { deps, actions } = setup({
        scopedOrganizationId: orgId,
        scopedCollectionId: folderId,
      });
      await actions.openImport();
      expect(deps.openImportDialog).toHaveBeenCalledWith(orgId, folderId);
      expect(deps.navigateToImport).not.toHaveBeenCalled();
    });

    it("passes nothing for the personal vault", async () => {
      const { deps, actions } = setup();
      await actions.openImport();
      expect(deps.openImportDialog).toHaveBeenCalledWith(undefined, undefined);
    });

    it("navigates to the new import page when the flag is on", async () => {
      const { deps, actions } = setup();
      deps.importUpgrade.mockResolvedValue(true);
      await actions.openImport();
      expect(deps.navigateToImport).toHaveBeenCalledTimes(1);
      expect(deps.openImportDialog).not.toHaveBeenCalled();
    });
  });
});
