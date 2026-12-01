import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { of } from "rxjs";

import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { OrgKey } from "@bitwarden/common/types/key";

import { t } from "../../../billing/billing-test-utils";
import { loaded, renderDrawer, saveDisabled } from "../policy-edit-drawer.test-utils";
import { PolicyEditorValues, PolicyRequestContext } from "../policy-editor";

import { organizationUserNotificationPolicyEditor as editor } from "./organization-user-notification";

type SavedData = {
  header?: string | null;
  description?: string | null;
  buttonText?: string | null;
  showAfterEveryLogin?: boolean | null;
};

// `PolicyType` is not loaded under Jest, so `PolicyType.SingleOrg` is the same (undefined) value
// the editor looks up.
const policies = (list: { type: PolicyType; enabled: boolean }[]): [unknown, unknown] => [
  PolicyService,
  { policies$: () => of(list) },
];
const singleOrgOn = policies([{ type: PolicyType.SingleOrg, enabled: true }]);

function render(
  { enabled = false, data = null as SavedData | null } = {},
  extra: [unknown, unknown] = singleOrgOn,
) {
  return renderDrawer({
    editor,
    extra: [extra],
    response: { enabled, canToggleState: true, data },
  });
}

function isDisabled(element: Element) {
  return (element as HTMLInputElement).disabled || element.getAttribute("aria-disabled") === "true";
}

function controls() {
  const [header, buttonText] = [
    ...document.querySelectorAll("input[type=text]"),
  ] as HTMLInputElement[];
  return {
    enabled: screen.getByLabelText("enableBanner").closest("bit-switch")!,
    header,
    description: document.querySelector("textarea")!,
    buttonText,
    showAfterEveryLogin: document.getElementById("showAfterEveryLogin")!,
  };
}

function dependentsDisabled() {
  const { header, description, showAfterEveryLogin } = controls();
  return [header, description, showAfterEveryLogin].map(isDisabled);
}

describe("organization user notification: Single organization prerequisite", () => {
  it("disables every control while Single organization is off", async () => {
    render({}, policies([]));
    await loaded();
    const { enabled, buttonText } = controls();
    expect(isDisabled(enabled)).toBe(true);
    expect(dependentsDisabled()).toEqual([true, true, true]);
    expect(isDisabled(buttonText)).toBe(true);
  });

  it("enables the switch but keeps the fields disabled while the policy is off", async () => {
    render();
    await loaded();
    const { enabled, buttonText } = controls();
    expect(isDisabled(enabled)).toBe(false);
    expect(dependentsDisabled()).toEqual([true, true, true]);
    expect(isDisabled(buttonText)).toBe(true);
  });
});

describe("organization user notification: enabling", () => {
  it("enables header, description and show-after-every-login for a saved enabled policy", async () => {
    render({ enabled: true });
    await loaded();
    expect(dependentsDisabled()).toEqual([false, false, false]);
    // No header yet, so the button text stays disabled.
    expect(isDisabled(controls().buttonText)).toBe(true);
  });

  it("enables them when the policy is turned on", async () => {
    render();
    await loaded();
    fireEvent.click(screen.getByLabelText("enableBanner"));
    await waitFor(() => expect(dependentsDisabled()).toEqual([false, false, false]));
  });

  it("disables them when the policy is turned off", async () => {
    render({ enabled: true });
    await loaded();
    fireEvent.click(screen.getByLabelText("enableBanner"));
    await waitFor(() => expect(dependentsDisabled()).toEqual([true, true, true]));
  });

  it("disables the button text again when the header is cleared", async () => {
    render({ enabled: true });
    await loaded();
    const { header, buttonText } = controls();
    fireEvent.change(header, { target: { value: "My Header" } });
    await waitFor(() => expect(isDisabled(buttonText)).toBe(false));
    fireEvent.change(header, { target: { value: "" } });
    await waitFor(() => expect(isDisabled(buttonText)).toBe(true));
  });

  it("treats a whitespace-only header as empty", async () => {
    render({ enabled: true });
    await loaded();
    const { header, buttonText } = controls();
    fireEvent.change(header, { target: { value: "   " } });
    await act(async () => undefined);
    expect(isDisabled(buttonText)).toBe(true);
  });
});

describe("organization user notification: validation", () => {
  const saved: SavedData = {
    header: "Hi",
    description: "Desc",
    buttonText: "OK",
    showAfterEveryLogin: null,
  };

  async function enter(field: "header" | "description" | "buttonText", value: string) {
    render({ enabled: true, data: saved });
    await loaded();
    const element = controls()[field];
    fireEvent.change(element, { target: { value } });
    fireEvent.blur(element);
    await act(async () => undefined);
  }

  const headerTooLong = t("tooManyCharacters", "header", 40);
  const descriptionTooLong = t("tooManyCharacters", "description", 250);
  const buttonTooLong = t("tooManyCharactersAlt", "button", 20);

  it.each([
    ["header", "", null],
    ["header", "a".repeat(40), null],
    ["header", "a".repeat(41), headerTooLong],
    ["description", "", "enterADescription"],
    ["description", "   ", "enterADescription"],
    ["description", "Valid description", null],
    ["description", "a".repeat(250), null],
    ["description", "a".repeat(251), descriptionTooLong],
    ["buttonText", "", null],
    ["buttonText", "a".repeat(20), null],
    ["buttonText", "a".repeat(21), buttonTooLong],
  ] as const)("%s %j shows error %j", async (field, value, error) => {
    await enter(field, value);
    for (const message of [headerTooLong, descriptionTooLong, buttonTooLong, "enterADescription"]) {
      expect(screen.queryByText(message) != null).toBe(message === error);
    }
    // The value differs from the saved one, so only the error keeps Save disabled.
    expect(saveDisabled()).toBe(error != null);
  });

  it("ignores the validators while the policy is off", () => {
    const ctx = { t } as PolicyRequestContext;
    const values = (
      enabled: boolean,
    ): PolicyEditorValues<Required<SavedData> & { buttonTextEnabled: boolean }> => ({
      enabled,
      data: {
        header: "a".repeat(41),
        description: null,
        buttonText: null,
        showAfterEveryLogin: null,
        buttonTextEnabled: false,
      },
    });
    expect(editor.invalid?.(values(true), ctx)).toBe(true);
    expect(editor.invalid?.(values(false), ctx)).toBe(false);
  });
});

describe("organization user notification: request data", () => {
  const ctx = {
    t,
    organization: {} as Organization,
    orgKey: {} as OrgKey,
  } as PolicyRequestContext;

  function buildRequest(enabled: boolean, data: SavedData | null) {
    const values = editor.defaultValues(new PolicyStatusResponse({ Enabled: enabled, Data: data }));
    return editor.buildRequest?.(values, ctx);
  }

  it("sends no data when the policy is off", async () => {
    expect(await buildRequest(false, { header: "Hi", description: "Desc" })).toEqual({
      policy: { enabled: false, data: null },
      metadata: null,
    });
  });

  it("sends the form data when the policy is on", async () => {
    const data: SavedData = {
      header: "Test Header",
      description: "Test Description",
      buttonText: null,
      showAfterEveryLogin: true,
    };
    expect(await buildRequest(true, data)).toEqual({
      policy: { enabled: true, data },
      metadata: null,
    });
  });
});
