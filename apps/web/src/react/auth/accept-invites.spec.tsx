import { Router } from "@angular/router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReactElement } from "react";
import { NEVER, of } from "rxjs";

import { AcceptFlowConfig, AcceptFlowService } from "@bitwarden/angular/auth/accept-flow";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { AnonLayoutWrapperDataService, ToastService } from "@bitwarden/components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { EmergencyAccessService } from "@bitwarden/web-vault/app/auth/emergency-access/services/emergency-access.service";

import {
  AcceptEmergencyPage,
  AcceptFamilySponsorshipPage,
  AcceptOrgDirectInvitePage,
  AcceptOrgOpenInvitePage,
} from "./accept-invites";

const ORGANIZATION_ID = "00000000-0000-0000-0000-000000000001";
const ORGANIZATION_USER_ID = "00000000-0000-0000-0000-000000000002";
const USER_ID = "00000000-0000-0000-0000-000000000003";
const EMERGENCY_ID = "00000000-0000-0000-0000-000000000004";

const navigate = jest.fn().mockResolvedValue(true);
const angularNavigate = jest.fn().mockResolvedValue(true);
const toast = { showToast: jest.fn() };
const platform = { showToast: jest.fn() };
const layout = { setAnonLayoutWrapperData: jest.fn() };
const log = { error: jest.fn() };
const config = { getFeatureFlag: jest.fn().mockResolvedValue(false) };
const emergencyAccess = { accept: jest.fn().mockResolvedValue(undefined) };
const organizationInvite = {
  validateAndAcceptDirectOrgInvite: jest.fn().mockResolvedValue(true),
  setOrganizationInvite: jest.fn().mockResolvedValue(undefined),
  clearOrganizationInvite: jest.fn().mockResolvedValue(undefined),
  clearOpenOrgInvite: jest.fn().mockResolvedValue(undefined),
  getOpenOrgInviteStatus: jest.fn(),
  acceptOpenOrgInvite: jest.fn(),
};

let flowAuthed = false;
let authenticationStatus = AuthenticationStatus.LoggedOut;

const i18n = {
  t: (key: string, ...values: unknown[]) =>
    [key, ...values.filter((value) => value != null && value !== "")].join(":"),
};

const acceptFlow = {
  run: jest.fn(
    async <TInvite,>(params: Record<string, string>, flow: AcceptFlowConfig<TInvite>) => {
      const invite = flow.parse(params);
      if (invite == null) {
        await flow.onError?.();
        const message = flow.getErrorMessage?.(null) ?? i18n.t(flow.failedMessage);
        toast.showToast({ message, variant: "error", timeout: 10000 });
        await angularNavigate(["/"]);
        return;
      }
      await (flowAuthed ? flow.authedHandler(invite) : flow.unauthedHandler(invite));
    },
  ),
};

function renderPage(
  page: ReactElement,
  options: {
    query?: Record<string, string>;
    params?: Record<string, string>;
    extra?: [unknown, unknown][];
  } = {},
) {
  const services = new Map<unknown, unknown>([
    [I18nService, i18n],
    [Router, { url: "/current-url", navigate: angularNavigate }],
    [AcceptFlowService, acceptFlow],
    [AccountService, { activeAccount$: of({ id: USER_ID, email: "person@company.example" }) }],
    [AuthService, { activeAccountStatus$: of(authenticationStatus) }],
    [OrganizationInviteService, organizationInvite],
    [AnonLayoutWrapperDataService, layout],
    [ToastService, toast],
    [PlatformUtilsService, platform],
    [LogService, log],
    [ConfigService, config],
    [EmergencyAccessService, emergencyAccess],
    ...(options.extra ?? []),
  ]);
  const locator: ServiceLocator = {
    get: <T,>(serviceToken: abstract new (...args: never[]) => T) =>
      services.get(serviceToken) as T,
    getOptional: <T,>(serviceToken: abstract new (...args: never[]) => T) =>
      (services.get(serviceToken) ?? null) as T | null,
  };
  return render(
    <ServicesProvider locator={locator}>
      <NavigationProvider
        navigation={{
          navigate,
          params$: of(options.params ?? {}),
          queryParams$: of(options.query ?? {}),
        }}
      >
        {page}
      </NavigationProvider>
    </ServicesProvider>,
  );
}

function directInviteQuery(overrides: Record<string, string> = {}) {
  return {
    organizationId: ORGANIZATION_ID,
    organizationUserId: ORGANIZATION_USER_ID,
    email: "invitee@example.com",
    organizationName: "Acme",
    token: "token",
    initOrganization: "false",
    orgUserHasExistingUser: "false",
    ...overrides,
  };
}

function openInviteRoute() {
  return {
    params: { organizationId: ORGANIZATION_ID, inviteLinkCode: ORGANIZATION_USER_ID },
    query: { key: "invite-key" },
  };
}

describe("unit 18 package c invite landings", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    flowAuthed = false;
    authenticationStatus = AuthenticationStatus.LoggedOut;
    config.getFeatureFlag.mockResolvedValue(false);
    organizationInvite.validateAndAcceptDirectOrgInvite.mockResolvedValue(true);
    organizationInvite.getOpenOrgInviteStatus.mockResolvedValue({
      kind: "ok",
      status: { organizationName: "Acme" },
    });
    organizationInvite.acceptOpenOrgInvite.mockResolvedValue({ kind: "accepted" });
  });

  it.each([
    [
      "an existing user",
      { orgUserHasExistingUser: "true" },
      "/login",
      { email: "invitee@example.com" },
    ],
    [
      "an SSO user",
      { orgSsoIdentifier: "acme-sso" },
      "/sso",
      { email: "invitee@example.com", identifier: "acme-sso" },
    ],
    ["a new user", {}, "/finish-signup", { email: "invitee@example.com" }],
  ])("stashes a direct invite and routes %s", async (_label, overrides, target, queryParams) => {
    renderPage(<AcceptOrgDirectInvitePage />, { query: directInviteQuery(overrides) });

    await waitFor(() => expect(organizationInvite.setOrganizationInvite).toHaveBeenCalled());
    expect(navigate).toHaveBeenCalledWith(target, { queryParams });
  });

  it("accepts a direct invite for an authenticated user and uses the init-org toast", async () => {
    flowAuthed = true;
    renderPage(<AcceptOrgDirectInvitePage />, {
      query: directInviteQuery({ initOrganization: "true" }),
    });

    await waitFor(() =>
      expect(organizationInvite.validateAndAcceptDirectOrgInvite).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: ORGANIZATION_ID, initOrganization: true }),
        USER_ID,
        "/current-url",
      ),
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      message: "inviteInitAcceptedDesc",
      variant: "success",
      timeout: 10000,
    });
    expect(navigate).toHaveBeenCalledWith("/");
  });

  it("clears a malformed direct invite before the shared failure redirect", async () => {
    renderPage(<AcceptOrgDirectInvitePage />, { query: { email: "missing@example.com" } });

    await waitFor(() => expect(organizationInvite.clearOrganizationInvite).toHaveBeenCalled());
    expect(toast.showToast).toHaveBeenCalledWith({
      message: "inviteAcceptFailed",
      variant: "error",
      timeout: 10000,
    });
    expect(angularNavigate).toHaveBeenCalledWith(["/"]);
  });

  it("stashes a valid unauthenticated open invite and starts registration", async () => {
    renderPage(<AcceptOrgOpenInvitePage />, openInviteRoute());

    await waitFor(() => expect(organizationInvite.setOrganizationInvite).toHaveBeenCalled());
    expect(organizationInvite.getOpenOrgInviteStatus).toHaveBeenCalledWith(
      ORGANIZATION_ID,
      ORGANIZATION_USER_ID,
    );
    expect(navigate).toHaveBeenCalledWith("/signup");
  });

  it("routes an SSO-required open invite directly to SSO", async () => {
    organizationInvite.getOpenOrgInviteStatus.mockResolvedValue({
      kind: "ok",
      status: {
        organizationName: "Acme",
        sso: { required: true, orgSsoId: "acme-sso" },
      },
    });
    renderPage(<AcceptOrgOpenInvitePage />, openInviteRoute());

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith("/sso", {
        queryParams: { identifier: "acme-sso" },
      }),
    );
  });

  it("renders a mapped status error with the logged-out login action", async () => {
    organizationInvite.getOpenOrgInviteStatus.mockResolvedValue({ kind: "not-found" });
    renderPage(<AcceptOrgOpenInvitePage />, openInviteRoute());

    expect(await screen.findByText("openOrgInviteLinkNoLongerValid")).not.toBeNull();
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith(
      expect.objectContaining({ pageTitle: { key: "cannotAcceptInvitation" } }),
    );
    fireEvent.click(screen.getByText("goToLogin"));
    expect(navigate).toHaveBeenCalledWith("/login");
  });

  it.each([
    ["accepted", "success", "invitationAcceptedDesc"],
    ["already-member", "info", "openOrgInviteAcceptAlreadyMember"],
  ])("handles the authenticated open-invite %s result", async (kind, variant, message) => {
    flowAuthed = true;
    organizationInvite.acceptOpenOrgInvite.mockResolvedValue({ kind });
    renderPage(<AcceptOrgOpenInvitePage />, openInviteRoute());

    await waitFor(() =>
      expect(organizationInvite.acceptOpenOrgInvite).toHaveBeenCalledWith(
        expect.objectContaining({ inviteKey: "invite-key" }),
        USER_ID,
        "/current-url",
      ),
    );
    expect(toast.showToast).toHaveBeenCalledWith({ message, variant, timeout: 10000 });
    expect(navigate).toHaveBeenCalledWith("/");
  });

  it("interpolates the active account domain in the open-invite domain error", async () => {
    flowAuthed = true;
    organizationInvite.acceptOpenOrgInvite.mockResolvedValue({ kind: "email-domain-not-allowed" });
    renderPage(<AcceptOrgOpenInvitePage />, openInviteRoute());

    expect(
      await screen.findByText("openOrgInviteAcceptEmailDomainNotAllowed:company.example"),
    ).not.toBeNull();
    expect(screen.getByText("goToVault")).not.toBeNull();
  });

  it("uses VFO1 mapped copy and logs unexpected authenticated failures", async () => {
    flowAuthed = true;
    config.getFeatureFlag.mockResolvedValue(true);
    organizationInvite.acceptOpenOrgInvite.mockResolvedValueOnce({
      kind: "single-org-policy-violation-target-org",
    });
    const first = renderPage(<AcceptOrgOpenInvitePage />, openInviteRoute());
    expect(await screen.findByText("openOrgInviteAcceptSingleOrgErrorTargetOrg")).not.toBeNull();
    first.unmount();

    jest.clearAllMocks();
    organizationInvite.getOpenOrgInviteStatus.mockResolvedValue({
      kind: "ok",
      status: { organizationName: "Acme" },
    });
    organizationInvite.acceptOpenOrgInvite.mockResolvedValueOnce({
      kind: "unexpected",
      errorMessage: "server detail",
    });
    renderPage(<AcceptOrgOpenInvitePage />, openInviteRoute());
    expect(await screen.findByText("openOrgInviteAcceptUnexpected")).not.toBeNull();
    expect(log.error).toHaveBeenCalledWith(
      "AcceptOrgOpenInviteComponent: unexpected accept-endpoint failure.",
      "server detail",
    );
  });

  it("renders emergency invite actions with decoded name and complete registration params", async () => {
    const query = {
      id: EMERGENCY_ID,
      name: "Jane+Doe",
      email: "jane@example.com",
      token: "emergency-token",
    };
    renderPage(<AcceptEmergencyPage />, { query });

    expect(await screen.findByText("Jane Doe")).not.toBeNull();
    fireEvent.click(screen.getByText("createAccount"));
    expect(navigate).toHaveBeenCalledWith("/finish-signup", {
      queryParams: {
        email: "jane@example.com",
        acceptEmergencyAccessInviteToken: "emergency-token",
        emergencyAccessId: EMERGENCY_ID,
      },
    });
    expect(screen.getByText("logIn").closest("a")!.getAttribute("href")).toBe(
      "#/login?email=jane@example.com",
    );
    fireEvent.click(screen.getByText("logIn"));
    expect(navigate).toHaveBeenCalledWith("/login", {
      queryParams: { email: "jane@example.com" },
    });
  });

  it("accepts an authenticated emergency invite and keeps the legacy post-handler flash", async () => {
    authenticationStatus = AuthenticationStatus.Unlocked;
    renderPage(<AcceptEmergencyPage />, {
      query: { id: EMERGENCY_ID, name: "Jane", email: "jane@example.com", token: "token" },
    });

    await waitFor(() => expect(emergencyAccess.accept).toHaveBeenCalledWith(EMERGENCY_ID, "token"));
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "inviteAccepted",
      message: "emergencyInviteAcceptedDesc",
      timeout: 10000,
    });
    expect(navigate).toHaveBeenCalledWith("/vault");
    expect(await screen.findByText("acceptEmergencyAccess")).not.toBeNull();
  });

  it("uses the base accept failure toast for missing emergency parameters", async () => {
    renderPage(<AcceptEmergencyPage />, { query: { id: EMERGENCY_ID } });

    await waitFor(() =>
      expect(platform.showToast).toHaveBeenCalledWith(
        "error",
        null,
        "emergencyInviteAcceptFailed",
        { timeout: 10000 },
      ),
    );
    expect(navigate).toHaveBeenCalledWith("/");
  });

  it("interpolates an API ErrorResponse message when an authenticated emergency accept fails", async () => {
    authenticationStatus = AuthenticationStatus.Unlocked;
    emergencyAccess.accept.mockRejectedValueOnce(
      new ErrorResponse({ Message: "Invalid token." }, 400),
    );
    renderPage(<AcceptEmergencyPage />, {
      query: { id: EMERGENCY_ID, name: "Jane", email: "jane@example.com", token: "token" },
    });

    await waitFor(() =>
      expect(platform.showToast).toHaveBeenCalledWith(
        "error",
        null,
        "emergencyInviteAcceptFailedShort:Invalid token.",
        { timeout: 10000 },
      ),
    );
    expect(navigate).toHaveBeenCalledWith("/");
    expect(navigate).not.toHaveBeenCalledWith("/vault");
  });

  it.each([
    ["an authenticated", AuthenticationStatus.Unlocked],
    ["a logged-out", AuthenticationStatus.LoggedOut],
  ])("rejects a non-GUID emergency id for %s user", async (_label, status) => {
    authenticationStatus = status;
    renderPage(<AcceptEmergencyPage />, {
      query: { id: "not-a-guid", name: "Jane", email: "jane@example.com", token: "token" },
    });

    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        message: "emergencyInviteAcceptFailed",
        variant: "error",
        timeout: 10000,
      }),
    );
    expect(navigate).toHaveBeenCalledWith("/");
    expect(emergencyAccess.accept).not.toHaveBeenCalled();
    expect(platform.showToast).not.toHaveBeenCalled();
  });

  it("shows the family sponsorship spinner with Angular's hidden icon and screen-reader text", () => {
    const { container } = renderPage(<AcceptFamilySponsorshipPage />, {
      query: { email: "family@example.com", token: "family-token" },
      extra: [[AuthService, { activeAccountStatus$: NEVER }]],
    });

    const icon = container.querySelector("i.bwi-spinner");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.getAttribute("title")).toBe("loading");
    expect(container.querySelector(".tw-sr-only")?.textContent).toBe("loading");
  });

  it.each([
    [
      "an authenticated user",
      AuthenticationStatus.Unlocked,
      {},
      "/setup/families-for-enterprise",
      { email: "family@example.com", token: "family-token" },
    ],
    [
      "a logged-out existing user",
      AuthenticationStatus.LoggedOut,
      {},
      "/login",
      { email: "family@example.com" },
    ],
    [
      "a logged-out registering user",
      AuthenticationStatus.LoggedOut,
      { register: "true" },
      "/finish-signup",
      { email: "family@example.com", orgSponsoredFreeFamilyPlanToken: "family-token" },
    ],
  ])("routes a family sponsorship for %s", async (_label, status, extra, target, queryParams) => {
    authenticationStatus = status;
    renderPage(<AcceptFamilySponsorshipPage />, {
      query: { email: "family@example.com", token: "family-token", ...extra },
    });

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(target, { queryParams }));
  });
});
