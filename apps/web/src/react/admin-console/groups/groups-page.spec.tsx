import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of, Subject } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { KeyService } from "@bitwarden/key-management";
import { DialogService, ToastService } from "@bitwarden/react-components";

import { InternalGroupApiService } from "../../../app/admin-console/organizations/core";
import { renderWithServices } from "../../billing/billing-test-utils";

import { GroupAddEditDialog, GroupAddEditDialogResultType } from "./group-add-edit-dialog";
import { GroupsPage } from "./groups-page";

jest.mock("../../web-header", () => ({
  WebHeader: ({ title, children }: { title: string; children?: unknown }) =>
    createElement("header", {}, createElement("h1", {}, title), children as never),
}));

const collectionNames: Record<string, string> = { "c-1": "Zeta", "c-2": "Alpha" };

const group = (id: string, name: string, collections: string[] = []) => ({
  id,
  organizationId: "org-1",
  name,
  collections: collections.map((c) => ({ id: c })),
});

function setup({
  groups = [
    group("g-2", "Sales", ["c-1", "c-2"]),
    group("g-1", "Engineering"),
    group("g-3", "Marketing"),
  ],
  queryParams = {} as Record<string, string>,
  confirm = true,
} = {}) {
  const getAllDetails = jest.fn().mockResolvedValue(groups);
  const deleteGroup = jest.fn().mockResolvedValue(undefined);
  const deleteMany = jest.fn().mockResolvedValue(undefined);
  const groupService = { getAllDetails, delete: deleteGroup, deleteMany };
  const closed = new Subject<unknown>();
  const open = jest.fn().mockReturnValue({ closed });
  const openSimpleDialog = jest.fn().mockResolvedValue(confirm);
  const showToast = jest.fn();
  const getCollections = jest.fn().mockResolvedValue({
    data: Object.keys(collectionNames).map((id) => ({ id, organizationId: "org-1", name: id })),
  });
  const result = renderWithServices(
    createElement(GroupsPage),
    [
      [ApiService, { getCollections }],
      [InternalGroupApiService, groupService],
      [DialogService, { open, openSimpleDialog }],
      [LogService, { error: jest.fn() }],
      [
        CollectionService,
        {
          decryptMany$: (collections: { id: string }[]) =>
            of(collections.map((c) => ({ id: c.id, name: collectionNames[c.id] }))),
        },
      ],
      [ToastService, { showToast }],
      [KeyService, { orgKeys$: () => of({}) }],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [ConfigService, { getFeatureFlag$: () => of(false) }],
    ],
    queryParams,
    { organizationId: "org-1" },
  );
  return {
    ...result,
    getAllDetails,
    deleteGroup,
    deleteMany,
    groupService,
    open,
    closed,
    openSimpleDialog,
    showToast,
  };
}

const bodyRows = () =>
  [...document.querySelectorAll("tbody tr[bitrow]")].map(
    (row) => row.querySelectorAll("td")[1].textContent,
  );

function clickMenuItem(row: number | "header", label: string) {
  const trigger =
    row === "header"
      ? document.querySelector("thead [biticonbutton]")!
      : document.querySelectorAll("tbody tr[bitrow]")[row].querySelector("[biticonbutton]")!;
  fireEvent.click(trigger);
  const item = [...document.querySelectorAll("[bitmenuitem]")].find(
    (el) => el.textContent?.trim() === label,
  )!;
  fireEvent.click(item);
}

describe("GroupsPage", () => {
  it("shows the spinner, then groups sorted by name with sorted collection badges", async () => {
    const { getAllDetails } = setup();
    expect(screen.getByLabelText("loading")).toBeTruthy();
    await waitFor(() => expect(bodyRows()).toEqual(["Engineering", "Marketing", "Sales"]));
    expect(getAllDetails).toHaveBeenCalledWith("org-1");
    const badges = [
      ...document
        .querySelectorAll("tbody tr[bitrow]")[2]
        .querySelectorAll("td")[2]
        .querySelectorAll("[bitbadge]"),
    ].map((b) => b.textContent);
    expect(badges).toEqual(["Alpha", "Zeta"]);
    expect(screen.getByText("groups")).toBeTruthy();
  });

  it("filters by group name only, after the debounce", async () => {
    setup();
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
    const search = document.querySelector<HTMLInputElement>("input[type=search]")!;
    fireEvent.change(search, { target: { value: "alpha" } });
    // Collection names don't match.
    await waitFor(() => expect(screen.getByText("noGroupsInList")).toBeTruthy());
    fireEvent.change(search, { target: { value: "eng" } });
    await waitFor(() => expect(bodyRows()).toEqual(["Engineering"]));
  });

  it("applies the search query parameter", async () => {
    setup({ queryParams: { search: "sales" } });
    await waitFor(() => expect(bodyRows()).toEqual(["Sales"]));
  });

  it("shows the empty message when there are no groups", async () => {
    setup({ groups: [] });
    await waitFor(() => expect(screen.getByText("noGroupsInList")).toBeTruthy());
    expect(document.querySelector("table")).toBeNull();
  });

  it("adds a group and refreshes the list when saved", async () => {
    const { open, closed, getAllDetails, groupService } = setup();
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
    fireEvent.click(screen.getByText("addGroup").closest("button")!);
    // The page hands the dialog its own (module-scoped) service instance.
    expect(open).toHaveBeenCalledWith(GroupAddEditDialog, {
      data: { initialTab: 0, organizationId: "org-1", groupService },
    });
    closed.next(GroupAddEditDialogResultType.Saved);
    closed.complete();
    await waitFor(() => expect(getAllDetails).toHaveBeenCalledTimes(2));
  });

  it("opens the edit dialog on the tab of the clicked cell or menu item", async () => {
    const { open, groupService } = setup();
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
    fireEvent.click(screen.getByText("Engineering"));
    expect(open).toHaveBeenLastCalledWith(GroupAddEditDialog, {
      data: { initialTab: 0, organizationId: "org-1", groupId: "g-1", groupService },
    });
    fireEvent.click(document.querySelectorAll("tbody tr[bitrow]")[2].querySelectorAll("td")[2]);
    expect(open).toHaveBeenLastCalledWith(GroupAddEditDialog, {
      data: { initialTab: 2, organizationId: "org-1", groupId: "g-2", groupService },
    });
    clickMenuItem(1, "members");
    expect(open).toHaveBeenLastCalledWith(GroupAddEditDialog, {
      data: { initialTab: 1, organizationId: "org-1", groupId: "g-3", groupService },
    });
  });

  it("removes the row when the edit dialog deletes the group", async () => {
    const { closed, getAllDetails } = setup();
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
    fireEvent.click(screen.getByText("Marketing"));
    closed.next(GroupAddEditDialogResultType.Deleted);
    closed.complete();
    await waitFor(() => expect(bodyRows()).toEqual(["Engineering", "Sales"]));
    expect(getAllDetails).toHaveBeenCalledTimes(1);
  });

  it("deletes a group from its menu after confirmation", async () => {
    const { deleteGroup, openSimpleDialog, showToast } = setup();
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
    clickMenuItem(0, "delete");
    await waitFor(() => expect(bodyRows()).toEqual(["Marketing", "Sales"]));
    expect(openSimpleDialog).toHaveBeenCalledWith({
      title: "Engineering",
      content: { key: "deleteGroupConfirmation" },
      type: "warning",
    });
    expect(deleteGroup).toHaveBeenCalledWith("org-1", "g-1");
    expect(showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "deletedGroupId:Engineering",
    });
  });

  it("keeps the group when deletion is declined", async () => {
    const { deleteGroup, openSimpleDialog } = setup({ confirm: false });
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
    clickMenuItem(0, "delete");
    await waitFor(() => expect(openSimpleDialog).toHaveBeenCalled());
    expect(deleteGroup).not.toHaveBeenCalled();
    expect(bodyRows()).toHaveLength(3);
  });

  it("bulk deletes every checked group, including ones the search hides", async () => {
    const { deleteMany, openSimpleDialog, showToast } = setup();
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
    // Check Sales by clicking its checkbox cell.
    fireEvent.click(document.querySelectorAll("tbody tr[bitrow]")[2].querySelector("td")!);
    expect(
      document.querySelectorAll<HTMLInputElement>("tbody input[type=checkbox]")[2].checked,
    ).toBe(true);

    // Filter to Engineering and select all visible.
    fireEvent.change(document.querySelector("input[type=search]")!, {
      target: { value: "eng" },
    });
    await waitFor(() => expect(bodyRows()).toEqual(["Engineering"]));
    fireEvent.click(document.querySelector("thead input[type=checkbox]")!);

    clickMenuItem("header", "delete");
    await waitFor(() => expect(deleteMany).toHaveBeenCalledWith("org-1", ["g-2", "g-1"]));
    expect(openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "deleteMultipleGroupsConfirmation", placeholders: ["2"] },
      content: "Sales, Engineering",
      type: "warning",
    });
    expect(showToast).toHaveBeenCalledWith({ variant: "success", message: "deletedManyGroups:2" });
  });

  it("does nothing on bulk delete with nothing checked", async () => {
    const { openSimpleDialog } = setup();
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
    clickMenuItem("header", "delete");
    expect(openSimpleDialog).not.toHaveBeenCalled();
  });
});
