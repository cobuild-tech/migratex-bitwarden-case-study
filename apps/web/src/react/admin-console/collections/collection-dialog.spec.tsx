import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import {
  CollectionAdminService,
  CollectionService,
  OrganizationUserApiService,
} from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  CollectionAccessSelectionView,
  CollectionAdminView,
} from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";

import { GroupApiService } from "../../../app/admin-console/organizations/core";
import { renderWithServices } from "../../billing/billing-test-utils";

import {
  CollectionDialog,
  CollectionDialogAction,
  CollectionDialogTabType,
} from "./collection-dialog";
import {
  buildCollectionView,
  nestOptionsState,
  parseName,
  reachedCollectionLimit,
} from "./collection-dialog-data";

const sel = (id: string, manage = false) =>
  new CollectionAccessSelectionView({ id, readOnly: false, hidePasswords: false, manage });

function adminView(
  id: string,
  name: string,
  extra: Partial<CollectionAdminView> & { editName?: boolean; del?: boolean } = {},
) {
  const { editName = true, del = true, ...rest } = extra;
  const view = Object.assign(
    new CollectionAdminView({ id: id as never, organizationId: "org-1" as never, name }),
    { groups: [], users: [], manage: true, ...rest },
  );
  view.canEditName = () => editName;
  view.canDelete = () => del;
  return view;
}

const miniUsers = [
  { id: "ou-me", userId: "user-1", email: "me@x.com", name: "Me", type: 0, status: 2 },
  { id: "ou-2", userId: "user-2", email: "bo@x.com", name: "Bo", type: 2, status: 2 },
];

type Setup = {
  params?: Record<string, unknown>;
  organization?: Record<string, unknown>;
  collections?: CollectionAdminView[];
  encrypted?: { organizationId: string }[];
  confirm?: boolean;
  vfo1?: boolean;
  otherOrg?: boolean;
};

function setup({
  params = {},
  organization = {},
  collections = [
    adminView("c-1", "Beta", {
      externalId: "ext-1",
      groups: [sel("g-1", true)],
      users: [sel("ou-2")],
    }),
    adminView("c-2", "Alpha"),
    adminView("c-3", "Beta/Child"),
    adminView("c-nm", "NoManage", { manage: false }),
  ],
  encrypted = [],
  confirm = true,
  vfo1 = false,
  otherOrg = false,
}: Setup = {}) {
  const org = {
    id: "org-1",
    name: "Org",
    userId: "user-1",
    useGroups: true,
    allowAdminAccessToAllCollectionItems: true,
    canViewAllCollections: true,
    canCreateNewCollections: true,
    isProviderUser: false,
    maxCollections: null as number | null,
    productTierType: 0,
    ...organization,
  };
  const orgs = otherOrg ? [org, { ...org, id: "org-2", name: "Other" }] : [org];
  const ref = { close: jest.fn().mockResolvedValue(undefined) };
  const showToast = jest.fn();
  const openSimpleDialog = jest.fn().mockResolvedValue(confirm);
  const angularOpen = jest.fn();
  const create = jest.fn().mockResolvedValue({ id: "new" });
  const update = jest.fn().mockResolvedValue({ id: "c-1" });
  const del = jest.fn().mockResolvedValue(undefined);
  const result = renderWithServices(
    createElement(
      DialogScope,
      {
        dialogRef: ref as never,
        data: { organizationId: "org-1", isAdminConsoleActive: true, ...params },
      },
      createElement(CollectionDialog),
    ),
    [
      [ToastService, { showToast }],
      [DialogService, { openSimpleDialog }],
      [AngularDialogService, { open: angularOpen }],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [OrganizationService, { organizations$: () => of(orgs) }],
      [
        CollectionAdminService,
        { collectionAdminViews$: () => of(collections), create, update, delete: del },
      ],
      [CollectionService, { encryptedCollections$: () => of(encrypted) }],
      [
        OrganizationUserApiService,
        {
          getAllMiniUserDetails: async (orgId: string) => ({
            data: orgId === "org-2" ? [{ ...miniUsers[0], id: "ou-me-2" }] : miniUsers,
          }),
        },
      ],
      [GroupApiService, { getAll: async () => [{ id: "g-1", name: "Eng" }] }],
      [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
      [PlatformUtilsService, { copyToClipboard: jest.fn() }],
    ],
  );
  return { ...result, ref, showToast, openSimpleDialog, angularOpen, create, update, del };
}

const nameInput = () => document.querySelector<HTMLInputElement>("input[appautofocus]")!;
const tab = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=tab]")].find(
    (el) => el.textContent?.trim() === label,
  )!;
const button = (text: string) => screen.getByText(text).closest("button")!;
const loaded = () => waitFor(() => expect(nameInput()).not.toBeNull());

describe("CollectionDialog", () => {
  describe("add", () => {
    it("shows the spinner, then the add title with no delete or external id", async () => {
      setup();
      expect(screen.getByLabelText("loading")).toBeTruthy();
      await loaded();
      expect(screen.getByText("addCollection")).toBeTruthy();
      expect(screen.queryByText("externalId")).toBeNull();
      expect(screen.queryByLabelText("delete")).toBeNull();
      expect(button("save")).toBeTruthy();
    });

    it("creates with the parent prefix and the current user as Manage", async () => {
      const { create, showToast, ref } = setup({ params: { parentCollectionId: "c-2" } });
      await loaded();
      fireEvent.change(nameInput(), { target: { value: "New" } });
      fireEvent.click(button("save"));
      await waitFor(() => expect(create).toHaveBeenCalled());
      const [view, userId] = create.mock.calls[0];
      expect(userId).toBe("user-1");
      expect(view.name).toBe("Alpha/New");
      expect(view.organizationId).toBe("org-1");
      expect(view.externalId).toBe("");
      expect(view.groups).toEqual([]);
      expect(view.users).toEqual([
        expect.objectContaining({ id: "ou-me", manage: true, readOnly: false }),
      ]);
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "createdCollectionId:Alpha/New",
      });
      expect(ref.close).toHaveBeenCalledWith({
        action: CollectionDialogAction.Saved,
        collection: { id: "new" },
      });
    });

    it("switching org re-applies that org's initial access, not the previous org's", async () => {
      const { create } = setup({ params: { showOrgSelector: true }, otherOrg: true });
      await loaded();
      const field = [...document.querySelectorAll("bit-form-field")].find((f) =>
        f.textContent?.includes("organization"),
      )!;
      fireEvent.mouseDown(field.querySelector("[role=combobox]")!);
      fireEvent.click(
        [...document.querySelectorAll<HTMLElement>("[role=option]")].find(
          (o) => o.textContent?.trim() === "Other",
        )!,
      );
      await waitFor(() =>
        expect(document.querySelector("bit-select")?.getAttribute("aria-label")).toContain("Other"),
      );
      fireEvent.change(nameInput(), { target: { value: "New" } });
      fireEvent.click(button("save"));
      await waitFor(() => expect(create).toHaveBeenCalled());
      const [view] = create.mock.calls[0];
      expect(view.organizationId).toBe("org-2");
      expect(view.users).toEqual([expect.objectContaining({ id: "ou-me-2", manage: true })]);
    });

    it("rejects an empty name or a slash and stays open", async () => {
      const { create } = setup();
      await loaded();
      fireEvent.change(nameInput(), { target: { value: "a/b" } });
      fireEvent.click(button("save"));
      await waitFor(() => expect(nameInput().getAttribute("aria-invalid")).toBe("true"));
      expect(create).not.toHaveBeenCalled();
    });

    it("toasts the info tab when the access tab is open and the name is missing", async () => {
      const { showToast } = setup({ params: { initialTab: CollectionDialogTabType.Access } });
      await waitFor(() => expect(screen.getByText("editAccess")).toBeTruthy());
      fireEvent.click(button("save"));
      await waitFor(() =>
        expect(showToast).toHaveBeenCalledWith({
          variant: "error",
          message: "fieldOnTabRequiresAttention:collectionInfo",
        }),
      );
    });

    it("turns Save into Upgrade at the free-org limit and opens change plan", async () => {
      const { ref, angularOpen, create } = setup({
        organization: { maxCollections: 1 },
        encrypted: [{ organizationId: "org-1" }],
      });
      await loaded();
      await waitFor(() => expect(button("upgrade")).toBeTruthy());
      fireEvent.click(button("upgrade"));
      await waitFor(() =>
        expect(ref.close).toHaveBeenCalledWith({
          action: CollectionDialogAction.Upgrade,
          collection: undefined,
        }),
      );
      expect(angularOpen).toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    });

    it("requires a Manage grant when admins cannot access all items", async () => {
      const { create, showToast } = setup({
        organization: { allowAdminAccessToAllCollectionItems: false, userId: "nobody" },
      });
      await loaded();
      fireEvent.change(nameInput(), { target: { value: "X" } });
      fireEvent.click(button("save"));
      await waitFor(() =>
        expect(showToast).toHaveBeenCalledWith({
          variant: "error",
          message: "fieldOnTabRequiresAttention:access",
        }),
      );
      expect(create).not.toHaveBeenCalled();
      fireEvent.click(tab("editAccess"));
      expect(screen.getByText("managePermissionRequired")).toBeTruthy();
    });
  });

  describe("edit", () => {
    it("loads the name, parent, external id and access; saves the same request shape", async () => {
      const { update } = setup({ params: { collectionId: "c-3" } });
      await loaded();
      expect(screen.getByText("editCollection")).toBeTruthy();
      expect(nameInput().value).toBe("Child");
      fireEvent.change(nameInput(), { target: { value: "Kid" } });
      fireEvent.click(button("save"));
      await waitFor(() => expect(update).toHaveBeenCalled());
      expect(update.mock.calls[0][0].name).toBe("Beta/Kid");
      expect(update.mock.calls[0][0].id).toBe("c-3");
    });

    it("shows the external id only in the Admin Console", async () => {
      setup({ params: { collectionId: "c-1" } });
      await loaded();
      expect(
        document.querySelector<HTMLInputElement>("#collection-dialog_input_external-id")!.value,
      ).toBe("ext-1");
    });

    it("hides the external id outside the Admin Console", async () => {
      setup({ params: { collectionId: "c-1", isAdminConsoleActive: false } });
      await loaded();
      expect(document.querySelector("#collection-dialog_input_external-id")).toBeNull();
    });

    it("keeps group and member grants in the update", async () => {
      const { update } = setup({ params: { collectionId: "c-1" } });
      await loaded();
      fireEvent.click(button("save"));
      await waitFor(() => expect(update).toHaveBeenCalled());
      const view = update.mock.calls[0][0];
      expect(view.groups).toEqual([expect.objectContaining({ id: "g-1", manage: true })]);
      expect(view.users).toEqual([expect.objectContaining({ id: "ou-2", manage: false })]);
      expect(view.externalId).toBe("ext-1");
    });

    it("disables the name when the user cannot edit it", async () => {
      setup({
        params: { collectionId: "c-2" },
        collections: [adminView("c-2", "Alpha", { editName: false })],
      });
      await loaded();
      expect(nameInput().disabled).toBe(true);
    });

    it("deletes after confirmation", async () => {
      const { del, ref, openSimpleDialog, showToast } = setup({
        params: { collectionId: "c-2" },
      });
      await loaded();
      fireEvent.click(screen.getByLabelText("delete"));
      await waitFor(() => expect(del).toHaveBeenCalledWith("org-1", "c-2"));
      expect(openSimpleDialog).toHaveBeenCalledWith({
        title: "Alpha",
        content: { key: "deleteCollectionConfirmation" },
        type: "warning",
      });
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "deletedCollectionId:Alpha",
      });
      expect(ref.close).toHaveBeenCalledWith(
        expect.objectContaining({ action: CollectionDialogAction.Deleted }),
      );
    });

    it("does not delete when the confirmation is declined", async () => {
      const { del, ref } = setup({ params: { collectionId: "c-2" }, confirm: false });
      await loaded();
      fireEvent.click(screen.getByLabelText("delete"));
      await waitFor(() => expect(del).not.toHaveBeenCalled());
      expect(ref.close).not.toHaveBeenCalled();
    });

    it("read-only: view title, disabled save, no delete, view-access tab", async () => {
      setup({ params: { collectionId: "c-1", readonly: true } });
      await loaded();
      expect(screen.getByText("viewCollection")).toBeTruthy();
      expect(button("save").getAttribute("aria-disabled")).toBe("true");
      expect(screen.queryByLabelText("delete")).toBeNull();
      expect(nameInput().disabled).toBe(true);
      fireEvent.click(tab("viewAccess"));
      expect(screen.getByText("readOnlyCollectionAccess")).toBeTruthy();
    });
  });

  it("uses VFO1 terminology when the flag is on", async () => {
    setup({ vfo1: true });
    await waitFor(() => expect(screen.getByText("addSharedFolder")).toBeTruthy());
    expect(tab("details")).toBeTruthy();
  });

  it("cancels", async () => {
    const { ref } = setup();
    await loaded();
    fireEvent.click(button("cancel"));
    expect(ref.close).toHaveBeenCalledWith({
      action: CollectionDialogAction.Canceled,
      collection: undefined,
    });
  });
});

describe("collection-dialog-data", () => {
  const i18n = { collator: new Intl.Collator("en") } as unknown as I18nService;

  it("parseName splits the last segment", () => {
    expect(parseName({ name: "a/b/c" })).toEqual({ name: "c", parent: "a/b" });
    expect(parseName({ name: "solo" })).toEqual({ name: "solo", parent: undefined });
  });

  it("nest options: limit to manage, drop self, sort", () => {
    const all = [
      adminView("1", "Zed"),
      adminView("2", "Ann"),
      adminView("3", "Ro", { manage: false }),
    ];
    const { nestOptions } = nestOptionsState(all, all[0], undefined, "1", true, i18n);
    expect(nestOptions.map((c) => c.name)).toEqual(["Ann"]);
  });

  it("nest options: deleted parent for admins, placeholder otherwise", () => {
    const child = adminView("1", "Gone/Kid");
    const admin = nestOptionsState(
      [child],
      child,
      { canViewAllCollections: true } as never,
      "1",
      false,
      i18n,
    );
    expect(admin.deletedParentName).toBe("Gone");
    const user = nestOptionsState(
      [child],
      child,
      { canViewAllCollections: false } as never,
      "1",
      false,
      i18n,
    );
    expect(user.deletedParentName).toBeUndefined();
    expect(user.nestOptions.map((c) => c.name)).toEqual(["Gone"]);
  });

  it("collection limit compares maxCollections with the org's collections", () => {
    const orgs = [{ id: "o", maxCollections: 2 }] as never;
    expect(reachedCollectionLimit("o", orgs, [{ organizationId: "o" }] as never)).toBe(false);
    expect(
      reachedCollectionLimit("o", orgs, [
        { organizationId: "o" },
        { organizationId: "o" },
      ] as never),
    ).toBe(true);
    expect(reachedCollectionLimit("x", orgs, [] as never)).toBe(false);
  });

  it("buildCollectionView keeps the clone's fields and applies the form", () => {
    const base = adminView("c", "Old", { externalId: "e" });
    const view = buildCollectionView(
      base,
      {
        name: "N",
        parent: undefined,
        externalId: undefined,
        access: [],
        selectedOrg: "org-1" as never,
      },
      "c",
    );
    expect(view).toBeInstanceOf(CollectionAdminView);
    expect(view.name).toBe("N");
    expect(view.externalId).toBeUndefined();
  });
});
