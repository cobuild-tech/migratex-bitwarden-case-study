import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { ComponentType, createElement } from "react";
import { BehaviorSubject } from "rxjs";

import { OrganizationUserStatusType } from "@bitwarden/common/admin-console/enums";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogScope } from "@bitwarden/react-components";

import { renderWithServices } from "../../billing/billing-test-utils";

import {
  BulkProgressDialog,
  BulkReinviteFailureDialog,
  BulkStatusDialog,
  bulkStatusEntries,
  InviteLinkCalloutDialog,
  InviteLinkCalloutDialogResult,
} from "./bulk-dialogs";
import {
  commaSeparatedEmailsValidator,
  emailLimitValidator,
  memberName,
  revokedEmailsRule,
  userStatusLabel,
} from "./member-helpers";

const t = (k: string) => k;

function renderDialog(component: ComponentType, data: unknown, logError = jest.fn()) {
  const ref = { close: jest.fn().mockResolvedValue({ closed: true }) };
  renderWithServices(
    createElement(DialogScope, { dialogRef: ref as never, data }, createElement(component)),
    [[LogService, { error: logError }]],
  );
  return ref;
}

const alice = { id: "ou-1", userId: "u-1", name: "Alice", email: "a@x.com", status: 2 };
const bob = { id: "ou-2", email: "b@x.com", status: 0 };

describe("member helpers", () => {
  it("maps statuses like UserStatusPipe", () => {
    expect(userStatusLabel(t, OrganizationUserStatusType.Revoked)).toBe("revoked");
    expect(userStatusLabel(t, OrganizationUserStatusType.Invited)).toBe("invited");
    expect(userStatusLabel(t, undefined)).toBe("unknown");
  });

  it("names like UserNamePipe", () => {
    expect(memberName({ name: " ", email: "e" })).toBe("e");
    expect(memberName({ name: "N", email: "e" })).toBe("N");
    expect(memberName(null)).toBeNull();
  });

  it("wraps the Angular validators unchanged", () => {
    expect(commaSeparatedEmailsValidator({ value: "a@x.com, b@x.com," })).toBeNull();
    expect(commaSeparatedEmailsValidator({ value: "nope" })).toEqual({
      multipleEmails: { message: "multipleInputEmails" },
    });
    expect(emailLimitValidator(1, (n) => `max ${n}`)({ value: "a@x.com,b@x.com" })).toEqual({
      tooManyEmails: { message: "max 1" },
    });
    expect(emailLimitValidator(1, String, ["b@x.com"])({ value: "a@x.com,b@x.com" })).toBeNull();
    const revoked = revokedEmailsRule(
      [{ email: "R@x.com", status: OrganizationUserStatusType.Revoked }] as never,
      "msg",
    );
    expect(revoked({ value: "r@x.com" })).toEqual({ revokedEmails: { message: "msg" } });
  });
});

describe("bulkStatusEntries", () => {
  it("marks errors, successes and filtered members", () => {
    const entries = bulkStatusEntries(
      {
        users: [alice, bob, { ...bob, id: "ou-3" }],
        filteredUsers: [alice, bob],
        successfulMessage: "ok",
      },
      [
        { id: "ou-1", error: "boom" },
        { id: "ou-2", error: "" },
      ],
      "filtered",
    );
    expect(entries.map((e) => [e.error, e.message])).toEqual([
      [true, "boom"],
      [false, "ok"],
      [false, "filtered"],
    ]);
  });
});

describe("BulkStatusDialog", () => {
  it("shows loading, then results, and closes", async () => {
    let resolve!: (v: unknown) => void;
    const request = new Promise((r) => (resolve = r));
    const ref = renderDialog(BulkStatusDialog, {
      users: [alice],
      filteredUsers: [alice],
      request,
      successfulMessage: "done",
    });
    expect(screen.getAllByText("loading").length).toBeGreaterThan(0);
    await act(async () => resolve([]));
    expect(await screen.findByText("done")).toBeTruthy();
    expect(screen.getAllByText("Alice").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("close"));
    expect(ref.close).toHaveBeenCalledWith();
  });

  it("logs a failed request", async () => {
    const error = jest.fn();
    renderDialog(
      BulkStatusDialog,
      {
        users: [],
        filteredUsers: [],
        request: Promise.reject(new Error("x")),
        successfulMessage: "",
      },
      error,
    );
    await waitFor(() => expect(error).toHaveBeenCalled());
  });
});

describe("BulkProgressDialog", () => {
  it("shows progress and closes at 100%", async () => {
    const progress$ = new BehaviorSubject(1);
    const ref = renderDialog(BulkProgressDialog, { progress$, allCount: 2 });
    expect(screen.getByText("bulkReinviteProgressTitle:1:2")).toBeTruthy();
    expect(document.querySelector("[role=progressbar]")!.getAttribute("aria-valuenow")).toBe("50");
    expect(ref.close).not.toHaveBeenCalled();
    act(() => progress$.next(2));
    await waitFor(() => expect(ref.close).toHaveBeenCalled());
  });
});

describe("BulkReinviteFailureDialog", () => {
  const data = {
    users: [alice, bob],
    result: { successful: [] as unknown[], failed: [{ id: "ou-2", error: "e" }] },
    organization: {},
  };

  it("lists failed members and resends them", () => {
    const ref = renderDialog(BulkReinviteFailureDialog, data);
    expect(screen.getByText("bulkReinviteFailureTitle")).toBeTruthy();
    expect(screen.getAllByText("b@x.com").length).toBeGreaterThan(0);
    expect(screen.queryByText("Alice")).toBeNull();
    fireEvent.click(screen.getByText("bulkResendInvitations"));
    expect(ref.close).toHaveBeenCalledWith([bob]);
  });

  it("uses the plural title and cancels with an empty list", () => {
    const ref = renderDialog(BulkReinviteFailureDialog, {
      ...data,
      result: { successful: [] as unknown[], failed: [{ id: "ou-1" }, { id: "ou-2" }] },
    });
    expect(screen.getByText("bulkReinviteFailuresTitle:2")).toBeTruthy();
    fireEvent.click(screen.getByText("cancel"));
    expect(ref.close).toHaveBeenCalledWith([]);
  });

  it("throws for an unknown member like Angular", () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() =>
      renderDialog(BulkReinviteFailureDialog, {
        ...data,
        result: { successful: [] as unknown[], failed: [{ id: "missing" }] },
      }),
    ).toThrow("Member not found");
  });
});

describe("InviteLinkCalloutDialog", () => {
  it.each([
    ["skip", InviteLinkCalloutDialogResult.Skip],
    ["showMeHow", InviteLinkCalloutDialogResult.ShowMeHow],
  ])("closes with %s", (label, result) => {
    const ref = renderDialog(InviteLinkCalloutDialog, undefined);
    expect(screen.getByText("inviteLinkCalloutHeading")).toBeTruthy();
    fireEvent.click(screen.getByText(label));
    expect(ref.close).toHaveBeenCalledWith(result);
  });
});
