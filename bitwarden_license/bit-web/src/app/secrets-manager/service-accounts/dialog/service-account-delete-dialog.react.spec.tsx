import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { DialogRef, DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ServiceAccountView } from "../../models/view/service-account.view";
import { BulkStatusDialog } from "../../shared/dialogs/bulk-dialogs.react";
import { ServiceAccountService } from "../service-account.service";
import {
  ServiceAccountDeleteDialog,
  ServiceAccountDeleteDialogData,
} from "./service-account-delete-dialog.react";

const row = Object.assign(new ServiceAccountView(), { id: "sa-1", name: "Deploy bot" });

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

function setup(responses: Array<{ id: string; name: string; errorMessage?: string }> = []) {
  const data: ServiceAccountDeleteDialogData = { serviceAccounts: [row] };
  const close = jest.fn().mockResolvedValue(undefined);
  const remove = jest.fn().mockResolvedValue(responses);
  const open = jest.fn();
  const showToast = jest.fn();
  const ref = {
    close,
    data,
    isDrawer: false,
    ariaModal: true,
    disableClose: false,
  } as unknown as DialogRef<boolean, ServiceAccountDeleteDialogData>;
  renderWithServices(
    createElement(DialogScope, { dialogRef: ref, data }, createElement(ServiceAccountDeleteDialog)),
    [
      [ServiceAccountService, { delete: remove }],
      [DialogService, { open }],
      [ToastService, { showToast }],
    ],
  );
  return { close, remove, open, showToast };
}

describe("ServiceAccountDeleteDialog", () => {
  it("requires the phrase and deletes", async () => {
    const { remove, close } = setup();
    fireEvent.click(screen.getByRole("button", { name: "deleteMachineAccount" }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "deleteProjectConfirmMessage:Deploy bot" },
    });
    fireEvent.click(screen.getByRole("button", { name: "deleteMachineAccount" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith([row]));
    expect(close).toHaveBeenCalledWith(true);
  });

  it("opens status details for a partial failure", async () => {
    const failure = { id: "sa-1", name: "Deploy bot", errorMessage: "denied" };
    const { open } = setup([failure]);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "deleteProjectConfirmMessage:Deploy bot" },
    });
    fireEvent.click(screen.getByRole("button", { name: "deleteMachineAccount" }));
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(BulkStatusDialog, {
        data: expect.objectContaining({ details: [failure] }),
      }),
    );
  });
});
