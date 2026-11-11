import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { of } from "rxjs";

import { OrgDomainApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { DEFAULT_FILL_ASSIST_RULES_URL } from "@bitwarden/common/autofill/constants";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { WhoCanAccessType } from "@bitwarden/common/tools/models/send-who-can-access-type";

import { loaded, renderDrawer, saveButton, saveDisabled } from "../policy-edit-drawer.test-utils";

import { fillAssistPolicyEditor } from "./fill-assist";
import { masterPasswordPolicyEditor } from "./master-password";
import { organizationUserNotificationPolicyEditor } from "./organization-user-notification";
import { passwordGeneratorPolicyEditor } from "./password-generator";
import { sendControlsPolicyEditor } from "./send-controls";
import { disableSendPolicyEditor, sendOptionsPolicyEditor } from "./send-policies";
import { simpleTogglePolicyEditor } from "./simple-toggle";
import { uriMatchDefaultPolicyEditor } from "./uri-match-default";

async function save(putPolicy: jest.Mock) {
  await waitFor(() => expect(saveDisabled()).toBe(false));
  fireEvent.click(saveButton());
  await waitFor(() => expect(putPolicy).toHaveBeenCalled());
  return putPolicy.mock.calls[0][2];
}

describe("simple toggle (single org, require SSO, two-step, restricted item types, …)", () => {
  it("saves the enabled switch with no data", async () => {
    const { putPolicy } = renderDrawer({
      editor: simpleTogglePolicyEditor,
      response: { enabled: true, canToggleState: true, data: null },
    });
    await loaded();
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    expect(await save(putPolicy)).toEqual({
      policy: { enabled: false, data: null },
      metadata: null,
    });
  });
});

describe("disable send", () => {
  it("shows the exemption warning and saves the Turn on checkbox", async () => {
    const { putPolicy } = renderDrawer({ editor: disableSendPolicyEditor });
    await loaded();
    expect(screen.getByText("disableSendExemption")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("turnOn"));
    expect(await save(putPolicy)).toEqual({
      policy: { enabled: true, data: null },
      metadata: null,
    });
  });
});

describe("send options", () => {
  it("loads and saves disableHideEmail", async () => {
    const { putPolicy } = renderDrawer({
      editor: sendOptionsPolicyEditor,
      response: { enabled: true, canToggleState: true, data: { disableHideEmail: false } },
    });
    await loaded();
    expect(screen.getByText("sendOptionsExemption")).toBeTruthy();
    expect(saveDisabled()).toBe(true);
    fireEvent.click(screen.getByLabelText("disableHideEmail"));
    expect(await save(putPolicy)).toEqual({
      policy: { enabled: true, data: { disableHideEmail: true } },
      metadata: null,
    });
  });
});

describe("send controls", () => {
  const extra = (domains: unknown[] = []): [unknown, unknown][] => [
    [OrgDomainApiServiceAbstraction, { getAllByOrgId: jest.fn().mockResolvedValue(domains) }],
  ];

  it("defaults a new policy, and always saves it enabled with the Send switch in its data", async () => {
    const { putPolicy } = renderDrawer({
      editor: sendControlsPolicyEditor,
      response: { enabled: false, canToggleState: true, data: null },
      extra: extra(),
    });
    await loaded();
    fireEvent.click(screen.getByLabelText("sendControlsPolicySwitchLabelV2"));
    const request = await save(putPolicy);
    expect(request.policy.enabled).toBe(true);
    expect(request.policy.data).toEqual({
      disableSend: true,
      whoCanAccess: WhoCanAccessType.Any,
      allowedDomains: null,
      disableHideEmail: false,
      allowedSendTypes: [0, 1],
      deletionHours: null,
    });
  });

  it("keeps the Send types picker usable on a policy that was never saved", async () => {
    renderDrawer({
      editor: sendControlsPolicyEditor,
      response: { enabled: false, canToggleState: true, data: null },
      extra: extra(),
    });
    await loaded();
    const field = screen.getByText("sendTypes").closest("[hidden], div")!.parentElement!;
    const picker = field.querySelector<HTMLElement>("[role=combobox], input");
    expect(picker).not.toBeNull();
    expect(picker!.hasAttribute("disabled")).toBe(false);
    expect(picker!.getAttribute("aria-disabled")).not.toBe("true");
  });

  it("hides the options while Send is turned off", async () => {
    renderDrawer({
      editor: sendControlsPolicyEditor,
      response: { enabled: true, canToggleState: true, data: { disableSend: true } },
      extra: extra(),
    });
    await loaded();
    expect(screen.getByText("sendTypes").closest("[hidden]")).not.toBeNull();
  });

  it("validates the allowed domains for email verification", async () => {
    renderDrawer({
      editor: sendControlsPolicyEditor,
      response: {
        enabled: true,
        canToggleState: true,
        organizationId: "org-1",
        data: { whoCanAccess: WhoCanAccessType.SpecificPeople, allowedDomains: "example.com" },
      },
      extra: extra(),
    });
    await loaded();
    const input = screen.getByLabelText("allowedDomains") as HTMLInputElement;
    expect(input.value).toBe("example.com");
    fireEvent.change(input, { target: { value: "not a domain" } });
    await waitFor(() => expect(saveDisabled()).toBe(true));
    fireEvent.change(input, { target: { value: "a.com, b.org" } });
    await waitFor(() => expect(saveDisabled()).toBe(false));
  });

  it("turns the deletion date on at three days", async () => {
    const { putPolicy } = renderDrawer({
      editor: sendControlsPolicyEditor,
      response: { enabled: true, canToggleState: true, data: {} },
      extra: extra(),
    });
    await loaded();
    expect(screen.queryByText("sendDeletionDate")).toBeNull();
    fireEvent.click(screen.getByLabelText("enforceDeletionDate"));
    expect(await screen.findByText("sendDeletionDate")).toBeTruthy();
    expect((await save(putPolicy)).policy.data.deletionHours).toBe(72);
  });
});

describe("URI match default", () => {
  it("defaults to base domain and saves the selection", async () => {
    const { putPolicy } = renderDrawer({
      editor: uriMatchDefaultPolicyEditor,
      response: { enabled: false, canToggleState: true, data: null },
    });
    await loaded();
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    expect(await save(putPolicy)).toEqual({
      policy: { enabled: true, data: { uriMatchDetection: 0 } },
      metadata: null,
    });
  });

  it("blocks saving a policy with no saved setting", async () => {
    renderDrawer({
      editor: uriMatchDefaultPolicyEditor,
      response: { enabled: true, canToggleState: true, data: {} },
    });
    await loaded();
    expect(saveDisabled()).toBe(true);
  });
});

describe("master password", () => {
  it("shows the Key Connector callout and rejects an out-of-range length", async () => {
    renderDrawer({
      editor: masterPasswordPolicyEditor,
      organization: { id: "org-1", keyConnectorEnabled: true },
      response: { enabled: true, canToggleState: true, data: { minLength: 12 } },
    });
    await loaded();
    expect(screen.getByText("keyConnectorPolicyRestriction")).toBeTruthy();
    const input = document.getElementById("minLength") as HTMLInputElement;
    expect(input.value).toBe("12");
    fireEvent.change(input, { target: { value: "500" } });
    await waitFor(() => expect(saveDisabled()).toBe(true));
  });

  it("saves the data with numbers, not strings", async () => {
    const { putPolicy } = renderDrawer({ editor: masterPasswordPolicyEditor });
    await loaded();
    fireEvent.change(document.getElementById("minLength")!, { target: { value: "14" } });
    fireEvent.click(screen.getByLabelText("uppercasePolicy"));
    const request = await save(putPolicy);
    expect(request.policy.data).toEqual(
      expect.objectContaining({ minLength: 14, requireUpper: true, minComplexity: 0 }),
    );
  });
});

describe("password generator", () => {
  it("shows only the sections for the overridden type", async () => {
    renderDrawer({
      editor: passwordGeneratorPolicyEditor,
      response: { enabled: true, canToggleState: true, data: { overridePasswordType: "password" } },
    });
    await loaded();
    expect(screen.getByText("generatedPassword")).toBeTruthy();
    expect(screen.queryByText("generatedPassphrase")).toBeNull();
  });

  it("shows both sections for user preference", async () => {
    renderDrawer({ editor: passwordGeneratorPolicyEditor });
    await loaded();
    expect(screen.getByText("generatedPassword")).toBeTruthy();
    expect(screen.getByText("generatedPassphrase")).toBeTruthy();
  });
});

describe("fill assist", () => {
  const env = (cloud: boolean): [unknown, unknown] => [
    EnvironmentService,
    { environment$: of({ isCloud: () => cloud }) },
  ];

  it("saves the default rules sentinel", async () => {
    const { putPolicy } = renderDrawer({ editor: fillAssistPolicyEditor, extra: [env(true)] });
    await loaded();
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    expect((await save(putPolicy)).policy.data).toEqual({
      rulesUrl: DEFAULT_FILL_ASSIST_RULES_URL,
    });
  });

  it("loads a custom URL without its prefix and saves it normalized", async () => {
    const { putPolicy } = renderDrawer({
      editor: fillAssistPolicyEditor,
      extra: [env(true)],
      response: {
        enabled: true,
        canToggleState: true,
        data: { rulesUrl: "https://rules.example.com" },
      },
    });
    await loaded();
    const input = document.getElementById("fill-assist-policy_input_rules-url") as HTMLInputElement;
    expect(input.value).toBe("rules.example.com");
    fireEvent.change(input, { target: { value: "https://rules.example.com/path/ " } });
    fireEvent.blur(input);
    await waitFor(() => expect(input.value).toBe("rules.example.com/path/ "));
    expect((await save(putPolicy)).policy.data).toEqual({
      rulesUrl: "https://rules.example.com/path",
    });
  });

  it("blocks saving an unsupported protocol", async () => {
    renderDrawer({
      editor: fillAssistPolicyEditor,
      extra: [env(true)],
      response: { enabled: true, canToggleState: true, data: { rulesUrl: "https://a.com" } },
    });
    await loaded();
    const input = document.getElementById("fill-assist-policy_input_rules-url")!;
    fireEvent.change(input, { target: { value: "ftp://a.com" } });
    await waitFor(() => expect(saveDisabled()).toBe(true));
  });

  it("shows only the switch when self-hosted", async () => {
    renderDrawer({ editor: fillAssistPolicyEditor, extra: [env(false)] });
    await loaded();
    expect(screen.queryByText("fillAssistRuleSource")).toBeNull();
  });
});

describe("organization user notification", () => {
  const policies = (singleOrg: boolean): [unknown, unknown] => [
    PolicyService,
    { policies$: () => of([{ type: PolicyType.SingleOrg, enabled: singleOrg }]) },
  ];

  it("disables the switch while single organization is off", async () => {
    renderDrawer({ editor: organizationUserNotificationPolicyEditor, extra: [policies(false)] });
    await loaded();
    const toggle = screen.getByLabelText("enableBanner");
    expect(toggle.closest("bit-switch")!.getAttribute("aria-disabled")).toBe("true");
  });

  it("enables the button text only with a header, and saves trimmed values", async () => {
    const { putPolicy } = renderDrawer({
      editor: organizationUserNotificationPolicyEditor,
      extra: [policies(true)],
    });
    await loaded();
    fireEvent.click(screen.getByLabelText("enableBanner"));
    const [header, button] = [
      ...document.querySelectorAll("input[type=text]"),
    ] as HTMLInputElement[];
    expect(button.disabled).toBe(true);
    // A description is required.
    await waitFor(() => expect(saveDisabled()).toBe(true));

    fireEvent.change(header, { target: { value: " Welcome " } });
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.change(button, { target: { value: " OK " } });
    fireEvent.change(document.querySelector("textarea")!, { target: { value: " Read this " } });

    expect((await save(putPolicy)).policy).toEqual({
      enabled: true,
      data: {
        header: "Welcome",
        description: "Read this",
        buttonText: "OK",
        showAfterEveryLogin: null,
      },
    });
  });

  it("leaves the button text disabled after the policy is turned off and on", async () => {
    renderDrawer({
      editor: organizationUserNotificationPolicyEditor,
      extra: [policies(true)],
      response: {
        enabled: true,
        canToggleState: true,
        data: { header: "Hi", description: "Desc", buttonText: "OK" },
      },
    });
    await loaded();
    const button = [...document.querySelectorAll("input[type=text]")][1] as HTMLInputElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(screen.getByLabelText("enableBanner"));
    await waitFor(() => expect(button.disabled).toBe(true));
    fireEvent.click(screen.getByLabelText("enableBanner"));
    await act(async () => undefined);
    expect(button.disabled).toBe(true);
  });
});
