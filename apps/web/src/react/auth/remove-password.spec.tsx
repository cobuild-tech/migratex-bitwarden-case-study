import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { of } from "rxjs";

import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { UserId } from "@bitwarden/common/types/guid";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { RemovePasswordPage } from "./remove-password";

const userId = "user-id" as UserId;
const account = { id: userId, email: "user@example.com", name: "User", emailVerified: true };
const organization = {
  id: "organization-id",
  name: "Example Organization",
  keyConnectorUrl: "https://key-connector.example.com/path",
} as Organization;
const navigate = jest.fn().mockResolvedValue(true);
const services = {
  account: { activeAccount$: of(account) },
  dialogs: { openSimpleDialog: jest.fn() },
  keyConnector: {
    getManagingOrganization: jest.fn(),
    migrateUser: jest.fn(),
  },
  log: { info: jest.fn() },
  organizationApi: { leave: jest.fn() },
  sync: { fullSync: jest.fn() },
  toast: { showToast: jest.fn() },
};

function renderPage() {
  const map = new Map<unknown, unknown>([
    [AccountService, services.account],
    [DialogService, services.dialogs],
    [I18nService, { t: (key: string) => key }],
    [KeyConnectorService, services.keyConnector],
    [LogService, services.log],
    [OrganizationApiServiceAbstraction, services.organizationApi],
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
          <RemovePasswordPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

async function ready() {
  await screen.findByText("Example Organization");
}

function clickButton(label: string) {
  const button = screen.getByText(label).closest("button");
  if (!button) throw new Error(`Button not found: ${label}`);
  fireEvent.click(button);
}

describe("unit 20 remove-password route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    services.account.activeAccount$ = of(account);
    services.keyConnector.getManagingOrganization.mockResolvedValue(organization);
    services.dialogs.openSimpleDialog.mockResolvedValue(false);
  });

  it("syncs and renders the managing organization and Key Connector domain", async () => {
    renderPage();
    expect(screen.getByLabelText("loading")).toBeTruthy();
    await ready();

    expect(services.sync.fullSync).toHaveBeenCalledWith(false);
    expect(services.keyConnector.getManagingOrganization).toHaveBeenCalledWith(userId);
    expect(screen.getByText("removeMasterPasswordForOrgUserKeyConnector")).toBeTruthy();
    expect(screen.getByText("key-connector.example.com")).toBeTruthy();
    expect(screen.getByLabelText("keyConnectorDomainTooltip")).toBeTruthy();
  });

  it("redirects and logs when there is no active account", async () => {
    services.account.activeAccount$ = of(null);
    renderPage();

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/"]));
    expect(services.log.info).toHaveBeenCalledWith(
      "[Key Connector remove password] No active account found, redirecting to login.",
    );
    expect(services.sync.fullSync).not.toHaveBeenCalled();
  });

  it("redirects and logs when no managing organization is found", async () => {
    services.keyConnector.getManagingOrganization.mockResolvedValue(null);
    renderPage();

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/"]));
    expect(services.sync.fullSync).toHaveBeenCalledWith(false);
    expect(services.log.info).toHaveBeenCalledWith(
      "[Key Connector remove password] No organization found, redirecting to login.",
    );
  });

  it("migrates the user, reports success, and returns to root", async () => {
    renderPage();
    await ready();

    await act(async () => clickButton("continueWithLogIn"));

    expect(services.keyConnector.migrateUser).toHaveBeenCalledWith(
      organization.keyConnectorUrl,
      userId,
    );
    expect(services.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "organizationVerified",
    });
    expect(navigate).toHaveBeenCalledWith(["/"]);
  });

  it("reports conversion errors without navigating", async () => {
    services.keyConnector.migrateUser.mockRejectedValueOnce(new Error("migration failed"));
    renderPage();
    await ready();

    await act(async () => clickButton("continueWithLogIn"));

    expect(services.toast.showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "errorOccurred",
      message: "migration failed",
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("leaves the organization after confirmation and returns to root", async () => {
    services.dialogs.openSimpleDialog.mockResolvedValue(true);
    renderPage();
    await ready();

    await act(async () => clickButton("doNotContinue"));

    expect(services.dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "leaveOrganization" },
      content: { key: "leaveOrganizationContent" },
      type: "warning",
      acceptButtonText: { key: "leaveNow" },
      cancelButtonText: { key: "cancel" },
    });
    expect(services.organizationApi.leave).toHaveBeenCalledWith(organization.id);
    expect(services.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "leftOrganization",
    });
    expect(navigate).toHaveBeenCalledWith(["/"]);
  });

  it("does not leave the organization when confirmation is canceled", async () => {
    renderPage();
    await ready();

    await act(async () => clickButton("doNotContinue"));

    expect(services.organizationApi.leave).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("reports leave errors without navigating", async () => {
    services.dialogs.openSimpleDialog.mockResolvedValue(true);
    services.organizationApi.leave.mockRejectedValueOnce(new Error("leave failed"));
    renderPage();
    await ready();

    await act(async () => clickButton("doNotContinue"));

    expect(services.toast.showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "errorOccurred",
      message: "leave failed",
    });
    expect(navigate).not.toHaveBeenCalled();
  });
});
