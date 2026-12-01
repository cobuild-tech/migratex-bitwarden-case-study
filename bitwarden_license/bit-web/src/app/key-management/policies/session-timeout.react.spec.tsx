import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import {
  SessionTimeoutAction,
  SessionTimeoutType,
} from "@bitwarden/common/key-management/session-timeout";
import { VaultTimeoutAction } from "@bitwarden/common/key-management/vault-timeout";
import { DialogScope, DialogService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";
import {
  loaded,
  policyDefinition,
  renderDrawer,
  saveButton,
  saveDisabled,
} from "@bitwarden/web-vault/react/admin-console/policies/policy-edit-drawer.test-utils";

import {
  SessionTimeoutConfirmationNeverDialog,
  sessionTimeoutPolicyEditor,
  sessionTimeoutRequestData,
} from "./session-timeout.react";

const policy = policyDefinition({
  name: "sessionTimeoutPolicyTitle",
  showDescription: false,
  prerequisiteKey: "requireSsoPolicyReqV2",
});

function renderSessionTimeout(response: unknown, confirmNever = true, confirmSystemLock = true) {
  const open = jest.fn(() => ({ closed: of(confirmNever) }));
  const openSimpleDialog = jest.fn().mockResolvedValue(confirmSystemLock);
  const result = renderDrawer({
    editor: sessionTimeoutPolicyEditor,
    policy,
    response,
    extra: [[DialogService, { open, openSimpleDialog }]],
  });
  return { ...result, open, openSimpleDialogMock: openSimpleDialog };
}

function chooseType(label: string) {
  // The search input of the "maximum allowed timeout" select.
  const type = document.getElementById("type-search")!;
  fireEvent.change(type, { target: { value: label } });
  // Role queries compute styles, which the web test setup stubs out.
  const option = Array.from(document.querySelectorAll<HTMLElement>("[role=option]")).find(
    (element) => element.textContent?.trim() === label,
  );
  fireEvent.click(option!);
}

function hoursInput() {
  return screen.queryByLabelText(/^hours/) as HTMLInputElement | null;
}

function minutesInput() {
  return screen.queryByLabelText(/^minutes/) as HTMLInputElement | null;
}

/** Labels of a select's options, in order, after opening it from the keyboard. */
function optionLabels(id: "type" | "action") {
  fireEvent.keyDown(document.getElementById(`${id}-search`)!, { key: "ArrowDown" });
  const labels = Array.from(document.querySelectorAll<HTMLElement>("[role=option]")).map(
    (element) => element.textContent?.trim(),
  );
  fireEvent.keyDown(document.getElementById(`${id}-search`)!, { key: "Escape" });
  return labels;
}

function selectedType() {
  return screen.getAllByTestId("bit-select-value")[0].textContent;
}

const ALL_ACTIONS: SessionTimeoutAction[] = [
  null,
  VaultTimeoutAction.Lock,
  VaultTimeoutAction.LogOut,
];
const NON_CUSTOM_TYPES: SessionTimeoutType[] = [
  "never",
  "onAppRestart",
  "onSystemLock",
  "immediately",
];

describe("sessionTimeoutPolicyEditor", () => {
  describe("defaultValues", () => {
    it("starts with no type, 8 hours, 0 minutes and no action when the policy has no data", () => {
      expect(
        sessionTimeoutPolicyEditor.defaultValues({ enabled: false, data: null } as never),
      ).toEqual({
        enabled: false,
        data: { type: null, hours: 8, minutes: 0, action: null },
      });
    });

    it("reads legacy data without a type but with minutes as custom", () => {
      expect(
        sessionTimeoutPolicyEditor.defaultValues({
          enabled: true,
          data: { minutes: 500, action: VaultTimeoutAction.Lock },
        } as never).data,
      ).toEqual({ type: "custom", hours: 8, minutes: 20, action: VaultTimeoutAction.Lock });
    });

    it.each(
      [...NON_CUSTOM_TYPES, "custom" as SessionTimeoutType].flatMap((type) =>
        ALL_ACTIONS.map((action) => [type, action] as const),
      ),
    )("loads type %s with action %s", (type, action) => {
      expect(
        sessionTimeoutPolicyEditor.defaultValues({
          enabled: true,
          data: { type, minutes: 510, action },
        } as never).data,
      ).toEqual({ type, hours: 8, minutes: 30, action });
    });
  });

  it("shows the type and action selects with every option in order", async () => {
    renderSessionTimeout({ enabled: false, canToggleState: true, data: null });
    await loaded();
    expect(optionLabels("type")).toEqual([
      "immediately",
      "custom",
      "onSystemLock",
      "onAppRestart",
      "never",
    ]);
    expect(optionLabels("action")).toEqual(["userPreference", "lock", "logOut"]);
    expect(hoursInput()).toBeNull();
    expect(minutesInput()).toBeNull();
  });

  it("shows enabled hours and minutes for a saved custom timeout", async () => {
    renderSessionTimeout({
      enabled: true,
      canToggleState: true,
      data: { type: "custom", minutes: 510, action: VaultTimeoutAction.Lock },
    });
    await loaded();
    expect(hoursInput()!.value).toBe("8");
    expect(minutesInput()!.value).toBe("30");
    expect(hoursInput()!.disabled).toBe(false);
    expect(minutesInput()!.disabled).toBe(false);
  });

  it.each(NON_CUSTOM_TYPES)("hides hours and minutes for a saved %s timeout", async (type) => {
    renderSessionTimeout({
      enabled: true,
      canToggleState: true,
      data: { type, minutes: 510, action: null },
    });
    await loaded();
    expect(selectedType()).toBe(type);
    expect(hoursInput()).toBeNull();
    expect(minutesInput()).toBeNull();
  });

  it.each(NON_CUSTOM_TYPES)("hides hours and minutes when custom changes to %s", async (type) => {
    renderSessionTimeout({
      enabled: true,
      canToggleState: true,
      data: { type: "custom", minutes: 480, action: null },
    });
    await loaded();
    expect(hoursInput()!.value).toBe("8");
    expect(minutesInput()!.value).toBe("0");
    chooseType(type);
    await waitFor(() => expect(selectedType()).toBe(type));
    expect(hoursInput()).toBeNull();
    expect(minutesInput()).toBeNull();
  });

  it.each(NON_CUSTOM_TYPES)("shows hours and minutes when %s changes to custom", async (type) => {
    renderSessionTimeout({
      enabled: true,
      canToggleState: true,
      data: { type, minutes: 480, action: null },
    });
    await loaded();
    expect(hoursInput()).toBeNull();
    chooseType("custom");
    await screen.findByLabelText(/^hours/);
    // Let the new fields register and validate before editing them.
    await act(async () => undefined);
    fireEvent.change(minutesInput()!, { target: { value: "1" } });
    await act(async () => undefined);
    expect(hoursInput()!.value).toBe("8");
    expect(minutesInput()!.value).toBe("1");
    expect(hoursInput()!.disabled).toBe(false);
    expect(minutesInput()!.disabled).toBe(false);
  });

  it.each(["custom", "onAppRestart", "immediately"])(
    "does not ask for confirmation when changing to %s",
    async (type) => {
      const { open, openSimpleDialogMock } = renderSessionTimeout({
        enabled: true,
        canToggleState: true,
        data: null,
      });
      await loaded();
      chooseType(type);
      await waitFor(() => expect(selectedType()).toBe(type));
      // Let the queued confirmation settle.
      await act(async () => undefined);
      expect(open).not.toHaveBeenCalled();
      expect(openSimpleDialogMock).not.toHaveBeenCalled();
    },
  );

  it("asks only the never dialog when changing to never", async () => {
    const { open, openSimpleDialogMock } = renderSessionTimeout({
      enabled: true,
      canToggleState: true,
      data: null,
    });
    await loaded();
    chooseType("never");
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(SessionTimeoutConfirmationNeverDialog, {
        disableClose: true,
      }),
    );
    expect(openSimpleDialogMock).not.toHaveBeenCalled();
    expect(selectedType()).toBe("never");
  });

  it("asks the on-system-lock simple dialog and keeps the type when confirmed", async () => {
    const { open, openSimpleDialogMock } = renderSessionTimeout({
      enabled: true,
      canToggleState: true,
      data: null,
    });
    await loaded();
    chooseType("onSystemLock");
    await waitFor(() =>
      expect(openSimpleDialogMock).toHaveBeenCalledWith({
        type: "info",
        title: { key: "sessionTimeoutConfirmationOnSystemLockTitle" },
        content: { key: "sessionTimeoutConfirmationOnSystemLockDescription" },
        acceptButtonText: { key: "continue" },
        cancelButtonText: { key: "cancel" },
      }),
    );
    expect(open).not.toHaveBeenCalled();
    expect(selectedType()).toBe("onSystemLock");
  });

  it("reverts to the previous type when never is declined", async () => {
    const { open, openSimpleDialogMock } = renderSessionTimeout(
      { enabled: true, canToggleState: true, data: { type: "immediately", minutes: 480 } },
      false,
      true,
    );
    await loaded();
    chooseType("never");
    await waitFor(() => expect(open).toHaveBeenCalled());
    await waitFor(() => expect(selectedType()).toBe("immediately"));
    expect(openSimpleDialogMock).not.toHaveBeenCalled();
  });

  it("reverts to the last confirmed type across repeated declines", async () => {
    const { open, openSimpleDialogMock } = renderSessionTimeout(
      { enabled: true, canToggleState: true, data: { type: "custom", minutes: 480 } },
      false,
      false,
    );
    await loaded();
    chooseType("never");
    await waitFor(() => expect(open).toHaveBeenCalled());
    await waitFor(() => expect(selectedType()).toBe("custom"));
    chooseType("onSystemLock");
    await waitFor(() => expect(openSimpleDialogMock).toHaveBeenCalled());
    // Back to custom, not to the declined never.
    await waitFor(() => expect(selectedType()).toBe("custom"));
    expect(hoursInput()).not.toBeNull();
  });

  it("reads legacy data without a type as custom and saves hours and minutes as minutes", async () => {
    const { putPolicy } = renderSessionTimeout({
      enabled: true,
      canToggleState: true,
      data: { minutes: 90 },
    });
    await loaded();
    expect(screen.getByText("requireSsoPolicyReqV2")).toBeTruthy();
    expect((screen.getByLabelText(/^hours/) as HTMLInputElement).value).toBe("1");
    expect((screen.getByLabelText(/^minutes/) as HTMLInputElement).value).toBe("30");
    // Parity: the raw form has an `hours` key the saved data lacks, so Save is always enabled.
    expect(saveDisabled()).toBe(false);
    fireEvent.change(screen.getByLabelText(/^minutes/), { target: { value: "45" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(putPolicy.mock.calls[0][2]).toEqual({
      policy: { enabled: true, data: { type: "custom", minutes: 105, action: null } },
      metadata: null,
    });
  });

  it("requires a type, confirms 'never', and saves the backwards-compatible 8 hours", async () => {
    const { putPolicy, open } = renderSessionTimeout({
      enabled: false,
      canToggleState: true,
      data: null,
    });
    await loaded();
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    expect(saveDisabled()).toBe(true);
    expect(screen.queryByLabelText(/^hours/)).toBeNull();

    chooseType("never");
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(SessionTimeoutConfirmationNeverDialog, {
        disableClose: true,
      }),
    );
    await waitFor(() => expect(saveDisabled()).toBe(false));
    fireEvent.click(saveButton());
    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(putPolicy.mock.calls[0][2].policy).toEqual({
      enabled: true,
      data: { type: "never", minutes: 480, action: null },
    });
  });

  it("reverts to the last confirmed type when a confirmation is declined", async () => {
    const { openSimpleDialogMock } = renderSessionTimeout(
      { enabled: true, canToggleState: true, data: { type: "immediately", minutes: 480 } },
      true,
      false,
    );
    await loaded();
    chooseType("onSystemLock");
    await waitFor(() =>
      expect(openSimpleDialogMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: { key: "sessionTimeoutConfirmationOnSystemLockTitle" },
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getAllByTestId("bit-select-value")[0].textContent).toBe("immediately"),
    );
  });

  it("shows hours and minutes for custom and rejects a zero timeout", async () => {
    const { putPolicy, showToast } = renderSessionTimeout({
      enabled: true,
      canToggleState: true,
      data: { type: "immediately", minutes: 480 },
    });
    await loaded();
    chooseType("custom");
    await screen.findByLabelText(/^hours/);
    fireEvent.change(screen.getByLabelText(/^hours/), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText(/^minutes/), { target: { value: "0" } });
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "sessionTimeoutPolicyInvalidTime",
      }),
    );
    expect(putPolicy).not.toHaveBeenCalled();
  });

  it("buildRequestData reports a missing type and missing custom fields", () => {
    const t = (key: string) => key;
    expect(() =>
      sessionTimeoutRequestData({ type: null, hours: 8, minutes: 0, action: null }, { t }),
    ).toThrow("maximumAllowedTimeoutRequired");
    expect(() =>
      sessionTimeoutRequestData({ type: "custom", hours: null, minutes: 0, action: null }, { t }),
    ).toThrow("sessionTimeoutPolicyInvalidTime");
    expect(
      sessionTimeoutRequestData({ type: "custom", hours: 2, minutes: 5, action: "lock" }, { t }),
    ).toEqual({ type: "custom", minutes: 125, action: "lock" });
  });
});

describe("sessionTimeoutRequestData", () => {
  const t = (key: string) => `${key}-used-i18n`;

  it.each([
    [null, null],
    [null, 0],
    [0, null],
    [0, 0],
  ])("rejects a custom timeout of %p hours and %p minutes", (hours, minutes) => {
    expect(() =>
      sessionTimeoutRequestData({ type: "custom", hours, minutes, action: null }, { t }),
    ).toThrow("sessionTimeoutPolicyInvalidTime-used-i18n");
  });

  it("returns the custom minutes and action", () => {
    expect(
      sessionTimeoutRequestData(
        { type: "custom", hours: 8, minutes: 30, action: VaultTimeoutAction.Lock },
        { t },
      ),
    ).toEqual({ type: "custom", minutes: 510, action: VaultTimeoutAction.Lock });
  });

  it.each(NON_CUSTOM_TYPES.flatMap((type) => ALL_ACTIONS.map((action) => [type, action] as const)))(
    "saves the backwards-compatible 8 hours for type %s and action %s",
    (type, action) => {
      expect(sessionTimeoutRequestData({ type, hours: 5, minutes: 25, action }, { t })).toEqual({
        type,
        minutes: 480,
        action,
      });
    },
  );
});

describe("SessionTimeoutConfirmationNeverDialog", () => {
  it("closes with true for yes and false for no", () => {
    const close = jest.fn();
    renderWithServices(
      createElement(
        DialogScope,
        { dialogRef: { close, disableClose: true } as never, data: undefined },
        createElement(SessionTimeoutConfirmationNeverDialog),
      ),
      [],
    );
    expect(screen.getByText("sessionTimeoutConfirmationNeverTitle")).toBeTruthy();
    expect(
      screen.getByText("learnMoreAboutDeviceProtection").closest("a")!.getAttribute("href"),
    ).toBe("https://bitwarden.com/help/vault-timeout/");
    fireEvent.click(screen.getByText("yes"));
    fireEvent.click(screen.getByText("no"));
    expect(close.mock.calls).toEqual([[true], [false]]);
  });
});
