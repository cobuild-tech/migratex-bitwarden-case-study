import { fireEvent, screen, waitFor } from "@testing-library/react";

import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";

import { loaded, renderDrawer, saveButton, saveDisabled } from "../policy-edit-drawer.test-utils";
import { defaultPolicyRequest } from "../policy-editor";

import { simpleTogglePolicyEditor as editor } from "./simple-toggle";

describe("simple toggle request", () => {
  it.each([true, false])("sends enabled: %s with no data for the saved toggle", (enabled) => {
    const values = editor.defaultValues(new PolicyStatusResponse({ Enabled: enabled }));
    expect(defaultPolicyRequest(editor, values)).toEqual({
      policy: { enabled, data: null },
      metadata: null,
    });
  });

  it("sends enabled: true when a disabled policy is turned on in the form", async () => {
    const { putPolicy } = renderDrawer({ editor });
    await loaded();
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
