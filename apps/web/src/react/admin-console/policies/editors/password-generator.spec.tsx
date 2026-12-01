import { fireEvent, screen, waitFor } from "@testing-library/react";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { BuiltIn, Profile } from "@bitwarden/generator-core";
import { ServiceLocator } from "@bitwarden/react-core";

import { loaded, renderDrawer, saveDisabled } from "../policy-edit-drawer.test-utils";
import { PolicyEditorContext } from "../policy-editor";
import { ossPolicyEditRegister } from "../policy-register";

import { passwordGeneratorPolicyEditor } from "./password-generator";

const MIN_LENGTH = BuiltIn.password.profiles[Profile.account]!.constraints.default.length!.min!;

const ctx: PolicyEditorContext = {
  t: (key) => key,
  organization: {} as Organization,
  services: {} as ServiceLocator,
};

function withMinLength(
  minLength: number,
): ReturnType<typeof passwordGeneratorPolicyEditor.defaultValues> {
  const values = passwordGeneratorPolicyEditor.defaultValues({
    enabled: true,
    data: null,
  } as PolicyStatusResponse);
  return { ...values, data: { ...values.data, minLength } };
}

async function openTypeSelect() {
  fireEvent.mouseDown(document.getElementById("overrideType")!);
  return screen.findAllByRole("option", { hidden: true });
}

describe("password generator policy definition", () => {
  it("has the Angular definition's attributes", () => {
    const policy = ossPolicyEditRegister.find((p) => p.name === "passwordGenerator");
    expect(policy).toBeDefined();
    expect(policy!.description).toBe("passwordGeneratorPolicyDescV2");
    expect(policy!.showDescription).toBe(false);
  });
});

describe("password generator editor", () => {
  it("shows only the passphrase section when the override is passphrase", async () => {
    renderDrawer({
      editor: passwordGeneratorPolicyEditor,
      response: {
        enabled: true,
        canToggleState: true,
        data: { overridePasswordType: "passphrase" },
      },
    });
    await loaded();
    expect(screen.queryByText("generatedPassword")).toBeNull();
    expect(screen.getByText("generatedPassphrase")).toBeTruthy();
  });

  it("offers user preference, password and passphrase, and switches sections on selection", async () => {
    renderDrawer({ editor: passwordGeneratorPolicyEditor });
    await loaded();
    const options = await openTypeSelect();
    expect(options.map((o) => o.textContent?.trim())).toEqual([
      "userPreference",
      "password",
      "passphrase",
    ]);
    fireEvent.click(options.find((o) => o.textContent?.trim() === "passphrase")!);
    await waitFor(() => expect(screen.queryByText("generatedPassword")).toBeNull());
    expect(screen.getByText("generatedPassphrase")).toBeTruthy();
  });

  it("rejects a minimum length below the allowed minimum", async () => {
    expect(passwordGeneratorPolicyEditor.invalid!(withMinLength(MIN_LENGTH - 1), ctx)).toBe(true);

    renderDrawer({
      editor: passwordGeneratorPolicyEditor,
      response: { enabled: true, canToggleState: true, data: { overridePasswordType: "password" } },
    });
    await loaded();
    const input = screen.getByLabelText("minLength");
    expect(input.getAttribute("min")).toBe(String(MIN_LENGTH));
    fireEvent.change(input, { target: { value: String(MIN_LENGTH - 1) } });
    await waitFor(() => expect(saveDisabled()).toBe(true));
    fireEvent.change(input, { target: { value: String(MIN_LENGTH) } });
    await waitFor(() => expect(saveDisabled()).toBe(false));
  });

  it("accepts a minimum length within the allowed range", () => {
    expect(passwordGeneratorPolicyEditor.invalid!(withMinLength(MIN_LENGTH), ctx)).toBe(false);
  });
});
