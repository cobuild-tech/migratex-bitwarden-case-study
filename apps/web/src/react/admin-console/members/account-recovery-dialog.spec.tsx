import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { InputPasswordFlow } from "@bitwarden/auth/angular";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { OrganizationUserType, PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DialogScope, ToastService } from "@bitwarden/react-components";

import { OrganizationUserResetPasswordService } from "../../../app/admin-console/organizations/members/services/organization-user-reset-password/organization-user-reset-password.service";
import { renderWithServices } from "../../billing/billing-test-utils";

import { AccountRecoveryDialog } from "./account-recovery-dialog";

type HostProps = {
  inputs?: Record<string, unknown>;
  onComponentRef?: (instance: unknown) => void;
};
const hostCalls: HostProps[] = [];
const fakeInputPassword = { submit: jest.fn() };
jest.mock("../../angular-component-host", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    AngularComponentHost: (props: HostProps) => {
      hostCalls.push(props);
      useEffect(() => {
        props.onComponentRef?.(fakeInputPassword);
        return () => props.onComponentRef?.(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return <div data-testid="input-password" />;
    },
  };
});

const organizationId = "00000000-0000-0000-0000-000000000001";
const defaultData = {
  name: "Alice",
  email: "alice@example.com",
  organizationUserId: "organization-user-1",
  organizationId,
  organizationUserType: OrganizationUserType.User,
  twoFactorEnabled: true,
};

function renderDialog({
  data = defaultData,
  policies = [],
  policyOptions = { minLength: 14 },
}: {
  data?: typeof defaultData;
  policies?: Array<{
    type: PolicyType;
    enabled: boolean;
    organizationId: string;
  }>;
  policyOptions?: { minLength: number };
} = {}) {
  const policyService = {
    policies$: jest.fn().mockReturnValue(of(policies)),
    masterPasswordPolicyOptions$: jest.fn().mockReturnValue(of(policyOptions)),
  };
  const recoverAccount = jest.fn().mockResolvedValue(undefined);
  const toastService = { showToast: jest.fn() };
  const ref = { close: jest.fn().mockResolvedValue({ closed: true }) };

  renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref as never, data },
      createElement(AccountRecoveryDialog),
    ),
    [
      [AccountService, { activeAccount$: of({ id: "active-user" }) }],
      [PolicyService, policyService],
      [OrganizationUserResetPasswordService, { recoverAccount }],
      [ToastService, toastService],
    ],
  );

  return { policyService, recoverAccount, toastService, ref };
}

function checkbox(label: string) {
  const text = screen.getByText(label);
  const formControl = text.closest("bit-form-control");
  const input = formControl?.querySelector("input[type=checkbox]");
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`Checkbox not found: ${label}`);
  }
  return input;
}

function clickSave() {
  fireEvent.click(screen.getByText("save"));
}

describe("AccountRecoveryDialog", () => {
  beforeEach(() => {
    hostCalls.length = 0;
    fakeInputPassword.submit.mockReset();
  });

  it("loads only enabled master-password policies for this organization", async () => {
    const matchingPolicy = {
      type: PolicyType.MasterPassword,
      enabled: true,
      organizationId,
    };
    const services = renderDialog({
      policies: [
        matchingPolicy,
        { ...matchingPolicy, enabled: false },
        { ...matchingPolicy, organizationId: "another-organization" },
        { ...matchingPolicy, type: PolicyType.TwoFactorAuthentication },
      ],
    });

    await waitFor(() =>
      expect(services.policyService.masterPasswordPolicyOptions$).toHaveBeenCalledWith(
        "active-user",
        [matchingPolicy],
      ),
    );
    await waitFor(() =>
      expect(hostCalls.at(-1)?.inputs).toEqual({
        flow: InputPasswordFlow.ChangePasswordDelegation,
        masterPasswordPolicyOptions: { minLength: 14 },
      }),
    );
  });

  it.each([OrganizationUserType.Admin, OrganizationUserType.Owner])(
    "exempts %s targets from organization policies",
    async (organizationUserType) => {
      const services = renderDialog({ data: { ...defaultData, organizationUserType } });

      await waitFor(() => expect(hostCalls.length).toBeGreaterThan(0));
      expect(services.policyService.policies$).not.toHaveBeenCalled();
      expect(services.policyService.masterPasswordPolicyOptions$).not.toHaveBeenCalled();
      expect(screen.queryByText("resetTwoStepLoginDesc")).toBeNull();
      expect(hostCalls.at(-1)?.inputs).toEqual({
        flow: InputPasswordFlow.ChangePasswordDelegation,
        masterPasswordPolicyOptions: undefined,
      });
    },
  );

  it("shows the two-step policy hint and disables reset when the target has no two-step login", async () => {
    const twoFactorPolicy = {
      type: PolicyType.TwoFactorAuthentication,
      enabled: true,
      organizationId,
    };
    renderDialog({
      data: { ...defaultData, twoFactorEnabled: false },
      policies: [twoFactorPolicy],
    });

    expect(await screen.findByText("resetTwoStepLoginDesc")).toBeTruthy();
    expect(checkbox("resetTwoStepLogin").disabled).toBe(true);
  });

  it("submits the delegated password and closes with a success toast", async () => {
    fakeInputPassword.submit.mockResolvedValue({ newPassword: "new secret" });
    const services = renderDialog();
    await waitFor(() => expect(hostCalls.length).toBeGreaterThan(0));

    clickSave();

    await waitFor(() =>
      expect(services.recoverAccount).toHaveBeenCalledWith({
        organizationUserId: "organization-user-1",
        organizationId,
        resetMasterPassword: true,
        resetTwoFactor: false,
        newMasterPassword: "new secret",
        email: "alice@example.com",
      }),
    );
    expect(services.toastService.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "recoverAccountSuccess",
    });
    expect(services.ref.close).toHaveBeenCalledWith("ok");
  });

  it("stops when password validation does not return a result", async () => {
    fakeInputPassword.submit.mockResolvedValue(undefined);
    const services = renderDialog();
    await waitFor(() => expect(hostCalls.length).toBeGreaterThan(0));

    clickSave();

    await waitFor(() => expect(fakeInputPassword.submit).toHaveBeenCalled());
    expect(services.recoverAccount).not.toHaveBeenCalled();
    expect(services.toastService.showToast).not.toHaveBeenCalled();
    expect(services.ref.close).not.toHaveBeenCalled();
  });

  it("can reset only two-step login without mounting or reading a password", async () => {
    const services = renderDialog();
    fireEvent.click(checkbox("resetMasterPassword"));
    fireEvent.click(checkbox("resetTwoStepLogin"));

    expect(screen.queryByTestId("input-password")).toBeNull();
    clickSave();

    await waitFor(() =>
      expect(services.recoverAccount).toHaveBeenCalledWith({
        organizationUserId: "organization-user-1",
        organizationId,
        resetMasterPassword: false,
        resetTwoFactor: true,
        newMasterPassword: undefined,
        email: "alice@example.com",
      }),
    );
    expect(fakeInputPassword.submit).not.toHaveBeenCalled();
  });

  it("disables save when neither recovery option is selected and cancels without a result", async () => {
    const services = renderDialog();
    fireEvent.click(checkbox("resetMasterPassword"));

    const save = screen.getByText("save").closest("button");
    expect(save?.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(screen.getByText("cancel"));
    await act(async () => Promise.resolve());
    expect(services.ref.close).toHaveBeenCalledWith();
    expect(services.recoverAccount).not.toHaveBeenCalled();
  });
});
