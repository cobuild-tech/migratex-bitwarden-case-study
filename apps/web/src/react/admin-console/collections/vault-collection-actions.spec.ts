import { mock, MockProxy } from "jest-mock-extended";
import { BehaviorSubject, of, Subject } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { CollectionAdminView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { DialogService, ToastService } from "@bitwarden/react-components";

import {
  CollectionDialogAction,
  CollectionDialogResult,
  CollectionDialogTabType,
} from "./collection-dialog";
import { createVaultCollectionActions, VaultCollectionActions } from "./vault-collection-actions";

const USER_ID = "user-1" as UserId;
const ORG_ID = "org-1" as OrganizationId;

function buildOrg(overrides: Partial<Organization> = {}): Organization {
  return {
    id: ORG_ID,
    canEditAnyCollection: true,
    canEditAllCiphers: true,
    ...overrides,
  } as Organization;
}

function buildCollection(overrides: Partial<CollectionAdminView> = {}): CollectionAdminView {
  return {
    id: "col-1" as CollectionId,
    name: "Test Collection",
    organizationId: ORG_ID,
    unmanaged: false,
    canDelete: jest.fn().mockReturnValue(true),
    canEdit: jest.fn().mockReturnValue(true),
    ...overrides,
  } as unknown as CollectionAdminView;
}

function buildTreeNode(
  collection: CollectionAdminView,
  parent: TreeNode<CollectionAdminView> | null = null,
): TreeNode<CollectionAdminView> {
  return new TreeNode<CollectionAdminView>(collection, parent, collection.name);
}

// Port of vault-collection-actions.service.spec.ts. The React factory gets the dialog opener and
// navigation injected, so `openCollectionDialog` resolves to the close result and `navigate`
// receives the query params (the router's merge + replaceUrl are the page's job).
describe("createVaultCollectionActions", () => {
  let service: VaultCollectionActions;
  let apiService: MockProxy<ApiService>;
  let collectionService: MockProxy<CollectionService>;
  let cipherService: MockProxy<CipherService>;
  let dialogService: MockProxy<DialogService>;
  let toastService: MockProxy<ToastService>;
  let logService: MockProxy<LogService>;
  let i18nService: MockProxy<I18nService>;
  let openCollectionDialog: jest.Mock;
  let navigate: jest.Mock;

  let selectedCollection$: BehaviorSubject<TreeNode<CollectionAdminView> | undefined>;
  let messageSubject: Subject<{ command: string; [key: string]: unknown }>;
  let refreshEmitted: boolean;
  let vfo1Enabled: boolean;

  const organization = buildOrg();

  beforeEach(() => {
    apiService = mock<ApiService>();
    collectionService = mock<CollectionService>();
    cipherService = mock<CipherService>();
    dialogService = mock<DialogService>();
    toastService = mock<ToastService>();
    logService = mock<LogService>();
    i18nService = mock<I18nService>();
    openCollectionDialog = jest.fn();
    navigate = jest.fn();
    vfo1Enabled = false;

    i18nService.t.mockImplementation((key: string) => key);
    apiService.deleteCollection.mockResolvedValue(undefined);
    collectionService.delete.mockResolvedValue(undefined);
    cipherService.clear.mockResolvedValue(undefined);

    selectedCollection$ = new BehaviorSubject<TreeNode<CollectionAdminView> | undefined>(undefined);
    messageSubject = new Subject();

    service = createVaultCollectionActions({
      api: apiService,
      collectionService,
      cipherService,
      dialogs: dialogService,
      toast: toastService,
      log: logService,
      i18n: i18nService,
      userId$: of(USER_ID),
      organization$: of(organization),
      selectedCollection$,
      vfo1: () => vfo1Enabled,
      messages$: messageSubject.asObservable(),
      openCollectionDialog,
      navigate,
    });

    refreshEmitted = false;
    service.refresh$.subscribe(() => {
      refreshEmitted = true;
    });
  });

  afterEach(() => service.dispose());

  describe("addCollection", () => {
    it("opens the collection dialog with organization and parent collection params", async () => {
      const parent = buildCollection({ id: "parent-col" as CollectionId });
      selectedCollection$.next(buildTreeNode(parent));

      openCollectionDialog.mockResolvedValue(undefined);

      await service.addCollection();

      expect(openCollectionDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: ORG_ID,
          parentCollectionId: "parent-col",
          isAdminConsoleActive: true,
        }),
      );
    });

    it("emits on refresh$ when dialog action is Saved", async () => {
      openCollectionDialog.mockResolvedValue({
        action: CollectionDialogAction.Saved,
        collection: buildCollection(),
      } as CollectionDialogResult);

      await service.addCollection();

      expect(refreshEmitted).toBe(true);
    });

    it("emits on refresh$ when dialog action is Deleted", async () => {
      openCollectionDialog.mockResolvedValue({
        action: CollectionDialogAction.Deleted,
        collection: buildCollection(),
      } as CollectionDialogResult);

      await service.addCollection();

      expect(refreshEmitted).toBe(true);
    });

    it("does not emit on refresh$ when dialog is cancelled", async () => {
      openCollectionDialog.mockResolvedValue(undefined);

      await service.addCollection();

      expect(refreshEmitted).toBe(false);
    });
  });

  describe("editCollection", () => {
    it("opens the dialog with the collection and organization params", async () => {
      const collection = buildCollection();
      openCollectionDialog.mockResolvedValue(undefined);

      await service.editCollection(collection, CollectionDialogTabType.Info, false);

      expect(openCollectionDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          collectionId: collection.id,
          organizationId: ORG_ID,
          initialTab: CollectionDialogTabType.Info,
          readonly: false,
          isAdminConsoleActive: true,
        }),
      );
    });

    it("emits on refresh$ when dialog action is Saved", async () => {
      openCollectionDialog.mockResolvedValue({
        action: CollectionDialogAction.Saved,
        collection: buildCollection(),
      } as CollectionDialogResult);

      await service.editCollection(buildCollection(), CollectionDialogTabType.Info, false);

      expect(refreshEmitted).toBe(true);
    });

    it("emits on refresh$ when dialog action is Deleted", async () => {
      openCollectionDialog.mockResolvedValue({
        action: CollectionDialogAction.Deleted,
        collection: buildCollection(),
      } as CollectionDialogResult);

      await service.editCollection(buildCollection(), CollectionDialogTabType.Info, false);

      expect(refreshEmitted).toBe(true);
    });

    it("navigates away when the deleted collection was the currently selected one", async () => {
      const collection = buildCollection({ id: "target-col" as CollectionId });
      const parentCol = buildCollection({ id: "parent-col" as CollectionId });
      const parentNode = buildTreeNode(parentCol);
      selectedCollection$.next(buildTreeNode(collection, parentNode));

      openCollectionDialog.mockResolvedValue({
        action: CollectionDialogAction.Deleted,
        collection: buildCollection(),
      } as CollectionDialogResult);

      await service.editCollection(collection, CollectionDialogTabType.Info, false);

      expect(navigate).toHaveBeenCalledWith(
        { collectionId: "parent-col", sharedFolderId: null },
        {
          replaceUrl: true,
        },
      );
    });

    it("navigates using sharedFolderId and nulls collectionId when VFO1 is enabled", async () => {
      vfo1Enabled = true;
      const collection = buildCollection({ id: "target-col" as CollectionId });
      const parentCol = buildCollection({ id: "parent-col" as CollectionId });
      const parentNode = buildTreeNode(parentCol);
      selectedCollection$.next(buildTreeNode(collection, parentNode));

      openCollectionDialog.mockResolvedValue({
        action: CollectionDialogAction.Deleted,
        collection: buildCollection(),
      } as CollectionDialogResult);

      await service.editCollection(collection, CollectionDialogTabType.Info, false);

      expect(navigate).toHaveBeenCalledWith(
        { sharedFolderId: "parent-col", collectionId: null },
        {
          replaceUrl: true,
        },
      );
    });

    it("does not navigate when a different collection was deleted", async () => {
      const collection = buildCollection({ id: "target-col" as CollectionId });
      const otherCollection = buildCollection({ id: "other-col" as CollectionId });
      selectedCollection$.next(buildTreeNode(otherCollection));

      openCollectionDialog.mockResolvedValue({
        action: CollectionDialogAction.Deleted,
        collection: buildCollection(),
      } as CollectionDialogResult);

      await service.editCollection(collection, CollectionDialogTabType.Info, false);

      expect(navigate).not.toHaveBeenCalled();
    });

    it("does not navigate when the dialog action is Saved (not Deleted)", async () => {
      const collection = buildCollection({ id: "target-col" as CollectionId });
      selectedCollection$.next(buildTreeNode(collection));

      openCollectionDialog.mockResolvedValue({
        action: CollectionDialogAction.Saved,
        collection: buildCollection(),
      } as CollectionDialogResult);

      await service.editCollection(collection, CollectionDialogTabType.Info, false);

      expect(navigate).not.toHaveBeenCalled();
    });

    it("does not emit on refresh$ when dialog is cancelled", async () => {
      openCollectionDialog.mockResolvedValue(undefined);

      await service.editCollection(buildCollection(), CollectionDialogTabType.Info, false);

      expect(refreshEmitted).toBe(false);
    });
  });

  describe("deleteCollection", () => {
    it("shows permissions error and returns early when collection cannot be deleted", async () => {
      const collection = buildCollection({ canDelete: jest.fn().mockReturnValue(false) });

      await service.deleteCollection(collection);

      expect(toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "error" }),
      );
      expect(apiService.deleteCollection).not.toHaveBeenCalled();
    });

    it("returns early without deleting when user cancels the confirmation", async () => {
      const collection = buildCollection();
      dialogService.openSimpleDialog.mockResolvedValue(false);

      await service.deleteCollection(collection);

      expect(apiService.deleteCollection).not.toHaveBeenCalled();
    });

    it("calls deleteCollection on apiService with the correct org and collection ids", async () => {
      const collection = buildCollection();
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await service.deleteCollection(collection);

      expect(apiService.deleteCollection).toHaveBeenCalledWith(ORG_ID, collection.id);
    });

    it("calls collectionService.delete with the collection id", async () => {
      const collection = buildCollection();
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await service.deleteCollection(collection);

      expect(collectionService.delete).toHaveBeenCalledWith([collection.id], USER_ID);
    });

    it("clears the cipher cache after deletion", async () => {
      const collection = buildCollection();
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await service.deleteCollection(collection);

      expect(cipherService.clear).toHaveBeenCalled();
    });

    it("shows a success toast after deletion", async () => {
      const collection = buildCollection();
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await service.deleteCollection(collection);

      expect(toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "success", message: "deletedCollectionId" }),
      );
    });

    it("uses the deleteCollectionConfirmation key when the VFO1 flag is off", async () => {
      const collection = buildCollection();
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await service.deleteCollection(collection);

      expect(dialogService.openSimpleDialog).toHaveBeenCalledWith(
        expect.objectContaining({ content: { key: "deleteCollectionConfirmation" } }),
      );
    });

    it("uses the shared folder confirmation/deleted keys when the VFO1 flag is on", async () => {
      vfo1Enabled = true;
      const collection = buildCollection();
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await service.deleteCollection(collection);

      expect(dialogService.openSimpleDialog).toHaveBeenCalledWith(
        expect.objectContaining({ content: { key: "deleteSharedFolderConfirmation" } }),
      );
      expect(toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "success", message: "deletedSharedFolderId" }),
      );
    });

    it("emits on refresh$ after successful deletion", async () => {
      const collection = buildCollection();
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await service.deleteCollection(collection);

      expect(refreshEmitted).toBe(true);
    });

    it("navigates away when the deleted collection is the currently viewed one", async () => {
      const collection = buildCollection({ id: "target-col" as CollectionId });
      const parentCol = buildCollection({ id: "parent-col" as CollectionId });
      const parentNode = buildTreeNode(parentCol);
      selectedCollection$.next(buildTreeNode(collection, parentNode));
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await service.deleteCollection(collection);

      expect(navigate).toHaveBeenCalledWith(
        { collectionId: "parent-col", sharedFolderId: null },
        {
          replaceUrl: true,
        },
      );
    });

    it("navigates using sharedFolderId and nulls collectionId when VFO1 is enabled", async () => {
      vfo1Enabled = true;
      const collection = buildCollection({ id: "target-col" as CollectionId });
      const parentCol = buildCollection({ id: "parent-col" as CollectionId });
      const parentNode = buildTreeNode(parentCol);
      selectedCollection$.next(buildTreeNode(collection, parentNode));
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await service.deleteCollection(collection);

      expect(navigate).toHaveBeenCalledWith(
        { sharedFolderId: "parent-col", collectionId: null },
        {
          replaceUrl: true,
        },
      );
    });

    it("does not navigate when a different collection is currently viewed", async () => {
      const collection = buildCollection({ id: "target-col" as CollectionId });
      const otherCol = buildCollection({ id: "other-col" as CollectionId });
      selectedCollection$.next(buildTreeNode(otherCol));
      dialogService.openSimpleDialog.mockResolvedValue(true);

      await service.deleteCollection(collection);

      expect(navigate).not.toHaveBeenCalled();
    });

    it("logs an error and does not emit on refresh$ when deletion throws", async () => {
      const collection = buildCollection();
      dialogService.openSimpleDialog.mockResolvedValue(true);
      apiService.deleteCollection.mockRejectedValue(new Error("server error"));

      await service.deleteCollection(collection);

      expect(logService.error).toHaveBeenCalled();
      expect(refreshEmitted).toBe(false);
    });
  });

  describe("sync listener", () => {
    it("emits on refresh$ when a successful syncCompleted message is received", () => {
      messageSubject.next({ command: "syncCompleted", successfully: true });

      expect(refreshEmitted).toBe(true);
    });

    it("does not emit on refresh$ when syncCompleted has successfully=false", () => {
      messageSubject.next({ command: "syncCompleted", successfully: false });

      expect(refreshEmitted).toBe(false);
    });

    it("does not emit on refresh$ for unrelated commands", () => {
      messageSubject.next({ command: "loggedIn" });

      expect(refreshEmitted).toBe(false);
    });
  });

  describe("dispose", () => {
    it("stops listening for sync messages", () => {
      service.dispose();
      messageSubject.next({ command: "syncCompleted", successfully: true });

      expect(refreshEmitted).toBe(false);
    });
  });

  describe("editCollection params", () => {
    it("passes access tab, read-only, unmanaged and the initial permission through", async () => {
      openCollectionDialog.mockResolvedValue(undefined);
      const collection = buildCollection({ unmanaged: true });

      await service.editCollection(
        collection,
        CollectionDialogTabType.Access,
        true,
        "manage" as never,
      );

      expect(openCollectionDialog).toHaveBeenCalledWith({
        collectionId: collection.id,
        organizationId: ORG_ID,
        initialTab: CollectionDialogTabType.Access,
        readonly: true,
        isAddAccessCollection: true,
        limitNestedCollections: false,
        isAdminConsoleActive: true,
        initialPermission: "manage",
      });
    });
  });
});
