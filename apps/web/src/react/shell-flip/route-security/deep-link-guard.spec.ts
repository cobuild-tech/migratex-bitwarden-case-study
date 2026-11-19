import { mock } from "jest-mock-extended";

import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { RouterService } from "@bitwarden/web-vault/app/core";

import { deepLinkGuard } from "./deep-link-guard";
import { guardContext, locatorOf, requestFor } from "./route-security-test-helpers";

describe("deepLinkGuard", () => {
  const setup = (status: AuthenticationStatus) => {
    const authService = mock<AuthService>();
    authService.getAuthStatus.mockResolvedValue(status);
    const routerService = mock<RouterService>();
    const guard = deepLinkGuard(
      locatorOf([
        [AuthService, authService],
        [RouterService, routerService],
      ]),
    );
    return { guard, routerService };
  };

  it.each([AuthenticationStatus.LoggedOut, AuthenticationStatus.Locked])(
    "persists the URL when the user is %s",
    async (status) => {
      const { guard, routerService } = setup(status);
      expect(await guard(guardContext("/vault?cipherId=1"))).toBe(true);
      expect(routerService.persistLoginRedirectUrl).toHaveBeenCalledWith("/vault?cipherId=1");
    },
  );

  it("persists the hash router path, not the browser URL", async () => {
    const { guard, routerService } = setup(AuthenticationStatus.LoggedOut);
    await guard({
      ...guardContext(),
      request: requestFor("https://v.example/index.html#/settings/security"),
    });
    expect(routerService.persistLoginRedirectUrl).toHaveBeenCalledWith("/settings/security");
  });

  it("does not persist when the user is unlocked", async () => {
    const { guard, routerService } = setup(AuthenticationStatus.Unlocked);
    routerService.getAndClearLoginRedirectUrl.mockResolvedValue(undefined);
    expect(await guard(guardContext("/vault"))).toBe(true);
    expect(routerService.persistLoginRedirectUrl).not.toHaveBeenCalled();
  });

  it("redirects an unlocked user to the stored deep link", async () => {
    const { guard, routerService } = setup(AuthenticationStatus.Unlocked);
    routerService.getAndClearLoginRedirectUrl.mockResolvedValue("/sends?x=1");
    expect(await guard(guardContext("/vault"))).toBe("/sends?x=1");
  });

  it("continues when the stored link is empty", async () => {
    const { guard, routerService } = setup(AuthenticationStatus.Unlocked);
    routerService.getAndClearLoginRedirectUrl.mockResolvedValue("");
    expect(await guard(guardContext("/vault"))).toBe(true);
  });
});
