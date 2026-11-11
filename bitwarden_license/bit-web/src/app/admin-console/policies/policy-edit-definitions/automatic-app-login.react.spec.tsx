import { fireEvent, screen, waitFor } from "@testing-library/react";

import {
  loaded,
  renderDrawer,
  saveButton,
  saveDisabled,
} from "@bitwarden/web-vault/react/admin-console/policies/policy-edit-drawer.test-utils";

import { automaticAppLoginPolicyEditor } from "./automatic-app-login.react";

describe("automaticAppLoginPolicyEditor", () => {
  it("loads and saves the identity provider host", async () => {
    const { putPolicy } = renderDrawer({
      editor: automaticAppLoginPolicyEditor,
      response: { enabled: true, canToggleState: true, data: { idpHost: "idp.example.com" } },
    });
    await loaded();
    const input = screen.getByLabelText("automaticAppLoginIdpHostLabel") as HTMLInputElement;
    expect(input.value).toBe("idp.example.com");
    expect(screen.getByText("automaticAppLoginIdpHostDesc")).toBeTruthy();
    expect(saveDisabled()).toBe(true);
    fireEvent.change(input, { target: { value: "sso.example.com" } });
    await waitFor(() => expect(saveDisabled()).toBe(false));
    fireEvent.click(saveButton());
    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(putPolicy.mock.calls[0][2]).toEqual({
      policy: { enabled: true, data: { idpHost: "sso.example.com" } },
      metadata: null,
    });
  });

  it("defaults a new policy's host to null", async () => {
    const { putPolicy } = renderDrawer({ editor: automaticAppLoginPolicyEditor });
    await loaded();
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(putPolicy.mock.calls[0][2].policy).toEqual({ enabled: true, data: { idpHost: null } });
  });
});
