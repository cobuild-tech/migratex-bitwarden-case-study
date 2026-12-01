import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PermissionsApi } from "@bitwarden/common/admin-console/models/api/permissions.api";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ProblemDetailsErrorResponse } from "@bitwarden/common/models/response/problem-details-error.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { OrganizationUserStatusType, OrganizationUserType } from "@bitwarden/sdk-internal";
import { BillingConstraintService } from "@bitwarden/web-vault/app/billing/members/billing-constraint/billing-constraint.service";

import {
  GroupApiService,
  OrganizationUserAdminView,
  UserAdminService,
} from "../../../app/admin-console/organizations/core";
import { DeleteManagedMemberWarningService } from "../../../app/admin-console/organizations/members/services/delete-managed-member/delete-managed-member-warning.service";
import { MemberActionsService } from "../../../app/admin-console/organizations/members/services/member-actions/member-actions.service";
import { AccessItemType } from "../../../app/admin-console/organizations/shared/components/access-selector";
import { renderWithServices } from "../../billing/billing-test-utils";

import {
  EditMemberDialog,
  EditMemberDialogParams,
  EditMemberFormValues,
  MemberDialogResult,
  MemberDialogTab,
  memberFormValues,
  requestPermissions,
} from "./edit-member-dialog";

const organizationId = "00000000-0000-0000-0000-000000000001" as never;
const organizationUserId = "00000000-0000-0000-0000-000000000002" as never;
const activeUserId = "00000000-0000-0000-0000-000000000003" as never;

const params: EditMemberDialogParams = {
  kind: "Edit" as const,
  organizationId,
  organizationUserId,
  name: "Alice",
  profileName: "Alice Example",
  email: "alice@example.com",
  usesKeyConnector: false,
  claimedByOrganization: false,
  hasMasterPassword: true,
  isOnSecretsManagerStandalone: false,
  initialTab: MemberDialogTab.Details,
};

function buildOrganization(overrides: Partial<Organization> = {}) {
  return {
    id: organizationId,
    useGroups: false,
    useSecretsManager: false,
    usePam: false,
    useCustomPermissions: true,
    canEditAnyCollection: true,
    canManageUsers: true,
    allowAdminAccessToAllCollectionItems: true,
    permissions: { manageUsers: true },
    productTierType: ProductTierType.Enterprise,
    ...overrides,
  } as Organization;
}

function buildUser(overrides: Partial<OrganizationUserAdminView> = {}): OrganizationUserAdminView {
  return new OrganizationUserAdminView({
    id: organizationUserId,
    userId: "another-user" as never,
    organizationId,
    collections: [],
    groups: [],
    type: OrganizationUserType.User,
    status: OrganizationUserStatusType.Confirmed,
    externalId: "",
    ssoExternalId: "",
    permissions: new PermissionsApi(),
    accessSecretsManager: false,
    accessPam: false,
    resetPasswordEnrolled: false,
    hasMasterPassword: true,
    claimedByOrganization: false,
    ...overrides,
  });
}

function setup({
  data = params,
  organization = buildOrganization(),
  user = buildUser() as OrganizationUserAdminView | null,
  pam = false,
  rotation = false,
  vfo1 = false,
  confirm = true,
  warningAcknowledged = true,
  seatLimitReached = false,
}: {
  data?: typeof params;
  organization?: Organization;
  user?: OrganizationUserAdminView | null;
  pam?: boolean;
  rotation?: boolean;
  vfo1?: boolean;
  confirm?: boolean;
  warningAcknowledged?: boolean;
  seatLimitReached?: boolean;
} = {}) {
  const ref = { close: jest.fn().mockResolvedValue(undefined) };
  const userService = {
    get: jest.fn().mockResolvedValue(user),
    saveV2: jest.fn().mockResolvedValue(undefined),
  };
  const actions = {
    revokeUser: jest.fn().mockResolvedValue({ success: true }),
    restoreUser: jest.fn().mockResolvedValue({ success: true }),
    removeUser: jest.fn().mockResolvedValue({ success: true }),
    deleteUser: jest.fn().mockResolvedValue({ success: true }),
  };
  const openSimpleDialog = jest.fn().mockResolvedValue(confirm);
  const showToast = jest.fn();
  const showWarning = jest.fn().mockResolvedValue(true);
  const acknowledgeWarning = jest.fn().mockResolvedValue(undefined);
  const checkSeatLimit = jest.fn().mockReturnValue({ limit: 5 });
  const reached = jest.fn().mockResolvedValue(seatLimitReached);
  const copyToClipboard = jest.fn();
  const logError = jest.fn();
  const showError = jest.fn();
  const config = {
    getFeatureFlag: jest
      .fn()
      .mockImplementation(async (flag: FeatureFlag) =>
        flag === FeatureFlag.PamAccessConnector ? rotation : pam,
      ),
    getFeatureFlag$: jest.fn().mockReturnValue(of(vfo1)),
  };

  renderWithServices(
    createElement(DialogScope, { dialogRef: ref as never, data }, createElement(EditMemberDialog)),
    [
      [AccountService, { activeAccount$: of({ id: activeUserId }) }],
      [OrganizationService, { organizations$: () => of([organization]) }],
      [CollectionAdminService, { collectionAdminViews$: () => of([]) }],
      [GroupApiService, { getAllDetails: jest.fn().mockResolvedValue([]) }],
      [UserAdminService, userService],
      [MemberActionsService, actions],
      [DialogService, { openSimpleDialog }],
      [ToastService, { showToast }],
      [
        DeleteManagedMemberWarningService,
        {
          warningAcknowledged: () => of(warningAcknowledged),
          showWarning,
          acknowledgeWarning,
        },
      ],
      [BillingConstraintService, { checkSeatLimit, seatLimitReached: reached }],
      [
        OrganizationMetadataServiceAbstraction,
        { getOrganizationMetadata$: () => of({ organizationOccupiedSeats: 1 }) },
      ],
      [ConfigService, config],
      [ValidationService, { showError }],
      [LogService, { error: logError }],
      [PlatformUtilsService, { copyToClipboard }],
    ],
  );

  return {
    ref,
    userService,
    actions,
    openSimpleDialog,
    showToast,
    showWarning,
    acknowledgeWarning,
    checkSeatLimit,
    reached,
    copyToClipboard,
    logError,
    showError,
  };
}

const tab = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=tab]")].find(
    (element) => element.textContent?.trim() === label,
  )!;

const field = (label: string) => {
  const text = screen.getByText(label, { selector: "label" });
  return document.querySelector<HTMLInputElement>(`#${text.getAttribute("for")}`)!;
};

async function save() {
  await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
  fireEvent.click(screen.getByText("save").closest("button")!);
}

async function menuAction(label: string) {
  await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
  fireEvent.click(screen.getByText("moreActions").closest("button")!);
  fireEvent.click(await screen.findByText(label));
}

describe("EditMemberDialog", () => {
  it("loads the details tab and preserves non-editable identity fields", async () => {
    setup();
    expect(screen.getByLabelText("loading")).toBeTruthy();
    await waitFor(() => expect(field("name").value).toBe("Alice Example"));
    expect(field("name").disabled).toBe(true);
    expect(field("email").value).toBe("alice@example.com");
    expect(field("email").disabled).toBe(true);
    expect(screen.getByText("nameNotClaimedHint")).toBeTruthy();
    expect(screen.getByText("emailNotClaimedHint")).toBeTruthy();
  });

  it("opens on the requested collections tab", async () => {
    setup({ data: { ...params, initialTab: MemberDialogTab.Collections } });
    await waitFor(() => expect(tab("collections").getAttribute("aria-selected")).toBe("true"));
  });

  it("enables claimed name and master-passwordless email and includes both in the save", async () => {
    const services = setup({
      data: {
        ...params,
        claimedByOrganization: true,
        hasMasterPassword: false,
      },
    });
    await waitFor(() => expect(field("name").disabled).toBe(false));
    fireEvent.change(field("name"), { target: { value: "New Name" } });
    fireEvent.change(field("email"), { target: { value: "new@example.com" } });
    await save();
    await waitFor(() => expect(services.ref.close).toHaveBeenCalledWith(MemberDialogResult.Saved));
    expect(services.userService.saveV2).toHaveBeenCalledWith(
      expect.objectContaining({ name: "New Name", email: "new@example.com" }),
      organizationUserId,
      expect.objectContaining({ id: organizationId }),
    );
  });

  it("omits groups while self-editing under restricted admin access", async () => {
    const services = setup({
      organization: buildOrganization({
        useGroups: true,
        allowAdminAccessToAllCollectionItems: false,
      }),
      user: buildUser({ userId: activeUserId, groups: ["group-1"] }),
    });
    await save();
    await waitFor(() => expect(services.userService.saveV2).toHaveBeenCalled());
    expect(services.userService.saveV2.mock.calls[0][0].groups).toBeUndefined();
  });

  it("renders PAM permission switches only when both product and feature are enabled", async () => {
    setup({
      organization: buildOrganization({ usePam: true }),
      user: buildUser({ type: OrganizationUserType.Custom }),
      pam: true,
      rotation: true,
    });
    await waitFor(() =>
      expect(document.querySelector("#edit-member_checkbox_manage-access-rules")).not.toBeNull(),
    );
    expect(document.querySelector("#edit-member_checkbox_manage-rotation")).not.toBeNull();
    expect(
      document.querySelector("#edit-member_checkbox_access-privileged-controls"),
    ).not.toBeNull();
  });

  it("round-trips hidden PAM grants for a custom member", async () => {
    const permissions = Object.assign(new PermissionsApi(), {
      manageAccessRules: true,
      manageRotation: true,
    });
    const services = setup({
      user: buildUser({ type: OrganizationUserType.Custom, permissions }),
    });
    await save();
    await waitFor(() => expect(services.userService.saveV2).toHaveBeenCalled());
    expect(services.userService.saveV2.mock.calls[0][0].permissions).toEqual(
      expect.objectContaining({ manageAccessRules: true, manageRotation: true }),
    );
  });

  it("opens on the requested groups tab", async () => {
    setup({
      data: { ...params, initialTab: MemberDialogTab.Groups },
      organization: buildOrganization({ useGroups: true }),
    });
    await waitFor(() => expect(tab("groups").getAttribute("aria-selected")).toBe("true"));
  });

  it("sends the member's group ids when not self-editing", async () => {
    const services = setup({
      organization: buildOrganization({ useGroups: true }),
      user: buildUser({ groups: ["group-1"] }),
    });
    await save();
    await waitFor(() => expect(services.userService.saveV2).toHaveBeenCalled());
    expect(services.userService.saveV2.mock.calls[0][0].groups).toEqual(["group-1"]);
  });

  it("omits name and email from the save when the member is not claimed", async () => {
    const services = setup();
    await save();
    await waitFor(() => expect(services.ref.close).toHaveBeenCalledWith(MemberDialogResult.Saved));
    const [request] = services.userService.saveV2.mock.calls[0];
    expect(request.name).toBeUndefined();
    expect(request.email).toBeUndefined();
  });

  it("keeps the email locked for a claimed member with a master password", async () => {
    setup({ data: { ...params, claimedByOrganization: true, hasMasterPassword: true } });
    await waitFor(() => expect(field("name").disabled).toBe(false));
    expect(field("email").disabled).toBe(true);
  });

  it.each([
    { pam: false, rotation: true },
    { pam: true, rotation: false },
  ])("hides the PAM permission switches unless both flags are on (%o)", async (flags) => {
    setup({
      organization: buildOrganization({ usePam: flags.pam }),
      user: buildUser({ type: OrganizationUserType.Custom }),
      ...flags,
    });
    await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
    if (!flags.pam) {
      expect(document.querySelector("#edit-member_checkbox_manage-access-rules")).toBeNull();
    }
    if (!flags.rotation) {
      expect(document.querySelector("#edit-member_checkbox_manage-rotation")).toBeNull();
    }
  });

  it("uses the legacy delete warning when VFO1 is off", async () => {
    const services = setup({ data: { ...params, claimedByOrganization: true }, confirm: false });
    await menuAction("deleteMember");
    await waitFor(() =>
      expect(services.openSimpleDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.objectContaining({ key: "deleteOrganizationUserWarningDesc" }),
        }),
      ),
    );
    expect(services.actions.deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ["email", "new_email_domain_not_claimed", "emailErrorNotClaimedDomain"],
    ["email", "member_has_master_password", "emailErrorHasMasterPassword"],
    ["name", "name_member_not_claimed", "nameErrorNotClaimed"],
  ])("shows the %s server error %s inline", async (fieldName, type, message) => {
    const services = setup({
      data: { ...params, claimedByOrganization: true, hasMasterPassword: false },
    });
    services.userService.saveV2.mockRejectedValue(
      new ProblemDetailsErrorResponse({ errors: { [fieldName]: [{ type, detail: "x" }] } }, 400),
    );
    await save();
    expect(await screen.findByText(message)).toBeTruthy();
    expect(services.ref.close).not.toHaveBeenCalled();
  });

  it("does not close when the save fails with a non-validation error", async () => {
    const services = setup();
    services.userService.saveV2.mockRejectedValue(new Error("Unexpected server error"));
    await save();
    await waitFor(() => expect(services.userService.saveV2).toHaveBeenCalled());
    await waitFor(() => expect(services.showError).toHaveBeenCalled());
    expect(services.ref.close).not.toHaveBeenCalled();
  });

  it("applies recognized problem details inline and keeps the dialog open", async () => {
    const services = setup({
      data: { ...params, claimedByOrganization: true, hasMasterPassword: false },
    });
    services.userService.saveV2.mockRejectedValue(
      new ProblemDetailsErrorResponse(
        { errors: { email: [{ type: "email_change_failed", detail: "failed" }] } },
        400,
      ),
    );
    await save();
    expect(await screen.findByText("emailErrorChangeFailed")).toBeTruthy();
    expect(services.ref.close).not.toHaveBeenCalled();
    fireEvent.change(field("email"), { target: { value: "retry@example.com" } });
    await waitFor(() => expect(screen.queryByText("emailErrorChangeFailed")).toBeNull());
  });

  it("shows and copies both external identifiers", async () => {
    const services = setup({
      user: buildUser({ externalId: "external-1", ssoExternalId: "sso-1" }),
    });
    await waitFor(() =>
      expect(
        document.querySelector<HTMLInputElement>("#edit-member_input_external-id")?.value,
      ).toBe("external-1"),
    );
    fireEvent.click(document.querySelector("#edit-member_button_copy-external-id")!);
    fireEvent.click(document.querySelector("#edit-member_button_copy-sso-external-id")!);
    expect(services.copyToClipboard).toHaveBeenCalledWith("external-1");
    expect(services.copyToClipboard).toHaveBeenCalledWith("sso-1");
  });

  it("checks the seat limit before restoring a revoked member", async () => {
    const services = setup({
      user: buildUser({ status: OrganizationUserStatusType.Revoked }),
    });
    await menuAction("restoreMember");
    await waitFor(() => expect(services.actions.restoreUser).toHaveBeenCalled());
    expect(services.checkSeatLimit).toHaveBeenCalledWith(
      expect.objectContaining({ id: organizationId }),
      { organizationOccupiedSeats: 1 },
    );
    expect(services.reached).toHaveBeenCalledWith(
      { limit: 5 },
      expect.objectContaining({ id: organizationId }),
      "restore",
    );
    expect(services.ref.close).toHaveBeenCalledWith(MemberDialogResult.Restored);
  });

  it("stops restore when the seat limit dialog handles the constraint", async () => {
    const services = setup({
      user: buildUser({ status: OrganizationUserStatusType.Revoked }),
      seatLimitReached: true,
    });
    await menuAction("restoreMember");
    await waitFor(() => expect(services.reached).toHaveBeenCalled());
    expect(services.actions.restoreUser).not.toHaveBeenCalled();
  });

  it("uses the key-connector removal warning and no-master-password confirmation", async () => {
    const services = setup({
      data: { ...params, usesKeyConnector: true },
      user: buildUser({ hasMasterPassword: false }),
    });
    await menuAction("removeMember");
    await waitFor(() => expect(services.actions.removeUser).toHaveBeenCalled());
    expect(services.openSimpleDialog).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        content: { key: "removeUserConfirmationKeyConnector" },
      }),
    );
    expect(services.openSimpleDialog).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ title: { key: "removeOrgUserNoMasterPasswordTitle" } }),
    );
    expect(services.ref.close).toHaveBeenCalledWith(MemberDialogResult.Deleted);
  });

  it("guards managed-member deletion and acknowledges immediately after success", async () => {
    const services = setup({
      data: { ...params, claimedByOrganization: true },
      warningAcknowledged: false,
      vfo1: true,
    });
    await menuAction("deleteMember");
    await waitFor(() => expect(services.actions.deleteUser).toHaveBeenCalled());
    expect(services.showWarning).toHaveBeenCalled();
    expect(services.openSimpleDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          key: "deleteOrganizationUserWarningDescSharedFolders",
        }),
      }),
    );
    expect(services.acknowledgeWarning).toHaveBeenCalledWith(organizationId);
    expect(services.ref.close).toHaveBeenCalledWith(MemberDialogResult.Deleted);
  });

  it("reports async menu failures through the existing validation path", async () => {
    const services = setup();
    services.actions.revokeUser.mockResolvedValue({ success: false, error: "not allowed" });
    await menuAction("revokeMember");
    await waitFor(() => expect(services.showError).toHaveBeenCalled());
    expect(services.logError).toHaveBeenCalledWith("Async action exception: Error: not allowed");
  });

  it("toasts and closes canceled when member details are missing", async () => {
    const services = setup({ user: null });
    await waitFor(() =>
      expect(services.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "orgUserDetailsNotFound",
      }),
    );
    expect(services.ref.close).toHaveBeenCalledWith(MemberDialogResult.Canceled);
  });
});

describe("edit-member request permissions", () => {
  const values = {
    type: OrganizationUserType.Custom,
    name: "",
    email: "",
    externalId: "",
    ssoExternalId: "",
    accessSecretsManager: false,
    accessPam: false,
    access: [{ id: "collection-1", type: AccessItemType.Collection }],
    groups: [] as EditMemberFormValues["groups"],
    permissions: {
      manageAllCollections: false,
      createNewCollections: true,
      editAnyCollection: false,
      deleteAnyCollection: true,
      accessEventLogs: true,
      accessImportExport: false,
      accessReports: true,
      manageGroups: false,
      manageSso: true,
      managePolicies: false,
      manageUsers: true,
      manageResetPassword: false,
      manageAccessRules: true,
      manageRotation: true,
    },
  } satisfies EditMemberFormValues;

  it("maps every custom permission without submitting the UI-only parent", () => {
    expect(requestPermissions(values)).toEqual(
      expect.objectContaining({
        createNewCollections: true,
        editAnyCollection: false,
        deleteAnyCollection: true,
        accessEventLogs: true,
        manageSso: true,
        manageUsers: true,
        manageAccessRules: true,
        manageRotation: true,
      }),
    );
    expect(requestPermissions(values)).not.toHaveProperty("manageAllCollections");
  });

  it("holds false, not undefined, for permissions the server omitted, and sends them all", () => {
    // `new PermissionsApi()` has every grant undefined, like a response that omits unset ones.
    const formValues = memberFormValues(
      buildUser({ type: OrganizationUserType.Custom, accessSecretsManager: undefined as never }),
      params,
      [],
    );

    expect(Object.values(formValues.permissions).every((v) => v === false)).toBe(true);
    expect(formValues.accessSecretsManager).toBe(false);
    expect(formValues.accessPam).toBe(false);

    const request = requestPermissions({
      ...formValues,
      permissions: { ...formValues.permissions, accessEventLogs: true },
    });
    expect(request).toEqual(
      expect.objectContaining({
        accessEventLogs: true,
        accessImportExport: false,
        accessReports: false,
        createNewCollections: false,
        editAnyCollection: false,
        deleteAnyCollection: false,
        manageGroups: false,
        manageSso: false,
        managePolicies: false,
        manageUsers: false,
        manageResetPassword: false,
        manageAccessRules: false,
        manageRotation: false,
      }),
    );
  });

  it("clears all grants when the member is no longer custom", () => {
    const permissions = requestPermissions({ ...values, type: OrganizationUserType.Admin });
    expect(permissions.manageAccessRules).toBeFalsy();
    expect(permissions.manageRotation).toBeFalsy();
    expect(permissions.createNewCollections).toBeFalsy();
  });
});
