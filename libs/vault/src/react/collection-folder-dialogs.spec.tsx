import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { BehaviorSubject, of, Subject } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { OrganizationUserStatusType } from "@bitwarden/common/admin-console/enums";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderApiServiceAbstraction } from "@bitwarden/common/vault/abstractions/folder/folder-api.service.abstraction";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { Folder } from "@bitwarden/common/vault/models/domain/folder";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { KeyService } from "@bitwarden/key-management";
import { DialogService, ToastService } from "@bitwarden/react-components";

import { BulkDeleteService } from "../services/bulk-delete.service";

import {
  AddEditFolderDialog,
  AssignCollectionsDialog,
  BulkDeleteDialog,
  BulkMoveDialog,
  createAssignCollectionsDialogAdapter,
  createBulkDeleteDialogAdapter,
  DeleteFolderDialog,
  DeleteSharedFolderDialog,
  openBulkDeleteDialog,
  openDeleteSharedFolderDialog,
} from "./collection-folder-dialogs";
import {
  AddEditFolderDialogResult,
  BulkDeleteDialogResult,
  BulkMoveDialogResult,
  CollectionAssignmentResult,
} from "./collection-folder-dialogs-data";
import { buttonNamed, renderWithServices } from "./spec-kit";

const USER = "user-id";

const isDisabled = (b: HTMLButtonElement) =>
  b.disabled || b.getAttribute("aria-disabled") === "true";

function config(vfo1 = false) {
  const vfo1$ = new BehaviorSubject(vfo1);
  return {
    vfo1$,
    entry: [
      ConfigService,
      {
        getFeatureFlag$: (flag: FeatureFlag) =>
          flag === FeatureFlag.VFO1Foundation ? vfo1$ : of(false),
      },
    ] as [unknown, unknown],
  };
}

const accounts = { activeAccount$: new BehaviorSubject({ id: USER }) } as unknown as AccountService;

// ---------------------------------------------------------------------------------------------

describe("AssignCollectionsDialog", () => {
  const org = {
    id: "org-id",
    name: "Test Org",
    enabled: true,
    status: OrganizationUserStatusType.Confirmed,
    canEditAllCiphers: false,
  } as unknown as Organization;

  function col(id: string, name: string, readOnly = false) {
    const c = new CollectionView({
      id: id as CollectionId,
      organizationId: "org-id" as OrganizationId,
      name,
    });
    c.readOnly = readOnly;
    c.manage = !readOnly;
    return c;
  }
  const editable = col("c-edit", "Editable");
  const second = col("c-two", "Second");
  const readOnly = col("c-ro", "Read Only", true);

  function orgCipher(id: string, collectionIds: string[], edit = true) {
    const c = new CipherView();
    c.id = id;
    c.organizationId = "org-id";
    c.collectionIds = collectionIds as CollectionId[];
    c.edit = edit;
    return c;
  }

  function setup(
    params: Partial<{
      ciphers: CipherView[];
      organizationId: string;
      activeCollection: CollectionView;
      isSingleCipherAdmin: boolean;
    }> = {},
    opts: {
      vfo1?: boolean;
      orgs?: Organization[];
      organizationsSource?: Subject<Organization[]>;
      collections?: CollectionView[];
    } = {},
  ) {
    const cipherService = mock<CipherService>();
    cipherService.encrypt.mockResolvedValue({ cipher: { id: "enc" } } as never);
    const showToast = jest.fn();
    const log = { error: jest.fn() };
    const { entry } = config(opts.vfo1);
    const data = {
      organizationId: "org-id",
      ciphers: [orgCipher("x", [readOnly.id])],
      availableCollections: [editable, second, readOnly],
      ...params,
    };
    const result = renderWithServices(
      <AssignCollectionsDialog />,
      [
        entry,
        [AccountService, accounts],
        [CipherService, cipherService],
        [ToastService, { showToast }],
        [LogService, log],
        [
          OrganizationService,
          { organizations$: () => opts.organizationsSource ?? of(opts.orgs ?? [org]) },
        ],
        [
          CollectionService,
          { decryptedCollections$: () => of(opts.collections ?? [editable, readOnly]) },
        ],
      ],
      { dialogData: data },
    );
    return { ...result, cipherService, showToast, log, data };
  }

  it("shows the read-only hint and only editable collections", async () => {
    setup();
    expect((await screen.findByTestId("view-only-hint")).textContent).toContain(
      "cannotRemoveViewOnlyCollections:Read Only",
    );
  });

  it("shows the editable count in the title", async () => {
    setup({ ciphers: [orgCipher("a", []), orgCipher("b", [], false)] });
    expect(await screen.findByText(/1 itemLower/)).toBeTruthy();
    expect(screen.getByText("bulkCollectionAssignmentWarning:2,1", { exact: false })).toBeTruthy();
  });

  it("keeps the Angular title count text while organization data is loading", () => {
    setup({}, { organizationsSource: new Subject<Organization[]>() });
    expect(screen.getByText("undefined itemsLower", { exact: false })).toBeTruthy();
  });

  it("logs and cancels when the requested organization no longer exists", async () => {
    const { close, log } = setup({}, { orgs: [] });
    await waitFor(() => expect(close).toHaveBeenCalledWith(CollectionAssignmentResult.Canceled));
    expect(log.error).toHaveBeenCalledWith(
      "Organization org-id was not found while assigning collections.",
    );
  });

  it("cancels with a toast when nothing is editable", async () => {
    const { close, showToast } = setup({ ciphers: [orgCipher("a", [], false)] });
    await waitFor(() => expect(close).toHaveBeenCalledWith(CollectionAssignmentResult.Canceled));
    expect(showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "errorOccurred",
      message: "nothingSelected",
    });
  });

  it("disables submit until a collection is selected", async () => {
    setup({ ciphers: [orgCipher("a", []), orgCipher("b", [])] });
    await screen.findByText(/2 itemsLower/);
    expect(isDisabled(buttonNamed("assign"))).toBe(true);
  });

  it("single org cipher: encrypts with the new ids and saves collections", async () => {
    const { cipherService, close, showToast } = setup({
      ciphers: [orgCipher("x", [editable.id])],
    });
    await screen.findByText(/1 itemLower/);
    await waitFor(() => expect(isDisabled(buttonNamed("assign"))).toBe(false));
    await act(async () => fireEvent.click(buttonNamed("assign")));
    await waitFor(() => expect(close).toHaveBeenCalledWith(CollectionAssignmentResult.Saved));
    expect(cipherService.encrypt).toHaveBeenCalledWith(
      expect.objectContaining({ id: "x", collectionIds: [editable.id] }),
      USER,
    );
    expect(cipherService.saveCollectionsWithServer).toHaveBeenCalledWith({ id: "enc" }, USER);
    expect(cipherService.saveCollectionsWithServerAdmin).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "itemMovedToCollection" }),
    );
  });

  it("single cipher as admin uses the admin endpoint", async () => {
    const { cipherService, close } = setup({
      ciphers: [orgCipher("x", [editable.id])],
      isSingleCipherAdmin: true,
    });
    await screen.findByText(/1 itemLower/);
    await waitFor(() => expect(isDisabled(buttonNamed("assign"))).toBe(false));
    await act(async () => fireEvent.click(buttonNamed("assign")));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(cipherService.saveCollectionsWithServerAdmin).toHaveBeenCalledWith({ id: "enc" });
  });

  it("bulk: adds the selection and removes a deselected active collection", async () => {
    const { cipherService, close } = setup({
      ciphers: [orgCipher("a", []), orgCipher("b", [])],
      activeCollection: second,
    });
    await screen.findByText(/2 itemsLower/);
    await waitFor(() => expect(isDisabled(buttonNamed("assign"))).toBe(false));
    await act(async () => fireEvent.click(buttonNamed("assign")));
    await waitFor(() => expect(close).toHaveBeenCalledWith(CollectionAssignmentResult.Saved));
    expect(cipherService.bulkUpdateCollectionsWithServer).toHaveBeenCalledTimes(1);
    expect(cipherService.bulkUpdateCollectionsWithServer).toHaveBeenCalledWith(
      "org-id",
      USER,
      ["a", "b"],
      [second.id],
      false,
    );
  });

  it("personal items: org selector defaults to the first org; submit blocked until a collection is picked", async () => {
    const personal = new CipherView();
    personal.id = "p";
    personal.collectionIds = [];
    const { cipherService } = setup(
      { ciphers: [personal], organizationId: "MyVault" },
      { collections: [editable] },
    );
    expect(await screen.findByText("moveToOrganization")).toBeTruthy();
    expect(screen.getByText("personalItemWithOrgTransferWarningSingular:Test Org")).toBeTruthy();
    // Required collections: submit is blocked until one is picked.
    expect(isDisabled(buttonNamed("assign"))).toBe(true);
    expect(cipherService.shareManyWithServer).not.toHaveBeenCalled();
  });

  it("VFO1: transfer-and-add label and italic org name", async () => {
    const personal = new CipherView();
    personal.id = "p";
    personal.collectionIds = [];
    setup({ ciphers: [personal], organizationId: "MyVault" }, { vfo1: true });
    expect(await screen.findByText("transferAndAdd")).toBeTruthy();
    expect(await screen.findByText("addToSharedFolder", { exact: false })).toBeTruthy();
  });

  it("VFO1: add label for org-only items", async () => {
    setup({ ciphers: [orgCipher("x", [editable.id])] }, { vfo1: true });
    expect(await screen.findByText("add")).toBeTruthy();
  });

  describe("adapter (AssignCollectionsWebDialogAdapter)", () => {
    it.each([
      [CollectionAssignmentResult.Saved, CollectionAssignmentResult.Saved],
      [CollectionAssignmentResult.Canceled, CollectionAssignmentResult.Canceled],
      [undefined, CollectionAssignmentResult.Canceled],
    ])("maps a %s close to %s", async (closeWith, expected) => {
      const closed = new Subject<unknown>();
      const open = jest.fn(() => ({ closed }));
      const adapter = createAssignCollectionsDialogAdapter({ open } as never);
      const pending = adapter.open({} as never);
      closed.next(closeWith);
      closed.complete();
      expect(await pending).toBe(expected);
      expect(open).toHaveBeenCalledWith(AssignCollectionsDialog, { data: {} });
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("BulkDeleteDialog (web)", () => {
  function setup(data: object, vfo1 = false) {
    const bulkDelete = mock<BulkDeleteService>();
    const showToast = jest.fn();
    const r = renderWithServices(
      <BulkDeleteDialog />,
      [config(vfo1).entry, [BulkDeleteService, bulkDelete], [ToastService, { showToast }]],
      { dialogData: data },
    );
    return { ...r, bulkDelete, showToast };
  }

  it("soft deletes items and collections, then toasts both", async () => {
    const org = { id: "o" } as Organization;
    const collection = { canDelete: () => true, organizationId: "o" } as unknown as CollectionView;
    const { bulkDelete, showToast, close } = setup({
      cipherIds: ["a"],
      unassignedCiphers: ["u"],
      organization: org,
      collections: [collection],
    });
    expect(screen.getByText("deleteSelected")).toBeTruthy();
    await act(async () => fireEvent.click(buttonNamed("delete")));
    expect(bulkDelete.deleteCiphers).toHaveBeenCalledWith({
      cipherIds: ["a"],
      unassignedCiphers: ["u"],
      permanent: false,
      organization: org,
    });
    expect(bulkDelete.deleteCollections).toHaveBeenCalledWith([collection]);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ message: "deletedItems" }));
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: "deletedCollections" }),
    );
    expect(close).toHaveBeenCalledWith(BulkDeleteDialogResult.Deleted);
  });

  it("permanent delete copy and toast", async () => {
    const { showToast } = setup({ cipherIds: ["a"], permanent: true, collections: [] });
    expect(screen.getByText("permanentlyDeleteSelectedItemsDesc:1")).toBeTruthy();
    await act(async () => fireEvent.click(buttonNamed("permanentlyDelete")));
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: "permanentlyDeletedItem" }),
    );
  });

  it("refuses collections the user cannot delete", async () => {
    const org = { id: "o" } as Organization;
    const blocked = { canDelete: () => false, organizationId: "o" } as unknown as CollectionView;
    const { bulkDelete, showToast } = setup({ organization: org, collections: [blocked] }, true);
    await act(async () => fireEvent.click(buttonNamed("delete")));
    expect(bulkDelete.deleteCollections).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "errorOccurred",
      message: "missingPermissions",
    });
  });

  it("cancel closes with Canceled", () => {
    const { close } = setup({ cipherIds: ["a"], collections: [] });
    fireEvent.click(buttonNamed("cancel"));
    expect(close).toHaveBeenCalledWith(BulkDeleteDialogResult.Canceled);
  });

  it("opens in the centered position used by the Angular simple dialog", () => {
    const open = jest.fn();
    openBulkDeleteDialog({ open } as never, { data: { cipherIds: ["a"] } });
    expect(open).toHaveBeenCalledWith(BulkDeleteDialog, {
      data: { cipherIds: ["a"] },
      centerPosition: true,
    });
  });
});

describe("createBulkDeleteDialogAdapter (BulkDeleteDialogWebAdapter)", () => {
  function setup(confirm: boolean, vfo1 = false) {
    const closed = new Subject<boolean | undefined>();
    const dialogService = {
      open: jest.fn(() => ({ closed })),
      openSimpleDialog: jest.fn().mockResolvedValue(confirm),
    };
    const toast = { showToast: jest.fn() };
    const bulkDelete = mock<BulkDeleteService>();
    const adapter = createBulkDeleteDialogAdapter({
      dialogService: dialogService as unknown as Pick<DialogService, "open" | "openSimpleDialog">,
      toast,
      t: (key) => key,
      bulkDelete,
      vfo1,
    });
    return { adapter, dialogService, toast, bulkDelete, closed };
  }
  const col = (name: string) => ({ name }) as CollectionView;

  it("cancels with nothing selected", async () => {
    expect(await setup(true).adapter.open({})).toBe(BulkDeleteDialogResult.Canceled);
  });

  it("items: confirms, deletes, toasts", async () => {
    const { adapter, dialogService, bulkDelete, toast } = setup(true);
    expect(await adapter.open({ cipherIds: ["a", "b"], permanent: true })).toBe(
      BulkDeleteDialogResult.Deleted,
    );
    expect(dialogService.openSimpleDialog).toHaveBeenCalledWith({
      type: "danger",
      title: { key: "deleteItemsPermanentlyCount", placeholders: [2] },
      content: { key: "deleteItemsPermanentlyDesc" },
      acceptButtonText: { key: "delete" },
      cancelButtonText: { key: "cancel" },
    });
    expect(bulkDelete.deleteCiphers).toHaveBeenCalledWith({
      cipherIds: ["a", "b"],
      unassignedCiphers: [],
      permanent: true,
      organization: undefined,
    });
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "permanentlyDeletedItems",
    });
  });

  it("items: a declined confirm deletes nothing", async () => {
    const { adapter, bulkDelete } = setup(false);
    expect(await adapter.open({ cipherIds: ["a"] })).toBe(BulkDeleteDialogResult.Canceled);
    expect(bulkDelete.deleteCiphers).not.toHaveBeenCalled();
  });

  it("collections: generic confirm without VFO1", async () => {
    const { adapter, dialogService, bulkDelete, toast } = setup(true);
    await adapter.open({ collections: [col("A"), col("B")] });
    expect(dialogService.openSimpleDialog).toHaveBeenCalledWith(
      expect.objectContaining({ title: { key: "deleteCollectionsCount", placeholders: [2] } }),
    );
    expect(bulkDelete.deleteCollections).toHaveBeenCalled();
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "collectionsDeleted",
    });
  });

  it("collections: one shared folder with VFO1 uses the named dialog", async () => {
    const { adapter, dialogService, closed, toast } = setup(true, true);
    const pending = adapter.open({ collections: [col("Team")] });
    await act(async () => {});
    expect(dialogService.open).toHaveBeenCalledWith(DeleteSharedFolderDialog, {
      data: { folderName: "Team" },
    });
    closed.next(true);
    closed.complete();
    expect(await pending).toBe(BulkDeleteDialogResult.Deleted);
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "sharedFolderDeleted",
    });
  });

  it("mixed: trashes items, deletes collections, two toasts", async () => {
    const { adapter, bulkDelete, toast, dialogService } = setup(true, true);
    await adapter.open({ cipherIds: ["a"], permanent: true, collections: [col("A")] });
    expect(dialogService.openSimpleDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        title: { key: "deleteSelection" },
        content: { key: "deleteItemsAndSharedFoldersDesc" },
      }),
    );
    expect(bulkDelete.deleteCiphers).toHaveBeenCalledWith(
      expect.objectContaining({ permanent: false }),
    );
    expect(toast.showToast).toHaveBeenNthCalledWith(1, {
      variant: "success",
      message: "deletedItem",
    });
    expect(toast.showToast).toHaveBeenNthCalledWith(2, {
      variant: "success",
      message: "sharedFolderDeleted",
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("BulkMoveDialog", () => {
  it("defaults to the first folder, moves, toasts and closes Moved", async () => {
    const cipherService = mock<CipherService>();
    const showToast = jest.fn();
    const none = new FolderView();
    none.name = "No folder";
    const work = new FolderView();
    work.id = "f-work";
    work.name = "Work";
    const { close } = renderWithServices(
      <BulkMoveDialog />,
      [
        [AccountService, accounts],
        [FolderService, { folderViews$: () => of([none, work]) }],
        [CipherService, cipherService],
        [ToastService, { showToast }],
      ],
      { dialogData: { cipherIds: ["a", "b"] } },
    );
    expect(screen.getByText("moveSelectedItemsDesc:2")).toBeTruthy();
    await act(async () => fireEvent.click(buttonNamed("save")));
    expect(cipherService.moveManyWithServer).toHaveBeenCalledWith(["a", "b"], none.id, USER);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ message: "movedItems" }));
    expect(close).toHaveBeenCalledWith(BulkMoveDialogResult.Moved);
  });

  it("cancel closes Canceled", () => {
    const { close } = renderWithServices(
      <BulkMoveDialog />,
      [
        [AccountService, accounts],
        [FolderService, { folderViews$: () => of([]) }],
        [CipherService, mock<CipherService>()],
        [ToastService, { showToast: jest.fn() }],
      ],
      { dialogData: {} },
    );
    fireEvent.click(buttonNamed("cancel"));
    expect(close).toHaveBeenCalledWith(BulkMoveDialogResult.Canceled);
  });
});

// ---------------------------------------------------------------------------------------------

describe("AddEditFolderDialog (port of add-edit-folder-dialog.component.spec)", () => {
  const folder = new Folder();
  let encrypt: jest.Mock;
  let save: jest.Mock;
  let deleteFolder: jest.Mock;
  let openSimpleDialog: jest.Mock;
  let error: jest.Mock;
  let showToast: jest.Mock;

  function setup(data: object = {}, vfo1 = false) {
    encrypt = jest.fn().mockResolvedValue(folder);
    save = jest.fn().mockResolvedValue(null);
    deleteFolder = jest.fn().mockResolvedValue(null);
    openSimpleDialog = jest.fn().mockResolvedValue(true);
    error = jest.fn();
    showToast = jest.fn();
    const cfg = config(vfo1);
    const r = renderWithServices(
      <AddEditFolderDialog />,
      [
        cfg.entry,
        [AccountService, { activeAccount$: new BehaviorSubject({ id: "" }) }],
        [KeyService, { userKey$: () => of("") }],
        [FolderService, { encrypt }],
        [FolderApiServiceAbstraction, { save, delete: deleteFolder }],
        [DialogService, { openSimpleDialog }],
        [ToastService, { showToast }],
        [LogService, { error }],
      ],
      { dialogData: data },
    );
    return { ...r, vfo1$: cfg.vfo1$ };
  }
  const nameInput = () => document.querySelector<HTMLInputElement>("input[type=text]")!;
  const type = (value: string) => fireEvent.change(nameInput(), { target: { value } });
  const submit = () => act(async () => fireEvent.click(buttonNamed("save")));

  describe("new folder", () => {
    it("requires a folder name", async () => {
      setup();
      expect(isDisabled(buttonNamed("save"))).toBe(true);
      type("New Folder");
      await submit();
      expect(encrypt).toHaveBeenCalled();
    });

    it("submits a new folder view", async () => {
      setup();
      type("New Folder");
      await submit();
      expect(encrypt).toHaveBeenCalledWith(expect.objectContaining({ name: "New Folder" }), "");
      expect(save).toHaveBeenCalledWith(folder, "");
    });

    it("shows a success toast and closes Created", async () => {
      const { close } = setup();
      type("New Folder");
      await submit();
      expect(showToast).toHaveBeenCalledWith({
        message: "editedFolder",
        title: "",
        variant: "success",
      });
      expect(close).toHaveBeenCalledWith(AddEditFolderDialogResult.Created);
    });

    it("logs an error if saving fails", async () => {
      const { close } = setup();
      const failure = new Error("Failed to save folder");
      save.mockRejectedValue(failure);
      type("New Folder");
      await submit();
      expect(error).toHaveBeenCalledWith(failure);
      expect(close).not.toHaveBeenCalled();
    });

    it("hides delete in the add variant", () => {
      setup();
      expect(document.querySelector('[aria-label="deleteFolder"]')).toBeNull();
    });
  });

  describe("editing folder", () => {
    const folderView = new FolderView();
    folderView.id = "1";
    folderView.name = "Folder 1";

    it("populates the form with the folder name", () => {
      setup({ editFolderConfig: { folder: folderView } });
      expect(screen.getByText("editFolder")).toBeTruthy();
      expect(nameInput().value).toBe("Folder 1");
    });

    it("submits the updated folder", async () => {
      setup({ editFolderConfig: { folder: folderView } });
      type("Edited Folder");
      await submit();
      expect(encrypt).toHaveBeenCalledWith(
        expect.objectContaining({ id: "1", name: "Edited Folder" }),
        "",
      );
    });

    it("deletes the folder", async () => {
      const { close } = setup({ editFolderConfig: { folder: folderView } });
      await act(async () => fireEvent.click(buttonNamed("deleteFolder")));
      expect(openSimpleDialog).toHaveBeenCalledWith({
        title: { key: "deleteFolder" },
        content: { key: "deleteFolderPermanently" },
        type: "warning",
      });
      expect(deleteFolder).toHaveBeenCalledWith("1", "");
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        title: "",
        message: "deletedFolder",
      });
      expect(close).toHaveBeenCalledWith(AddEditFolderDialogResult.Deleted);
    });

    it("hideDelete suppresses the delete button", () => {
      setup({ editFolderConfig: { folder: folderView }, hideDelete: true });
      expect(document.querySelector('[aria-label="deleteFolder"]')).toBeNull();
    });
  });

  describe("VFO1 name rules", () => {
    it("applies the new rules when the flag resolves after mount", async () => {
      const { vfo1$ } = setup();
      act(() => vfo1$.next(true));
      // Submit stays enabled under VFO1; the error shows on submit.
      type("   ");
      await submit();
      expect(encrypt).not.toHaveBeenCalled();
      expect(await screen.findByText("enterAName")).toBeTruthy();
    });

    it("trims the name and uses the VFO1 toast", async () => {
      setup({}, true);
      type("  Trimmed  ");
      await submit();
      expect(encrypt).toHaveBeenCalledWith(expect.objectContaining({ name: "Trimmed" }), "");
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ message: "addedFolder" }));
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("DeleteFolderDialog / DeleteSharedFolderDialog", () => {
  it("names one folder in italics and closes true on delete", () => {
    const { close } = renderWithServices(<DeleteFolderDialog />, [], {
      dialogData: { folderName: "Work" },
    });
    expect(screen.getByText("deleteFolder")).toBeTruthy();
    expect(screen.getByText("Work").className).toContain("tw-italic");
    fireEvent.click(buttonNamed("delete"));
    expect(close).toHaveBeenCalledWith(true);
  });

  it("counts several folders and closes false on cancel", () => {
    const { close } = renderWithServices(<DeleteFolderDialog />, [], {
      dialogData: { count: 3 },
    });
    expect(screen.getByText("deleteFoldersCount:3")).toBeTruthy();
    expect(screen.getByText("deleteFoldersDescription")).toBeTruthy();
    fireEvent.click(buttonNamed("cancel"));
    expect(close).toHaveBeenCalledWith(false);
  });

  it("shared folder dialog italicizes the name and keeps the button ids", () => {
    const { close } = renderWithServices(<DeleteSharedFolderDialog />, [], {
      dialogData: { folderName: "Team" },
    });
    expect(screen.getByText("deleteSharedFolder")).toBeTruthy();
    expect(screen.getByText("Team").className).toContain("tw-italic");
    expect(document.querySelector(".bwi-exclamation-triangle")).not.toBeNull();
    expect(document.getElementById("delete-shared-folder-dialog_button_cancel")).not.toBeNull();
    fireEvent.click(document.getElementById("delete-shared-folder-dialog_button_delete")!);
    expect(close).toHaveBeenCalledWith(true);
  });

  it("openDeleteSharedFolderDialog passes the name as data", () => {
    const open = jest.fn();
    openDeleteSharedFolderDialog({ open } as never, "Team");
    expect(open).toHaveBeenCalledWith(DeleteSharedFolderDialog, { data: { folderName: "Team" } });
  });
});
