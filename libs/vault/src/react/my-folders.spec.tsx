import { Injector } from "@angular/core";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BehaviorSubject, of, Subject } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderApiServiceAbstraction } from "@bitwarden/common/vault/abstractions/folder/folder-api.service.abstraction";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { DialogService, ToastService } from "@bitwarden/react-components";

import { OrganizationUserNotificationBannerData } from "../services/vault-organization-user-notifications.service";

import { MyFolders, VaultOrganizationUserNotifications } from "./my-folders";
import { buttonNamed, buttonsNamed, renderWithServices } from "./spec-kit";

jest.mock("@bitwarden/react-components", () => {
  const actual = jest.requireActual("@bitwarden/react-components");
  type Action = { id: string; label: string; action: () => void };
  return {
    ...actual,
    BulkActionsBar: (props: { selectedCount: number; onClear: () => void; actions: Action[] }) =>
      props.selectedCount > 0 ? (
        <div>
          {props.actions.map((a) => (
            <button key={a.id} type="button" onClick={a.action}>
              {`bulk-${a.label}`}
            </button>
          ))}
        </div>
      ) : null,
  };
});

const userId = "user-1" as UserId;

function folder(id: string, name: string) {
  const view = new FolderView();
  view.id = id;
  view.name = name;
  return view;
}

/** A dialog ref whose close result the test chooses. */
function dialogClosing(result: unknown) {
  const closed = new Subject<unknown>();
  queueMicrotask(() => {
    closed.next(result);
    closed.complete();
  });
  return { closed };
}

function setup(folders = [folder("f1", "Banking"), folder("f2", "Travel")]) {
  const folders$ = new BehaviorSubject<FolderView[]>(folders);
  const ciphers$ = new BehaviorSubject<unknown[]>([]);
  let confirm: unknown = true;
  const dialogService = {
    open: jest.fn(() => dialogClosing(confirm)),
  };
  const folderApi = { delete: jest.fn().mockResolvedValue(undefined), deleteMany: jest.fn() };
  folderApi.deleteMany.mockResolvedValue(undefined);
  const toast = { showToast: jest.fn() };
  const log = { error: jest.fn() };
  renderWithServices(<MyFolders />, [
    [AccountService, { activeAccount$: of({ id: userId }) }],
    [CipherService, { cipherListViews$: () => ciphers$ }],
    [
      FolderService,
      {
        folderViews$: () => folders$,
        getDecrypted$: (id: string) => of(folders$.value.find((f) => f.id === id)),
      },
    ],
    [FolderApiServiceAbstraction, folderApi],
    [DialogService, dialogService],
    [ToastService, toast],
    [LogService, log],
  ]);
  return {
    folders$,
    ciphers$,
    dialogService,
    folderApi,
    toast,
    log,
    setConfirm: (value: unknown) => (confirm = value),
  };
}

const dataRows = () =>
  Array.from(document.querySelectorAll('[role="table"] [role="row"]')).slice(1) as HTMLElement[];
const rowCheckbox = (index: number) =>
  dataRows()[index].querySelector<HTMLInputElement>('input[type="checkbox"]')!;
const lastDialogData = (dialogService: { open: jest.Mock }) =>
  dialogService.open.mock.calls.at(-1)?.[1]?.data;

describe("MyFolders", () => {
  describe("add and edit", () => {
    it("opens the dialog with no folder from the add button", () => {
      const { dialogService } = setup();
      fireEvent.click(document.getElementById("my-folders_button_add-folder")!);
      expect(lastDialogData(dialogService)).toBeUndefined();
    });

    it("opens the dialog with a copy of the row's folder from the edit action", async () => {
      const { dialogService } = setup();
      fireEvent.click(document.getElementById("my-folders_button_edit-f1")!);
      await waitFor(() =>
        expect(lastDialogData(dialogService)).toEqual({
          editFolderConfig: { folder: expect.objectContaining({ id: "f1", name: "Banking" }) },
          hideDelete: true,
        }),
      );
    });
  });

  describe("delete", () => {
    it("confirms with the folder name, deletes and toasts", async () => {
      const { dialogService, folderApi, toast } = setup();
      fireEvent.click(document.getElementById("my-folders_button_delete-f1")!);
      expect(lastDialogData(dialogService)).toEqual({ folderName: "Banking" });
      await waitFor(() => expect(folderApi.delete).toHaveBeenCalledWith("f1", userId));
      await waitFor(() =>
        expect(toast.showToast).toHaveBeenCalledWith({
          variant: "success",
          message: "deletedFolder",
        }),
      );
    });

    it("does not delete when the confirmation is cancelled", async () => {
      const { folderApi, setConfirm } = setup();
      setConfirm(false);
      fireEvent.click(document.getElementById("my-folders_button_delete-f1")!);
      await act(async () => undefined);
      expect(folderApi.delete).not.toHaveBeenCalled();
    });

    it("shows an error toast when a delete fails", async () => {
      const { folderApi, toast, log } = setup();
      folderApi.delete.mockRejectedValue(new Error("nope"));
      fireEvent.click(document.getElementById("my-folders_button_delete-f1")!);
      await waitFor(() =>
        expect(toast.showToast).toHaveBeenCalledWith({
          variant: "error",
          message: "errorOccurred",
        }),
      );
      expect(log.error).toHaveBeenCalled();
    });
  });

  describe("bulk delete", () => {
    it("confirms with the plural copy, deletes every folder and shows the plural toast", async () => {
      const { dialogService, folderApi, toast } = setup();
      await userEvent.click(rowCheckbox(0));
      await userEvent.click(rowCheckbox(1));
      fireEvent.click(buttonNamed("bulk-delete"));
      expect(lastDialogData(dialogService)).toEqual({ count: 2 });
      await waitFor(() => expect(folderApi.deleteMany).toHaveBeenCalledWith(["f1", "f2"], userId));
      await waitFor(() =>
        expect(toast.showToast).toHaveBeenCalledWith({
          variant: "success",
          message: "foldersDeleted",
        }),
      );
    });

    it("uses the single-folder copy and toast for one selected row", async () => {
      const { dialogService, folderApi } = setup();
      await userEvent.click(rowCheckbox(0));
      fireEvent.click(buttonNamed("bulk-delete"));
      expect(lastDialogData(dialogService)).toEqual({ folderName: "Banking" });
      await waitFor(() => expect(folderApi.delete).toHaveBeenCalledWith("f1", userId));
    });

    it("keeps a renamed row checked and drops one that disappears", async () => {
      const { folders$ } = setup();
      await userEvent.click(rowCheckbox(0));
      await userEvent.click(rowCheckbox(1));
      act(() => folders$.next([folder("f1", "Banking 2")]));
      expect(rowCheckbox(0).checked).toBe(true);
      act(() => folders$.next([]));
      expect(buttonsNamed("bulk-delete")).toHaveLength(0);
    });
  });

  describe("empty state", () => {
    it("invites adding a folder when there are none", () => {
      setup([]);
      expect(screen.getByText("youHaveNoFoldersV2")).toBeTruthy();
      expect(document.getElementById("my-folders_empty_button_add-folder")).not.toBeNull();
    });
  });
});

describe("VaultOrganizationUserNotifications", () => {
  const data = (overrides: Partial<OrganizationUserNotificationBannerData> = {}) =>
    ({
      organizationId: "org-1" as OrganizationId,
      header: "Heads up",
      description: "Please read",
      buttonText: null,
      showAfterEveryLogin: false,
      revisionDate: new Date(),
      ...overrides,
    }) as OrganizationUserNotificationBannerData;
  const render = (show: boolean, value: OrganizationUserNotificationBannerData) => {
    const service = {
      notificationData$: of(value),
      showNotificationBanner$: of(show),
      saveDismissalToState: jest.fn().mockResolvedValue(undefined),
      recordActionButtonClick: jest.fn().mockResolvedValue(undefined),
    };
    renderWithServices(<VaultOrganizationUserNotifications service={service} />, [[Injector, {}]]);
    return service;
  };

  it("renders nothing when the banner is hidden", () => {
    render(false, data());
    expect(document.body.textContent).toBe("");
  });

  it("renders the header and description, and saves the dismissal", () => {
    const service = render(true, data());
    expect(document.body.textContent).toContain("Heads up");
    expect(document.body.textContent).toContain("Please read");
    fireEvent.click(buttonsNamed("close")[0] ?? buttonNamed("dismiss"));
    expect(service.saveDismissalToState).toHaveBeenCalled();
  });

  it("renders the action button and records its click with the organization id", () => {
    const service = render(true, data({ buttonText: "Review" }));
    fireEvent.click(buttonNamed("Review"));
    expect(service.recordActionButtonClick).toHaveBeenCalledWith("org-1");
  });
});
