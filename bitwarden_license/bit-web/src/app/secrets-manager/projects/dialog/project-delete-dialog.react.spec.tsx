import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { DialogRef, DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ProjectListView } from "../../models/view/project-list.view";
import { BulkStatusDialog } from "../../shared/dialogs/bulk-dialogs.react";
import { ProjectService } from "../project.service";
import { ProjectDeleteDialog, ProjectDeleteDialogData } from "./project-delete-dialog.react";

const row = { id: "project-1", name: "API", write: true } as ProjectListView;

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
  const data: ProjectDeleteDialogData = { projects: [row] };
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
  } as unknown as DialogRef<boolean, ProjectDeleteDialogData>;
  renderWithServices(
    createElement(DialogScope, { dialogRef: ref, data }, createElement(ProjectDeleteDialog)),
    [
      [ProjectService, { delete: remove }],
      [DialogService, { open }],
      [ToastService, { showToast }],
    ],
  );
  return { close, open, remove, showToast };
}

describe("ProjectDeleteDialog", () => {
  it("requires the confirmation phrase before deleting", async () => {
    const { close, remove, showToast } = setup();

    fireEvent.click(screen.getByRole("button", { name: "deleteProject" }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "deleteProjectConfirmMessage:API" },
    });
    fireEvent.click(screen.getByRole("button", { name: "deleteProject" }));

    await waitFor(() => expect(remove).toHaveBeenCalledWith([row]));
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "deleteProjectToast" }),
    );
    expect(close).toHaveBeenCalledWith(true);
  });

  it("opens bulk status details for partial failure", async () => {
    const failure = { id: "project-1", name: "API", errorMessage: "denied" };
    const { open, showToast } = setup([failure]);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "deleteProjectConfirmMessage:API" },
    });
    fireEvent.click(screen.getByRole("button", { name: "deleteProject" }));

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(BulkStatusDialog, {
        data: expect.objectContaining({
          details: [failure],
          message: "bulkDeleteProjectsErrorMessage",
        }),
      }),
    );
    expect(showToast).not.toHaveBeenCalled();
  });
});
