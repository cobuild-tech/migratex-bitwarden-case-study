import { fireEvent, screen } from "@testing-library/react";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { ServiceLocator } from "@bitwarden/react-core";

import { loaded, renderDrawer } from "../policy-edit-drawer.test-utils";
import { PolicyEditorContext } from "../policy-editor";
import { ossPolicyEditRegister } from "../policy-register";

import { masterPasswordPolicyEditor } from "./master-password";

const ctx: PolicyEditorContext = {
  t: (key) => key,
  organization: {} as Organization,
  services: {} as ServiceLocator,
};

function invalidWithMinLength(minLength: number) {
  const values = masterPasswordPolicyEditor.defaultValues({
    enabled: true,
    data: null,
  } as PolicyStatusResponse);
  return masterPasswordPolicyEditor.invalid!(
    { ...values, data: { ...values.data, minLength } },
    ctx,
  );
}

describe("master password policy definition", () => {
  it("has the Angular definition's attributes", () => {
    const policy = ossPolicyEditRegister.find((p) => p.name === "masterPassPolicyTitle");
    expect(policy).toBeDefined();
    expect(policy!.description).toBe("masterPassPolicyDesc");
  });

  it("hides the drawer's description, since the editor renders its own", async () => {
    const policy = ossPolicyEditRegister.find((p) => p.name === "masterPassPolicyTitle")!;
    expect(policy.showDescription).toBe(false);

    renderDrawer({ editor: masterPasswordPolicyEditor });
    await loaded();
    expect(screen.getByText("masterPassPolicyDesc")).toBeTruthy();
  });
});

describe("master password editor", () => {
  it.each([
    [12, false],
    [128, false],
    [11, true],
    [129, true],
  ])("validates a minimum length of %s (invalid: %s)", (minLength, invalid) => {
    expect(invalidWithMinLength(minLength)).toBe(invalid);
  });

  it("bounds the length input by Utils' minimum (12) and maximum (128)", async () => {
    expect(Utils.minimumPasswordLength).toBe(12);
    expect(Utils.maximumPasswordLength).toBe(128);

    renderDrawer({ editor: masterPasswordPolicyEditor });
    await loaded();
    const input = document.getElementById("minLength") as HTMLInputElement;
    expect(input.value).toBe(String(Utils.minimumPasswordLength));
    expect(input.min).toBe(String(Utils.minimumPasswordLength));
    expect(input.max).toBe(String(Utils.maximumPasswordLength));
  });

  it("offers complexity scores 0 to 4 after the empty choice", async () => {
    renderDrawer({ editor: masterPasswordPolicyEditor });
    await loaded();
    fireEvent.mouseDown(document.getElementById("minComplexity")!);
    const options = await screen.findAllByRole("option", { hidden: true });
    expect(options.map((o) => o.textContent?.trim())).toEqual([
      "-- select --",
      "weak (0)",
      "weak (1)",
      "weak (2)",
      "good (3)",
      "strong (4)",
    ]);
  });
});
