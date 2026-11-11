import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";

import { UpdateLicenseDialogComponent } from "../../app/billing/shared/update-license-dialog.component";
import { UpdateLicenseDialogResult } from "../../app/billing/shared/update-license-types";

import { renderWithServices } from "./billing-test-utils";
import {
  BillingSyncKeyDialog,
  DownloadLicenseDialog,
  isLicenseActive,
  SelfHostedAccountSubscriptionPage,
  SelfHostedOrganizationSubscriptionPage,
  SelfHostedPremiumPage,
} from "./self-hosted-subscription";

jest.mock("../angular-component-host", () => ({
  AngularComponentHost: () => createElement("div", { "data-testid": "angular-component" }),
}));
jest.mock("../web-header", () => ({
  WebHeader: () => createElement("header", null),
}));

jest.mock("../../app/billing/shared/update-license-dialog.component", () => ({
  UpdateLicenseDialogComponent: { open: jest.fn() },
}));

const openDialog = UpdateLicenseDialogComponent.open as jest.Mock;

function dialogResult(result: unknown) {
  const closed = new Subject<unknown>();
  openDialog.mockReturnValueOnce({ closed });
  return () =>
    act(async () => {
      closed.next(result);
      closed.complete();
    });
}

const account = { id: "user-1", email: "u@example.com" };
const environment = { cloudWebVaultUrl$: of("https://vault.bitwarden.com") };

function renderDialog(
  component: Parameters<typeof createElement>[0],
  data: unknown,
  entries: [unknown, unknown][],
) {
  const ref = { isDrawer: false, close: jest.fn().mockResolvedValue({ closed: true }) };
  const ui = createElement(
    DialogScope,
    { dialogRef: ref as never, data },
    createElement(component as never),
  );
  return { ref, ...renderWithServices(ui, entries) };
}

describe("isLicenseActive", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  it("is true only for a valid future date", () => {
    expect(isLicenseActive("2027-01-01T00:00:00Z", now)).toBe(true);
    expect(isLicenseActive("2026-01-01T00:00:00Z", now)).toBe(false);
    expect(isLicenseActive("not a date", now)).toBe(false);
    expect(isLicenseActive(null, now)).toBe(false);
  });
});

describe("organization license and billing-sync dialogs", () => {
  it("validates and downloads the organization license JSON", async () => {
    const organizations = { getLicense: jest.fn().mockResolvedValue({ license: "value" }) };
    const downloads = { download: jest.fn() };
    const { ref } = renderDialog(DownloadLicenseDialog, { organizationId: "org-1" }, [
      [OrganizationApiServiceAbstraction, organizations],
      [FileDownloadService, downloads],
    ]);
    await act(async () => fireEvent.click(screen.getByText("submit")));
    expect(organizations.getLicense).not.toHaveBeenCalled();
    fireEvent.change(document.getElementById("installationId")!, {
      target: { value: "installation-1" },
    });
    fireEvent.click(screen.getByText("submit"));
    await waitFor(() =>
      expect(organizations.getLicense).toHaveBeenCalledWith("org-1", "installation-1"),
    );
    expect(downloads.download).toHaveBeenCalledWith({
      fileName: "bitwarden_organization_license.json",
      blobData: JSON.stringify({ license: "value" }, null, 2),
    });
    expect(ref.close).toHaveBeenCalledWith("downloaded");
  });

  it("creates a self-hosted billing-sync connection and updates the parent", async () => {
    const response = { id: "connection-1", enabled: true, config: { billingSyncKey: "saved" } };
    const api = {
      createOrganizationConnection: jest.fn().mockResolvedValue(response),
      updateOrganizationConnection: jest.fn(),
      deleteOrganizationConnection: jest.fn().mockResolvedValue(undefined),
    };
    const setParentConnection = jest.fn();
    const { ref } = renderDialog(BillingSyncKeyDialog, { entityId: "org-1", setParentConnection }, [
      [ApiService, api],
      [LogService, { error: jest.fn() }],
    ]);
    fireEvent.change(document.getElementById("billingSyncKey")!, {
      target: { value: "new-key" },
    });
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(api.createOrganizationConnection).toHaveBeenCalledTimes(1));
    expect(setParentConnection).toHaveBeenCalledWith(response);
    expect(ref.close).toHaveBeenCalled();
  });
});

describe("SelfHostedAccountSubscriptionPage", () => {
  function setup(expiration: string | null = "2999-03-04T00:00:00Z") {
    const api = { getUserSubscription: jest.fn().mockResolvedValue({ expiration }) };
    const r = renderWithServices(createElement(SelfHostedAccountSubscriptionPage), [
      [AccountService, { activeAccount$: of(account) }],
      [ApiService, api],
      [AngularDialogService, {}],
      [EnvironmentService, environment],
    ]);
    return { api, ...r };
  }

  beforeEach(() => openDialog.mockReset());

  it("shows a spinner, then the card with badge, expiration and cloud link", async () => {
    setup();
    expect(screen.getAllByText("loading").length).toBeGreaterThan(0);
    await screen.findByText("youHavePremium");
    expect(screen.getByText("active")).toBeTruthy();
    expect(screen.getByText("March 4, 2999")).toBeTruthy();
    const link = screen.getByText("launchCloudSubscriptionSentenceCase").closest("a")!;
    expect(link.getAttribute("href")).toBe("https://vault.bitwarden.com/#/settings/subscription");
  });

  it("hides the badge and expiration line without an expiration", async () => {
    setup(null);
    await screen.findByText("youHavePremium");
    expect(screen.queryByText("active")).toBeNull();
    expect(screen.queryByText("youNeedToUpdateLicenseFile")).toBeNull();
  });

  it("opens the license dialog from the subscription page and reloads when updated", async () => {
    const { api } = setup();
    await screen.findByText("youHavePremium");
    const close = dialogResult(UpdateLicenseDialogResult.Updated);
    fireEvent.click(screen.getByText("updateLicense"));
    expect(openDialog).toHaveBeenCalledWith(expect.anything(), {
      data: { fromUserSubscriptionPage: true },
    });
    await close();
    await waitFor(() => expect(api.getUserSubscription).toHaveBeenCalledTimes(2));
  });

  it("does not reload when the dialog is dismissed", async () => {
    const { api } = setup();
    await screen.findByText("youHavePremium");
    const close = dialogResult(undefined);
    fireEvent.click(screen.getByText("updateLicense"));
    await close();
    expect(api.getUserSubscription).toHaveBeenCalledTimes(1);
  });
});

describe("SelfHostedOrganizationSubscriptionPage", () => {
  function setupOrganization({
    tier = ProductTierType.Enterprise,
    connection = null as object | null,
    cloudCommunication = true,
    canViewSubscription = true,
  } = {}) {
    const organization = {
      id: "org-1",
      canViewSubscription,
      productTierType: tier,
      providerName: "Provider",
    };
    const organizationApi = {
      getSubscription: jest.fn().mockResolvedValue({
        plan: { name: "Enterprise" },
        expiration: "2999-03-04T00:00:00Z",
        expirationWithoutGracePeriod: "2999-02-04T00:00:00Z",
      }),
      get: jest.fn().mockResolvedValue({ plan: { productTier: tier } }),
      updateLicense: jest.fn().mockResolvedValue(undefined),
      selfHostedSyncLicense: jest.fn().mockResolvedValue(undefined),
    };
    const api = {
      getCloudCommunicationsEnabled: jest.fn().mockResolvedValue(cloudCommunication),
      getOrganizationConnection: jest.fn().mockResolvedValue(connection),
      refreshIdentityToken: jest.fn().mockResolvedValue(undefined),
    };
    const messages = { send: jest.fn() };
    const dialogs = { open: jest.fn() };
    const toast = { showToast: jest.fn() };
    const r = renderWithServices(
      createElement(SelfHostedOrganizationSubscriptionPage),
      [
        [AccountService, { activeAccount$: of(account) }],
        [OrganizationService, { organizations$: jest.fn(() => of([organization])) }],
        [OrganizationApiServiceAbstraction, organizationApi],
        [ApiService, api],
        [EnvironmentService, environment],
        [MessagingService, messages],
        [DialogService, dialogs],
        [ToastService, toast],
      ],
      {},
      { organizationId: "org-1" },
    );
    return { api, dialogs, messages, organizationApi, toast, ...r };
  }

  it("loads the organization subscription, grace period, cloud URL, and manual upload", async () => {
    setupOrganization();
    await screen.findByText("Enterprise");
    expect(screen.getByText("Feb 4, 2999")).toBeTruthy();
    expect(screen.getByText(/selfHostGracePeriodHelp:Mar 4, 2999/)).toBeTruthy();
    expect(screen.getByText("launchCloudSubscription").closest("a")?.getAttribute("href")).toBe(
      "https://vault.bitwarden.com",
    );
    expect((document.getElementById("manual-upload-input") as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("uploadLicense")).toBeTruthy();
  });

  it("loads an enabled billing connection, opens its React dialog, and syncs the license", async () => {
    const connection = {
      id: "connection-1",
      enabled: true,
      config: { billingSyncKey: "sync-key", lastLicenseSync: new Date("2026-01-02T03:04:00Z") },
    };
    const { dialogs, messages, organizationApi, toast } = setupOrganization({ connection });
    await screen.findByText("lastLicenseSync");
    expect((document.getElementById("automatic-sync-input") as HTMLInputElement).checked).toBe(
      true,
    );
    fireEvent.click(screen.getByText("manageBillingTokenSync"));
    expect(dialogs.open).toHaveBeenCalledWith(expect.any(Function), {
      data: expect.objectContaining({
        entityId: "org-1",
        existingConnectionId: "connection-1",
        billingSyncKey: "sync-key",
      }),
    });
    fireEvent.click(screen.getByText("syncLicense"));
    await waitFor(() =>
      expect(organizationApi.selfHostedSyncLicense).toHaveBeenCalledWith("org-1"),
    );
    expect(messages.send).toHaveBeenCalledWith("updatedOrgLicense");
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: null,
      message: "licenseSyncSuccess",
    });
  });

  it("disables automatic sync when cloud communication is off", async () => {
    const { api } = setupOrganization({ cloudCommunication: false });
    await screen.findByText("Enterprise");
    expect((document.getElementById("automatic-sync-input") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(api.getOrganizationConnection).not.toHaveBeenCalled();
  });

  it("shows only the license uploader for Families organizations", async () => {
    setupOrganization({ tier: ProductTierType.Families });
    await screen.findByText("Enterprise");
    expect(document.getElementById("automatic-sync-input")).toBeNull();
    expect(screen.queryByLabelText("manualUpload")).toBeNull();
    expect(screen.getByText("licenseAndBillingManagementDesc")).toBeTruthy();
  });

  it("keeps provider-managed subscription content in the Angular rollback host", async () => {
    setupOrganization({ canViewSubscription: false });
    expect(await screen.findByTestId("angular-component")).toBeTruthy();
  });
});

describe("SelfHostedPremiumPage", () => {
  function setup({ premium = false, vfo1 = false } = {}) {
    const premium$ = new BehaviorSubject(premium);
    const toast = { showToast: jest.fn() };
    const r = renderWithServices(createElement(SelfHostedPremiumPage), [
      [AccountService, { activeAccount$: of(account) }],
      [BillingAccountProfileStateService, { hasPremiumPersonally$: () => premium$ }],
      [AngularDialogService, {}],
      [EnvironmentService, environment],
      [ToastService, toast],
      [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
    ]);
    return { premium$, toast, ...r };
  }

  beforeEach(() => openDialog.mockReset());

  it("shows the upgrade view with both pricing cards", () => {
    setup();
    expect(screen.getByText("upgradeCompleteSecurity")).toBeTruthy();
    expect(screen.getByText("upgradeToPremium")).toBeTruthy();
    expect(screen.getByText("upgradeToFamilies")).toBeTruthy();
    expect(screen.getByText("familiesUnlimitedCollections")).toBeTruthy();
    expect(screen.getByText("alreadyHaveSubscriptionSelfHostedMessage")).toBeTruthy();
  });

  it("uses the VFO1 wording when the flag is on", () => {
    setup({ vfo1: true });
    expect(screen.getByText("familiesUnlimitedSharedFolders")).toBeTruthy();
    expect(screen.getByText("alreadyHaveSubscriptionSelfHostedMessageV3")).toBeTruthy();
  });

  it("redirects premium users, and again on every later true emission", async () => {
    const { premium$, navigate } = setup({ premium: true });
    expect(screen.queryByText("upgradeCompleteSecurity")).toBeNull();
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["../user-subscription"], { relative: true }),
    );
    act(() => premium$.next(true));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(2));
  });

  it("opens the cloud premium page for both upgrade buttons", async () => {
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    setup();
    fireEvent.click(screen.getByText("upgradeToPremium"));
    fireEvent.click(screen.getByText("upgradeToFamilies"));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    expect(open).toHaveBeenCalledWith(
      "https://vault.bitwarden.com/#/settings/subscription/premium",
      "_blank",
      "noopener,noreferrer",
    );
    open.mockRestore();
  });

  it("toasts and navigates after a license upload", async () => {
    const { toast, navigate } = setup();
    const close = dialogResult(UpdateLicenseDialogResult.Updated);
    fireEvent.click(screen.getByText("uploadYourLicenseFile"));
    expect(openDialog).toHaveBeenCalledWith(expect.anything());
    await close();
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "premiumUpdated",
    });
    expect(navigate).toHaveBeenCalledWith(["../user-subscription"], { relative: true });
  });
});
