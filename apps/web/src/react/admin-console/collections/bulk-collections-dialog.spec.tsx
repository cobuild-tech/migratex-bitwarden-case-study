import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import {
  CollectionAdminService,
  OrganizationUserApiService,
} from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  CollectionAccessSelectionView,
  CollectionAdminView,
} from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { DialogScope, ToastService } from "@bitwarden/react-components";

import { GroupApiService } from "../../../app/admin-console/organizations/core";
import { AccessItemType } from "../access-selector";
import { renderWithServices } from "../../billing/billing-test-utils";

import { BulkCollectionsDialog, BulkCollectionsDialogResult } from "./bulk-collections-dialog";
import { accessEquals, sharedAccess, splitAccess } from "./bulk-collections-dialog-data";

const ORG_ID = "org-id";

const sel = (id: string, o: Partial<CollectionAccessSelectionView> = {}) =>
  new CollectionAccessSelectionView({
    id,
    readOnly: false,
    hidePasswords: false,
    manage: false,
    ...o,
  });

const adminView = (
  id: string,
  access: {
    users?: CollectionAccessSelectionView[];
    groups?: CollectionAccessSelectionView[];
  } = {},
) =>
  ({
    id,
    groups: access.groups ?? [],
    users: access.users ?? [],
  }) as unknown as CollectionAdminView;

const miniUser = (id: string) => ({ id, email: `${id}@example.com`, type: 2, name: id, status: 2 });

type Setup = {
  collections?: string[];
  adminViews?: CollectionAdminView[];
  useGroups?: boolean;
  groups?: { id: string; name: string }[];
  users?: ReturnType<typeof miniUser>[];
  vfo1?: boolean;
};

function setup({
  collections = ["c1"],
  adminViews = [],
  useGroups = false,
  groups = [],
  users = [],
  vfo1 = false,
}: Setup = {}) {
  const ref = { close: jest.fn().mockResolvedValue(undefined) };
  const showToast = jest.fn();
  const getAll = jest.fn().mockResolvedValue(groups);
  const bulkAssignAccess = jest.fn().mockResolvedValue(undefined);
  renderWithServices(
    createElement(
      DialogScope,
      {
        dialogRef: ref as never,
        data: { organizationId: ORG_ID, collections: collections.map((id) => ({ id })) },
      },
      createElement(BulkCollectionsDialog),
    ),
    [
      [ToastService, { showToast }],
      [AccountService, { activeAccount$: of({ id: "account-id" }) }],
      [OrganizationService, { organizations$: () => of([{ id: ORG_ID, useGroups }]) }],
      [CollectionAdminService, { collectionAdminViews$: () => of(adminViews), bulkAssignAccess }],
      [OrganizationUserApiService, { getAllMiniUserDetails: async () => ({ data: users }) }],
      [GroupApiService, { getAll }],
      [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
    ],
  );
  return { ref, showToast, getAll, bulkAssignAccess };
}

const button = (text: string) => screen.getByText(text).closest("button")!;
const loaded = () => waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
const save = async (bulkAssignAccess: jest.Mock) => {
  await loaded();
  fireEvent.click(button("save"));
  await waitFor(() => expect(bulkAssignAccess).toHaveBeenCalled());
};

describe("BulkCollectionsDialog", () => {
  describe("loading state", () => {
    it("shows the spinner, then the selector once data loads", async () => {
      setup();
      expect(screen.getByLabelText("loading")).toBeTruthy();
      await loaded();
      expect(screen.getByText("memberColumnHeader")).toBeTruthy();
    });
  });

  describe("title", () => {
    it("shows the count with the singular or plural noun", async () => {
      setup({ collections: ["c1", "c2"] });
      await loaded();
      expect(screen.getByText("assignCollectionAccess")).toBeTruthy();
      expect(screen.getByText("2 collections")).toBeTruthy();
    });

    it("uses shared-folder terms when VFO1 is on", async () => {
      setup({ vfo1: true });
      await loaded();
      expect(screen.getByText("assignSharedFolderAccess")).toBeTruthy();
      expect(screen.getByText("1 sharedFolder")).toBeTruthy();
    });
  });

  describe("accessItems", () => {
    it("builds items from the organization's groups and members", async () => {
      setup({
        useGroups: true,
        groups: [{ id: "g1", name: "Group g1" }],
        users: [miniUser("u1")],
        adminViews: [adminView("c1", { users: [sel("u1")], groups: [sel("g1")] })],
      });
      await loaded();
      expect(screen.getByText("groupSlashMemberColumnHeader")).toBeTruthy();
      expect(screen.getByText("Group g1")).toBeTruthy();
      expect(screen.getAllByText("u1").length).toBeGreaterThan(0);
    });

    it("does not request groups when the organization does not use groups", async () => {
      const { getAll } = setup({ useGroups: false });
      await loaded();
      expect(getAll).not.toHaveBeenCalled();
    });
  });

  describe("access pre-population", () => {
    it("pre-populates from a single selected collection", async () => {
      const { bulkAssignAccess } = setup({
        useGroups: true,
        groups: [{ id: "g1", name: "G" }],
        users: [miniUser("u1")],
        adminViews: [
          adminView("c1", { users: [sel("u1")], groups: [sel("g1", { manage: true })] }),
        ],
      });
      await save(bulkAssignAccess);
      expect(bulkAssignAccess).toHaveBeenCalledWith(
        ORG_ID,
        ["c1"],
        [expect.objectContaining({ id: "u1", manage: false })],
        [expect.objectContaining({ id: "g1", manage: true })],
      );
    });

    it("pre-populates when multiple collections share identical access", async () => {
      const { bulkAssignAccess } = setup({
        collections: ["c1", "c2"],
        users: [miniUser("u1")],
        adminViews: [
          adminView("c1", { users: [sel("u1")] }),
          adminView("c2", { users: [sel("u1")] }),
        ],
      });
      await save(bulkAssignAccess);
      expect(bulkAssignAccess.mock.calls[0][2]).toEqual([expect.objectContaining({ id: "u1" })]);
    });

    it("is empty when selected collections have different members", async () => {
      const { bulkAssignAccess } = setup({
        collections: ["c1", "c2"],
        adminViews: [
          adminView("c1", { users: [sel("u1")] }),
          adminView("c2", { users: [sel("u2")] }),
        ],
      });
      await save(bulkAssignAccess);
      expect(bulkAssignAccess).toHaveBeenCalledWith(ORG_ID, ["c1", "c2"], [], []);
    });

    it("is empty when collections share members but with different permissions", async () => {
      const { bulkAssignAccess } = setup({
        collections: ["c1", "c2"],
        adminViews: [
          adminView("c1", { users: [sel("u1", { manage: true })] }),
          adminView("c2", { users: [sel("u1", { readOnly: true })] }),
        ],
      });
      await save(bulkAssignAccess);
      expect(bulkAssignAccess).toHaveBeenCalledWith(ORG_ID, ["c1", "c2"], [], []);
    });

    it("ignores collections that are not part of the selection", async () => {
      const { bulkAssignAccess } = setup({
        adminViews: [
          adminView("c1", { users: [sel("u1")] }),
          adminView("other", { users: [sel("u2")] }),
        ],
      });
      await save(bulkAssignAccess);
      expect(bulkAssignAccess.mock.calls[0][2]).toEqual([expect.objectContaining({ id: "u1" })]);
    });
  });

  describe("submit", () => {
    it("assigns the selected members and groups to every selected collection", async () => {
      const { bulkAssignAccess } = setup({
        collections: ["c1", "c2"],
        adminViews: [
          adminView("c1", { users: [sel("u1")], groups: [sel("g1", { readOnly: true })] }),
          adminView("c2", { users: [sel("u1")], groups: [sel("g1", { readOnly: true })] }),
        ],
      });
      await save(bulkAssignAccess);
      expect(bulkAssignAccess).toHaveBeenCalledWith(
        ORG_ID,
        ["c1", "c2"],
        [expect.objectContaining({ id: "u1" })],
        [expect.objectContaining({ id: "g1", readOnly: true })],
      );
    });

    it.each([
      [["c1"], false, "collectionEdited"],
      [["c1", "c2"], false, "collectionsEdited"],
      [["c1"], true, "sharedFolderEdited"],
      [["c1", "c2"], true, "sharedFoldersEdited"],
    ])("toasts success for %j (vfo1 %s) with %s", async (collections, vfo1, key) => {
      const { bulkAssignAccess, showToast } = setup({ collections, vfo1 });
      await save(bulkAssignAccess);
      await waitFor(() =>
        expect(showToast).toHaveBeenCalledWith({ variant: "success", message: key }),
      );
    });

    it("closes the dialog with a Saved result", async () => {
      const { bulkAssignAccess, ref } = setup();
      await save(bulkAssignAccess);
      await waitFor(() =>
        expect(ref.close).toHaveBeenCalledWith(BulkCollectionsDialogResult.Saved),
      );
    });

    it("cancel closes with Canceled and does not save", async () => {
      const { bulkAssignAccess, ref } = setup();
      await loaded();
      fireEvent.click(button("cancel"));
      expect(ref.close).toHaveBeenCalledWith(BulkCollectionsDialogResult.Canceled);
      expect(bulkAssignAccess).not.toHaveBeenCalled();
    });
  });

  describe("helpers", () => {
    it("sharedAccess / accessEquals / splitAccess", () => {
      expect(sharedAccess([])).toEqual([]);
      const a = [{ id: "u1", type: AccessItemType.Member, permission: "edit" as never }];
      expect(accessEquals(a, [...a])).toBe(true);
      expect(accessEquals(a, [])).toBe(false);
      const split = splitAccess([
        ...a,
        { id: "g1", type: AccessItemType.Group, permission: "view" as never },
      ]);
      expect(split.users.map((u) => u.id)).toEqual(["u1"]);
      expect(split.groups.map((g) => g.id)).toEqual(["g1"]);
    });
  });
});
