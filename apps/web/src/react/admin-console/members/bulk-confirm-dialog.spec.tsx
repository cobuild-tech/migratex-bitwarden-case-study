import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import {
  OrganizationUserApiService,
  OrganizationUserService,
} from "@bitwarden/admin-console/common";
import { OrganizationUserStatusType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { KeyService } from "@bitwarden/key-management";
import { EncryptService, LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { DialogScope } from "@bitwarden/react-components";

import { renderWithServices } from "../../billing/billing-test-utils";

import { BulkConfirmDialog } from "./bulk-confirm-dialog";

const organization = { id: "org", name: "Acme" } as Organization;
const alice = {
  id: "ou-1",
  userId: "u-1",
  name: "Alice",
  email: "a@x.com",
  status: OrganizationUserStatusType.Accepted,
  avatarColor: "blue",
};
const bob = {
  id: "ou-2",
  userId: "u-2",
  name: "Bob",
  email: "b@x.com",
  status: OrganizationUserStatusType.Invited,
};

function renderDialog({
  users = [alice, bob],
  publicKeyResponse = {
    data: [{ id: "ou-1", userId: "u-1", key: "AQID" }],
  },
  fingerprints = jest.fn().mockResolvedValue(["alpha", "beta"]),
  encryptedKey = { encryptedString: "encrypted-org-key" },
  orgKeys = { org: { key: "org-key" } },
  bulkResponse = { data: [{ id: "ou-1", error: "" }] },
}: {
  users?: (typeof alice)[] | (typeof bob)[] | Array<typeof alice | typeof bob>;
  publicKeyResponse?: { data: { id: string; userId: string; key: string }[] } | Error;
  fingerprints?: jest.Mock;
  encryptedKey?: { encryptedString?: string };
  orgKeys?: Record<string, unknown>;
  bulkResponse?: { data: { id: string; error: string }[] };
} = {}) {
  const postOrganizationUsersPublicKey =
    publicKeyResponse instanceof Error
      ? jest.fn().mockRejectedValue(publicKeyResponse)
      : jest.fn().mockResolvedValue(publicKeyResponse);
  const encapsulateKeyUnsigned = jest.fn().mockResolvedValue(encryptedKey);
  const bulkConfirmUsers = jest.fn().mockReturnValue(of(bulkResponse));
  const ref = { close: jest.fn().mockResolvedValue({ closed: true }) };
  const organizationKey = orgKeys.org;

  renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref as never, data: { organization, users } },
      createElement(BulkConfirmDialog),
    ),
    [
      [AccountService, { activeAccount$: of({ id: "account" }) }],
      [KeyService, { orgKeys$: jest.fn().mockReturnValue(of(orgKeys)) }],
      [LegacyCompatKeyService, { getFingerprint: fingerprints }],
      [EncryptService, { encapsulateKeyUnsigned }],
      [OrganizationUserApiService, { postOrganizationUsersPublicKey }],
      [OrganizationUserService, { bulkConfirmUsers }],
    ],
  );

  return {
    ref,
    organizationKey,
    postOrganizationUsersPublicKey,
    fingerprints,
    encapsulateKeyUnsigned,
    bulkConfirmUsers,
  };
}

function clickConfirm() {
  fireEvent.click(screen.getByText("confirm"));
}

describe("BulkConfirmDialog", () => {
  it("fetches keys only for accepted members and shows fingerprints plus filtered members", async () => {
    const services = renderDialog();

    expect(await screen.findByText("alpha-beta")).toBeTruthy();
    expect(screen.getByText("bulkFilteredMessage")).toBeTruthy();
    expect(screen.getAllByText("Alice").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Bob").length).toBeGreaterThan(0);
    expect(services.postOrganizationUsersPublicKey).toHaveBeenCalledWith(
      "org",
      ["ou-1"],
      "account",
    );
    expect(services.fingerprints).toHaveBeenCalledWith("u-1", new Uint8Array([1, 2, 3]));
  });

  it("encrypts the organization key, confirms accepted members and renders statuses", async () => {
    const services = renderDialog({
      bulkResponse: { data: [{ id: "ou-1", error: "server warning" }] },
    });
    await screen.findByText("alpha-beta");

    clickConfirm();

    expect(await screen.findByText("server warning")).toBeTruthy();
    expect(services.encapsulateKeyUnsigned).toHaveBeenCalledWith(
      services.organizationKey,
      new Uint8Array([1, 2, 3]),
    );
    expect(services.bulkConfirmUsers).toHaveBeenCalledWith(organization, [
      { id: "ou-1", key: "encrypted-org-key" },
    ]);
    expect(screen.queryByText("Bob")).toBeNull();
    expect(screen.queryByText("confirm")).toBeNull();
  });

  it("uses the translated success status for an empty server error", async () => {
    renderDialog();
    await screen.findByText("alpha-beta");
    clickConfirm();
    expect(await screen.findByText("bulkConfirmMessage")).toBeTruthy();
  });

  it("skips a public key when no fingerprint is produced", async () => {
    const services = renderDialog({
      fingerprints: jest.fn().mockResolvedValue(null),
      bulkResponse: { data: [] },
    });
    await waitFor(() => expect(services.fingerprints).toHaveBeenCalled());
    clickConfirm();

    await waitFor(() => expect(services.bulkConfirmUsers).toHaveBeenCalled());
    expect(services.encapsulateKeyUnsigned).not.toHaveBeenCalled();
    expect(services.bulkConfirmUsers).toHaveBeenCalledWith(organization, []);
    expect(await screen.findByText("bulkFilteredMessage")).toBeTruthy();
  });

  it("shows a public-key error and leaves confirmation available", async () => {
    const services = renderDialog({ publicKeyResponse: new Error("keys unavailable") });
    expect(await screen.findByText("keys unavailable")).toBeTruthy();
    expect(screen.getByText("confirm")).toBeTruthy();
    expect(services.fingerprints).not.toHaveBeenCalled();
  });

  it("shows a missing organization-key error without posting confirmation", async () => {
    const services = renderDialog({ orgKeys: {} });
    await screen.findByText("alpha-beta");
    clickConfirm();

    expect(await screen.findByText("Organization key not found for org org")).toBeTruthy();
    expect(services.bulkConfirmUsers).not.toHaveBeenCalled();
    expect(screen.getByText("confirm")).toBeTruthy();
  });

  it("shows the no-applicable-users state without fetching keys", () => {
    const services = renderDialog({ users: [bob] });
    expect(screen.getByText("noSelectedUsersApplicable")).toBeTruthy();
    expect(screen.queryByText("confirm")).toBeNull();
    expect(services.postOrganizationUsersPublicKey).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByText("close").at(-1)!);
    expect(services.ref.close).toHaveBeenCalledWith();
  });
});
