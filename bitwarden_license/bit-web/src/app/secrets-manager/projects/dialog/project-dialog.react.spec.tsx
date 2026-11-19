import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { DialogRef, DialogScope, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ProjectService } from "../project.service";
import { OperationType, ProjectOperation } from "./project-dialog.component";
import { ProjectDialog } from "./project-dialog.react";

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

function setup(data: ProjectOperation) {
  const close = jest.fn().mockResolvedValue(undefined);
  const create = jest.fn().mockResolvedValue({ id: "project-new" });
  const update = jest.fn().mockResolvedValue(undefined);
  const getByProjectId = jest.fn().mockResolvedValue({ id: "project-1", name: "Existing" });
  const showToast = jest.fn();
  const ref = {
    close,
    data,
    isDrawer: false,
    ariaModal: true,
    disableClose: false,
  } as unknown as DialogRef<void, ProjectOperation>;
  const rendered = renderWithServices(
    createElement(DialogScope, { dialogRef: ref, data }, createElement(ProjectDialog)),
    [
      [ProjectService, { create, update, getByProjectId }],
      [ToastService, { showToast }],
    ],
  );
  return { ...rendered, close, create, getByProjectId, showToast, update };
}

describe("ProjectDialog", () => {
  it("creates a project, navigates to it and closes", async () => {
    const { close, create, navigate, showToast } = setup({
      organizationId: "org-1",
      operation: OperationType.Add,
      organizationEnabled: true,
    });

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "New project" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));

    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toBe("org-1");
    expect(create.mock.calls[0][1]).toMatchObject({
      organizationId: "org-1",
      name: "New project",
    });
    expect(navigate).toHaveBeenCalledWith("/sm/org-1/projects/project-new");
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "projectCreated" }),
    );
    expect(close).toHaveBeenCalled();
  });

  it("loads and updates an existing project", async () => {
    const { getByProjectId, update } = setup({
      organizationId: "org-1",
      operation: OperationType.Edit,
      organizationEnabled: true,
      projectId: "project-1",
    });

    expect(await screen.findByDisplayValue("Existing")).toBeTruthy();
    expect(getByProjectId).toHaveBeenCalledWith("project-1", true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        "org-1",
        expect.objectContaining({ id: "project-1", name: "Renamed" }),
      ),
    );
  });

  it("blocks writes for a suspended organization", async () => {
    const { create, showToast } = setup({
      organizationId: "org-1",
      operation: OperationType.Add,
      organizationEnabled: false,
    });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "New project" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "error", message: "projectsCannotCreate" }),
      ),
    );
    expect(create).not.toHaveBeenCalled();
  });
});
