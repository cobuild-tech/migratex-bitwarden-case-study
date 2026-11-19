import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { UserVerificationDialogComponent } from "@bitwarden/auth/angular";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { ProviderApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/provider/provider-api.service.abstraction";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService as AngularDialogService, ToastService } from "@bitwarden/components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ProviderAccountPage } from "./account.react";

jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({ title }: { title: string }) => createElement("h1", {}, title),
}));
jest.mock("@bitwarden/auth/angular", () => ({
  UserVerificationDialogComponent: { open: jest.fn() },
}));

const verifyOpen = UserVerificationDialogComponent.open as jest.Mock;

function setup(clients: unknown[] = [], deleteFails = false) {
  const providerApi = {
    getProvider: jest
      .fn()
      .mockResolvedValueOnce({ id: "p1", name: "Acme", billingEmail: "a@x.com" })
      .mockResolvedValue({ id: "p1", name: "Renamed", billingEmail: "b@x.com" }),
    putProvider: jest.fn().mockResolvedValue(undefined),
    deleteProvider: deleteFails
      ? jest.fn().mockRejectedValue(new Error("boom"))
      : jest.fn().mockResolvedValue(undefined),
  };
  const api = { getProviderClients: jest.fn().mockResolvedValue({ data: clients }) };
  const sync = { fullSync: jest.fn().mockResolvedValue(true) };
  const log = { error: jest.fn() };
  const toast = { showToast: jest.fn() };
  const dialogs = { openSimpleDialog: jest.fn().mockResolvedValue(true) };
  const view = renderWithServices(
    <ProviderAccountPage />,
    [
      [ProviderApiServiceAbstraction, providerApi],
      [ApiService, api],
      [SyncService, sync],
      [LogService, log],
      [ToastService, toast],
      [AngularDialogService, dialogs],
      [ConfigService, { getFeatureFlag$: () => of(false) }],
    ],
    {},
    { providerId: "p1" },
  );
  return { ...view, providerApi, api, sync, log, toast, dialogs };
}

describe("ProviderAccountPage", () => {
  beforeEach(() => verifyOpen.mockReset());

  it("loads the provider into the form and saves with the same request", async () => {
    const { providerApi, sync, toast } = setup();
    const name = await screen.findByDisplayValue("Acme");
    expect(screen.getByDisplayValue("a@x.com")).toBeTruthy();
    fireEvent.change(name, { target: { value: "Renamed" } });
    fireEvent.click(screen.getByText("save"));

    await waitFor(() => expect(toast.showToast).toHaveBeenCalled());
    expect(providerApi.putProvider).toHaveBeenCalledWith(
      "p1",
      expect.objectContaining({
        name: "Renamed",
        businessName: "Renamed",
        billingEmail: "a@x.com",
      }),
    );
    expect(sync.fullSync).toHaveBeenCalledWith(true);
    expect(providerApi.getProvider).toHaveBeenCalledTimes(2);
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: null,
      message: "providerUpdated",
    });
  });

  it("blocks save on an invalid billing email", async () => {
    const { providerApi } = setup();
    fireEvent.change(await screen.findByDisplayValue("a@x.com"), { target: { value: "nope" } });
    fireEvent.click(screen.getByText("save"));
    await new Promise((r) => setTimeout(r, 20));
    expect(providerApi.putProvider).not.toHaveBeenCalled();
  });

  it("shows the client warning and stops when the provider has clients", async () => {
    const { dialogs, providerApi } = setup([{ id: "c1" }]);
    await screen.findByDisplayValue("Acme");
    fireEvent.click(screen.getByText("deleteProvider"));
    await waitFor(() => expect(dialogs.openSimpleDialog).toHaveBeenCalled());
    expect(dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "deleteProviderName", placeholders: ["Acme"] },
      content: { key: "deleteProviderWarningDescription", placeholders: ["Acme"] },
      acceptButtonText: { key: "ok" },
      cancelButtonText: { key: "close" },
      type: "danger",
    });
    expect(verifyOpen).not.toHaveBeenCalled();
    expect(providerApi.deleteProvider).not.toHaveBeenCalled();
  });

  it("does nothing when user verification is cancelled", async () => {
    verifyOpen.mockResolvedValue({ userAction: "cancel", verificationSuccess: false });
    const { providerApi, navigate } = setup();
    await screen.findByDisplayValue("Acme");
    fireEvent.click(screen.getByText("deleteProvider"));
    await waitFor(() => expect(verifyOpen).toHaveBeenCalled());
    expect(verifyOpen.mock.calls[0][1]).toEqual({
      title: "deleteProvider",
      bodyText: "deleteProviderConfirmation",
      confirmButtonOptions: { text: "deleteProvider", type: "danger" },
    });
    expect(providerApi.deleteProvider).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("deletes, toasts and redirects after verification", async () => {
    verifyOpen.mockResolvedValue({ userAction: "confirm", verificationSuccess: true });
    const { providerApi, toast, navigate } = setup();
    await screen.findByDisplayValue("Acme");
    fireEvent.click(screen.getByText("deleteProvider"));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(providerApi.deleteProvider).toHaveBeenCalledWith("p1");
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "providerDeleted",
      message: "providerDeletedDesc",
    });
    expect(navigate.mock.calls[0][0]).toBe("/");
  });

  it("still redirects when the delete request fails (Angular quirk)", async () => {
    verifyOpen.mockResolvedValue({ userAction: "confirm", verificationSuccess: true });
    const { log, toast, navigate } = setup([], true);
    await screen.findByDisplayValue("Acme");
    fireEvent.click(screen.getByText("deleteProvider"));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(log.error).toHaveBeenCalled();
    expect(toast.showToast).not.toHaveBeenCalled();
  });
});
