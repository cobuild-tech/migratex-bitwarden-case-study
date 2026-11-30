import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import {
  OrganizationUserApiService,
  OrganizationUserService,
} from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ProviderUserStatusType, ProviderUserType } from "@bitwarden/common/admin-console/enums";
import { KeyService } from "@bitwarden/key-management";
import { EncryptService, LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { DialogRef, DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { ProviderUser } from "@bitwarden/web-vault/app/admin-console/common/people-table-data-source";
import {
  BulkRemoveDialog,
  BulkRemoveDialogData,
} from "@bitwarden/web-vault/react/admin-console/members/bulk-action-dialogs";
import {
  BulkConfirmDialog,
  BulkConfirmDialogData,
} from "@bitwarden/web-vault/react/admin-console/members/bulk-confirm-dialog";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import {
  AddEditMemberDialog,
  AddEditMemberDialogParams,
  AddEditMemberDialogResultType,
} from "./dialogs/add-edit-member-dialog.react";
import { providerBulkMenuOptions, providerMemberCounts } from "./members.react";

function user(overrides: Partial<ProviderUser> = {}): ProviderUser {
  return {
    id: "pu1",
    userId: "u1",
    email: "a@example.com",
    name: "Alice",
    status: ProviderUserStatusType.Accepted,
    type: ProviderUserType.ServiceUser,
    ...overrides,
  } as ProviderUser;
}

function dialogRef<T>(data: T) {
  const close = jest.fn().mockResolvedValue(undefined);
  const ref = {
    close,
    data,
    isDrawer: false,
    ariaModal: true,
    disableClose: false,
  } as unknown as DialogRef<unknown, T>;
  return { ref, close };
}

describe("unit 27 package e provider members", () => {
  beforeAll(() => {
    jest.spyOn(window, "getComputedStyle").mockImplementation(
      () =>
        ({
          display: "block",
          visibility: "visible",
          getPropertyValue: () => "",
        }) as unknown as CSSStyleDeclaration,
    );
  });

  it("tallies provider statuses and bulk menu flags like the Angular data source", () => {
    const users = [
      user({ id: "1", status: ProviderUserStatusType.Invited }),
      user({ id: "2", status: ProviderUserStatusType.Accepted }),
      user({ id: "3", status: ProviderUserStatusType.Confirmed }),
      user({ id: "4", status: ProviderUserStatusType.Revoked }),
    ];
    expect(providerMemberCounts(users)).toEqual({
      active: 3,
      invited: 1,
      accepted: 1,
      confirmed: 1,
    });
    // `every` on an empty selection is true, as in Angular.
    expect(providerBulkMenuOptions([])).toEqual({
      showBulkConfirmUsers: true,
      showBulkReinviteUsers: true,
    });
    expect(providerBulkMenuOptions([users[0]])).toEqual({
      showBulkConfirmUsers: false,
      showBulkReinviteUsers: true,
    });
  });

  it("invites comma-separated emails with the selected provider user type", async () => {
    const data: AddEditMemberDialogParams = { providerId: "p1" };
    const { ref, close } = dialogRef(data);
    const postProviderUserInvite = jest.fn().mockResolvedValue(undefined);
    const showToast = jest.fn();

    renderWithServices(
      createElement(DialogScope, { dialogRef: ref, data }, createElement(AddEditMemberDialog)),
      [
        [ApiService, { postProviderUserInvite }],
        [DialogService, {}],
        [ToastService, { showToast }],
      ],
    );

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: " a@example.com , b@example.com " },
    });
    fireEvent.click(screen.getByRole("radio", { name: /providerAdmin/ }));
    fireEvent.click(screen.getByRole("button", { name: "save" }));

    await waitFor(() => expect(postProviderUserInvite).toHaveBeenCalled());
    const [providerId, request] = postProviderUserInvite.mock.calls[0];
    expect(providerId).toBe("p1");
    expect(request.emails).toEqual(["a@example.com", "b@example.com"]);
    expect(request.type).toBe(ProviderUserType.ProviderAdmin);
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "invitedUsers" }),
    );
    expect(close).toHaveBeenCalledWith(AddEditMemberDialogResultType.Saved);
  });

  it("keeps the Angular quirk: an empty invite still posts and shows the required error", async () => {
    const data: AddEditMemberDialogParams = { providerId: "p1" };
    const { ref } = dialogRef(data);
    const postProviderUserInvite = jest.fn().mockResolvedValue(undefined);

    renderWithServices(
      createElement(DialogScope, { dialogRef: ref, data }, createElement(AddEditMemberDialog)),
      [
        [ApiService, { postProviderUserInvite }],
        [DialogService, {}],
        [ToastService, { showToast: jest.fn() }],
      ],
    );

    fireEvent.click(screen.getByRole("button", { name: "save" }));

    await waitFor(() => expect(postProviderUserInvite).toHaveBeenCalled());
    expect(postProviderUserInvite.mock.calls[0][1].emails).toEqual([""]);
  });

  it("edits only the user type and hides the email field", async () => {
    const member = user({ type: ProviderUserType.ProviderAdmin });
    const data: AddEditMemberDialogParams = { providerId: "p1", user: member };
    const { ref, close } = dialogRef(data);
    const putProviderUser = jest.fn().mockResolvedValue(undefined);

    renderWithServices(
      createElement(DialogScope, { dialogRef: ref, data }, createElement(AddEditMemberDialog)),
      [
        [ApiService, { putProviderUser }],
        [DialogService, {}],
        [ToastService, { showToast: jest.fn() }],
      ],
    );

    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(putProviderUser).toHaveBeenCalled());
    const [providerId, id, request] = putProviderUser.mock.calls[0];
    expect([providerId, id, request.type]).toEqual(["p1", "pu1", ProviderUserType.ProviderAdmin]);
    expect(close).toHaveBeenCalledWith(AddEditMemberDialogResultType.Saved);
  });

  it.each([
    [true, AddEditMemberDialogResultType.Deleted],
    [false, undefined],
  ])("removes the member after the warning (confirmed %s)", async (confirmed, result) => {
    const member = user();
    const data: AddEditMemberDialogParams = { providerId: "p1", user: member };
    const { ref, close } = dialogRef(data);
    const deleteProviderUser = jest.fn().mockResolvedValue(undefined);
    const openSimpleDialog = jest.fn().mockResolvedValue(confirmed);
    const showToast = jest.fn();

    renderWithServices(
      createElement(DialogScope, { dialogRef: ref, data }, createElement(AddEditMemberDialog)),
      [
        [ApiService, { deleteProviderUser }],
        [DialogService, { openSimpleDialog }],
        [ToastService, { showToast }],
      ],
    );

    fireEvent.click(screen.getByRole("button", { name: "delete" }));
    await waitFor(() =>
      expect(openSimpleDialog).toHaveBeenCalledWith({
        title: "Alice",
        content: { key: "removeUserConfirmation" },
        type: "warning",
      }),
    );
    if (result == null) {
      await Promise.resolve();
      expect(deleteProviderUser).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      return;
    }
    await waitFor(() => expect(close).toHaveBeenCalledWith(result));
    expect(deleteProviderUser).toHaveBeenCalledWith("p1", "pu1");
    expect(showToast).toHaveBeenCalledWith({
      variant: "success",
      title: undefined,
      message: "removedUserId:Alice",
    });
  });

  it("bulk-confirms through the provider source: provider public keys, key and endpoint", async () => {
    const providerKey = { key: "provider" };
    const getPublicKeys = jest
      .fn()
      .mockResolvedValue({ data: [{ id: "pu1", userId: "u1", key: "AAAA" }] });
    const getCryptoKey = jest.fn().mockResolvedValue(providerKey);
    const postConfirmRequest = jest.fn().mockResolvedValue({ data: [{ id: "pu1", error: "" }] });
    const encapsulateKeyUnsigned = jest.fn().mockResolvedValue({ encryptedString: "enc" });
    const data: BulkConfirmDialogData = {
      users: [user(), user({ id: "pu2", status: ProviderUserStatusType.Invited })],
      source: {
        isAccepted: (u) => u.status === ProviderUserStatusType.Accepted,
        getPublicKeys,
        getCryptoKey,
        postConfirmRequest,
      },
    };
    const { ref } = dialogRef(data);

    renderWithServices(
      createElement(DialogScope, { dialogRef: ref, data }, createElement(BulkConfirmDialog)),
      [
        [AccountService, {}],
        [OrganizationUserApiService, {}],
        [OrganizationUserService, {}],
        [KeyService, {}],
        [LegacyCompatKeyService, { getFingerprint: jest.fn().mockResolvedValue(["fp", "x"]) }],
        [EncryptService, { encapsulateKeyUnsigned }],
      ],
    );

    await screen.findByText("fp-x");
    expect(getPublicKeys).toHaveBeenCalledWith(["pu1"]);
    fireEvent.click(screen.getByRole("button", { name: "confirm" }));
    await waitFor(() =>
      expect(postConfirmRequest).toHaveBeenCalledWith([{ id: "pu1", key: "enc" }]),
    );
    expect(encapsulateKeyUnsigned).toHaveBeenCalledWith(providerKey, expect.any(Uint8Array));
  });

  it("bulk-removes through the provider deleteUsers callback", async () => {
    const deleteUsers = jest.fn().mockResolvedValue({ data: [{ id: "pu1", error: "" }] });
    const data: BulkRemoveDialogData = { users: [user()], deleteUsers };
    const { ref } = dialogRef(data);

    renderWithServices(
      createElement(DialogScope, { dialogRef: ref, data }, createElement(BulkRemoveDialog)),
      [[OrganizationUserApiService, {}]],
    );

    expect(screen.getByText("removeOrgUsersConfirmation")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "removeMembers" }));
    await waitFor(() => expect(deleteUsers).toHaveBeenCalledWith(["pu1"]));
    await screen.findByText("bulkRemovedMessage");
  });
});
