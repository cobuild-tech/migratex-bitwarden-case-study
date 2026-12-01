import { fireEvent, screen, waitFor } from "@testing-library/react";
import { of } from "rxjs";

import { AutoConfirmState, AutomaticUserConfirmationService } from "@bitwarden/auto-confirm";
import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ServiceLocator } from "@bitwarden/react-core";

import { WebPolicyDefinition } from "../policy-definition";
import { loaded, renderDrawer } from "../policy-edit-drawer.test-utils";
import { PolicyStepContext } from "../policy-editor";
import { autoConfirmPolicyDefinition } from "../policy-register";

import { autoConfirmPolicyEditor, saveAutoConfirmPolicy } from "./auto-confirm";

type PolicyStub = { type: PolicyType; enabled: boolean };
type PutPolicy = jest.Mock<Promise<void>, [string, PolicyType, unknown]>;

const ORG_ID = "org-1";
const USER_ID = "user-1";

function makeOrg(isAdmin: boolean, canManagePolicies: boolean): Organization {
  return { id: ORG_ID, isAdmin, canManagePolicies } as unknown as Organization;
}

/** Calls of `putPolicy` as `[type, enabled]` pairs. */
function putCalls(putPolicy: PutPolicy) {
  return putPolicy.mock.calls.map(([, type, request]) => [
    type,
    (request as { policy: { enabled: boolean } }).policy.enabled,
  ]);
}

describe("autoConfirmPolicyDefinition", () => {
  it("has the AutoConfirmPolicy attributes", () => {
    expect(autoConfirmPolicyDefinition.name).toBe("automaticUserConfirmation");
    expect(autoConfirmPolicyDefinition.description).toBe("autoConfirmDescription");
    expect(autoConfirmPolicyDefinition.type).toBe(PolicyType.AutomaticUserConfirmation);
    expect(autoConfirmPolicyDefinition.showDescription).toBe(false);
    expect((autoConfirmPolicyDefinition as { firstTimeDialog?: boolean }).firstTimeDialog).toBe(
      undefined,
    );
    expect(autoConfirmPolicyEditor.presentation).toBe("multiStep");
  });

  it("has a custom setup step (title, body, footer) and an extension step", () => {
    const [setup, extension] = autoConfirmPolicyEditor.steps ?? [];
    expect(autoConfirmPolicyEditor.steps).toHaveLength(2);
    expect(setup.Title).toBeDefined();
    expect(setup.Body).toBeDefined();
    expect(setup.Footer).toBeDefined();
    expect(setup.sideEffect).toBe(saveAutoConfirmPolicy);
    expect(extension.Title).toBeDefined();
    expect(extension.Body).toBeDefined();
    expect(extension.Footer).toBeDefined();
    expect(extension.sideEffect).toBeDefined();
  });
});

describe("saveAutoConfirmPolicy", () => {
  let putPolicy: PutPolicy;
  let upsert: jest.Mock<Promise<void>, [string, AutoConfirmState]>;
  let policies: PolicyStub[];
  let state: AutoConfirmState;

  beforeEach(() => {
    putPolicy = jest.fn().mockResolvedValue(undefined);
    upsert = jest.fn().mockResolvedValue(undefined);
    policies = [];
    state = Object.assign(new AutoConfirmState(), { showSetupDialog: true });
  });

  function run({ enabled = true, organization = makeOrg(true, false) } = {}) {
    const services = new Map<unknown, unknown>([
      [PolicyApiServiceAbstraction, { putPolicy }],
      [PolicyService, { policies$: () => of(policies) }],
      [AccountService, { activeAccount$: of({ id: USER_ID }) }],
      [AutomaticUserConfirmationService, { configuration$: () => of(state), upsert }],
    ]);
    const locator: ServiceLocator = {
      get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
      getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
        (services.get(token) ?? null) as T | null,
    };
    const ctx: PolicyStepContext = {
      t: (key) => key,
      organization,
      services: locator,
      policy: autoConfirmPolicyDefinition,
      values: { enabled, data: null },
      savePolicy: jest.fn(),
      navigate: jest.fn(),
    };
    return saveAutoConfirmPolicy(ctx);
  }

  describe("Single organization prerequisite", () => {
    it("enables Single organization before saving auto-confirm when it is off", async () => {
      await run();

      expect(putPolicy).toHaveBeenNthCalledWith(1, ORG_ID, PolicyType.SingleOrg, {
        policy: { enabled: true, data: null },
        metadata: null,
      });
      expect(putPolicy).toHaveBeenNthCalledWith(2, ORG_ID, PolicyType.AutomaticUserConfirmation, {
        policy: { enabled: true, data: null },
        metadata: null,
      });
    });

    it("does not enable Single organization when it is already on", async () => {
      policies = [{ type: PolicyType.SingleOrg, enabled: true }];

      await run();

      expect(putCalls(putPolicy)).toEqual([[PolicyType.AutomaticUserConfirmation, true]]);
    });

    it("saves auto-confirm with the form's enabled value", async () => {
      await run({ enabled: false });

      expect(putPolicy).toHaveBeenCalledWith(ORG_ID, PolicyType.AutomaticUserConfirmation, {
        policy: { enabled: false, data: null },
        metadata: null,
      });
    });
  });

  describe("rollback on auto-confirm save failure", () => {
    it("turns Single organization back off when it was turned on by this save", async () => {
      putPolicy
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error("network error"))
        .mockResolvedValueOnce(undefined);

      await expect(run()).rejects.toThrow("network error");

      expect(putPolicy).toHaveBeenLastCalledWith(ORG_ID, PolicyType.SingleOrg, {
        policy: { enabled: false, data: null },
        metadata: null,
      });
      expect(upsert).not.toHaveBeenCalled();
    });

    it("leaves Single organization alone when it was already on", async () => {
      policies = [{ type: PolicyType.SingleOrg, enabled: true }];
      putPolicy.mockRejectedValueOnce(new Error("network error"));

      await expect(run()).rejects.toThrow("network error");

      expect(putCalls(putPolicy)).toEqual([[PolicyType.AutomaticUserConfirmation, true]]);
    });
  });

  describe("dialog close behavior", () => {
    it("closes when turning the policy off", async () => {
      await expect(run({ enabled: false })).resolves.toEqual({ closeDialog: true });
    });

    it("closes for a user who can only manage policies", async () => {
      await expect(run({ organization: makeOrg(false, true) })).resolves.toEqual({
        closeDialog: true,
      });
    });

    it("continues to the extension step when an admin turns the policy on", async () => {
      await expect(run({ organization: makeOrg(true, false) })).resolves.toBeUndefined();
    });
  });

  describe("setup dialog dismissal", () => {
    it("dismisses the first-time setup prompt after saving", async () => {
      await run();

      expect(upsert).toHaveBeenCalledWith(USER_ID, { ...state, showSetupDialog: false });
    });

    it("keeps the rest of the auto-confirm state", async () => {
      state = Object.assign(new AutoConfirmState(), {
        enabled: true,
        showSetupDialog: true,
        showBrowserNotification: false,
      });

      await run();

      expect(upsert).toHaveBeenCalledWith(USER_ID, {
        enabled: true,
        showSetupDialog: false,
        showBrowserNotification: false,
      });
    });
  });
});

describe("auto-confirm editor", () => {
  function render({
    enabled = false,
    policies = [] as PolicyStub[],
    firstTimeDialog = undefined as boolean | undefined,
    modal = false,
  } = {}) {
    const policy: WebPolicyDefinition & { firstTimeDialog?: boolean } =
      firstTimeDialog === undefined
        ? autoConfirmPolicyDefinition
        : { ...autoConfirmPolicyDefinition, firstTimeDialog };
    return renderDrawer({
      editor: autoConfirmPolicyEditor,
      policy,
      modal,
      response: { enabled, canToggleState: true, data: null },
      organization: makeOrg(true, false),
      extra: [
        [PolicyService, { policies$: () => of(policies) }],
        [
          AutomaticUserConfirmationService,
          { configuration$: () => of(new AutoConfirmState()), upsert: jest.fn() },
        ],
      ],
    });
  }

  const riskCheckbox = () => screen.getByLabelText("autoConfirmCheckBoxLabel") as HTMLInputElement;
  const enableSwitch = () => screen.getByLabelText("enablePolicy") as HTMLInputElement;
  /** CL controls may disable through `aria-disabled`. */
  const isDisabled = (element: HTMLInputElement) =>
    element.disabled || element.getAttribute("aria-disabled") === "true";
  const saveAndContinue = () => screen.getByText("saveAndContinue").closest("button")!;

  describe("risk-acceptance gating", () => {
    it("starts unaccepted, with the switch disabled, for a policy that is off", async () => {
      render();
      await loaded();

      expect(riskCheckbox().checked).toBe(false);
      expect(isDisabled(enableSwitch())).toBe(true);
    });

    it("starts accepted, with the switch usable, for a policy that is on", async () => {
      render({ enabled: true });
      await loaded();

      expect(riskCheckbox().checked).toBe(true);
      expect(isDisabled(enableSwitch())).toBe(false);
      expect(enableSwitch().checked).toBe(true);
    });

    it("enables the switch once the risk is accepted", async () => {
      render();
      await loaded();

      fireEvent.click(riskCheckbox());

      await waitFor(() => expect(isDisabled(enableSwitch())).toBe(false));
    });

    it("disables and turns off the switch when the risk is unaccepted, so the policy saves off", async () => {
      const { putPolicy } = render({
        enabled: true,
        policies: [
          { type: PolicyType.SingleOrg, enabled: true },
          { type: PolicyType.AutomaticUserConfirmation, enabled: true },
        ],
      });
      await loaded();

      fireEvent.click(riskCheckbox());

      await waitFor(() => expect(isDisabled(enableSwitch())).toBe(true));
      expect(enableSwitch().checked).toBe(false);
      fireEvent.click(saveAndContinue());
      await waitFor(() => expect(putPolicy).toHaveBeenCalled());
      expect(putCalls(putPolicy)).toEqual([[PolicyType.AutomaticUserConfirmation, false]]);
    });

    it("resets a switched-on value when the risk is unaccepted again", async () => {
      render();
      await loaded();

      fireEvent.click(riskCheckbox());
      await waitFor(() => expect(isDisabled(enableSwitch())).toBe(false));
      fireEvent.click(enableSwitch());
      await waitFor(() => expect(enableSwitch().checked).toBe(true));

      fireEvent.click(riskCheckbox());

      await waitFor(() => expect(enableSwitch().checked).toBe(false));
      expect(isDisabled(enableSwitch())).toBe(true);
      expect(saveAndContinue().getAttribute("aria-disabled")).toBe("true");
    });
  });

  describe("drawer", () => {
    it("shows the policy name and an On/Off badge, then the extension step's own title", async () => {
      render();
      await loaded();

      expect(screen.getByText("automaticUserConfirmation")).toBeTruthy();
      expect(screen.getByText("off")).toBeTruthy();

      fireEvent.click(riskCheckbox());
      await waitFor(() => expect(isDisabled(enableSwitch())).toBe(false));
      fireEvent.click(enableSwitch());
      await waitFor(() => expect(saveAndContinue().getAttribute("aria-disabled")).not.toBe("true"));
      fireEvent.click(saveAndContinue());

      await screen.findByText("howToTurnOnAutoConfirm");
      expect(screen.queryByText("automaticUserConfirmation")).toBeNull();
      expect(screen.getByText("openExtension")).toBeTruthy();
    });
  });

  describe("modal (first-time vault prompt)", () => {
    it("has no On/Off badge, and a Cancel button that closes through the discard guard", async () => {
      const { ref } = render({ modal: true, firstTimeDialog: true });
      await loaded();

      expect(screen.queryByText("off")).toBeNull();
      expect(screen.queryByText("on")).toBeNull();

      fireEvent.click(screen.getByText("cancel"));

      await waitFor(() => expect(ref.close).toHaveBeenCalledWith());
    });

    it("shows the 'available now' badge when opened as a first-time dialog", async () => {
      render({ modal: true, firstTimeDialog: true });
      await loaded();

      expect(screen.getByText("availableNow")).toBeTruthy();
      expect(screen.getByText("automaticUserConfirmation")).toBeTruthy();
    });

    it("has no 'available now' badge otherwise", async () => {
      render({ modal: true, firstTimeDialog: false });
      await loaded();

      expect(screen.queryByText("availableNow")).toBeNull();
    });
  });
});
