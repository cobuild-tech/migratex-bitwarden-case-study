import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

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

describe("sessionTimeoutPolicyEditor", () => {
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
