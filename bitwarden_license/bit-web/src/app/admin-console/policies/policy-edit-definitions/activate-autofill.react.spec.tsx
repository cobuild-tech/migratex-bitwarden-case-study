import { fireEvent, screen, waitFor } from "@testing-library/react";

import {
  loaded,
  policyDefinition,
  renderDrawer,
  saveButton,
  saveDisabled,
} from "@bitwarden/web-vault/react/admin-console/policies/policy-edit-drawer.test-utils";
import { policyRegistryFromRegister } from "@bitwarden/web-vault/react/admin-console/policies/policy-registry";

import { bitPolicyEditRegister } from "../policy-edit-register";
import { bitReactPolicyEditors } from "../react-policy-editors";

import { activateAutofillPolicyEditor } from "./activate-autofill.react";

describe("activateAutofillPolicyEditor", () => {
  it("shows the description with its help link and saves the switch", async () => {
    const { putPolicy } = renderDrawer({
      editor: activateAutofillPolicyEditor,
      policy: policyDefinition({ name: "enableAutofillOnPageLoad", showDescription: false }),
    });
    await loaded();
    expect(screen.getByText("exploitAutofillOnPageLoad").closest("a")!.getAttribute("href")).toBe(
      "https://bitwarden.com/help/auto-fill-browser/#on-page-load",
    );
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    await waitFor(() => expect(saveDisabled()).toBe(false));
    fireEvent.click(saveButton());
    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(putPolicy.mock.calls[0][2]).toEqual({
      policy: { enabled: true, data: null },
      metadata: null,
    });
  });
});

describe("bitReactPolicyEditors", () => {
  it("opens every OSS and bit-web policy in React", () => {
    const kinds = Object.fromEntries(
      policyRegistryFromRegister(bitPolicyEditRegister, bitReactPolicyEditors).policies.map((p) => [
        p.name,
        p.editor.kind,
      ]),
    );
    expect(kinds).toEqual(
      expect.objectContaining({
        disableExport: "react",
        freeFamiliesSponsorshipPolicyTitleV2: "react",
        enableAutofillOnPageLoad: "react",
        blockClaimedDomainAccountCreation: "react",
        sessionTimeoutPolicyTitle: "react",
        automaticAppLoginWithSSO: "react",
      }),
    );
    // Every registered policy is listed and opens a React editor.
    expect(Object.keys(kinds).sort()).toEqual(bitPolicyEditRegister.map((p) => p.name).sort());
    expect(new Set(Object.values(kinds))).toEqual(new Set(["react"]));
  });
});
