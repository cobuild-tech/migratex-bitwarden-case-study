import { fireEvent, screen, waitFor } from "@testing-library/react";
import { firstValueFrom } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";

import { loaded, renderDrawer } from "../policy-edit-drawer.test-utils";
import { ossPolicyEditRegister } from "../policy-register";

import { resetPasswordPolicyEditor } from "./reset-password";

function autoEnroll() {
  return screen.getByLabelText("resetPasswordPolicyAutoEnrollCheckboxV2") as HTMLInputElement;
}

function isDisabled(element: HTMLInputElement) {
  return element.disabled || element.getAttribute("aria-disabled") === "true";
}

describe("reset password policy definition", () => {
  it("has the Angular definition's attributes", async () => {
    const policy = ossPolicyEditRegister.find((p) => p.name === "accountRecoveryPolicy");
    expect(policy).toBeDefined();
    expect(policy!.showDescription).toBe(false);
    const display = (useResetPassword: boolean) =>
      firstValueFrom(policy!.display$({ useResetPassword } as Organization, {} as ConfigService));
    expect(await display(true)).toBe(true);
    expect(await display(false)).toBe(false);
  });
});

describe("reset password editor", () => {
  it("enables auto-enrollment when the policy is initially on", async () => {
    renderDrawer({
      editor: resetPasswordPolicyEditor,
      response: { enabled: true, canToggleState: true, data: { autoEnrollEnabled: false } },
    });
    await loaded();
    expect(isDisabled(autoEnroll())).toBe(false);
  });

  it("disables and unchecks auto-enrollment when the policy is turned off", async () => {
    renderDrawer({
      editor: resetPasswordPolicyEditor,
      response: { enabled: true, canToggleState: true, data: { autoEnrollEnabled: true } },
    });
    await loaded();
    expect(autoEnroll().checked).toBe(true);
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    await waitFor(() => expect(isDisabled(autoEnroll())).toBe(true));
    expect(autoEnroll().checked).toBe(false);
  });
});
