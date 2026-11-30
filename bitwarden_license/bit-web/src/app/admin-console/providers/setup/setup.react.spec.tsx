import { fireEvent, screen, waitFor } from "@testing-library/react";
import { forwardRef, useImperativeHandle } from "react";
import { of } from "rxjs";

import { ProviderApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/provider/provider-api.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { ToastService } from "@bitwarden/react-components";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ProviderSetupPage } from "./setup.react";

jest.mock("@bitwarden/web-vault/react/billing/enter-payment-method", () => ({
  emptyPaymentMethod: () => ({ type: "card" }),
  EnterPaymentMethod: forwardRef(function MockPaymentMethod(_props, ref) {
    useImperativeHandle(ref, () => ({
      validate: () => true,
      tokenize: async () => ({ type: "card", token: "payment-token" }),
    }));
    return <div>payment-method</div>;
  }),
}));

jest.mock("@bitwarden/web-vault/react/billing/enter-billing-address", () => ({
  emptyBillingAddress: () => ({
    country: "",
    postalCode: "",
    line1: null,
    line2: null,
    city: null,
    state: null,
    taxId: null,
  }),
  getBillingAddressFromFields: (value: unknown) => value,
  EnterBillingAddress: ({ onChange }: { onChange: (value: unknown) => void }) => (
    <button
      type="button"
      onClick={() =>
        onChange({
          country: "US",
          postalCode: "10001",
          line1: null,
          line2: null,
          city: null,
          state: null,
          taxId: null,
        })
      }
    >
      billing-address
    </button>
  ),
}));

const api = {
  getProvider: jest.fn(),
  postProviderSetup: jest.fn(),
};
const legacyKeys = { makeOrgKey: jest.fn() };
const sync = { fullSync: jest.fn() };
const toast = { showToast: jest.fn() };
const validation = { showError: jest.fn() };
const i18n = {
  t: (key: string) => key,
  translate: jest.fn((message: string) => `translated:${message}`),
};

function renderPage(query: Record<string, string>) {
  return renderWithServices(
    <ProviderSetupPage />,
    [
      [ProviderApiServiceAbstraction, api],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [I18nService, i18n],
      [LegacyCompatKeyService, legacyKeys],
      [SyncService, sync],
      [ToastService, toast],
      [ValidationService, validation],
    ],
    query,
  );
}

describe("unit 27 package c provider setup", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.getProvider.mockResolvedValue({ id: "provider-1", name: null });
    api.postProviderSetup.mockResolvedValue({ id: "provider-1" });
    legacyKeys.makeOrgKey.mockResolvedValue([
      { encryptedString: "encrypted-provider-key" },
      "provider-key",
    ]);
    sync.fullSync.mockResolvedValue(undefined);
    document.body.classList.add("layout_frontend");
  });

  it("loads the invitation and submits through the existing key, payment, API, and sync services", async () => {
    const { navigate } = renderPage({
      providerId: "provider-1",
      email: "owner@example.com",
      token: "setup-token",
    });

    expect(screen.getByText("loading")).not.toBeNull();
    expect(await screen.findByText("setupProviderDesc")).not.toBeNull();
    expect(api.getProvider).toHaveBeenCalledWith("provider-1");
    expect(document.body.classList.contains("layout_frontend")).toBe(false);

    fireEvent.change(screen.getByLabelText(/providerName/), { target: { value: "Acme MSP" } });
    fireEvent.change(screen.getByLabelText(/billingEmail/), {
      target: { value: "billing@example.com" },
    });
    fireEvent.click(screen.getByText("billing-address"));
    fireEvent.click(screen.getByText("submit").closest("button")!);

    await waitFor(() => expect(api.postProviderSetup).toHaveBeenCalled());
    expect(legacyKeys.makeOrgKey).toHaveBeenCalledWith("user-1");
    expect(api.postProviderSetup).toHaveBeenCalledWith(
      "provider-1",
      expect.objectContaining({
        name: "Acme MSP",
        billingEmail: "billing@example.com",
        token: "setup-token",
        key: "encrypted-provider-key",
        paymentMethod: { type: "card", token: "payment-token" },
        billingAddress: expect.objectContaining({ country: "US", postalCode: "10001" }),
      }),
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "providerSetup",
    });
    expect(sync.fullSync).toHaveBeenCalledWith(true);
    expect(navigate).toHaveBeenCalledWith("/providers/provider-1");
  });

  it("rejects a malformed invitation with the legacy toast and redirect", async () => {
    const { navigate } = renderPage({ providerId: "provider-1" });

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/"));
    expect(api.getProvider).not.toHaveBeenCalled();
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "",
      message: "emergencyInviteAcceptFailed",
      timeout: 10000,
    });
  });

  it("redirects an already configured provider with replacement history", async () => {
    api.getProvider.mockResolvedValue({ id: "provider-1", name: "Acme MSP" });
    const { navigate } = renderPage({
      providerId: "provider-1",
      email: "owner@example.com",
      token: "setup-token",
    });

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith("/providers/provider-1", { replaceUrl: true }),
    );
    expect(screen.queryByText("setupProviderDesc")).toBeNull();
  });

  it("translates mutable API errors before showing validation feedback", async () => {
    const error = { message: "serverError" };
    api.postProviderSetup.mockRejectedValue(error);
    renderPage({
      providerId: "provider-1",
      email: "owner@example.com",
      token: "setup-token",
    });

    await screen.findByText("setupProviderDesc");
    fireEvent.change(screen.getByLabelText(/providerName/), { target: { value: "Acme MSP" } });
    fireEvent.change(screen.getByLabelText(/billingEmail/), {
      target: { value: "billing@example.com" },
    });
    fireEvent.click(screen.getByText("billing-address"));
    fireEvent.click(screen.getByText("submit").closest("button")!);

    await waitFor(() => expect(validation.showError).toHaveBeenCalledWith(error));
    expect(error.message).toBe("translated:serverError");
    expect(sync.fullSync).not.toHaveBeenCalled();
  });
});
