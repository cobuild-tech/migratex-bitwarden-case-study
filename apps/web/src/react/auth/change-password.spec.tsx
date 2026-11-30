import { act, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { of } from "rxjs";

import {
  ChangePasswordService,
  InvalidCurrentPasswordError,
} from "@bitwarden/angular/auth/password-management/change-password";
import { InputPasswordFlow, PasswordInputResult } from "@bitwarden/auth/angular";
import { LogoutService } from "@bitwarden/auth/common";
import { LockIcon } from "@bitwarden/assets/svg";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { InternalMasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { UserId } from "@bitwarden/common/types/guid";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { ChangePasswordPage } from "./change-password";

type HostProps = {
  inputs: Record<string, unknown>;
  outputs: {
    onPasswordFormSubmit: (result: PasswordInputResult) => void;
    onSecondaryButtonClick: () => void;
  };
};
let hostProps: HostProps | null = null;
jest.mock("./input-password", () => ({
  InputPassword: (props: HostProps["inputs"] & HostProps["outputs"]): null => {
    const { onPasswordFormSubmit, onSecondaryButtonClick, ...inputs } = props;
    hostProps = { inputs, outputs: { onPasswordFormSubmit, onSecondaryButtonClick } };
    return null;
  },
}));

const userId = "user-id" as UserId;
const account = { id: userId, email: "User@Example.com", name: "User", emailVerified: true };
const navigate = jest.fn().mockResolvedValue(true);
const services = {
  account: { activeAccount$: of(account) },
  changePassword: {
    resolveMasterPasswordPolicyOptions: jest.fn(),
    changePassword: jest.fn(),
    changePasswordForAccountRecovery: jest.fn(),
    changePasswordAndRotateUserKey: jest.fn(),
    shouldNavigateToRoot: jest.fn(),
    closeBrowserExtensionPopout: jest.fn(),
    clearDeeplinkState: jest.fn(),
  },
  dialogs: { openSimpleDialog: jest.fn() },
  layout: { setAnonLayoutWrapperData: jest.fn() },
  log: { error: jest.fn() },
  logout: { logout: jest.fn() },
  masterPassword: { forceSetPasswordReason$: jest.fn() },
  organizationInvite: { clearOrganizationInvite: jest.fn() },
  toast: { showToast: jest.fn() },
};

function renderPage() {
  const map = new Map<unknown, unknown>([
    [AccountService, services.account],
    [ChangePasswordService, services.changePassword],
    [DialogService, services.dialogs],
    [I18nService, { t: (key: string) => key }],
    [AnonLayoutWrapperDataService, services.layout],
    [LogService, services.log],
    [LogoutService, services.logout],
    [InternalMasterPasswordServiceAbstraction, services.masterPassword],
    [OrganizationInviteService, services.organizationInvite],
    [ToastService, services.toast],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => map.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (map.get(token) ?? null) as T | null,
  };
  return render(
    <StrictMode>
      <ServicesProvider locator={locator}>
        <NavigationProvider navigation={{ navigate, params$: of({}), queryParams$: of({}) }}>
          <ChangePasswordPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

const passwordResult = {
  currentPassword: "current-password",
  newPassword: "new-password",
  newPasswordHint: "hint",
} as PasswordInputResult;

async function ready() {
  await waitFor(() => expect(hostProps).not.toBeNull());
}

async function submit(result: PasswordInputResult = passwordResult) {
  await act(async () => hostProps!.outputs.onPasswordFormSubmit(result));
}

describe("unit 20 change-password route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    hostProps = null;
    services.account.activeAccount$ = of(account);
    services.changePassword.resolveMasterPasswordPolicyOptions.mockResolvedValue({ minLength: 14 });
    services.changePassword.shouldNavigateToRoot.mockReturnValue(false);
    services.masterPassword.forceSetPasswordReason$.mockReturnValue(
      of(ForceSetPasswordReason.None),
    );
    services.dialogs.openSimpleDialog.mockResolvedValue(false);
  });

  it("loads the active account, policy, warning, and shared password form", async () => {
    renderPage();
    expect(screen.getByLabelText("loading")).toBeTruthy();
    await ready();

    expect(services.changePassword.resolveMasterPasswordPolicyOptions).toHaveBeenCalledWith(userId);
    expect(services.masterPassword.forceSetPasswordReason$).toHaveBeenCalledWith(userId);
    expect(screen.getByText("changePasswordWarning")).toBeTruthy();
    expect(hostProps!.inputs).toEqual({
      flow: InputPasswordFlow.ChangePassword,
      email: "User@Example.com",
      userId,
      loading: false,
      masterPasswordPolicyOptions: { minLength: 14 },
      inlineButtons: true,
      primaryButtonText: { key: "changeMasterPassword" },
      secondaryButtonText: undefined,
    });
  });

  it.each([
    [
      ForceSetPasswordReason.AdminForcePasswordReset,
      "accountRecoveryUpdateMasterPasswordSubtitle",
      false,
      undefined,
    ],
    [ForceSetPasswordReason.WeakMasterPassword, "updateMasterPasswordSubtitle", true, "lg"],
  ])("configures forced-password reason %s", async (reason, subtitle, warning, maxWidth) => {
    services.masterPassword.forceSetPasswordReason$.mockReturnValue(of(reason));
    renderPage();
    await ready();

    expect(services.layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageIcon: LockIcon,
      pageTitle: { key: "updateMasterPassword" },
      pageSubtitle: { key: subtitle },
      ...(maxWidth ? { maxWidth } : {}),
    });
    expect(screen.queryByText("changePasswordWarning") != null).toBe(warning);
    expect(hostProps!.inputs.secondaryButtonText).toEqual({ key: "logOut" });
  });

  it("changes a standard password, shows success, logs out, and runs web follow-up hooks", async () => {
    services.changePassword.shouldNavigateToRoot.mockReturnValue(true);
    renderPage();
    await ready();
    await submit();

    expect(services.changePassword.changePassword).toHaveBeenCalledWith(passwordResult, userId);
    expect(services.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "masterPasswordChanged",
    });
    expect(services.logout.logout).toHaveBeenCalledWith(userId, "passwordChanged");
    expect(navigate).toHaveBeenCalledWith(["/"]);
    expect(services.changePassword.closeBrowserExtensionPopout).toHaveBeenCalled();
    expect(hostProps!.inputs.loading).toBe(false);
  });

  it("uses the account-recovery endpoint for an admin-forced reset", async () => {
    services.masterPassword.forceSetPasswordReason$.mockReturnValue(
      of(ForceSetPasswordReason.AdminForcePasswordReset),
    );
    renderPage();
    await ready();
    await submit();

    expect(services.changePassword.changePasswordForAccountRecovery).toHaveBeenCalledWith(
      passwordResult,
      userId,
    );
    expect(services.changePassword.changePassword).not.toHaveBeenCalled();
  });

  it("delegates user-key rotation without logging out", async () => {
    const rotatingResult = { ...passwordResult, rotateUserKey: true };
    renderPage();
    await ready();
    await submit(rotatingResult);

    expect(services.changePassword.changePasswordAndRotateUserKey).toHaveBeenCalledWith(
      rotatingResult,
      account,
    );
    expect(services.logout.logout).not.toHaveBeenCalled();
    expect(services.toast.showToast).not.toHaveBeenCalled();
  });

  it("reports an invalid current password with the specific source message", async () => {
    const error = new InvalidCurrentPasswordError();
    services.changePassword.changePassword.mockRejectedValueOnce(error);
    renderPage();
    await ready();
    await submit();

    expect(services.log.error).toHaveBeenCalledWith(error);
    expect(services.toast.showToast).toHaveBeenCalledWith({
      variant: "error",
      message: "invalidMasterPassword",
    });
    expect(services.logout.logout).not.toHaveBeenCalled();
    expect(hostProps!.inputs.loading).toBe(false);
  });

  it("clears invite and deeplink state before confirmed forced-flow logout", async () => {
    services.masterPassword.forceSetPasswordReason$.mockReturnValue(
      of(ForceSetPasswordReason.WeakMasterPassword),
    );
    services.dialogs.openSimpleDialog.mockResolvedValue(true);
    renderPage();
    await ready();
    await act(async () => hostProps!.outputs.onSecondaryButtonClick());

    expect(services.dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "logOut" },
      content: { key: "logOutConfirmation" },
      acceptButtonText: { key: "logOut" },
      type: "warning",
    });
    expect(services.organizationInvite.clearOrganizationInvite).toHaveBeenCalled();
    expect(services.changePassword.clearDeeplinkState).toHaveBeenCalled();
    expect(services.logout.logout).toHaveBeenCalledWith(userId, "userInitiated");
  });
});
