import { screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { KeyService } from "@bitwarden/key-management";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";

import { renderWithServices } from "../../billing/billing-test-utils";

import { simpleTogglePolicyEditor } from "./editors/simple-toggle";
import { WebPolicyDefinition } from "./policy-definition";
import { PolicyEditDrawer } from "./policy-edit-drawer";
import { AnyReactPolicyEditor } from "./policy-editor";

export const POLICY_TYPE = 7 as never;

export type DrawerRefMock = {
  closePredicate?: (result?: unknown) => Promise<boolean>;
  close: jest.Mock;
};

/** A dialog ref whose `close` honours the predicate the drawer installs, as `DialogRef` does. */
export function drawerRefMock(): DrawerRefMock {
  const ref: DrawerRefMock = {
    close: jest.fn(async (result?: unknown) => {
      const predicate = ref.closePredicate;
      return { closed: !predicate || (await predicate(result)) };
    }),
  };
  return ref;
}

export function policyDefinition(overrides: Record<string, unknown> = {}) {
  return {
    name: "policyName",
    description: "policyDesc",
    type: POLICY_TYPE,
    showDescription: true,
    enabled: (p: { enabled: boolean }) => p.enabled,
    ...overrides,
  };
}

/** Services the drawer itself needs; editors add theirs through `extra`. */
export function renderDrawer({
  editor = simpleTogglePolicyEditor as AnyReactPolicyEditor,
  policy = policyDefinition() as Partial<WebPolicyDefinition>,
  response = { enabled: false, canToggleState: true, data: null } as unknown,
  getPolicy = undefined as jest.Mock | undefined,
  orgKeys = { "org-1": {} } as unknown,
  vfo1 = false,
  organization = { id: "org-1", keyConnectorEnabled: false } as unknown,
  extra = [] as [unknown, unknown][],
  modal = false,
} = {}) {
  const ref = drawerRefMock();
  const putPolicy = jest.fn().mockResolvedValue(undefined);
  const showToast = jest.fn();
  const openSimpleDialog = jest.fn().mockResolvedValue(true);
  const authStatus$ = new BehaviorSubject(AuthenticationStatus.Unlocked);
  const load = getPolicy ?? jest.fn().mockResolvedValue(response);
  const result = renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref as never, data: { policy, organization, editor, modal } },
      createElement(PolicyEditDrawer),
    ),
    [
      [PolicyApiServiceAbstraction, { getPolicy: load, putPolicy }],
      [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [AuthService, { authStatusFor$: () => authStatus$ }],
      [KeyService, { orgKeys$: () => of(orgKeys) }],
      [ToastService, { showToast }],
      [DialogService, { openSimpleDialog }],
      ...extra,
    ],
  );
  return { ...result, ref, putPolicy, showToast, openSimpleDialog, authStatus$, getPolicy: load };
}

export function saveButton() {
  return screen.getByText("save").closest("button")!;
}

/** CL buttons disable through `aria-disabled`. */
export function saveDisabled() {
  return saveButton().getAttribute("aria-disabled") === "true";
}

/** Waits for the policy to load: the dialog renders its form only once the policy response is in. */
export async function loaded() {
  await waitFor(() => expect(document.querySelector("form")).not.toBeNull());
}
