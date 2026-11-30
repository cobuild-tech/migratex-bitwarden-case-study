import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, StrictMode } from "react";
import { of } from "rxjs";

import { PremiumInterestStateService } from "@bitwarden/angular/billing/services/premium-interest/premium-interest-state.service.abstraction";
import { ExpiredIcon } from "@bitwarden/assets/svg";
import {
  InputPasswordFlow,
  PasswordInputResult,
  RegistrationFinishService,
} from "@bitwarden/auth/angular";
import {
  LoginStrategyServiceAbstraction,
  LoginSuccessHandlerService,
  PasswordLoginCredentials,
} from "@bitwarden/auth/common";
import { AccountApiService } from "@bitwarden/common/auth/abstractions/account-api.service";
import { DeepLinkRedirectService } from "@bitwarden/common/auth/deep-link-redirect";
import { RegisterVerificationEmailClickedRequest } from "@bitwarden/common/auth/models/request/registration/register-verification-email-clicked.request";
import {
  OpenOrganizationInvite,
  OrganizationInviteService,
} from "@bitwarden/common/auth/organization-invite";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { RegistrationFinishPage } from "./registration-finish";

type HostProps = {
  inputs: Record<string, unknown>;
  outputs: { onPasswordFormSubmit: (result: PasswordInputResult) => void };
};
let hostProps: HostProps | null = null;
jest.mock("./input-password", () => ({
  InputPassword: (props: HostProps["inputs"] & HostProps["outputs"]): null => {
    const { onPasswordFormSubmit, ...inputs } = props;
    hostProps = { inputs, outputs: { onPasswordFormSubmit } };
    return null;
  },
}));

const calls: string[] = [];
const navigate = jest.fn(async (commands: unknown) => {
  calls.push(`navigate:${JSON.stringify(commands)}`);
  return true;
});
const layout = { setAnonLayoutWrapperData: jest.fn() };
const toast = { showToast: jest.fn() };
const validation = { showError: jest.fn() };
const log = { error: jest.fn(), warning: jest.fn() };
const accountApi = { registerVerificationEmailClicked: jest.fn() };
const registrationFinish = { finishRegistration: jest.fn() };
const loginStrategy = { logIn: jest.fn() };
const loginSuccess = { run: jest.fn() };
const premiumInterest = { setPremiumInterest: jest.fn() };
const deepLink = {
  persistPostLoginRedirectUrl: jest.fn(async () => {
    calls.push("persist");
  }),
};
const invites = {
  unsealOpenOrgInvite: jest.fn(),
  clearSealedOpenOrgInviteSecret: jest.fn(async () => {
    calls.push("clearSecret");
  }),
  getOpenOrgInviteStatus: jest.fn(),
  setOrganizationInvite: jest.fn(),
  getOrganizationInvite: jest.fn(),
  getMasterPasswordPolicyOptionsForInvite: jest.fn(),
};

const passwordResult = { newPassword: "new-master-password" } as PasswordInputResult;
const linkData = { organizationId: "org/1", inviteLinkCode: "code 1", inviteKey: "k+y" };

function renderPage(queryParams: Record<string, string> = {}) {
  const services = new Map<unknown, unknown>([
    [
      I18nService,
      {
        t: (key: string, ...values: string[]) =>
          [key, ...values.filter((value) => value != null && value !== "")].join(":"),
      },
    ],
    [AccountApiService, accountApi],
    [AnonLayoutWrapperDataService, layout],
    [DeepLinkRedirectService, deepLink],
    [LogService, log],
    [LoginStrategyServiceAbstraction, loginStrategy],
    [LoginSuccessHandlerService, loginSuccess],
    [OrganizationInviteService, invites],
    [PremiumInterestStateService, premiumInterest],
    [RegistrationFinishService, registrationFinish],
    [ToastService, toast],
    [ValidationService, validation],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  return render(
    createElement(
      StrictMode,
      null,
      createElement(
        ServicesProvider,
        { locator },
        createElement(
          NavigationProvider,
          { navigation: { navigate, params$: of({}), queryParams$: of(queryParams) } },
          createElement(RegistrationFinishPage),
        ),
      ),
    ),
  );
}

const formShown = () => waitFor(() => expect(hostProps).not.toBeNull());
const submit = async () => {
  await act(async () => {
    hostProps!.outputs.onPasswordFormSubmit(passwordResult);
  });
};
const lastLayout = () => layout.setAnonLayoutWrapperData.mock.calls.at(-1)![0];

describe("unit 18 package e registration finish", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    calls.length = 0;
    hostProps = null;
    invites.getOrganizationInvite.mockResolvedValue(null);
    accountApi.registerVerificationEmailClicked.mockResolvedValue(null);
    registrationFinish.finishRegistration.mockResolvedValue(undefined);
    loginStrategy.logIn.mockImplementation(async () => {
      calls.push("logIn");
      return { userId: "user-1", masterPassword: "mp", requiresTwoFactor: false };
    });
  });

  it("shows a spinner, then the hosted form with default titles when there is no invite", async () => {
    renderPage({ email: "a@b.com", token: "tok" });
    expect(screen.getByLabelText("loading")).toBeTruthy();
    await formShown();

    expect(lastLayout()).toEqual({
      pageTitle: { key: "setAStrongPassword" },
      pageSubtitle: { key: "finishCreatingYourAccountBySettingAPassword" },
    });
    expect(accountApi.registerVerificationEmailClicked).not.toHaveBeenCalled();
    expect(hostProps!.inputs).toEqual({
      email: "a@b.com",
      flow: InputPasswordFlow.SetInitialPasswordAccountRegistration,
      masterPasswordPolicyOptions: null,
      loading: false,
      primaryButtonText: { key: "createAccount" },
    });
    expect(screen.queryByLabelText("loading")).toBeNull();
  });

  it("ignores an email without @ and pairs-only tokens", async () => {
    renderPage({
      email: "nope",
      token: "tok",
      acceptEmergencyAccessInviteToken: "ea-tok",
      providerInviteToken: "p-tok",
    });
    await formShown();
    expect(hostProps!.inputs.email).toBeUndefined();

    await submit();
    expect(registrationFinish.finishRegistration).toHaveBeenCalledWith(
      undefined,
      passwordResult,
      "tok",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    );
  });

  it("marks the email verified from the email link and toasts on a null result", async () => {
    renderPage({ email: "a@b.com", token: "tok", fromEmail: "true" });
    await formShown();

    expect(accountApi.registerVerificationEmailClicked).toHaveBeenCalledTimes(1);
    expect(accountApi.registerVerificationEmailClicked.mock.calls[0][0]).toEqual(
      new RegisterVerificationEmailClickedRequest("a@b.com", "tok"),
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      title: null,
      message: "emailVerifiedV2",
      variant: "success",
    });
  });

  it("sends an expired verification link to signup-link-expired and other errors to showError", async () => {
    accountApi.registerVerificationEmailClicked.mockRejectedValueOnce(
      new ErrorResponse({ Message: "Expired link. Please try again." }, 400),
    );
    renderPage({ email: "a@b.com", token: "tok", fromEmail: "true" });
    await formShown();
    expect(navigate).toHaveBeenCalledWith(["/signup-link-expired"]);

    const other = new ErrorResponse({ Message: "Nope" }, 500);
    accountApi.registerVerificationEmailClicked.mockRejectedValueOnce(other);
    hostProps = null;
    renderPage({ email: "a@b.com", token: "tok", fromEmail: "true" });
    await formShown();
    expect(validation.showError).toHaveBeenCalledWith(other);
  });

  it("applies the invite title and policy options, and still verifies the email link", async () => {
    const policy = { minLength: 20 };
    invites.getOrganizationInvite.mockResolvedValue({ organizationName: "Acme" });
    invites.getMasterPasswordPolicyOptionsForInvite.mockResolvedValue(policy);
    renderPage({ email: "a@b.com", token: "tok", fromEmail: "true" });
    await formShown();

    expect(lastLayout()).toEqual({
      pageTitle: { key: "joinOrganizationName", placeholders: ["Acme"] },
      pageSubtitle: { key: "finishJoiningThisOrganizationBySettingAMasterPassword" },
    });
    expect(hostProps!.inputs.masterPasswordPolicyOptions).toBe(policy);
    expect(accountApi.registerVerificationEmailClicked).toHaveBeenCalledTimes(1);
  });

  it("unseals an open invite, strips it from the URL, and replays /join after login", async () => {
    const invite = { ...linkData, organizationName: "Acme" };
    jest
      .spyOn(OpenOrganizationInvite, "fromLinkDataAndStatus")
      .mockReturnValue(invite as unknown as OpenOrganizationInvite);
    invites.unsealOpenOrgInvite.mockResolvedValue({ kind: "ok", invite: linkData });
    invites.getOpenOrgInviteStatus.mockResolvedValue({ kind: "ok", status: {} });
    invites.getOrganizationInvite.mockResolvedValue(invite);
    renderPage({ email: "a@b.com", token: "tok", sealedOpenOrgInviteData: "sealed" });
    await formShown();

    expect(invites.unsealOpenOrgInvite).toHaveBeenCalledTimes(1);
    expect(invites.unsealOpenOrgInvite).toHaveBeenCalledWith("a@b.com", "sealed");
    expect(calls.slice(0, 2)).toEqual(["clearSecret", "navigate:[]"]);
    expect(navigate).toHaveBeenCalledWith([], {
      relative: true,
      queryParams: { sealedOpenOrgInviteData: null },
      queryParamsHandling: "merge",
      replaceUrl: true,
    });
    expect(invites.getOpenOrgInviteStatus).toHaveBeenCalledWith("org/1", "code 1");
    expect(invites.setOrganizationInvite).toHaveBeenCalledWith(invite);

    calls.length = 0;
    await submit();
    expect(deepLink.persistPostLoginRedirectUrl).toHaveBeenCalledWith(
      "/join/org%2F1/code%201?key=k%2By",
    );
    expect(calls).toEqual(["persist", "logIn", 'navigate:["/vault"]']);
  });

  it("shows the decryption-failed error when unsealing fails, after invalidating both inputs", async () => {
    invites.unsealOpenOrgInvite.mockResolvedValue({ kind: "secret-miss" });
    renderPage({ email: "a@b.com", sealedOpenOrgInviteData: "sealed" });

    expect(await screen.findByTestId("registration-finish-error-message")).toHaveProperty(
      "textContent",
      "registrationSealedOpenOrgInviteDecryptionFailedMessage",
    );
    expect(invites.clearSealedOpenOrgInviteSecret).toHaveBeenCalledWith("a@b.com");
    expect(calls).toContain("navigate:[]");
    expect(log.warning).toHaveBeenCalledTimes(1);
    expect(lastLayout()).toEqual({
      pageTitle: { key: "registrationSealedOpenOrgInviteDecryptionFailedTitle" },
      pageIcon: ExpiredIcon,
    });
    expect(invites.getOrganizationInvite).not.toHaveBeenCalled();
    expect(hostProps).toBeNull();

    fireEvent.click(screen.getByTestId("registration-finish-error-button"));
    expect(navigate).toHaveBeenLastCalledWith(["/login"]);
  });

  it("skips unsealing without an email", async () => {
    renderPage({ sealedOpenOrgInviteData: "sealed" });
    await formShown();
    expect(invites.unsealOpenOrgInvite).not.toHaveBeenCalled();
  });

  it("renders the mapped status error and logs only unexpected failures", async () => {
    invites.unsealOpenOrgInvite.mockResolvedValue({ kind: "ok", invite: linkData });
    invites.getOpenOrgInviteStatus.mockResolvedValue({ kind: "no-seats" });
    renderPage({ email: "a@b.com", sealedOpenOrgInviteData: "sealed" });

    expect((await screen.findByTestId("registration-finish-error-message")).textContent).toBe(
      "openOrgInviteNoSeatsMessage",
    );
    expect(lastLayout().pageTitle).toEqual({ key: "cannotAcceptInvitation" });
    expect(screen.getByTestId("registration-finish-error-button").textContent).toContain(
      "goToLogin",
    );
    expect(log.error).not.toHaveBeenCalled();
    expect(invites.setOrganizationInvite).not.toHaveBeenCalled();
  });

  it("finishes registration, logs in, sets premium interest and goes to the vault", async () => {
    renderPage({
      email: "a@b.com",
      token: "tok",
      orgSponsoredFreeFamilyPlanToken: "fam",
      acceptEmergencyAccessInviteToken: "ea",
      emergencyAccessId: "ea-id",
      providerInviteToken: "prov",
      providerUserId: "prov-user",
      fromMarketing: "premium",
    });
    await formShown();
    await submit();

    expect(registrationFinish.finishRegistration).toHaveBeenCalledWith(
      "a@b.com",
      passwordResult,
      "tok",
      "fam",
      "ea",
      "ea-id",
      "prov",
      "prov-user",
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: null,
      message: "newAccountCreated2",
    });
    expect(loginStrategy.logIn).toHaveBeenCalledWith(
      new PasswordLoginCredentials("a@b.com", "new-master-password"),
    );
    expect(deepLink.persistPostLoginRedirectUrl).not.toHaveBeenCalled();
    expect(loginSuccess.run).toHaveBeenCalledWith("user-1", "mp");
    expect(premiumInterest.setPremiumInterest).toHaveBeenCalledWith("user-1", true);
    expect(navigate).toHaveBeenLastCalledWith(["/vault"]);
    expect(hostProps!.inputs.loading).toBe(false);
  });

  it("maps an expired invite token and re-enables the form on a finish error", async () => {
    registrationFinish.finishRegistration.mockRejectedValueOnce(new Error("Expired token."));
    renderPage({ email: "a@b.com" });
    await formShown();
    await submit();

    expect(validation.showError).toHaveBeenCalledWith("inviteAcceptFailed");
    expect(toast.showToast).not.toHaveBeenCalled();
    expect(loginStrategy.logIn).not.toHaveBeenCalled();
    expect(hostProps!.inputs.loading).toBe(false);

    const other = new Error("boom");
    registrationFinish.finishRegistration.mockRejectedValueOnce(other);
    await submit();
    expect(validation.showError).toHaveBeenLastCalledWith(other);
  });

  it("goes to 2FA and stays submitting when two-step login is required", async () => {
    loginStrategy.logIn.mockResolvedValue({ requiresTwoFactor: true });
    renderPage({ email: "a@b.com", fromMarketing: "premium" });
    await formShown();
    await submit();

    expect(navigate).toHaveBeenLastCalledWith(["/2fa"]);
    expect(loginSuccess.run).not.toHaveBeenCalled();
    expect(premiumInterest.setPremiumInterest).not.toHaveBeenCalled();
    expect(hostProps!.inputs.loading).toBe(true);
  });

  it("sends an auto-login failure to login with the email, logging without it", async () => {
    loginStrategy.logIn.mockRejectedValue(new Error("login failed"));
    renderPage({ email: "a@b.com" });
    await formShown();
    await submit();

    expect(log.error).toHaveBeenCalledWith("Error logging in after registration: ", "login failed");
    expect(JSON.stringify(log.error.mock.calls)).not.toContain("a@b.com");
    expect(navigate).toHaveBeenLastCalledWith(["/login"], { queryParams: { email: "a@b.com" } });
    expect(hostProps!.inputs.loading).toBe(false);
  });
});
