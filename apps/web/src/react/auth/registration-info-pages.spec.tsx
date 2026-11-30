import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, ReactElement, StrictMode } from "react";
import { of } from "rxjs";

import { LoginEmailServiceAbstraction } from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ToastService } from "@bitwarden/react-components";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import {
  InviteLinkInvalidPage,
  PasswordHintPage,
  RecoverDeletePage,
  RegistrationLinkExpiredPage,
  VerifyEmailTokenPage,
  VerifyRecoverDeleteOrgPage,
  VerifyRecoverDeletePage,
} from "./registration-info-pages";

const navigate = jest.fn().mockResolvedValue(true);
const toast = { showToast: jest.fn() };
const api = {
  postAccountRecoverDelete: jest.fn().mockResolvedValue(undefined),
  postAccountRecoverDeleteToken: jest.fn().mockResolvedValue(undefined),
  postAccountVerifyEmailToken: jest.fn().mockResolvedValue(undefined),
  postPasswordHint: jest.fn().mockResolvedValue(undefined),
  refreshIdentityToken: jest.fn().mockResolvedValue(undefined),
};
const orgApi = { deleteUsingToken: jest.fn().mockResolvedValue(undefined) };
const loginEmail = { loginEmail$: of("remembered@example.com"), setLoginEmail: jest.fn() };
const layout = { setAnonLayoutWrapperData: jest.fn() };
const log = { error: jest.fn() };
const token = { hasAccessToken$: jest.fn(() => of(false)) };

function renderPage(
  page: ReactElement,
  queryParams: Record<string, string> = {},
  extra: [unknown, unknown][] = [],
) {
  const services = new Map<unknown, unknown>([
    [
      I18nService,
      {
        t: (key: string, ...values: string[]) =>
          [key, ...values.filter((value) => value != null && value !== "")].join(":"),
      },
    ],
    [ApiService, api],
    [OrganizationApiServiceAbstraction, orgApi],
    [LoginEmailServiceAbstraction, loginEmail],
    [AnonLayoutWrapperDataService, layout],
    [LogService, log],
    [TokenService, token],
    [ToastService, toast],
    ...extra,
  ]);
  const locator: ServiceLocator = {
    get: <T,>(serviceToken: abstract new (...args: never[]) => T) =>
      services.get(serviceToken) as T,
    getOptional: <T,>(serviceToken: abstract new (...args: never[]) => T) =>
      (services.get(serviceToken) ?? null) as T | null,
  };
  return render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(
        NavigationProvider,
        { navigation: { navigate, params$: of({}), queryParams$: of(queryParams) } },
        page,
      ),
    ),
  );
}

describe("unit 18 package a registration and recovery information pages", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("requests account deletion with a normalized email and returns home", async () => {
    renderPage(<RecoverDeletePage />);
    fireEvent.change(screen.getByLabelText(/emailAddress/), {
      target: { value: "  USER@Example.COM  " },
    });
    fireEvent.submit(screen.getByText("submit").closest("form")!);

    await waitFor(() =>
      expect(api.postAccountRecoverDelete).toHaveBeenCalledWith(
        expect.objectContaining({ email: "user@example.com" }),
      ),
    );
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "deleteRecoverEmailSent" }),
    );
    expect(navigate).toHaveBeenCalledWith("/");
  });

  it("does not submit an empty deletion request", async () => {
    renderPage(<RecoverDeletePage />);
    fireEvent.submit(screen.getByText("submit").closest("form")!);
    await waitFor(() => expect(api.postAccountRecoverDelete).not.toHaveBeenCalled());
  });

  it("verifies an account deletion token and shows the linked email", async () => {
    renderPage(<VerifyRecoverDeletePage />, { userId: "user", token: "token", email: "a@b.c" });
    expect(screen.getByText("a@b.c")).not.toBeNull();
    fireEvent.submit(screen.getByText("deleteAccount").closest("form")!);
    await waitFor(() =>
      expect(api.postAccountRecoverDeleteToken).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "user", token: "token" }),
      ),
    );
  });

  it("bounces an account deletion confirmation with missing query parameters", async () => {
    renderPage(<VerifyRecoverDeletePage />, { userId: "user" });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/"));
  });

  it("deletes the organization using the query token and query name", async () => {
    renderPage(<VerifyRecoverDeleteOrgPage />, { orgId: "org", token: "secret", name: "Acme" });
    expect(screen.getAllByText("Acme").length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByText("deleteOrganization").at(-1)!.closest("button")!);
    await waitFor(() =>
      expect(orgApi.deleteUsingToken).toHaveBeenCalledWith(
        "org",
        expect.objectContaining({ token: "secret" }),
      ),
    );
  });

  it("prefills password hint email and saves it before canceling", async () => {
    renderPage(<PasswordHintPage />);
    expect(await screen.findByDisplayValue("remembered@example.com")).not.toBeNull();
    fireEvent.click(screen.getByText("cancel").closest("button")!);
    await waitFor(() =>
      expect(loginEmail.setLoginEmail).toHaveBeenCalledWith("remembered@example.com"),
    );
    expect(navigate).toHaveBeenCalledWith("login");
  });

  it("keeps password hint validation in toasts", async () => {
    renderPage(<PasswordHintPage />);
    fireEvent.change(await screen.findByLabelText("accountEmail"), {
      target: { value: "invalid" },
    });
    fireEvent.submit(screen.getByText("requestHint").closest("form")!);
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "invalidEmail",
      }),
    );
    expect(api.postPasswordHint).not.toHaveBeenCalled();
  });

  it("verifies email, refreshes an existing session, and succeeds only once in StrictMode", async () => {
    token.hasAccessToken$.mockReturnValue(of(true));
    renderPage(
      <StrictMode>
        <VerifyEmailTokenPage />
      </StrictMode>,
      { userId: "00000000-0000-0000-0000-000000000001", token: "t" },
    );
    await waitFor(() => expect(api.postAccountVerifyEmailToken).toHaveBeenCalledTimes(1));
    expect(api.refreshIdentityToken).toHaveBeenCalledTimes(1);
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "emailVerified" }),
    );
  });

  it("shows email verification failure and returns home after an API error", async () => {
    api.postAccountVerifyEmailToken.mockRejectedValueOnce(new Error("bad token"));
    renderPage(<VerifyEmailTokenPage />, { userId: "u", token: "t" });
    await waitFor(() => expect(log.error).toHaveBeenCalled());
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "error", message: "emailVerifiedFailed" }),
    );
    expect(navigate).toHaveBeenCalledWith("/");
  });

  it("renders both expired registration actions", () => {
    renderPage(<RegistrationLinkExpiredPage loginRoute="/login" />);
    expect(screen.getByText("restartRegistration").closest("a")?.getAttribute("href")).toBe(
      "#/signup",
    );
    expect(screen.getByText("logIn").closest("a")?.getAttribute("href")).toBe("#/login");
  });

  it("configures the invalid-invite chrome and login return", async () => {
    renderPage(<InviteLinkInvalidPage />, { orgName: "Acme", returnTo: "login" });
    await waitFor(() =>
      expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith(
        expect.objectContaining({
          pageTitle: { key: "unableToJoinOrganizationName", placeholders: ["Acme"] },
        }),
      ),
    );
    expect(screen.getByText("returnToLogin").closest("a")?.getAttribute("href")).toBe("#/login");
  });
});
