import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";

import { registerPoliciesDeactivateHandler } from "./policies-deactivate-handler";
import { PoliciesDeactivateGuard } from "./policies-deactivate.guard";
import type { PoliciesComponent } from "./policies.component";

describe("PoliciesDeactivateGuard", () => {
  function guard(status = AuthenticationStatus.Unlocked) {
    const accounts = mock<AccountService>();
    (accounts as { activeAccount$: unknown }).activeAccount$ = of({ id: "user-1" });
    const auth = mock<AuthService>();
    auth.authStatusFor$.mockReturnValue(of(status));
    return new PoliciesDeactivateGuard(accounts, auth);
  }

  it("calls the Angular component's canDeactivate", async () => {
    const component = { canDeactivate: jest.fn().mockResolvedValue(false) };
    await expect(guard().canDeactivate(component as unknown as PoliciesComponent)).resolves.toBe(
      false,
    );
  });

  it("uses the React page's handler for the React route host", async () => {
    const release = registerPoliciesDeactivateHandler(() => Promise.resolve(false));
    await expect(guard().canDeactivate({} as PoliciesComponent)).resolves.toBe(false);
    release();
    await expect(guard().canDeactivate({} as PoliciesComponent)).resolves.toBe(true);
  });

  it("allows navigation while locked without asking the page", async () => {
    const handler = jest.fn();
    const release = registerPoliciesDeactivateHandler(handler);
    await expect(
      guard(AuthenticationStatus.Locked).canDeactivate({} as PoliciesComponent),
    ).resolves.toBe(true);
    expect(handler).not.toHaveBeenCalled();
    release();
  });
});
