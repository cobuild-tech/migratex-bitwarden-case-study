import { OrganizationUserStatusType } from "@bitwarden/common/admin-console/enums";

import { memberName, userStatusLabel } from "./member-helpers";

const t = (key: string) => `t:${key}`;

/** Port of the Angular `UserStatusPipe` and `UserNamePipe` specs. */
describe("userStatusLabel", () => {
  it.each([
    [OrganizationUserStatusType.Invited, "invited"],
    [OrganizationUserStatusType.Accepted, "accepted"],
    [OrganizationUserStatusType.Confirmed, "confirmed"],
    [OrganizationUserStatusType.Staged, "staged"],
    [OrganizationUserStatusType.Revoked, "revoked"],
  ])("labels status %s as %s", (status, key) => {
    expect(userStatusLabel(t, status)).toBe(`t:${key}`);
  });

  it.each([undefined, null, 999 as OrganizationUserStatusType])(
    "labels %s as unknown",
    (status) => {
      expect(userStatusLabel(t, status)).toBe("t:unknown");
    },
  );
});

describe("memberName", () => {
  it.each([
    [undefined, null],
    [{}, null],
    [{ name: "Alice", email: "a@example.com" }, "Alice"],
    [{ name: "  ", email: "a@example.com" }, "a@example.com"],
    [{ email: "a@example.com" }, "a@example.com"],
  ])("resolves %o to %s", (user, expected) => {
    expect(memberName(user)).toBe(expected);
  });
});
