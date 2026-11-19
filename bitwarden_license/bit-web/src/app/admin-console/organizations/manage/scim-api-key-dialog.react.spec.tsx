import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationApiKeyType } from "@bitwarden/common/admin-console/enums";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { VerificationType } from "@bitwarden/common/auth/enums/verification-type";
import { DialogScope } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ScimApiKeyDialog } from "./scim-api-key-dialog.react";

jest.mock("@bitwarden/web-vault/react/auth/user-verification-form-input", () => ({
  UserVerificationFormInput: ({
    onChange,
    validationRequest,
  }: {
    onChange: (value: unknown) => void;
    validationRequest: number;
  }) => (
    <button
      type="button"
      data-validation-request={validationRequest}
      onClick={() => onChange({ type: VerificationType.MasterPassword, secret: "password" })}
    >
      verify
    </button>
  ),
}));

function setup(isRotation = false) {
  const ref = { close: jest.fn().mockResolvedValue({ closed: true }) };
  const request = { type: undefined };
  const verification = { buildRequest: jest.fn().mockResolvedValue(request) };
  const organizationApi = {
    getOrCreateApiKey: jest.fn().mockResolvedValue({ apiKey: "viewed-key" }),
    rotateApiKey: jest.fn().mockResolvedValue({ apiKey: "rotated-key" }),
  };
  renderWithServices(
    createElement(
      DialogScope,
      {
        dialogRef: ref as never,
        data: {
          organizationId: "org-id-123",
          titleKey: isRotation ? "rotateScimKey" : "viewScimApiKey",
          isRotation,
        },
      },
      createElement(ScimApiKeyDialog),
    ),
    [
      [UserVerificationService, verification],
      [OrganizationApiServiceAbstraction, organizationApi],
    ],
  );
  return { ref, request, verification, organizationApi };
}

describe("ScimApiKeyDialog", () => {
  it("marks an empty verification field and does not call the API", async () => {
    const { verification, organizationApi } = setup();

    fireEvent.click(screen.getByText("viewApiKey"));

    await waitFor(() =>
      expect(screen.getByText("verify").getAttribute("data-validation-request")).toBe("1"),
    );
    expect(verification.buildRequest).not.toHaveBeenCalled();
    expect(organizationApi.getOrCreateApiKey).not.toHaveBeenCalled();
  });

  it("builds a SCIM verification request, gets the key and closes", async () => {
    const { ref, request, verification, organizationApi } = setup();
    fireEvent.click(screen.getByText("verify"));
    fireEvent.click(screen.getByText("viewApiKey"));

    await waitFor(() => expect(ref.close).toHaveBeenCalledWith({ apiKey: "viewed-key" }));
    expect(verification.buildRequest).toHaveBeenCalledWith(
      { type: VerificationType.MasterPassword, secret: "password" },
      expect.any(Function),
    );
    expect(request.type).toBe(OrganizationApiKeyType.Scim);
    expect(organizationApi.getOrCreateApiKey).toHaveBeenCalledWith("org-id-123", request);
    expect(organizationApi.rotateApiKey).not.toHaveBeenCalled();
  });

  it("shows the warning and rotates the key in rotation mode", async () => {
    const { ref, request, organizationApi } = setup(true);
    expect(screen.getByText("rotateScimKeyWarning")).toBeTruthy();
    fireEvent.click(screen.getByText("verify"));
    fireEvent.click(screen.getByText("rotateKey"));

    await waitFor(() => expect(ref.close).toHaveBeenCalledWith({ apiKey: "rotated-key" }));
    expect(organizationApi.rotateApiKey).toHaveBeenCalledWith("org-id-123", request);
    expect(organizationApi.getOrCreateApiKey).not.toHaveBeenCalled();
  });

  it("closes without a result", () => {
    const { ref } = setup();
    fireEvent.click(screen.getByText("close"));
    expect(ref.close).toHaveBeenCalledWith();
  });
});
