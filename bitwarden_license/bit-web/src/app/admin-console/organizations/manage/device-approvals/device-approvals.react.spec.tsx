import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { OrganizationAuthRequestService } from "@bitwarden/bit-common/admin-console/auth-requests/organization-auth-request.service";
import { PendingAuthRequestWithFingerprintView } from "@bitwarden/bit-common/admin-console/auth-requests/pending-auth-request-with-fingerprint.view";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { DeviceApprovalsPage } from "./device-approvals.react";

jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({ title, titleSuffix }: { title: string; titleSuffix?: React.ReactNode }) => (
    <header>
      {title}
      {titleSuffix}
    </header>
  ),
}));

beforeAll(() => {
  jest.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        display: "block",
        visibility: "visible",
        getPropertyValue: () => "",
      }) as unknown as CSSStyleDeclaration,
  );
});

function pendingRequest(
  overrides: Partial<PendingAuthRequestWithFingerprintView> = {},
): PendingAuthRequestWithFingerprintView {
  return Object.assign(new PendingAuthRequestWithFingerprintView(), {
    id: "request-1",
    userId: "user-1",
    organizationUserId: "org-user-1",
    email: "jane.doe@example.com",
    publicKey: "cGVuZGluZy1wdWJsaWMta2V5",
    requestDeviceIdentifier: "device-1",
    requestDeviceType: "Chrome on Mac OS X",
    requestIpAddress: "1.2.3.4",
    requestCountryName: "United States",
    creationDate: new Date("2026-01-01T12:00:00.000Z"),
    fingerprintPhrase: "fingerprint-phrase-words",
    ...overrides,
  });
}

function setup({
  values = [pendingRequest()],
  actionError,
}: {
  values?: PendingAuthRequestWithFingerprintView[];
  actionError?: Error;
} = {}) {
  const listPendingRequestsWithFingerprint = jest.fn().mockResolvedValue(values);
  const action = () =>
    actionError ? jest.fn().mockRejectedValue(actionError) : jest.fn().mockResolvedValue(undefined);
  const service = {
    listPendingRequestsWithFingerprint,
    approvePendingRequest: action(),
    approvePendingRequests: action(),
    denyPendingRequests: action(),
  };
  const showToast = jest.fn();
  const showError = jest.fn();
  const error = jest.fn();
  renderWithServices(
    createElement(DeviceApprovalsPage),
    [
      [OrganizationAuthRequestService, service],
      [LogService, { error }],
      [ValidationService, { showError }],
      [ToastService, { showToast }],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { service, showToast, showError, error };
}

async function openOptions(index: number) {
  if (index > 0) await screen.findByText("jane.doe@example.com");
  const buttons = screen.getAllByRole("button", { name: "options" });
  fireEvent.click(buttons[index]);
}

describe("DeviceApprovalsPage", () => {
  it("loads pending requests and renders their fingerprint and device details", async () => {
    const { service } = setup();

    expect(await screen.findByText("jane.doe@example.com")).toBeTruthy();
    expect(service.listPendingRequestsWithFingerprint).toHaveBeenCalledWith("org-1");
    expect(screen.getByText("fingerprint-phrase-words")).toBeTruthy();
    expect(screen.getByText("Chrome on Mac OS X")).toBeTruthy();
    expect(screen.getByText("1.2.3.4")).toBeTruthy();
  });

  it("shows the empty state only after loading finishes", async () => {
    setup({ values: [] });

    expect(await screen.findByText("noDeviceRequests")).toBeTruthy();
    expect(screen.getByText("noDeviceRequestsDesc")).toBeTruthy();
    expect(screen.queryByText("loading")).toBeNull();
  });

  it("approves one request, reports success, and refreshes", async () => {
    const { service, showToast } = setup();
    await openOptions(1);
    fireEvent.click(screen.getByText("approveRequest"));

    await waitFor(() =>
      expect(service.approvePendingRequest).toHaveBeenCalledWith(
        "org-1",
        expect.objectContaining({ id: "request-1" }),
      ),
    );
    expect(showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "loginRequestApproved",
    });
    await waitFor(() =>
      expect(service.listPendingRequestsWithFingerprint).toHaveBeenCalledTimes(2),
    );
  });

  it("denies one request with the same bulk-deny service contract as Angular", async () => {
    const { service, showToast } = setup();
    await openOptions(1);
    fireEvent.click(screen.getByText("denyRequest"));

    await waitFor(() =>
      expect(service.denyPendingRequests).toHaveBeenCalledWith("org-1", "request-1"),
    );
    expect(showToast).toHaveBeenCalledWith({ variant: "error", message: "loginRequestDenied" });
  });

  it("approves and denies all currently displayed requests", async () => {
    const second = pendingRequest({ id: "request-2", email: "john.smith@example.com" });
    const { service } = setup({ values: [pendingRequest(), second] });
    await screen.findByText("john.smith@example.com");

    await openOptions(0);
    fireEvent.click(screen.getByText("approveAllRequests"));
    await waitFor(() =>
      expect(service.approvePendingRequests).toHaveBeenCalledWith(
        "org-1",
        expect.arrayContaining([
          expect.objectContaining({ id: "request-1" }),
          expect.objectContaining({ id: "request-2" }),
        ]),
      ),
    );

    await openOptions(0);
    fireEvent.click(screen.getByText("denyAllRequests"));
    await waitFor(() =>
      expect(service.denyPendingRequests).toHaveBeenCalledWith("org-1", "request-1", "request-2"),
    );
  });

  it("logs and validates action failures without showing a success toast", async () => {
    const failure = new Error("approval failed");
    const { showToast, showError, error } = setup({ actionError: failure });
    await openOptions(1);
    fireEvent.click(screen.getByText("approveRequest"));

    await waitFor(() => expect(showError).toHaveBeenCalledWith(failure));
    expect(error).toHaveBeenCalledWith("Error: approval failed");
    expect(showToast).not.toHaveBeenCalled();
  });

  it("does nothing when a bulk action is selected with no requests", async () => {
    const { service } = setup({ values: [] });
    await screen.findByText("noDeviceRequests");
    await openOptions(0);
    fireEvent.click(screen.getByText("approveAllRequests"));

    expect(service.approvePendingRequests).not.toHaveBeenCalled();
    expect(service.listPendingRequestsWithFingerprint).toHaveBeenCalledTimes(1);
  });
});
