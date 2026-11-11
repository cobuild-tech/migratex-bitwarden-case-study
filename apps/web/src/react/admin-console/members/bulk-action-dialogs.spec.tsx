import { fireEvent, screen, waitFor } from "@testing-library/react";
import { ComponentType, createElement } from "react";
import { of } from "rxjs";

import {
  OrganizationUserApiService,
  OrganizationUserService,
} from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  OrganizationUserStatusType,
  OrganizationUserType,
} from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { DialogScope, ToastService } from "@bitwarden/react-components";

import { DeleteManagedMemberWarningService } from "../../../app/admin-console/organizations/members/services/delete-managed-member/delete-managed-member-warning.service";
import { renderWithServices } from "../../billing/billing-test-utils";

import {
  BulkDeleteDialog,
  BulkEnablePrivilegedControlsDialog,
  BulkEnableSecretsManagerDialog,
  BulkRemoveDialog,
  BulkRestoreRevokeDialog,
} from "./bulk-action-dialogs";

const alice = {
  id: "ou-1",
  userId: "u-1",
  name: "Alice",
  email: "a@x.com",
  status: OrganizationUserStatusType.Confirmed,
  hasMasterPassword: false,
  avatarColor: "blue",
  type: OrganizationUserType.Admin,
};
const bob = {
  id: "ou-2",
  userId: "u-2",
  email: "b@x.com",
  status: OrganizationUserStatusType.Invited,
  hasMasterPassword: true,
  type: OrganizationUserType.User,
};

function renderDialog(
  component: ComponentType,
  data: unknown,
  api: Record<string, jest.Mock>,
  extra: [unknown, unknown][] = [],
) {
  const ref = { close: jest.fn().mockResolvedValue({ closed: true }) };
  renderWithServices(
    createElement(DialogScope, { dialogRef: ref as never, data }, createElement(component)),
    [
      [OrganizationUserApiService, api],
      [
        ConfigService,
        {
          getFeatureFlag$: (flag: FeatureFlag) =>
            of(flag === FeatureFlag.VFO1Foundation ? false : true),
        },
      ],
      ...extra,
    ],
  );
  return ref;
}

function clickAction(label: string) {
  const button = screen
    .getAllByText(label)
    .map((element) => element.closest("button"))
    .find((element) => element != null);
  if (button == null) throw new Error(`Button not found: ${label}`);
  fireEvent.click(button);
}

describe("BulkRemoveDialog", () => {
  it("warns for members without a master password and renders per-member results", async () => {
    const removeManyOrganizationUsers = jest.fn().mockResolvedValue({
      data: [
        { id: "ou-1", error: "" },
        { id: "ou-2", error: "server error" },
      ],
    });
    renderDialog(
      BulkRemoveDialog,
      { organizationId: "org", users: [alice, bob] },
      { removeManyOrganizationUsers },
    );
    expect(screen.getByText("removeMembersWithoutMasterPasswordWarning")).toBeTruthy();
    clickAction("removeMembers");
    await screen.findByText("bulkRemovedMessage");
    expect(screen.getByText("server error")).toBeTruthy();
    expect(removeManyOrganizationUsers).toHaveBeenCalledWith("org", ["ou-1", "ou-2"]);
  });

  it("shows an API error and keeps the action available", async () => {
    renderDialog(
      BulkRemoveDialog,
      { organizationId: "org", users: [alice] },
      {
        removeManyOrganizationUsers: jest.fn().mockRejectedValue(new Error("remove failed")),
      },
    );
    clickAction("removeMembers");
    expect(await screen.findByText("remove failed")).toBeTruthy();
    expect(screen.getAllByText("removeMembers").length).toBeGreaterThan(1);
  });
});

describe("BulkDeleteDialog", () => {
  it("acknowledges the managed-member warning before deleting and shows filtered rows", async () => {
    const acknowledgeWarning = jest.fn().mockResolvedValue(undefined);
    const deleteManyOrganizationUsers = jest.fn().mockResolvedValue({
      data: [{ id: "ou-1", error: "" }],
    });
    renderDialog(
      BulkDeleteDialog,
      { organizationId: "org", users: [alice, bob] },
      { deleteManyOrganizationUsers },
      [[DeleteManagedMemberWarningService, { acknowledgeWarning }]],
    );
    expect(screen.getByText("invited")).toBeTruthy();
    clickAction("deleteMembers");
    await screen.findByText("deletedSuccessfully");
    expect(screen.getByText("bulkFilteredMessage")).toBeTruthy();
    expect(acknowledgeWarning).toHaveBeenCalledWith("org");
    expect(acknowledgeWarning.mock.invocationCallOrder[0]).toBeLessThan(
      deleteManyOrganizationUsers.mock.invocationCallOrder[0],
    );
  });
});

describe("BulkRestoreRevokeDialog", () => {
  const restoreServices: [unknown, unknown][] = [
    [AccountService, { activeAccount$: of({ id: "account" }) }],
    [OrganizationService, { organizations$: jest.fn().mockReturnValue(of([{ id: "org" }])) }],
  ];

  it("revokes through the API and retains member warnings", async () => {
    const revokeManyOrganizationUsers = jest.fn().mockResolvedValue({
      data: [{ id: "ou-1", error: "" }],
    });
    renderDialog(
      BulkRestoreRevokeDialog,
      { organizationId: "org", users: [alice], isRevoking: true },
      { revokeManyOrganizationUsers },
      [...restoreServices, [OrganizationUserService, { bulkRestoreUsers: jest.fn() }]],
    );
    expect(screen.getByText("revokeUsersWarning")).toBeTruthy();
    expect(screen.getByText("noMasterPassword")).toBeTruthy();
    clickAction("revokeMembers");
    expect(await screen.findByText("bulkRevokedMessage")).toBeTruthy();
    expect(revokeManyOrganizationUsers).toHaveBeenCalledWith("org", ["ou-1"]);
  });

  it("restores with the active organization and reports noncompliant members", async () => {
    const bulkRestoreUsers = jest.fn().mockReturnValue(
      of({
        data: [{ id: "ou-1", error: "policy failure" }],
      }),
    );
    renderDialog(
      BulkRestoreRevokeDialog,
      { organizationId: "org", users: [alice], isRevoking: false },
      { revokeManyOrganizationUsers: jest.fn() },
      [...restoreServices, [OrganizationUserService, { bulkRestoreUsers }]],
    );
    clickAction("restoreMembers");
    expect(await screen.findByText("nonCompliantMembersError")).toBeTruthy();
    expect(screen.getByText("policy failure")).toBeTruthy();
    expect(bulkRestoreUsers).toHaveBeenCalledWith({ id: "org" }, ["ou-1"]);
  });
});

describe.each([
  [
    "Secrets Manager",
    BulkEnableSecretsManagerDialog,
    "putOrganizationUserBulkEnableSecretsManager",
    "activatedAccessToSecretsManager",
  ],
  [
    "Privileged Controls",
    BulkEnablePrivilegedControlsDialog,
    "putOrganizationUserBulkEnablePam",
    "activatedAccessToPrivilegedControls",
  ],
])("BulkEnable%sDialog", (_name, component, apiMethod, successMessage) => {
  it("activates eligible members, toasts and closes", async () => {
    const request = jest.fn().mockResolvedValue(undefined);
    const showToast = jest.fn();
    const ref = renderDialog(
      component,
      { orgId: "org", users: [alice, bob] },
      { [apiMethod]: request },
      [[ToastService, { showToast }]],
    );
    expect(screen.getByText("admin")).toBeTruthy();
    expect(screen.getByText("user")).toBeTruthy();
    clickAction("activateAccess");
    await waitFor(() => expect(ref.close).toHaveBeenCalled());
    expect(request).toHaveBeenCalledWith("org", ["ou-1", "ou-2"]);
    expect(showToast).toHaveBeenCalledWith({ variant: "success", message: successMessage });
  });
});
