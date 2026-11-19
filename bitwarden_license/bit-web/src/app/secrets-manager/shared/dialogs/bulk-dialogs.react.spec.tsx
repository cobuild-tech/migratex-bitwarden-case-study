import { fireEvent, screen } from "@testing-library/react";
import { createElement } from "react";

import { DialogRef, DialogScope } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import {
  BulkConfirmationDialog,
  BulkConfirmationResult,
  BulkStatusDialog,
} from "./bulk-dialogs.react";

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

function renderDialog(component: React.ComponentType, data: unknown) {
  const close = jest.fn().mockResolvedValue({ closed: true });
  const ref = {
    close,
    data,
    isDrawer: false,
    ariaModal: true,
    disableClose: false,
  } as unknown as DialogRef<unknown, unknown>;
  renderWithServices(
    createElement(DialogScope, { dialogRef: ref, data }, createElement(component)),
    [],
  );
  return close;
}

describe("Secrets Manager bulk dialogs", () => {
  it("renders confirmation details and returns Continue or dismissal", () => {
    const close = renderDialog(BulkConfirmationDialog, {
      title: "deleteProjects",
      columnTitle: "projectName",
      message: "confirmationMessage",
      details: [{ id: "p1", name: "Production", description: "readOnly" }],
    });

    expect(screen.getByRole("heading", { name: "deleteProjects" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "projectName" })).toBeTruthy();
    expect(screen.getByText("Production")).toBeTruthy();
    expect(screen.getByText("readOnly")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "continue" }));
    expect(close).toHaveBeenLastCalledWith(BulkConfirmationResult.Continue);
    fireEvent.click(screen.getByRole("button", { name: "cancel" }));
    expect(close).toHaveBeenLastCalledWith();
  });

  it("renders failed-operation count, raw errors, and closes", () => {
    const close = renderDialog(BulkStatusDialog, {
      title: "deleteSecrets",
      subTitle: "secrets",
      columnTitle: "name",
      message: "bulkDeleteSecretsErrorMessage",
      details: [{ id: "s1", name: "API key", errorMessage: "Forbidden" }],
    });

    expect(screen.getByRole("heading", { name: "deleteSecrets 1 secrets" })).toBeTruthy();
    expect(screen.getByText("bulkDeleteSecretsErrorMessage")).toBeTruthy();
    expect(screen.getByText("Forbidden")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "close" })[1]);
    expect(close).toHaveBeenCalledWith();
  });
});
