import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReactElement } from "react";
import { of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { ProviderApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/provider/provider-api.service.abstraction";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { OrganizationBillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/organizations/organization-billing-api.service.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { StateProvider } from "@bitwarden/common/platform/state";
import { SyncService } from "@bitwarden/common/platform/sync";
import { ToastService } from "@bitwarden/react-components";
import { KeyService } from "@bitwarden/key-management";
import { EncryptService, LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { BillingNotificationService } from "@bitwarden/web-vault/app/billing/services/billing-notification.service";

import { SetupBusinessUnitPage } from "../../billing/providers/setup/setup-business-unit.react";

import { AcceptProviderPage } from "./manage/accept-provider.react";
import { SetupProviderPage } from "./setup/setup-provider.react";
import { VerifyRecoverDeleteProviderPage } from "./verify-recover-delete-provider.react";

const navigate = jest.fn().mockResolvedValue(true);
const platform = { showToast: jest.fn() };
const toast = { showToast: jest.fn() };
const api = { postProviderUserAccept: jest.fn().mockResolvedValue(undefined) };
const providerApi = { providerRecoverDeleteToken: jest.fn().mockResolvedValue(undefined) };
const billingApi = { setupBusinessUnit: jest.fn().mockResolvedValue("provider-1") };
const billingNotifications = {
  showError: jest.fn(),
  showSuccess: jest.fn(),
  handleError: jest.fn(),
};
const encrypt = { wrapSymmetricKey: jest.fn() };
const keys = { orgKeys$: jest.fn() };
const legacyKeys = { makeOrgKey: jest.fn() };
const sync = { fullSync: jest.fn().mockResolvedValue(undefined) };
const i18n = {
  t: (key: string, ...values: unknown[]) =>
    [key, ...values.filter((value) => value != null)].join(":"),
};

let authenticationStatus = AuthenticationStatus.LoggedOut;

function renderPage(
  page: ReactElement,
  query: Record<string, string>,
  extra: [unknown, unknown][] = [],
) {
  const services = new Map<unknown, unknown>([
    [I18nService, i18n],
    [AuthService, { activeAccountStatus$: of(authenticationStatus) }],
    [PlatformUtilsService, platform],
    [ToastService, toast],
    [ApiService, api],
    [ProviderApiServiceAbstraction, providerApi],
    [OrganizationBillingApiServiceAbstraction, billingApi],
    [BillingNotificationService, billingNotifications],
    [EncryptService, encrypt],
    [KeyService, keys],
    [LegacyCompatKeyService, legacyKeys],
    [StateProvider, { activeUserId$: of("user-1") }],
    [SyncService, sync],
    ...extra,
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  return render(
    <ServicesProvider locator={locator}>
      <NavigationProvider navigation={{ navigate, params$: of({}), queryParams$: of(query) }}>
        {page}
      </NavigationProvider>
    </ServicesProvider>,
  );
}

describe("unit 27 package a provider anonymous pages", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    authenticationStatus = AuthenticationStatus.LoggedOut;
    billingApi.setupBusinessUnit.mockResolvedValue("provider-1");
    encrypt.wrapSymmetricKey.mockResolvedValue({ encryptedString: "wrapped-org-key" });
    keys.orgKeys$.mockReturnValue(of({ "org-1": "organization-key" }));
    legacyKeys.makeOrgKey.mockResolvedValue([
      { encryptedString: "encrypted-provider-key" },
      "provider-key",
    ]);
  });

  it("renders a logged-out provider invite and carries it into registration", async () => {
    renderPage(<AcceptProviderPage />, {
      providerId: "provider-1",
      providerUserId: "provider-user-1",
      providerName: "Acme MSP",
      email: "person@example.com",
      token: "invite-token",
    });

    expect(await screen.findByText("joinProviderDesc")).not.toBeNull();
    expect(screen.getByText(/Acme MSP/).textContent).toContain("person@example.com");
    fireEvent.click(screen.getByText("createAccount"));
    expect(navigate).toHaveBeenCalledWith("/finish-signup", {
      queryParams: {
        email: "person@example.com",
        providerUserId: "provider-user-1",
        providerInviteToken: "invite-token",
      },
    });
  });

  it("accepts a provider invite for an authenticated user", async () => {
    authenticationStatus = AuthenticationStatus.Unlocked;
    renderPage(<AcceptProviderPage />, {
      providerId: "provider-1",
      providerUserId: "provider-user-1",
      token: "invite-token",
    });

    await waitFor(() =>
      expect(api.postProviderUserAccept).toHaveBeenCalledWith(
        "provider-1",
        "provider-user-1",
        expect.objectContaining({ token: "invite-token" }),
      ),
    );
    expect(platform.showToast).toHaveBeenCalledWith(
      "success",
      "inviteAccepted",
      "providerInviteAcceptedDesc",
      { timeout: 10000 },
    );
    expect(navigate).toHaveBeenCalledWith("/vault");
  });

  it("forwards an authenticated setup-provider invite without changing its parameters", async () => {
    authenticationStatus = AuthenticationStatus.Unlocked;
    const query = { providerId: "provider-1", email: "owner@example.com", token: "token" };
    renderPage(<SetupProviderPage />, query);

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith("/providers/setup", { queryParams: query }),
    );
  });

  it("uses the existing key services to set up a business unit", async () => {
    authenticationStatus = AuthenticationStatus.Unlocked;
    renderPage(<SetupBusinessUnitPage />, {
      organizationId: "org-1",
      email: "owner@example.com",
      token: "business-token",
    });

    await waitFor(() => expect(billingApi.setupBusinessUnit).toHaveBeenCalled());
    expect(legacyKeys.makeOrgKey).toHaveBeenCalledWith("user-1");
    expect(encrypt.wrapSymmetricKey).toHaveBeenCalledWith("organization-key", "provider-key");
    expect(billingApi.setupBusinessUnit).toHaveBeenCalledWith("org-1", {
      userId: "user-1",
      token: "business-token",
      providerKey: "encrypted-provider-key",
      organizationKey: "wrapped-org-key",
    });
    expect(sync.fullSync).toHaveBeenCalledWith(true);
    expect(billingNotifications.showSuccess).toHaveBeenCalledWith("providerSetup");
    expect(navigate).toHaveBeenCalledWith("/providers/provider-1");
  });

  it("deletes a provider with the recovery token and shows the legacy confirmation", async () => {
    renderPage(<VerifyRecoverDeleteProviderPage />, {
      providerId: "provider-1",
      token: "delete-token",
      name: "<Acme & Partners>",
    });

    expect(screen.getByText("<Acme & Partners>")).not.toBeNull();
    fireEvent.click(screen.getAllByText("deleteProvider")[1].closest("button")!);
    await waitFor(() =>
      expect(providerApi.providerRecoverDeleteToken).toHaveBeenCalledWith(
        "provider-1",
        expect.objectContaining({ token: "delete-token" }),
      ),
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "providerDeleted",
      message: "providerDeletedDesc",
    });
    expect(navigate).toHaveBeenCalledWith("/");
  });

  it("rejects malformed accept links through the shared failure behavior", async () => {
    renderPage(<SetupProviderPage />, { email: "owner@example.com" });

    await waitFor(() =>
      expect(platform.showToast).toHaveBeenCalledWith("error", null, "inviteAcceptFailed", {
        timeout: 10000,
      }),
    );
    expect(navigate).toHaveBeenCalledWith("/");
  });
});
