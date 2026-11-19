import { AccessTokenView } from "../models/view/access-token.view";
import { getAccessTokenStatus, sortAccessTokenExpiration } from "./access.react";

const NOW = new Date("2025-06-01T12:00:00Z");
const days = (count: number) => new Date(NOW.getTime() + count * 86400000);
const token = (expireAt?: Date | null) => Object.assign(new AccessTokenView(), { expireAt });

describe("React access-token list logic", () => {
  it.each([
    [null, "active"],
    [undefined, "active"],
    [days(-1), "expired"],
    [days(3), "expiringSoon"],
    [days(8), "active"],
  ])("classifies expiration %p as %s", (expiration, expected) => {
    expect(getAccessTokenStatus(token(expiration), NOW)).toBe(expected);
  });

  it("sorts dated tokens before never-expiring tokens", () => {
    expect(sortAccessTokenExpiration(token(days(2)), token(null))).toBeLessThan(0);
    expect(sortAccessTokenExpiration(token(null), token(days(2)))).toBeGreaterThan(0);
    expect(sortAccessTokenExpiration(token(null), token(null))).toBe(0);
  });

  it("sorts two dated tokens chronologically", () => {
    expect(sortAccessTokenExpiration(token(days(1)), token(days(5)))).toBeLessThan(0);
    expect(sortAccessTokenExpiration(token(days(5)), token(days(1)))).toBeGreaterThan(0);
  });
});
