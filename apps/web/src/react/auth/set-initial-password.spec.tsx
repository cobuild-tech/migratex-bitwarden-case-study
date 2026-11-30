import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { of } from "rxjs";

import { InputPasswordFlow, PasswordInputResult } from "@bitwarden/auth/angular";
import {
  SetInitialPasswordService,
  SetInitialPasswordUserType,
} from "@bitwarden/angular/auth/password-management/set-initial-password/set-initial-password.service.abstraction";
import { LogoutService } from "@bitwarden/auth/common";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { InternalMasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { SetInitialPasswordPage } from "./set-initial-password";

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
const orgId = "org-id" as OrganizationId;
const navigate = jest.fn().mockResolvedValue(true);
const services = {
  account: { activeAccount$: of({ id: userId, email: "User@Example.com" }) },
  config: { getFeatureFlag: jest.fn() },
  dialogs: { openSimpleDialog: jest.fn() },
  layout: { setAnonLayoutWrapperData: jest.fn() },
  legacyKeys: { makeMasterKey: jest.fn(), hashMasterKey: jest.fn() },
  log: { error: jest.fn() },
  logout: { logout: jest.fn() },
  masterPassword: { forceSetPasswordReason$: jest.fn() },
  organizationApi: { getAutoEnrollStatus: jest.fn() },
  policyApi: { getMasterPasswordPolicyOptsForOrgUser: jest.fn() },
  policy: { masterPasswordPolicyOptions$: jest.fn() },
  setInitialPassword: {
    initializePasswordJitPasswordUserV2Encryption: jest.fn(),
    setInitialPassword: jest.fn(),
    setInitialPasswordTdeUserWithPermission: jest.fn(),
    setInitialPasswordTdeOffboarding: jest.fn(),
  },
  sso: { getActiveUserOrganizationSsoIdentifier: jest.fn() },
  sync: { fullSync: jest.fn() },
  toast: { showToast: jest.fn() },
  validation: { showError: jest.fn() },
};

function renderPage(queryParams: Record<string, string> = {}) {
  const map = new Map<unknown, unknown>([
    [AccountService, services.account],
    [ConfigService, services.config],
    [DialogService, services.dialogs],
    [I18nService, { t: (key: string) => key }],
    [AnonLayoutWrapperDataService, services.layout],
    [LegacyCompatKeyService, services.legacyKeys],
    [LogService, services.log],
    [LogoutService, services.logout],
    [InternalMasterPasswordServiceAbstraction, services.masterPassword],
    [OrganizationApiServiceAbstraction, services.organizationApi],
    [PolicyApiServiceAbstraction, services.policyApi],
    [PolicyService, services.policy],
    [SetInitialPasswordService, services.setInitialPassword],
    [SsoLoginServiceAbstraction, services.sso],
    [SyncService, services.sync],
    [ToastService, services.toast],
    [ValidationService, services.validation],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => map.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (map.get(token) ?? null) as T | null,
  };
  return render(
    <StrictMode>
      <ServicesProvider locator={locator}>
        <NavigationProvider
          navigation={{ navigate, params$: of({}), queryParams$: of(queryParams) }}
        >
          <SetInitialPasswordPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

const passwordResult = {
  newPassword: "new-password",
  newPasswordHint: "hint",
  salt: "salt",
  kdfConfig: { kdfType: 0, iterations: 600000 },
} as unknown as PasswordInputResult;

async function ready() {
  await waitFor(() => expect(hostProps).not.toBeNull());
}

async function submit(result: PasswordInputResult = { ...passwordResult }) {
  await act(async () => hostProps!.outputs.onPasswordFormSubmit(result));
}

describe("unit 20 set-initial-password route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    hostProps = null;
    services.account.activeAccount$ = of({ id: userId, email: "User@Example.com" });
    services.masterPassword.forceSetPasswordReason$.mockReturnValue(
      of(ForceSetPasswordReason.SsoNewJitProvisionedUser),
    );
    services.sso.getActiveUserOrganizationSsoIdentifier.mockResolvedValue("fallback-sso");
    services.organizationApi.getAutoEnrollStatus.mockResolvedValue({
      id: orgId,
      resetPasswordEnabled: true,
    });
    services.policyApi.getMasterPasswordPolicyOptsForOrgUser.mockResolvedValue({ minLength: 14 });
    services.policy.masterPasswordPolicyOptions$.mockReturnValue(of({ minLength: 16 }));
    services.config.getFeatureFlag.mockResolvedValue(true);
    services.dialogs.openSimpleDialog.mockResolvedValue(false);
    services.legacyKeys.makeMasterKey.mockResolvedValue({ key: "master" });
    services.legacyKeys.hashMasterKey.mockResolvedValue("hash");
  });

  it("syncs, initializes the JIT view from the query identifier, and hosts the shared form", async () => {
    renderPage({ identifier: "query-sso" });
    expect(screen.getByLabelText("loading")).toBeTruthy();
    await ready();

    expect(services.sync.fullSync).toHaveBeenCalledWith(true);
    expect(services.masterPassword.forceSetPasswordReason$).toHaveBeenCalledWith(userId);
    expect(services.sso.getActiveUserOrganizationSsoIdentifier).not.toHaveBeenCalled();
    expect(services.organizationApi.getAutoEnrollStatus).toHaveBeenCalledWith("query-sso");
    expect(services.policyApi.getMasterPasswordPolicyOptsForOrgUser).toHaveBeenCalledWith(orgId);
    expect(services.layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageTitle: { key: "joinOrganization" },
      pageSubtitle: { key: "finishJoiningThisOrganizationBySettingAMasterPassword" },
    });
    expect(screen.getByText("resetPasswordAutoEnrollInviteWarning")).toBeTruthy();
    expect(hostProps!.inputs).toEqual({
      flow: InputPasswordFlow.SetInitialPasswordAuthedUser,
      email: "User@Example.com",
      userId,
      loading: false,
      masterPasswordPolicyOptions: { minLength: 14 },
      primaryButtonText: { key: "createAccount" },
      secondaryButtonText: { key: "logOut" },
    });
  });

  it("falls back to the active user's SSO identifier and surfaces org-info failures", async () => {
    services.organizationApi.getAutoEnrollStatus.mockRejectedValueOnce(new Error("offline"));
    renderPage();
    await ready();

    expect(services.sso.getActiveUserOrganizationSsoIdentifier).toHaveBeenCalledWith(userId);
    expect(services.organizationApi.getAutoEnrollStatus).toHaveBeenCalledWith("fallback-sso");
    expect(services.toast.showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "",
      message: "errorOccurred",
    });
  });

  it("shows the untrusted-device terminal view and confirms user-initiated logout", async () => {
    services.masterPassword.forceSetPasswordReason$.mockReturnValue(
      of(ForceSetPasswordReason.TdeOffboardingUntrustedDevice),
    );
    services.dialogs.openSimpleDialog.mockResolvedValue(true);
    renderPage();

    fireEvent.click((await screen.findByText("logOut")).closest("button")!);
    await waitFor(() =>
      expect(services.logout.logout).toHaveBeenCalledWith(userId, "userInitiated"),
    );
    expect(screen.getByText("loginOnTrustedDeviceOrAskAdminToAssignPassword")).toBeTruthy();
    expect(hostProps).toBeNull();
  });

  it("uses the offboarding policy and submits the trusted-device offboarding flow", async () => {
    services.masterPassword.forceSetPasswordReason$.mockReturnValue(
      of(ForceSetPasswordReason.TdeOffboarding),
    );
    renderPage();
    await ready();

    expect(services.organizationApi.getAutoEnrollStatus).not.toHaveBeenCalled();
    expect(hostProps!.inputs.primaryButtonText).toEqual({ key: "setPassword" });
    expect(hostProps!.inputs.masterPasswordPolicyOptions).toEqual({ minLength: 16 });
    await submit();

    expect(services.setInitialPassword.setInitialPasswordTdeOffboarding).toHaveBeenCalledWith(
      {
        newPassword: "new-password",
        newPasswordHint: "hint",
        salt: "salt",
        kdfConfig: passwordResult.kdfConfig,
      },
      userId,
    );
    expect(services.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "masterPasswordSuccessfullySet",
    });
    expect(services.logout.logout).toHaveBeenCalledWith(userId, "setInitialPassword");
    expect(navigate).toHaveBeenCalledWith(["/"]);
  });

  it("initializes account-encryption-v2 JIT credentials and shows both success toasts", async () => {
    renderPage();
    await ready();
    await submit();

    expect(services.config.getFeatureFlag).toHaveBeenCalledWith(
      FeatureFlag.EnableAccountEncryptionV2JitPasswordRegistration,
    );
    expect(
      services.setInitialPassword.initializePasswordJitPasswordUserV2Encryption,
    ).toHaveBeenCalledWith(
      {
        newPassword: "new-password",
        newPasswordHint: "hint",
        orgId,
        orgSsoIdentifier: "fallback-sso",
        resetPasswordAutoEnroll: true,
        salt: "salt",
      },
      userId,
    );
    expect(services.toast.showToast.mock.calls.map(([toast]) => toast.message)).toEqual([
      "accountSuccessfullyCreated",
      "inviteAccepted",
    ]);
    expect(navigate).toHaveBeenCalledWith(["vault"]);
  });

  it("keeps the legacy JIT key derivation and old service request behind the feature flag", async () => {
    services.config.getFeatureFlag.mockResolvedValue(false);
    renderPage();
    await ready();
    const result = { ...passwordResult };
    await submit(result);

    expect(services.legacyKeys.makeMasterKey).toHaveBeenCalledWith(
      "new-password",
      "user@example.com",
      passwordResult.kdfConfig,
    );
    expect(services.legacyKeys.hashMasterKey).toHaveBeenCalledWith(
      "new-password",
      result.newMasterKey,
    );
    expect(services.setInitialPassword.setInitialPassword).toHaveBeenCalledWith(
      expect.objectContaining({
        newMasterKey: result.newMasterKey,
        newServerMasterKeyHash: "hash",
        orgSsoIdentifier: "fallback-sso",
        orgId,
      }),
      SetInitialPasswordUserType.JIT_PROVISIONED_MP_ORG_USER,
      userId,
    );
  });

  it("submits the TDE manage-account-recovery flow", async () => {
    services.masterPassword.forceSetPasswordReason$.mockReturnValue(
      of(ForceSetPasswordReason.TdeUserWithoutPasswordHasPasswordResetPermission),
    );
    renderPage();
    await ready();
    await submit();

    expect(
      services.setInitialPassword.setInitialPasswordTdeUserWithPermission,
    ).toHaveBeenCalledWith(
      {
        newPassword: "new-password",
        newPasswordHint: "hint",
        salt: "salt",
        kdfConfig: passwordResult.kdfConfig,
        orgSsoIdentifier: "fallback-sso",
        orgId,
        resetPasswordAutoEnroll: true,
      },
      userId,
    );
  });

  it("reports service failures and restores the hosted form's loading state", async () => {
    const error = new Error("set failed");
    services.setInitialPassword.initializePasswordJitPasswordUserV2Encryption.mockRejectedValueOnce(
      error,
    );
    renderPage();
    await ready();
    await submit();

    expect(services.log.error).toHaveBeenCalledWith("Error setting initial password", error);
    expect(services.validation.showError).toHaveBeenCalledWith(error);
    await waitFor(() => expect(hostProps!.inputs.loading).toBe(false));
    expect(navigate).not.toHaveBeenCalledWith(["vault"]);
  });

  it("preserves the root redirect when no force-password reason remains", async () => {
    services.masterPassword.forceSetPasswordReason$.mockReturnValue(
      of(ForceSetPasswordReason.None),
    );
    renderPage();
    await ready();

    expect(navigate).toHaveBeenCalledWith(["/"]);
  });
});
