import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import {
  CollectionAdminService,
  OrganizationUserApiService,
} from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { CollectionAccessSelectionView } from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";

import { renderWithServices } from "../../billing/billing-test-utils";

import {
  GroupAddEditDialog,
  GroupAddEditDialogResultType,
  GroupAddEditTabType,
} from "./group-add-edit-dialog";

const collection = (id: string, name: string, editable = true) => ({
  id,
  name,
  canEditGroupAccess: () => editable,
});

const miniUsers = [
  { id: "ou-me", userId: "user-1", email: "me@x.com", name: "Me", type: 0, status: 2 },
  { id: "ou-2", userId: "user-2", email: "bo@x.com", name: "Bo", type: 2, status: 2 },
];

function setup({
  groupId = undefined as string | undefined,
  initialTab = undefined as number | undefined,
  organization = {
    id: "org-1",
    allowAdminAccessToAllCollectionItems: true,
    canAssignAccessToAnyCollection: true,
  } as Record<string, unknown>,
  group = {
    id: "g-1",
    organizationId: "org-1",
    name: "Engineering",
    externalId: "ext-9",
    collections: [
      new CollectionAccessSelectionView({
        id: "c-1",
        readOnly: false,
        hidePasswords: false,
        manage: false,
      }),
      new CollectionAccessSelectionView({
        id: "c-ro",
        readOnly: true,
        hidePasswords: false,
        manage: false,
      }),
    ],
  } as Record<string, unknown>,
  groupUsers = ["ou-2"],
  confirm = true,
} = {}) {
  const ref = { close: jest.fn().mockResolvedValue(undefined) };
  const groups = {
    get: jest.fn().mockResolvedValue(group),
    save: jest.fn().mockResolvedValue({}),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const showToast = jest.fn();
  const openSimpleDialog = jest.fn().mockResolvedValue(confirm);
  const getAllMiniUserDetails = jest.fn().mockResolvedValue({ data: miniUsers });
  const getGroupUsers = jest.fn().mockResolvedValue(groupUsers);
  const result = renderWithServices(
    createElement(
      DialogScope,
      {
        dialogRef: ref as never,
        data: { organizationId: "org-1", groupId, initialTab, groupService: groups },
      },
      createElement(GroupAddEditDialog),
    ),
    [
      [ToastService, { showToast }],
      [DialogService, { openSimpleDialog }],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [OrganizationService, { organizations$: () => of([organization]) }],
      [
        CollectionAdminService,
        {
          collectionAdminViews$: () =>
            of([
              collection("c-1", "Beta"),
              collection("c-2", "Alpha"),
              collection("c-ro", "Locked", false),
              collection("c-hidden", "Hidden", false),
            ]),
        },
      ],
      [OrganizationUserApiService, { getAllMiniUserDetails }],
      [ApiService, { getGroupUsers }],
      [LogService, { error: jest.fn() }],
      [ConfigService, { getFeatureFlag$: () => of(false) }],
      [PlatformUtilsService, { copyToClipboard: jest.fn() }],
    ],
  );
  return { ...result, ref, groups, showToast, openSimpleDialog, getAllMiniUserDetails };
}

const nameInput = () => document.querySelector<HTMLInputElement>("input[appautofocus]")!;
/** Role queries compute accessible names, which is slow and brittle on CL markup in jsdom. */
const tab = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=tab]")].find(
    (el) => el.textContent?.trim() === label,
  )!;
const save = () => fireEvent.click(screen.getByText("save").closest("button")!);

function pick(label: RegExp) {
  const input = document.querySelector<HTMLInputElement>("bit-multi-select input")!;
  fireEvent.mouseDown(input);
  fireEvent.click(
    screen.getAllByRole("option", { hidden: true }).find((o) => label.test(o.textContent ?? ""))!,
  );
  fireEvent.mouseDown(document.body);
}

describe("GroupAddEditDialog", () => {
  describe("add", () => {
    it("shows the spinner, then the info tab with the name field", async () => {
      setup();
      expect(screen.getByLabelText("loading")).toBeTruthy();
      await waitFor(() => expect(nameInput()).not.toBeNull());
      expect(screen.getByText("addGroup")).toBeTruthy();
      expect(screen.queryByText("externalId")).toBeNull();
      expect(screen.queryByLabelText("delete")).toBeNull();
    });

    it("does not save an invalid form and toasts when another tab is open", async () => {
      const { groups, showToast } = setup();
      await waitFor(() => expect(nameInput()).not.toBeNull());
      save();
      await waitFor(() => expect(screen.getByText("inputRequired")).toBeTruthy());
      expect(showToast).not.toHaveBeenCalled();

      fireEvent.click(tab("members"));
      save();
      await waitFor(() =>
        expect(showToast).toHaveBeenCalledWith({
          variant: "error",
          message: "fieldOnTabRequiresAttention:groupInfo",
        }),
      );
      expect(groups.save).not.toHaveBeenCalled();
    });

    it("saves the name, members and collection access, then closes as saved", async () => {
      const { groups, showToast, ref } = setup();
      await waitFor(() => expect(nameInput()).not.toBeNull());
      fireEvent.change(nameInput(), { target: { value: "Ops" } });

      fireEvent.click(tab("members"));
      pick(/Bo/);
      fireEvent.click(tab("collections"));
      // Readonly collections the group doesn't have are not offered.
      fireEvent.mouseDown(document.querySelector("bit-multi-select input")!);
      expect(screen.queryByText("Hidden")).toBeNull();
      expect(screen.queryByText("Locked")).toBeNull();
      fireEvent.mouseDown(document.body);
      pick(/Alpha/);

      save();
      await waitFor(() =>
        expect(ref.close).toHaveBeenCalledWith(GroupAddEditDialogResultType.Saved),
      );
      expect(groups.save).toHaveBeenCalledWith({
        id: undefined,
        organizationId: "org-1",
        name: "Ops",
        members: ["ou-2"],
        collections: [
          new CollectionAccessSelectionView({
            id: "c-2",
            readOnly: true,
            hidePasswords: false,
            manage: false,
          }),
        ],
        externalId: "",
      });
      expect(showToast).toHaveBeenCalledWith({ variant: "success", message: "createdGroupId:Ops" });
    });

    it("opens on the requested tab", async () => {
      setup({ initialTab: GroupAddEditTabType.Collections });
      await waitFor(() => expect(screen.getByText("editGroupCollectionsDesc")).toBeTruthy());
    });

    it("explains restricted collection assignment", async () => {
      setup({
        initialTab: GroupAddEditTabType.Collections,
        organization: {
          id: "org-1",
          allowAdminAccessToAllCollectionItems: true,
          canAssignAccessToAnyCollection: false,
        },
      });
      await waitFor(() =>
        expect(screen.getByText("restrictedCollectionAssignmentDesc")).toBeTruthy(),
      );
    });
  });

  describe("edit", () => {
    it("patches the group, shows the external id and keeps readonly access out of the value", async () => {
      const { groups, ref, showToast } = setup({ groupId: "g-1" });
      await waitFor(() => expect(nameInput().value).toBe("Engineering"));
      expect(screen.getByText("editGroup")).toBeTruthy();
      expect(screen.getByText(/Engineering/, { selector: "span" })).toBeTruthy();
      expect(document.querySelector<HTMLInputElement>("#edit-group_input_external-id")!.value).toBe(
        "ext-9",
      );

      fireEvent.click(tab("collections"));
      // The readonly collection the group has is listed; the one it doesn't have is not.
      expect(screen.getByText("Locked")).toBeTruthy();
      expect(screen.getByText("Beta")).toBeTruthy();

      save();
      await waitFor(() =>
        expect(ref.close).toHaveBeenCalledWith(GroupAddEditDialogResultType.Saved),
      );
      expect(groups.get).toHaveBeenCalledWith("org-1", "g-1");
      expect(groups.save).toHaveBeenCalledWith({
        id: "g-1",
        organizationId: "org-1",
        name: "Engineering",
        members: ["ou-2"],
        collections: [
          new CollectionAccessSelectionView({
            id: "c-1",
            readOnly: false,
            hidePasswords: false,
            manage: false,
          }),
        ],
        externalId: "ext-9",
      });
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "editedGroupId:Engineering",
      });
    });

    it("hides the current user when they may not add themselves", async () => {
      setup({
        groupId: "g-1",
        initialTab: GroupAddEditTabType.Members,
        organization: {
          id: "org-1",
          allowAdminAccessToAllCollectionItems: false,
          canAssignAccessToAnyCollection: true,
        },
      });
      await waitFor(() => expect(screen.getByText("restrictedGroupAccessDesc")).toBeTruthy());
      fireEvent.mouseDown(document.querySelector("bit-multi-select input")!);
      expect(screen.getByText("multiSelectNotFound")).toBeTruthy();
    });

    it("deletes after confirmation and closes as deleted", async () => {
      const { groups, ref, openSimpleDialog, showToast } = setup({ groupId: "g-1" });
      await waitFor(() => expect(nameInput().value).toBe("Engineering"));
      fireEvent.click(screen.getByLabelText("delete"));
      await waitFor(() =>
        expect(ref.close).toHaveBeenCalledWith(GroupAddEditDialogResultType.Deleted),
      );
      expect(openSimpleDialog).toHaveBeenCalledWith({
        title: "Engineering",
        content: { key: "deleteGroupConfirmation" },
        type: "warning",
      });
      expect(groups.delete).toHaveBeenCalledWith("org-1", "g-1");
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "deletedGroupId:Engineering",
      });
    });

    it("does nothing when deletion is declined", async () => {
      const { groups, ref } = setup({ groupId: "g-1", confirm: false });
      await waitFor(() => expect(nameInput().value).toBe("Engineering"));
      fireEvent.click(screen.getByLabelText("delete"));
      await waitFor(() => expect(groups.get).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 0));
      expect(groups.delete).not.toHaveBeenCalled();
      expect(ref.close).not.toHaveBeenCalled();
    });
  });
});
