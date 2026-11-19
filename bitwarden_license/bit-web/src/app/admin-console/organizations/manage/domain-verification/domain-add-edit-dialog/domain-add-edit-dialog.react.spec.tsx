import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { OrgDomainApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain-api.service.abstraction";
import { OrgDomainServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain.service.abstraction";
import { OrganizationDomainResponse } from "@bitwarden/common/admin-console/abstractions/organization-domain/responses/organization-domain.response";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { DomainAddEditDialog } from "./domain-add-edit-dialog.react";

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

const domain = (overrides: Partial<OrganizationDomainResponse> = {}) =>
  new OrganizationDomainResponse({
    id: "domain-1",
    organizationId: "org-1",
    domainName: "example.com",
    txt: "bw=abc123",
    ...overrides,
  });

function setup({
  orgDomain,
  existingDomainNames = [],
  postResult = domain(),
  verifyResult = domain(),
  confirmed = true,
}: {
  orgDomain?: OrganizationDomainResponse;
  existingDomainNames?: string[];
  postResult?: OrganizationDomainResponse | Error;
  verifyResult?: OrganizationDomainResponse | Error;
  confirmed?: boolean;
} = {}) {
  const ref = { close: jest.fn().mockResolvedValue({ closed: true }) };
  const api = {
    post:
      postResult instanceof Error || postResult instanceof ErrorResponse
        ? jest.fn().mockRejectedValue(postResult)
        : jest.fn().mockResolvedValue(postResult),
    verify:
      verifyResult instanceof Error || verifyResult instanceof ErrorResponse
        ? jest.fn().mockRejectedValue(verifyResult)
        : jest.fn().mockResolvedValue(verifyResult),
    getByOrgIdAndOrgDomainId: jest.fn().mockResolvedValue(orgDomain),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const copyDnsTxt = jest.fn();
  const showToast = jest.fn();
  const showError = jest.fn();
  const openSimpleDialog = jest.fn().mockResolvedValue(confirmed);
  renderWithServices(
    createElement(
      DialogScope,
      {
        dialogRef: ref as never,
        data: { organizationId: "org-1", orgDomain, existingDomainNames },
      },
      createElement(DomainAddEditDialog),
    ),
    [
      [OrgDomainApiServiceAbstraction, api],
      [OrgDomainServiceAbstraction, { copyDnsTxt }],
      [ValidationService, { showError }],
      [DialogService, { openSimpleDialog }],
      [ToastService, { showToast }],
    ],
  );
  return { ref, api, copyDnsTxt, showToast, showError, openSimpleDialog };
}

describe("DomainAddEditDialog", () => {
  it("validates required, format and duplicate names before posting", async () => {
    const { api, showToast } = setup({ existingDomainNames: ["duplicate.com"] });
    const input = screen.getByLabelText(/domainName/);

    fireEvent.click(screen.getByRole("button", { name: "next" }));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "domainFormInvalid",
      }),
    );

    fireEvent.change(input, { target: { value: "https://invalid.com" } });
    expect(screen.getByText("invalidDomainNameClaimMessage")).toBeTruthy();
    fireEvent.change(input, { target: { value: "DUPLICATE.com" } });
    expect(screen.getByText("duplicateDomainError")).toBeTruthy();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("creates a domain, locks its name and shows the generated TXT record", async () => {
    const { api, showToast } = setup();
    fireEvent.change(screen.getByLabelText(/domainName/), { target: { value: "example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "next" }));

    expect(await screen.findByDisplayValue("bw=abc123")).toBeTruthy();
    expect(api.post.mock.calls[0][0]).toBe("org-1");
    expect(api.post.mock.calls[0][1]).toEqual(
      expect.objectContaining({ domainName: "example.com" }),
    );
    expect((screen.getByLabelText(/domainName/) as HTMLInputElement).readOnly).toBe(true);
    expect(showToast).toHaveBeenCalledWith({ variant: "success", message: "domainSaved" });
  });

  it("unlocks an unavailable name and blocks resubmitting the known rejection", async () => {
    const conflict = new ErrorResponse(
      { Message: "The domain is not available to be claimed" },
      409,
    );
    const { api } = setup({ postResult: conflict });
    const input = screen.getByLabelText(/domainName/);
    fireEvent.change(input, { target: { value: "rejected.com" } });
    fireEvent.click(screen.getByRole("button", { name: "next" }));

    expect(await screen.findByText("domainNotAvailable:rejected.com")).toBeTruthy();
    expect((input as HTMLInputElement).readOnly).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "next" }));
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it("shows a not-claimed error and refreshes the last checked date", async () => {
    const pending = domain();
    const { api } = setup({ orgDomain: pending, verifyResult: pending });
    fireEvent.click(screen.getByRole("button", { name: "claimDomain" }));

    expect(await screen.findByText("domainNotClaimed:example.com")).toBeTruthy();
    expect(api.getByOrgIdAndOrgDomainId).toHaveBeenCalledWith("org-1", "domain-1");
  });

  it("closes after a successful claim", async () => {
    const pending = domain();
    const { ref, showToast } = setup({
      orgDomain: pending,
      verifyResult: domain({ verifiedDate: "2026-01-02T00:00:00.000Z" }),
    });
    fireEvent.click(screen.getByRole("button", { name: "claimDomain" }));

    await waitFor(() => expect(ref.close).toHaveBeenCalledWith());
    expect(showToast).toHaveBeenCalledWith({ variant: "success", message: "domainClaimed" });
  });

  it("maps verification errors and refreshes the domain", async () => {
    const pending = domain();
    const conflict = new ErrorResponse(
      { Message: "The domain is not available to be claimed" },
      409,
    );
    const { api, showToast } = setup({ orgDomain: pending, verifyResult: conflict });
    fireEvent.click(screen.getByRole("button", { name: "claimDomain" }));

    await waitFor(() =>
      expect(api.getByOrgIdAndOrgDomainId).toHaveBeenCalledWith("org-1", "domain-1"),
    );
    // The Angular conflict branch sets the control error without touching the readonly field.
    expect(screen.queryByText("domainNotAvailable:example.com")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "claimDomain" }));
    expect(showToast).toHaveBeenCalledWith({ variant: "error", message: "domainFormInvalid" });
    expect(api.verify).toHaveBeenCalledTimes(1);
  });

  it("copies TXT and deletes only after confirmation", async () => {
    const pending = domain();
    const { api, copyDnsTxt, showToast, ref } = setup({ orgDomain: pending });
    fireEvent.click(screen.getByLabelText("copyDnsTxtRecord"));
    expect(copyDnsTxt).toHaveBeenCalledWith("bw=abc123");
    expect(showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "valueCopied:dnsTxtRecord",
    });

    fireEvent.click(screen.getByLabelText("delete"));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("org-1", "domain-1"));
    expect(showToast).toHaveBeenCalledWith({ variant: "success", message: "domainRemoved" });
    expect(ref.close).toHaveBeenCalledWith();
  });

  it("keeps the domain when removal is cancelled", async () => {
    const { api, ref, openSimpleDialog } = setup({ orgDomain: domain(), confirmed: false });
    fireEvent.click(screen.getByLabelText("delete"));

    await waitFor(() => expect(openSimpleDialog).toHaveBeenCalledTimes(1));
    expect(api.delete).not.toHaveBeenCalled();
    expect(ref.close).not.toHaveBeenCalled();
  });
});
