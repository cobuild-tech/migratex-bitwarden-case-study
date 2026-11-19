import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { DialogRef, DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { SecretListView } from "../../models/view/secret-list.view";
import { BulkStatusDialog } from "../../shared/dialogs/bulk-dialogs.react";
import { SecretService } from "../secret.service";
import { SecretDeleteDialog } from "./secret-delete.react";

const row = { id: "secret-1", name: "API key", projects: [] } as SecretListView;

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
  const close = jest.fn().mockResolvedValue({ closed: true });
  const remove = jest.fn().mockResolvedValue(responses);
  const open = jest.fn();
  const showToast = jest.fn();
  const data = { secrets: [row] };
  const ref = {
    close,
    data,
    isDrawer: false,
    ariaModal: true,
    disableClose: false,
  } as unknown as DialogRef<boolean, typeof data>;
  renderWithServices(
    createElement(DialogScope, { dialogRef: ref, data }, createElement(SecretDeleteDialog)),
    [
      [SecretService, { delete: remove }],
      [DialogService, { open }],
      [ToastService, { showToast }],
      [I18nService, { t: (key: string) => key }],
    ],
  );
  return { close, remove, open, showToast };
}

describe("SecretDeleteDialog", () => {
  it("soft deletes one secret and returns success", async () => {
    const { close, remove, showToast } = setup();

    fireEvent.click(screen.getByRole("button", { name: "deleteSecret" }));

    await waitFor(() => expect(remove).toHaveBeenCalledWith([row]));
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "softDeleteSuccessToast" }),
    );
    expect(close).toHaveBeenCalledWith(true);
  });

  it("opens the bulk status dialog for failed deletes and still refreshes the owner", async () => {
    const failure = { id: "secret-1", name: "API key", errorMessage: "denied" };
    const { close, open, showToast } = setup([failure]);

    fireEvent.click(screen.getByRole("button", { name: "deleteSecret" }));

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(BulkStatusDialog, {
        data: expect.objectContaining({
          details: [failure],
          message: "bulkDeleteSecretsErrorMessage",
        }),
      }),
    );
    expect(showToast).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(true);
  });
});
