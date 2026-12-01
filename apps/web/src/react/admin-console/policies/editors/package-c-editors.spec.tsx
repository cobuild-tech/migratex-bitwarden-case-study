import { fireEvent, screen, waitFor } from "@testing-library/react";
import { of } from "rxjs";

import { AutomaticUserConfirmationService } from "@bitwarden/auto-confirm";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { SavePolicyRequest } from "@bitwarden/common/admin-console/models/request/save-policy.request";
import { EncryptService } from "@bitwarden/legacy-crypto";

import { loaded, renderDrawer, saveButton, saveDisabled } from "../policy-edit-drawer.test-utils";

import { autoConfirmPolicyEditor } from "./auto-confirm";
import { organizationDataOwnershipPolicyEditor } from "./organization-data-ownership";
import { resetPasswordPolicyEditor } from "./reset-password";

function isDisabled(element: HTMLElement) {
  return (element as HTMLInputElement).disabled || element.getAttribute("aria-disabled") === "true";
}

describe("reset password (account recovery)", () => {
  it("disables auto-enrollment while off and saves it once the policy is on", async () => {
    const { putPolicy } = renderDrawer({
      editor: resetPasswordPolicyEditor,
      organization: { id: "org-1", keyConnectorEnabled: true },
    });
    await loaded();
    expect(screen.getByText("keyConnectorPolicyRestriction")).toBeTruthy();
    expect(screen.getByText("accountRecoveryPolicySingleOrgReqV2")).toBeTruthy();
    const autoEnroll = screen.getByLabelText("resetPasswordPolicyAutoEnrollCheckboxV2");
    expect(isDisabled(autoEnroll)).toBe(true);

    fireEvent.click(screen.getByLabelText("enablePolicy"));
    await waitFor(() => expect(isDisabled(autoEnroll)).toBe(false));
    fireEvent.click(autoEnroll);
    fireEvent.click(saveButton());
    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(putPolicy.mock.calls[0][2]).toEqual({
      policy: { enabled: true, data: { autoEnrollEnabled: true } },
      metadata: null,
    });
  });

  it("clears auto-enrollment when the policy is turned off", async () => {
    const { putPolicy } = renderDrawer({
      editor: resetPasswordPolicyEditor,
      response: { enabled: true, canToggleState: true, data: { autoEnrollEnabled: true } },
    });
    await loaded();
    expect(saveDisabled()).toBe(true);
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(putPolicy.mock.calls[0][2].policy).toEqual({
      enabled: false,
      data: { autoEnrollEnabled: false },
    });
  });
});

describe("organization data ownership", () => {
  const encryptString = jest.fn().mockResolvedValue({ encryptedString: "2.enc|name" });
  const extra: [unknown, unknown][] = [[EncryptService, { encryptString }]];

  beforeEach(() => encryptString.mockClear());

  it("hides the transfer prompt without My Items and sends the encrypted collection name", async () => {
    const { putPolicy } = renderDrawer({
      editor: organizationDataOwnershipPolicyEditor,
      orgKeys: { "org-1": "org-key" },
      organization: { id: "org-1", useMyItems: false },
      extra,
    });
    await loaded();
    expect(screen.queryByLabelText("promptUsersToMoveItemsV2")).toBeNull();
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(encryptString).toHaveBeenCalledWith("myItems", "org-key");
    expect(putPolicy.mock.calls[0][2]).toEqual({
      policy: { enabled: true, data: { enableIndividualItemsTransfer: false } },
      metadata: { defaultUserCollectionName: "2.enc|name" },
    });
  });

  it("enables the transfer prompt with My Items once the policy is on", async () => {
    const { putPolicy } = renderDrawer({
      editor: organizationDataOwnershipPolicyEditor,
      organization: { id: "org-1", useMyItems: true },
      extra,
    });
    await loaded();
    const transfer = screen.getByLabelText("promptUsersToMoveItemsV2");
    expect(isDisabled(transfer)).toBe(true);
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    await waitFor(() => expect(isDisabled(transfer)).toBe(false));
    fireEvent.click(transfer);
    fireEvent.click(saveButton());
    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(putPolicy.mock.calls[0][2].policy.data).toEqual({ enableIndividualItemsTransfer: true });
  });

  it("shows an encryption failure as an error toast", async () => {
    encryptString.mockResolvedValueOnce({ encryptedString: null });
    const { putPolicy, showToast } = renderDrawer({
      editor: organizationDataOwnershipPolicyEditor,
      extra,
    });
    await loaded();
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({ variant: "error", message: "Encryption error" }),
    );
    expect(putPolicy).not.toHaveBeenCalled();
  });
});

describe("auto confirm", () => {
  function render({
    policies = [] as { type: PolicyType; enabled: boolean }[],
    organization = { id: "org-1", isAdmin: true, canManagePolicies: true } as unknown,
    response = { enabled: false, canToggleState: true, data: null } as unknown,
    putPolicy = undefined as jest.Mock | undefined,
    firstTimeDialog = false,
  } = {}) {
    const upsert = jest.fn().mockResolvedValue(undefined);
    const result = renderDrawer({
      editor: autoConfirmPolicyEditor,
      response,
      organization,
      policy: {
        name: "automaticUserConfirmation",
        description: "autoConfirmDescription",
        type: PolicyType.AutomaticUserConfirmation,
        showDescription: false,
        firstTimeDialog,
        enabled: (p: { enabled: boolean }) => p.enabled,
      } as never,
      extra: [
        [PolicyService, { policies$: () => of(policies) }],
        [
          AutomaticUserConfirmationService,
          { configuration$: () => of({ showSetupDialog: true }), upsert },
        ],
      ],
    });
    if (putPolicy) {
      // Replace the drawer's default mock with the scenario's.
      result.putPolicy.mockImplementation(putPolicy);
    }
    return { ...result, upsert };
  }

  async function acceptAndEnable() {
    await screen.findByText("saveAndContinue");
    const enable = screen.getByLabelText("enablePolicy");
    expect(isDisabled(enable)).toBe(true);
    fireEvent.click(screen.getByLabelText("autoConfirmCheckBoxLabel"));
    await waitFor(() => expect(isDisabled(enable)).toBe(false));
    fireEvent.click(enable);
  }

  function saveAndContinue() {
    return screen.getByText("saveAndContinue").closest("button")!;
  }

  it("needs the risk accepted, turns Single organization on first, then shows the extension step", async () => {
    const { putPolicy, upsert, ref, navigate } = render({ firstTimeDialog: true });
    expect(await screen.findByText("availableNow")).toBeTruthy();
    expect(saveAndContinue().getAttribute("aria-disabled")).toBe("true");
    await acceptAndEnable();
    await waitFor(() => expect(saveAndContinue().getAttribute("aria-disabled")).not.toBe("true"));
    fireEvent.click(saveAndContinue());

    await screen.findByText("howToTurnOnAutoConfirm");
    expect(putPolicy.mock.calls.map((c) => [c[1], c[2].policy.enabled])).toEqual([
      [PolicyType.SingleOrg, true],
      [PolicyType.AutomaticUserConfirmation, true],
    ]);
    expect(upsert).toHaveBeenCalledWith("user-1", { showSetupDialog: false });
    expect(ref.close).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("openExtension"));
    await waitFor(() => expect(ref.close).toHaveBeenCalledWith("saved"));
    expect(navigate).toHaveBeenCalledWith(["/browser-extension-prompt"], {
      queryParams: { url: "AutoConfirm" },
    });
  });

  it("rolls Single organization back when the auto-confirm save fails", async () => {
    const putPolicy = jest.fn<Promise<void>, [string, PolicyType, SavePolicyRequest]>(
      async (_org, type) => {
        if (type === PolicyType.AutomaticUserConfirmation) {
          throw new Error("boom");
        }
      },
    );
    const { showToast, upsert } = render({ putPolicy });
    await acceptAndEnable();
    fireEvent.click(saveAndContinue());
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({ variant: "error", message: "boom" }),
    );
    expect(putPolicy.mock.calls.map((c) => [c[1], c[2].policy.enabled])).toEqual([
      [PolicyType.SingleOrg, true],
      [PolicyType.AutomaticUserConfirmation, true],
      [PolicyType.SingleOrg, false],
    ]);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("closes after saving when the policy is turned off, without touching Single organization", async () => {
    const { putPolicy, ref } = render({
      response: { enabled: true, canToggleState: true, data: null },
      policies: [
        { type: PolicyType.SingleOrg, enabled: true },
        { type: PolicyType.AutomaticUserConfirmation, enabled: true },
      ],
    });
    await screen.findByText("autoConfirmSingleOrgExemption");
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    fireEvent.click(saveAndContinue());
    await waitFor(() => expect(ref.close).toHaveBeenCalledWith("saved"));
    expect(putPolicy.mock.calls.map((c) => [c[1], c[2].policy.enabled])).toEqual([
      [PolicyType.AutomaticUserConfirmation, false],
    ]);
  });

  it("closes after saving for a user who can only manage policies", async () => {
    const { ref } = render({
      organization: { id: "org-1", isAdmin: false, canManagePolicies: true },
    });
    await acceptAndEnable();
    fireEvent.click(saveAndContinue());
    await waitFor(() => expect(ref.close).toHaveBeenCalledWith("saved"));
    expect(screen.queryByText("howToTurnOnAutoConfirm")).toBeNull();
  });

  it("unchecking the risk turns the switch back off", async () => {
    render();
    await acceptAndEnable();
    fireEvent.click(screen.getByLabelText("autoConfirmCheckBoxLabel"));
    await waitFor(() => expect(saveAndContinue().getAttribute("aria-disabled")).toBe("true"));
    expect(isDisabled(screen.getByLabelText("enablePolicy"))).toBe(true);
  });
});
