import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { DialogRef, DialogScope, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ServiceAccountService } from "../service-account.service";
import { OperationType, ServiceAccountOperation } from "./service-account-dialog.component";
import { ServiceAccountDialog } from "./service-account-dialog.react";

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

function setup(data: ServiceAccountOperation) {
  const close = jest.fn().mockResolvedValue(undefined);
  const create = jest.fn().mockResolvedValue({ id: "sa-new" });
  const update = jest.fn().mockResolvedValue(undefined);
  const getByServiceAccountId = jest.fn().mockResolvedValue({ id: "sa-1", name: "Existing" });
  const showToast = jest.fn();
  const ref = {
    close,
    data,
    isDrawer: false,
    ariaModal: true,
    disableClose: false,
  } as unknown as DialogRef<void, ServiceAccountOperation>;
  const rendered = renderWithServices(
    createElement(DialogScope, { dialogRef: ref, data }, createElement(ServiceAccountDialog)),
    [
      [ServiceAccountService, { create, update, getByServiceAccountId }],
      [ToastService, { showToast }],
    ],
  );
  return { ...rendered, close, create, update, getByServiceAccountId, showToast };
}

describe("ServiceAccountDialog", () => {
  it("creates, navigates and closes", async () => {
    const { create, navigate, close } = setup({
      organizationId: "org-1",
      operation: OperationType.Add,
      organizationEnabled: true,
    });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Deploy bot" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith("org-1", expect.objectContaining({ name: "Deploy bot" })),
    );
    expect(navigate).toHaveBeenCalledWith("/sm/org-1/machine-accounts/sa-new");
    expect(close).toHaveBeenCalled();
  });

  it("loads and updates an existing account", async () => {
    const { update } = setup({
      organizationId: "org-1",
      serviceAccountId: "sa-1",
      operation: OperationType.Edit,
      organizationEnabled: true,
    });
    expect(await screen.findByDisplayValue("Existing")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        "sa-1",
        "org-1",
        expect.objectContaining({ name: "Renamed" }),
      ),
    );
  });

  it("blocks a suspended organization", async () => {
    const { create, showToast } = setup({
      organizationId: "org-1",
      operation: OperationType.Add,
      organizationEnabled: false,
    });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Deploy bot" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "error", message: "machineAccountsCannotCreate" }),
      ),
    );
    expect(create).not.toHaveBeenCalled();
  });
});
