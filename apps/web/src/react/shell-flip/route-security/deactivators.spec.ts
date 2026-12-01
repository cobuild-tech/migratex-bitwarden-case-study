import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { SendFormService } from "@bitwarden/send-ui";

import { registerUnsavedSendEditsHandler } from "../../../app/tools/guards/unsaved-send-edits-handler";
import { registerPoliciesDeactivateHandler } from "../../admin-console/policies/policies-deactivate-handler";

import {
  policiesDeactivateGuard,
  unsavedSendEditsGuard,
  webRouteDeactivators,
} from "./deactivators";
import { locatorOf } from "./route-security-test-helpers";

const userId = "user-id" as UserId;

describe("unsavedSendEditsGuard", () => {
  const setup = () => {
    const sendFormService = mock<SendFormService>();
    return {
      sendFormService,
      guard: unsavedSendEditsGuard(locatorOf([[SendFormService, sendFormService]])),
    };
  };

  it("defers to the Sends page's registered handler", async () => {
    const { guard, sendFormService } = setup();
    const handler = jest.fn().mockResolvedValue(false);
    const unregister = registerUnsavedSendEditsHandler(handler);
    expect(await guard()).toBe(false);
    expect(sendFormService.promptForUnsavedEdits).not.toHaveBeenCalled();
    unregister();
  });

  it("prompts through the form service when no page registered", async () => {
    const { guard, sendFormService } = setup();
    sendFormService.promptForUnsavedEdits.mockResolvedValue(true);
    expect(await guard()).toBe(true);
    expect(sendFormService.promptForUnsavedEdits).toHaveBeenCalled();
  });
});

describe("policiesDeactivateGuard", () => {
  const setup = (status: AuthenticationStatus, account = true) => {
    const authService = mock<AuthService>();
    authService.authStatusFor$.mockReturnValue(of(status));
    const accountService = account ? mockAccountServiceWith(userId) : mock<AccountService>();
    if (!account) {
      accountService.activeAccount$ = of(null);
    }
    return policiesDeactivateGuard(
      locatorOf([
        [AccountService, accountService],
        [AuthService, authService],
      ]),
    );
  };

  it("always allows leaving when there is no account", async () => {
    expect(await setup(AuthenticationStatus.Unlocked, false)()).toBe(true);
  });

  it.each([AuthenticationStatus.Locked, AuthenticationStatus.LoggedOut])(
    "always allows leaving when %s, without asking the page",
    async (status) => {
      const handler = jest.fn().mockResolvedValue(false);
      const unregister = registerPoliciesDeactivateHandler(handler);
      expect(await setup(status)()).toBe(true);
      expect(handler).not.toHaveBeenCalled();
      unregister();
    },
  );

  it("defers to the registered page handler when unlocked", async () => {
    const unregister = registerPoliciesDeactivateHandler(async () => false);
    expect(await setup(AuthenticationStatus.Unlocked)()).toBe(false);
    unregister();
  });

  it("stops deferring to the page once its handler is released", async () => {
    const guard = setup(AuthenticationStatus.Unlocked);
    const release = registerPoliciesDeactivateHandler(async () => false);
    expect(await guard()).toBe(false);
    release();
    expect(await guard()).toBe(true);
  });

  it("allows leaving when the page registered nothing", async () => {
    expect(await setup(AuthenticationStatus.Unlocked)()).toBe(true);
  });
});

describe("webRouteDeactivators", () => {
  it("is keyed by the route tree ids", () => {
    expect(Object.keys(webRouteDeactivators).sort()).toEqual([
      "PoliciesDeactivateGuard",
      "unsavedSendEditsGuard",
    ]);
  });
});
