import { act, fireEvent, screen, waitFor } from "@testing-library/react";

import { SavePolicyRequest } from "@bitwarden/common/admin-console/models/request/save-policy.request";
import { PolicyResponse } from "@bitwarden/common/admin-console/models/response/policy.response";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";

import { masterPasswordPolicyEditor } from "./editors/master-password";
import { organizationDataOwnershipPolicyEditor } from "./editors/organization-data-ownership";
import { enabledOnlyValues, EnabledSwitch } from "./editors/simple-toggle";
import { ReactPolicyEditor } from "./policy-editor";
import {
  loaded,
  POLICY_TYPE,
  policyDefinition,
  renderDrawer,
  saveButton,
  saveDisabled,
} from "./policy-edit-drawer.test-utils";
import { ossPolicyEditRegister } from "./policy-register";

describe("PolicyEditDrawer", () => {
  it("loads the policy and shows the title, badge, description and callouts", async () => {
    renderDrawer({
      policy: policyDefinition({
        prerequisiteKey: "prereq",
        prerequisiteLinkHref: "https://example.com",
        prerequisiteLinkTextKey: "learnMore",
        warningKey: "warn",
      }),
      response: { enabled: true, canToggleState: true, data: null },
    });
    await loaded();
    expect(screen.getByText("policyName")).toBeTruthy();
    expect(screen.getByText("on")).toBeTruthy();
    expect(screen.getByText("policyDesc")).toBeTruthy();
    expect(screen.getByText("prerequisite")).toBeTruthy();
    expect(screen.getByText("learnMore").closest("a")!.getAttribute("href")).toBe(
      "https://example.com",
    );
    expect(screen.getByText("warn")).toBeTruthy();
  });

  it("uses the VFO1 drawer keys and hides a warning marked hideWarningVfo1", async () => {
    renderDrawer({
      vfo1: true,
      policy: policyDefinition({
        nameVfo1: "nameVfo1",
        drawerDescriptionVfo1: "drawerDescVfo1",
        warningKey: "warn",
        hideWarningVfo1: true,
      }),
    });
    await loaded();
    expect(screen.getByText("nameVfo1")).toBeTruthy();
    expect(screen.getByText("drawerDescVfo1")).toBeTruthy();
    expect(screen.queryByText("warn")).toBeNull();
  });

  it("treats a 404 as a new, disabled policy", async () => {
    const getPolicy = jest.fn().mockRejectedValue({ statusCode: 404 });
    renderDrawer({ getPolicy });
    await loaded();
    expect(screen.getByText("off")).toBeTruthy();
    expect(saveDisabled()).toBe(true);
  });

  it("enables Save only once the policy changes, then saves, toasts and closes", async () => {
    const { putPolicy, showToast, ref } = renderDrawer();
    await loaded();
    expect(saveDisabled()).toBe(true);

    fireEvent.click(screen.getByLabelText("enablePolicy"));
    await waitFor(() => expect(saveDisabled()).toBe(false));
    fireEvent.click(saveButton());

    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(putPolicy).toHaveBeenCalledWith("org-1", POLICY_TYPE, {
      policy: { enabled: true, data: null },
      metadata: null,
    });
    await waitFor(() => expect(ref.close).toHaveBeenCalledWith("saved"));
    expect(showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "editedPolicyId:policyName",
    });
  });

  it("keeps Save disabled when the server says the policy cannot be toggled", async () => {
    renderDrawer({ response: { enabled: false, canToggleState: false, data: null } });
    await loaded();
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    await act(async () => undefined);
    expect(saveDisabled()).toBe(true);
  });

  it("shows an error toast when the organization has no key", async () => {
    const { putPolicy, showToast, ref } = renderDrawer({ orgKeys: {} });
    await loaded();
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "No encryption key for this organization.",
      }),
    );
    expect(putPolicy).not.toHaveBeenCalled();
    expect(ref.close).not.toHaveBeenCalled();
  });

  describe("discard guard", () => {
    it("closes without a prompt while the form is untouched", async () => {
      const { ref, openSimpleDialog } = renderDrawer();
      await loaded();
      await expect(ref.close()).resolves.toEqual({ closed: true });
      expect(openSimpleDialog).not.toHaveBeenCalled();
    });

    it("asks before discarding edits, and stays open when the user goes back", async () => {
      const { ref, openSimpleDialog } = renderDrawer();
      await loaded();
      fireEvent.click(screen.getByLabelText("enablePolicy"));
      openSimpleDialog.mockResolvedValueOnce(false);
      await expect(ref.close()).resolves.toEqual({ closed: false });
      expect(openSimpleDialog).toHaveBeenCalledWith(
        expect.objectContaining({ title: { key: "discardEditsTitle" }, type: "danger" }),
      );
    });

    it("counts a change the user reverted as an edit, as Angular's dirty flag does", async () => {
      const { ref, openSimpleDialog } = renderDrawer();
      await loaded();
      fireEvent.click(screen.getByLabelText("enablePolicy"));
      fireEvent.click(screen.getByLabelText("enablePolicy"));
      await ref.close();
      expect(openSimpleDialog).toHaveBeenCalled();
    });

    it("blocks unload while there are edits", async () => {
      renderDrawer();
      await loaded();
      fireEvent.click(screen.getByLabelText("enablePolicy"));
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    });

    it("disarms on lock so teardown never prompts", async () => {
      const { ref, openSimpleDialog, authStatus$ } = renderDrawer();
      await loaded();
      fireEvent.click(screen.getByLabelText("enablePolicy"));
      act(() => authStatus$.next(AuthenticationStatus.Locked));
      expect(ref.closePredicate).toBeUndefined();
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      await ref.close();
      expect(openSimpleDialog).not.toHaveBeenCalled();
    });
  });

  describe("multi-step presentation", () => {
    it("hides the badge while loading and enables Save without changes", async () => {
      let resolve!: (r: unknown) => void;
      const getPolicy = jest.fn(() => new Promise((r) => (resolve = r)));
      renderDrawer({
        editor: masterPasswordPolicyEditor,
        policy: policyDefinition({ showDescription: false }),
        getPolicy,
      });
      expect(screen.queryByText("off")).toBeNull();
      await act(async () => resolve(new PolicyResponse({ Enabled: false })));
      await loaded();
      expect(screen.getByText("off")).toBeTruthy();
      expect(saveDisabled()).toBe(false);
    });

    it("asserts the org keys before saving", async () => {
      const { showToast, putPolicy } = renderDrawer({
        editor: masterPasswordPolicyEditor,
        orgKeys: null,
      });
      await loaded();
      fireEvent.click(saveButton());
      await waitFor(() =>
        expect(showToast).toHaveBeenCalledWith({
          variant: "error",
          message: "Org keys not provided is null or undefined.",
        }),
      );
      expect(putPolicy).not.toHaveBeenCalled();
    });
  });

  describe("multi-step steps", () => {
    function twoStepEditor(
      firstResult: { closeDialog?: boolean } | undefined = undefined,
    ): ReactPolicyEditor<null> & { first: jest.Mock; second: jest.Mock } {
      const first = jest.fn(async (ctx: { savePolicy: () => Promise<void> }) => {
        await ctx.savePolicy();
        return firstResult;
      });
      const second = jest.fn(async (): Promise<undefined> => undefined);
      return {
        presentation: "multiStep",
        defaultValues: enabledOnlyValues,
        steps: [
          { sideEffect: first, Body: () => <p>step one body</p> },
          {
            sideEffect: second,
            Title: () => <span>step two title</span>,
            Body: () => <p>step two body</p>,
            Footer: () => (
              <button type="submit" form={undefined}>
                finish
              </button>
            ),
          },
        ],
        Fields: ({ currentStep }) => (currentStep === 0 ? <EnabledSwitch /> : null),
        first,
        second,
      };
    }

    it("shows Next until the last step, runs each side effect, then toasts and closes", async () => {
      const editor = twoStepEditor();
      const { putPolicy, ref, showToast } = renderDrawer({ editor });
      await loaded();
      expect(screen.getByText("next")).toBeTruthy();
      expect(screen.getByText("step one body")).toBeTruthy();
      fireEvent.click(screen.getByLabelText("enablePolicy"));
      fireEvent.click(screen.getByText("next"));

      await screen.findByText("step two title");
      expect(screen.getByText("step two body")).toBeTruthy();
      expect(screen.queryByLabelText("enablePolicy")).toBeNull();
      expect(putPolicy).toHaveBeenCalledWith("org-1", POLICY_TYPE, {
        policy: { enabled: true, data: null },
        metadata: null,
      });
      expect(ref.close).not.toHaveBeenCalled();
      expect(showToast).not.toHaveBeenCalled();

      // Advancing resets the discard guard's baseline.
      await act(async () => {
        expect((await ref.close()).closed).toBe(true);
      });
      ref.close.mockClear();

      fireEvent.click(screen.getByText("finish"));
      await waitFor(() => expect(ref.close).toHaveBeenCalledWith("saved"));
      expect(editor.second).toHaveBeenCalled();
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "editedPolicyId:policyName",
      });
    });

    it("ends the workflow when a side effect returns closeDialog", async () => {
      const editor = twoStepEditor({ closeDialog: true });
      const { ref, showToast } = renderDrawer({ editor });
      await loaded();
      fireEvent.click(screen.getByText("next"));
      await waitFor(() => expect(ref.close).toHaveBeenCalledWith("saved"));
      expect(editor.second).not.toHaveBeenCalled();
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "editedPolicyId:policyName",
      });
      // The step was not advanced.
      expect(screen.getByText("step one body")).toBeTruthy();
      expect(screen.queryByText("step two title")).toBeNull();
    });

    it("shows an error toast and stays on the step when a side effect throws", async () => {
      const editor = twoStepEditor();
      editor.first.mockRejectedValueOnce(new Error("Save failed"));
      const { ref, showToast } = renderDrawer({ editor });
      await loaded();
      fireEvent.click(screen.getByText("next"));
      await waitFor(() =>
        expect(showToast).toHaveBeenCalledWith({ variant: "error", message: "Save failed" }),
      );
      expect(screen.getByText("step one body")).toBeTruthy();
      expect(screen.queryByText("step two title")).toBeNull();
      expect(ref.close).not.toHaveBeenCalled();
    });

    it("advances a step without a side effect, and closes on a last step without one", async () => {
      const editor: ReactPolicyEditor<null> = {
        presentation: "multiStep",
        defaultValues: enabledOnlyValues,
        steps: [{ Body: () => <p>step one body</p> }, { Body: () => <p>step two body</p> }],
        Fields: () => null,
      };
      const { ref, showToast, putPolicy } = renderDrawer({ editor });
      await loaded();
      fireEvent.click(screen.getByText("next"));
      await screen.findByText("step two body");
      expect(ref.close).not.toHaveBeenCalled();

      fireEvent.click(saveButton());
      await waitFor(() => expect(ref.close).toHaveBeenCalledWith("saved"));
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "editedPolicyId:policyName",
      });
      expect(putPolicy).not.toHaveBeenCalled();
    });

    it.each([
      [false, "editedPolicyId:policyName"],
      [true, "editedPolicyId:policyNameVfo1"],
    ])("names the policy in the success toast by the VFO1 flag (%s)", async (vfo1, message) => {
      const editor: ReactPolicyEditor<null> = {
        presentation: "multiStep",
        defaultValues: enabledOnlyValues,
        steps: [{}],
        Fields: () => null,
      };
      const { ref, showToast } = renderDrawer({
        editor,
        vfo1,
        policy: policyDefinition({ nameVfo1: "policyNameVfo1" }),
      });
      await loaded();
      fireEvent.click(saveButton());
      await waitFor(() => expect(ref.close).toHaveBeenCalledWith("saved"));
      expect(showToast).toHaveBeenCalledWith({ variant: "success", message });
    });

    it("disables the default button while the editor's data is invalid", async () => {
      const editor: ReactPolicyEditor<null> = {
        presentation: "multiStep",
        defaultValues: enabledOnlyValues,
        invalid: (values) => !values.enabled,
        Fields: () => <EnabledSwitch />,
      };
      renderDrawer({ editor });
      await loaded();
      expect(saveDisabled()).toBe(true);
      fireEvent.click(screen.getByLabelText("enablePolicy"));
      await waitFor(() => expect(saveDisabled()).toBe(false));
    });

    it("lets the next step's own footer replace the default button", async () => {
      const editor = twoStepEditor();
      renderDrawer({ editor });
      await loaded();
      fireEvent.click(screen.getByText("next"));
      await screen.findByText("finish");
      expect(screen.queryByText("next")).toBeNull();
      expect(screen.queryByText("save")).toBeNull();
    });

    it("passes the org key to an async buildRequest", async () => {
      const buildRequest = jest.fn(async (): Promise<SavePolicyRequest> => ({
        policy: { enabled: true, data: null },
        metadata: { extra: "x" },
      }));
      const { putPolicy } = renderDrawer({
        editor: { ...masterPasswordPolicyEditor, buildRequest },
        orgKeys: { "org-1": "org-key" },
      });
      await loaded();
      fireEvent.click(saveButton());
      await waitFor(() => expect(putPolicy).toHaveBeenCalled());
      expect(buildRequest).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ orgKey: "org-key" }),
      );
      expect(putPolicy.mock.calls[0][2].metadata).toEqual({ extra: "x" });
    });
  });

  describe("real multi-step policies", () => {
    it.each([
      ["masterPassPolicyTitle", masterPasswordPolicyEditor],
      ["centralizeDataOwnership", organizationDataOwnershipPolicyEditor],
    ])("renders %s with the policy name as the title and an On/Off badge", async (name, editor) => {
      const policy = ossPolicyEditRegister.find((p) => p.name === name)!;
      renderDrawer({
        editor,
        policy,
        organization: { id: "org-1", keyConnectorEnabled: false, useMyItems: false },
      });
      await loaded();
      expect(screen.getByText(name)).toBeTruthy();
      expect(screen.getByText("off")).toBeTruthy();
    });
  });

  describe("modal presentation", () => {
    it("hides the badge and adds a Cancel button that closes through the discard guard", async () => {
      const { ref } = renderDrawer({ editor: masterPasswordPolicyEditor, modal: true });
      await loaded();
      expect(screen.queryByText("off")).toBeNull();
      fireEvent.click(screen.getByText("cancel"));
      await waitFor(() => expect(ref.close).toHaveBeenCalledWith());
    });
  });
});
