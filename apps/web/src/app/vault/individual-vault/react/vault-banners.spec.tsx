import { Router } from "@angular/router";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { Subject } from "rxjs";

import { AuthRequestServiceAbstraction } from "@bitwarden/auth/common";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { MessageListener } from "@bitwarden/common/platform/messaging";
import { StateProvider } from "@bitwarden/common/platform/state";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";

import { renderWithServices } from "../../../../react/billing/billing-test-utils";
import {
  VaultBannersService,
  VisibleVaultBanner,
} from "../vault-banners/services/vault-banners.service";

import { VaultBanners } from "./vault-banners";

let freeTrialClick: (() => void) | undefined;
jest.mock("../../../../react/billing/billing-warnings", () => ({
  OrganizationFreeTrialWarning: (props: {
    organization: { id: string };
    includeOrganizationNameInMessaging?: boolean;
    onClick?: () => void;
  }) => {
    freeTrialClick = props.onClick;
    return (
      <div data-testid={`trial-${props.organization.id}`}>
        {String(props.includeOrganizationNameInMessaging)}
      </div>
    );
  },
}));
jest.mock("../../../../react/settings/account", () => ({
  VerifyEmail: (props: { onDismiss?: () => void; onVerified?: () => void }) => (
    <div>
      <button type="button" onClick={props.onDismiss}>
        verify-dismiss
      </button>
      <button type="button" onClick={props.onVerified}>
        verify-verified
      </button>
    </div>
  ),
}));

const userId = "user-1" as UserId;

function setup(
  shown: Partial<Record<VisibleVaultBanner, boolean>> = {},
  organizations: Organization[] = [],
) {
  const state = { ...shown };
  const service = mock<VaultBannersService>();
  service.shouldShowUpdateBrowserBanner.mockImplementation(async () => !!state["outdated-browser"]);
  service.shouldShowVerifyEmailBanner.mockImplementation(async () => !!state["verify-email"]);
  service.shouldShowPendingAuthRequestBanner.mockImplementation(
    async () => !!state["pending-auth-request"],
  );
  service.dismissBanner.mockImplementation(async (_u, banner) => {
    state[banner] = false;
  });
  const messages$ = new Subject<{ command: string }>();
  const router = mock<Router>();
  router.navigate.mockResolvedValue(true);
  const result = renderWithServices(
    <VaultBanners organizations={organizations} service={service} />,
    [
      [AccountService, mockAccountServiceWith(userId)],
      [MessageListener, { allMessages$: messages$ }],
      [Router, router],
      [StateProvider, mock<StateProvider>()],
      [BillingAccountProfileStateService, mock<BillingAccountProfileStateService>()],
      [PlatformUtilsService, mock<PlatformUtilsService>()],
      [SyncService, mock<SyncService>()],
      [AuthRequestServiceAbstraction, mock<AuthRequestServiceAbstraction>()],
    ],
  );
  return { ...result, service, messages$, router };
}

const closeButton = (id: string) =>
  document.querySelector(`#${id}`)!.querySelector("button[aria-label='close']") ??
  document.querySelector(`#${id}`)!.querySelector("button")!;

describe("VaultBanners", () => {
  it.each([
    ["OutdatedBrowser", VisibleVaultBanner.OutdatedBrowser, "update-browser-banner"],
    ["PendingAuthRequest", VisibleVaultBanner.PendingAuthRequest, "pending-auth-request-banner"],
  ])("shows and dismisses the %s banner", async (_name, banner, id) => {
    const { service } = setup({ [banner]: true });
    await waitFor(() => expect(document.querySelector(`#${id}`)).not.toBeNull());

    await act(async () => fireEvent.click(closeButton(id)));

    expect(service.dismissBanner).toHaveBeenCalledWith(userId, banner);
    await waitFor(() => expect(document.querySelector(`#${id}`)).toBeNull());
  });

  it("shows the verify email banner and dismisses it on dismiss or verified", async () => {
    const { service } = setup({ "verify-email": true });
    await screen.findByText("verify-dismiss");
    await act(async () => fireEvent.click(screen.getByText("verify-verified")));
    expect(service.dismissBanner).toHaveBeenCalledWith(userId, VisibleVaultBanner.VerifyEmail);
    await waitFor(() => expect(screen.queryByText("verify-dismiss")).toBeNull());
  });

  it("shows nothing when no banner applies", async () => {
    const { service } = setup();
    await waitFor(() => expect(service.shouldShowPendingAuthRequestBanner).toHaveBeenCalled());
    expect(document.querySelector("bit-banner, #verify-email-banner")).toBeNull();
  });

  it("links the pending auth request banner to device management", async () => {
    setup({ "pending-auth-request": true });
    const link = await screen.findByText("reviewLoginRequest");
    expect(link.closest("a")?.getAttribute("href")).toBe("#/settings/security/device-management");
  });

  describe("message listener", () => {
    it("adds the pending auth request banner on openLoginApproval, once", async () => {
      const { messages$, service } = setup();
      await waitFor(() => expect(service.shouldShowPendingAuthRequestBanner).toHaveBeenCalled());
      act(() => {
        messages$.next({ command: "openLoginApproval" });
        messages$.next({ command: "openLoginApproval" });
      });
      expect(document.querySelectorAll("#pending-auth-request-banner")).toHaveLength(1);
    });

    it("ignores other messages", async () => {
      const { messages$, service } = setup();
      await waitFor(() => expect(service.shouldShowPendingAuthRequestBanner).toHaveBeenCalled());
      act(() => messages$.next({ command: "someOtherCommand" }));
      expect(document.querySelector("#pending-auth-request-banner")).toBeNull();
    });
  });

  it("renders a free trial warning per organization and opens payment details", async () => {
    const orgs = [{ id: "o1" }, { id: "o2" }] as Organization[];
    const { router } = setup({}, orgs);
    expect(screen.getByTestId("trial-o1").textContent).toBe("true");
    expect(screen.getByTestId("trial-o2")).toBeTruthy();
    await act(async () => freeTrialClick!());
    expect(router.navigate).toHaveBeenCalledWith(
      ["organizations", "o2", "billing", "payment-details"],
      { state: { launchPaymentModalAutomatically: true } },
    );
  });
});
