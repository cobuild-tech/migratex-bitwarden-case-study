import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { of } from "rxjs";

import { LogoutService } from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { KeyConnectorApiService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector-api.service";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { UserId } from "@bitwarden/common/types/guid";
import { ToastService } from "@bitwarden/react-components";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { RouterService } from "@bitwarden/web-vault/app/core";

import { ConfirmKeyConnectorDomainPage } from "./confirm-key-connector-domain";

const userId = "user-id" as UserId;
const account = { id: userId, email: "user@example.com", name: "User", emailVerified: true };
const confirmation = {
  keyConnectorUrl: "https://key-connector.example.com/path",
  organizationSsoIdentifier: "organization-sso-id",
};
const navigate = jest.fn().mockResolvedValue(true);
const services = {
  account: { activeAccount$: of(account) },
  invite: {
    getOrganizationInvite: jest.fn(),
    clearOrganizationInvite: jest.fn(),
  },
  keyConnectorApi: { getConfirmationDetails: jest.fn() },
  keyConnector: {
    requiresDomainConfirmation$: jest.fn(),
    convertNewSsoUserToKeyConnector: jest.fn(),
  },
  layout: { setAnonLayoutWrapperData: jest.fn() },
  log: { info: jest.fn(), warning: jest.fn() },
  logout: { logout: jest.fn() },
  messaging: { send: jest.fn() },
  router: { getAndClearLoginRedirectUrl: jest.fn() },
  sync: { fullSync: jest.fn() },
  toast: { showToast: jest.fn() },
};

function renderPage() {
  const map = new Map<unknown, unknown>([
    [AccountService, services.account],
    [AnonLayoutWrapperDataService, services.layout],
    [I18nService, { t: (key: string) => key }],
    [KeyConnectorApiService, services.keyConnectorApi],
    [KeyConnectorService, services.keyConnector],
    [LogService, services.log],
    [LogoutService, services.logout],
    [MessagingService, services.messaging],
    [OrganizationInviteService, services.invite],
    [RouterService, services.router],
    [SyncService, services.sync],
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
          <ConfirmKeyConnectorDomainPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

function clickButton(label: string) {
  const button = screen.getByText(label).closest("button");
  if (!button) throw new Error(`Button not found: ${label}`);
  fireEvent.click(button);
}

describe("unit 20 confirm-key-connector-domain route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    services.account.activeAccount$ = of(account);
    services.keyConnector.requiresDomainConfirmation$.mockReturnValue(of(confirmation));
    services.keyConnectorApi.getConfirmationDetails.mockResolvedValue({
      organizationName: "Example Organization",
    });
    services.invite.getOrganizationInvite.mockResolvedValue(null);
  });

  it("renders the organization and Key Connector domain", async () => {
    renderPage();
    expect(screen.getByLabelText("loading")).toBeTruthy();

    expect(await screen.findByText("Example Organization")).toBeTruthy();
    expect(services.keyConnector.requiresDomainConfirmation$).toHaveBeenCalledWith(userId);
    expect(services.keyConnectorApi.getConfirmationDetails).toHaveBeenCalledWith(
      "organization-sso-id",
    );
    expect(screen.getByText("confirmKeyConnectorOrganizationUserDescription")).toBeTruthy();
    expect(screen.getByText("key-connector.example.com")).toBeTruthy();
    expect(screen.getByLabelText("keyConnectorDomainTooltip")).toBeTruthy();
  });

  it("sends the Key Connector logout reason when no account is active", async () => {
    services.account.activeAccount$ = of(null);
    renderPage();

    await waitFor(() =>
      expect(services.messaging.send).toHaveBeenCalledWith("logout", {
        logoutReason: "keyConnectorError",
      }),
    );
    expect(services.log.info).toHaveBeenCalledWith(
      "[confirm-key-connector-domain] no active account",
    );
    expect(services.logout.logout).not.toHaveBeenCalled();
    expect(screen.getByLabelText("loading")).toBeTruthy();
  });

  it("logs out when confirmation state is missing", async () => {
    services.keyConnector.requiresDomainConfirmation$.mockReturnValue(of(null));
    renderPage();

    await waitFor(() =>
      expect(services.logout.logout).toHaveBeenCalledWith(userId, "keyConnectorError"),
    );
    expect(services.log.info).toHaveBeenCalledWith(
      "[confirm-key-connector-domain] missing required parameters",
    );
    expect(screen.getByLabelText("loading")).toBeTruthy();
  });

  it("falls back to domain-only confirmation for an older self-hosted server", async () => {
    const error = new Error("endpoint unavailable");
    services.keyConnectorApi.getConfirmationDetails.mockRejectedValue(error);
    renderPage();

    expect(await screen.findByText("verifyYourDomainDescription")).toBeTruthy();
    expect(screen.queryByText("confirmKeyConnectorOrganizationUserDescription")).toBeNull();
    expect(services.layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageTitle: { key: "verifyYourDomainToLogin" },
    });
    expect(services.log.warning).toHaveBeenCalledWith(
      "[ConfirmKeyConnectorDomainComponent] Unable to get key connector confirmation details for organizationSsoIdentifier organization-sso-id:",
      error,
    );
  });

  it("converts, syncs, announces login, and navigates in source order", async () => {
    renderPage();
    await screen.findByText("Example Organization");

    await act(async () => clickButton("continueWithLogIn"));

    expect(services.keyConnector.convertNewSsoUserToKeyConnector).toHaveBeenCalledWith(userId);
    expect(services.toast.showToast).toHaveBeenNthCalledWith(1, {
      variant: "success",
      message: "organizationVerified",
    });
    expect(services.toast.showToast).toHaveBeenNthCalledWith(2, {
      variant: "success",
      message: "inviteAccepted",
    });
    expect(services.sync.fullSync).toHaveBeenCalledWith(true);
    expect(services.messaging.send).toHaveBeenCalledWith("loggedIn");
    expect(navigate).toHaveBeenCalledWith(["/"]);

    expect(
      services.keyConnector.convertNewSsoUserToKeyConnector.mock.invocationCallOrder[0],
    ).toBeLessThan(services.sync.fullSync.mock.invocationCallOrder[0]);
    expect(services.sync.fullSync.mock.invocationCallOrder[0]).toBeLessThan(
      services.messaging.send.mock.invocationCallOrder[0],
    );
    expect(services.messaging.send.mock.invocationCallOrder[0]).toBeLessThan(
      navigate.mock.invocationCallOrder[0],
    );
  });

  it("uses the legacy domain toast when organization details are unavailable", async () => {
    services.keyConnectorApi.getConfirmationDetails.mockRejectedValue(new Error("not supported"));
    renderPage();
    await screen.findByText("verifyYourDomainDescription");

    await act(async () => clickButton("continueWithLogIn"));

    expect(services.toast.showToast).toHaveBeenNthCalledWith(1, {
      variant: "success",
      message: "domainVerified",
    });
  });

  it("clears a stashed invite and its redirect before navigation", async () => {
    services.invite.getOrganizationInvite.mockResolvedValue({ organizationId: "organization-id" });
    renderPage();
    await screen.findByText("Example Organization");

    await act(async () => clickButton("continueWithLogIn"));

    expect(services.router.getAndClearLoginRedirectUrl).toHaveBeenCalled();
    expect(services.invite.clearOrganizationInvite).toHaveBeenCalled();
    expect(services.router.getAndClearLoginRedirectUrl.mock.invocationCallOrder[0]).toBeLessThan(
      services.invite.clearOrganizationInvite.mock.invocationCallOrder[0],
    );
    expect(services.invite.clearOrganizationInvite.mock.invocationCallOrder[0]).toBeLessThan(
      navigate.mock.invocationCallOrder[0],
    );
  });

  it("preserves an unrelated redirect when no invite is stashed", async () => {
    renderPage();
    await screen.findByText("Example Organization");

    await act(async () => clickButton("continueWithLogIn"));

    expect(services.router.getAndClearLoginRedirectUrl).not.toHaveBeenCalled();
    expect(services.invite.clearOrganizationInvite).not.toHaveBeenCalled();
  });

  it("logs out as user-initiated when confirmation is canceled", async () => {
    renderPage();
    await screen.findByText("Example Organization");

    await act(async () => clickButton("doNotContinue"));

    expect(services.logout.logout).toHaveBeenCalledWith(userId, "userInitiated");
    expect(services.keyConnector.convertNewSsoUserToKeyConnector).not.toHaveBeenCalled();
  });
});
