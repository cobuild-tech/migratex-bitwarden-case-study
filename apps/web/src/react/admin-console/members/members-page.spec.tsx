import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import {
  OrganizationUserStatusType,
  OrganizationUserType,
  PolicyType,
} from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import { BillingConstraintService } from "@bitwarden/web-vault/app/billing/members/billing-constraint/billing-constraint.service";
import { OrganizationWarningsService } from "@bitwarden/web-vault/app/billing/organizations/warnings/services";

import { MemberActionsService } from "../../../app/admin-console/organizations/members/services/member-actions/member-actions.service";
import { MemberExportService } from "../../../app/admin-console/organizations/members/services/member-export/member-export.service";
import { OrganizationMembersService } from "../../../app/admin-console/organizations/members/services/organization-members-service/organization-members.service";
import { renderWithServices } from "../../billing/billing-test-utils";

import { MemberDialogResult, MemberDialogTab } from "./edit-member-dialog";
import { MembersPage } from "./members-page";

const dialogs = {
  openInviteDialog: jest.fn(),
  openEditDialog: jest.fn(),
  openEventsDialog: jest.fn(),
  openAccountRecoveryDialog: jest.fn(),
  openBulkRemoveDialog: jest.fn(),
};

jest.mock("./use-member-dialogs", () => ({ useMemberDialogs: () => dialogs }));
jest.mock("../../billing/billing-warnings", () => ({
  OrganizationFreeTrialWarning: (): null => null,
}));
jest.mock("../../web-header", () => ({
  WebHeader: ({ title, children }: { title: string; children?: unknown }) =>
    createElement("header", {}, createElement("h1", {}, title), children as never),
}));

const member = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  email: `${id}@example.com`,
  name: id,
  type: OrganizationUserType.User,
  status: OrganizationUserStatusType.Confirmed,
  groupNames: [] as string[],
  collectionNames: [] as string[],
  canRemove: true,
  canRevoke: true,
  ...overrides,
});

function setup({
  users = [
    member("carol"),
    member("alice", { twoFactorEnabled: true, resetPasswordEnrolled: true }),
    member("bob", { status: OrganizationUserStatusType.Invited, canReinvite: true }),
    member("dave", { status: OrganizationUserStatusType.Revoked }),
  ] as unknown[],
  canManageUsers = true,
  queryParams = {} as Record<string, string>,
} = {}) {
  const org = {
    id: "org-1",
    canManageUsers,
    useGroups: false,
    useEvents: true,
    useResetPassword: true,
    useSecretsManager: false,
    isProviderUser: false,
  };
  const loadUsers = jest.fn().mockResolvedValue(users);
  const showToast = jest.fn();
  const getMemberExport = jest.fn().mockReturnValue({ success: true });
  const metadata = { organizationOccupiedSeats: 3 };
  const result = renderWithServices(
    createElement(MembersPage),
    [
      [OrganizationService, { organizations$: () => of([org]) }],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [
        PolicyService,
        {
          policies$: () =>
            of([{ type: PolicyType.ResetPassword, organizationId: "org-1", enabled: true }]),
        },
      ],
      [PolicyApiServiceAbstraction, {}],
      [ConfigService, { getFeatureFlag$: () => of(false) }],
      [MemberActionsService, { isProcessing: () => false, allowResetPassword: () => false }],
      [
        BillingConstraintService,
        { checkSeatLimit: jest.fn(), seatLimitReached: jest.fn().mockResolvedValue(false) },
      ],
      [ValidationService, { showError: jest.fn() }],
      [LogService, { error: jest.fn(), warning: jest.fn() }],
      [ToastService, { showToast }],
      [
        OrganizationWarningsService,
        {
          showInactiveSubscriptionDialog$: () => of(undefined),
          showSubscribeBeforeFreeTrialEndsDialog$: () => of(undefined),
        },
      ],
      [OrganizationMembersService, { loadUsers }],
      [
        OrganizationMetadataServiceAbstraction,
        { getOrganizationMetadata$: () => of(metadata), refreshMetadataCache: jest.fn() },
      ],
      [EnvironmentService, { environment$: of({ isCloud: () => false }) }],
      [MemberExportService, { getMemberExport }],
    ],
    queryParams,
    { organizationId: "org-1" },
  );
  return { ...result, org, loadUsers, showToast, getMemberExport, metadata };
}

const rowNames = () =>
  [...document.querySelectorAll("tbody tr[bitrow]")].map((row) =>
    row.querySelector("button, span")?.textContent?.trim(),
  );

function clickMenuItem(row: number | "header", label: string) {
  const triggers =
    row === "header"
      ? document.querySelectorAll("thead [biticonbutton]")
      : document.querySelectorAll("tbody tr[bitrow]")[row].querySelectorAll("[biticonbutton]");
  fireEvent.click(triggers[triggers.length - 1]);
  const item = [...document.querySelectorAll("[bitmenuitem]")].find(
    (el) => el.textContent?.trim() === label,
  )!;
  fireEvent.click(item);
}

describe("MembersPage", () => {
  beforeEach(() => jest.clearAllMocks());

  it("lists active members sorted by email with badges, role and policy icons", async () => {
    const { loadUsers, org } = setup();
    await waitFor(() => expect(rowNames()).toEqual(["alice", "bob", "carol"]));
    expect(loadUsers).toHaveBeenCalledWith(org);
    expect(screen.getByText("members")).toBeTruthy();
    expect(document.querySelectorAll("tbody .bwi-lock")).toHaveLength(1);
    expect(document.querySelectorAll("tbody .bwi-key")).toHaveLength(1);
    expect(screen.getAllByText("user").length).toBe(3);
    expect(document.querySelector("tbody [bitbadge]")?.textContent).toContain("invited");
  });

  it("filters by the status toggles and shows the counts", async () => {
    setup();
    await waitFor(() => expect(rowNames()).toHaveLength(3));
    fireEvent.click(screen.getByText("revoked", { selector: "bit-toggle *, label, span" }));
    await waitFor(() => expect(rowNames()).toEqual(["dave"]));
  });

  it("filters by the search query parameter", async () => {
    setup({ queryParams: { search: "car" } });
    await waitFor(() => expect(rowNames()).toEqual(["carol"]));
  });

  it("shows the empty message when nothing matches", async () => {
    setup({ users: [] });
    await waitFor(() => expect(screen.getByText("noMembersInList")).toBeTruthy());
  });

  it("opens the invite dialog with the billing metadata and reloads when saved", async () => {
    dialogs.openInviteDialog.mockResolvedValue(MemberDialogResult.Saved);
    const { loadUsers, org, metadata } = setup();
    await waitFor(() => expect(rowNames()).toHaveLength(3));
    fireEvent.click(screen.getByText("inviteMember"));
    await waitFor(() => expect(loadUsers).toHaveBeenCalledTimes(2));
    expect(dialogs.openInviteDialog).toHaveBeenCalledWith(org, metadata, expect.any(Array));
  });

  it("opens the edit dialog on the matching tab from the row", async () => {
    dialogs.openEditDialog.mockResolvedValue(MemberDialogResult.Canceled);
    setup();
    await waitFor(() => expect(rowNames()).toHaveLength(3));
    clickMenuItem(0, "collections");
    await waitFor(() =>
      expect(dialogs.openEditDialog).toHaveBeenCalledWith(
        expect.objectContaining({ id: "alice" }),
        expect.anything(),
        expect.anything(),
        MemberDialogTab.Collections,
      ),
    );
  });

  it("passes the checked members to the bulk remove dialog", async () => {
    dialogs.openBulkRemoveDialog.mockResolvedValue(undefined);
    setup();
    await waitFor(() => expect(rowNames()).toHaveLength(3));
    fireEvent.click(document.querySelectorAll("tbody tr[bitrow]")[2].querySelector("td")!);
    clickMenuItem("header", "remove");
    await waitFor(() =>
      expect(dialogs.openBulkRemoveDialog).toHaveBeenCalledWith(expect.anything(), [
        expect.objectContaining({ id: "carol" }),
      ]),
    );
  });

  it("exports the members", async () => {
    const { getMemberExport, showToast } = setup();
    await waitFor(() => expect(rowNames()).toHaveLength(3));
    fireEvent.click(screen.getByLabelText("exportVerb"));
    expect(getMemberExport).toHaveBeenCalledWith(expect.any(Array));
    expect(showToast).toHaveBeenCalledWith({ variant: "success", message: "dataExportSuccess" });
  });

  it("hides management controls for members who cannot manage users", async () => {
    setup({ canManageUsers: false });
    await waitFor(() => expect(rowNames()).toHaveLength(3));
    expect(screen.queryByText("inviteMember")).toBeNull();
    expect(screen.queryByText("memberStatusFilter")).toBeNull();
    expect(document.querySelector("thead input[type=checkbox]")).toBeNull();
  });

  it("opens events for a confirmed member from viewEvents", async () => {
    setup({ queryParams: { viewEvents: "carol" } });
    await waitFor(() =>
      expect(dialogs.openEventsDialog).toHaveBeenCalledWith(
        expect.objectContaining({ id: "carol" }),
        expect.anything(),
      ),
    );
  });
});
