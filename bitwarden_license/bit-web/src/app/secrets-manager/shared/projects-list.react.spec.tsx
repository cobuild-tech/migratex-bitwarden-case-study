import { fireEvent, screen } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogService } from "@bitwarden/components";
import { ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";
import { openEntityEventsDialog } from "@bitwarden/web-vault/app/dirt/event-logs/components/entity-events/entity-events.component";

import { ProjectListView } from "../models/view/project-list.view";
import { ProjectsList, ProjectsListProps } from "./projects-list.react";

jest.mock(
  "@bitwarden/web-vault/app/dirt/event-logs/components/entity-events/entity-events.component",
  () => ({ openEntityEventsDialog: jest.fn() }),
);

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

const project = (overrides: Partial<ProjectListView> = {}): ProjectListView =>
  ({
    id: "project-1",
    organizationId: "org-1",
    name: "Production",
    creationDate: "2026-01-01T00:00:00Z",
    revisionDate: "2026-01-02T00:00:00Z",
    read: true,
    write: true,
    linkable: true,
    decryptionError: false,
    ...overrides,
  }) as ProjectListView;

function renderList(props: Partial<ProjectsListProps> = {}) {
  const handlers: ProjectsListProps = {
    projects: [project()],
    onEditProject: jest.fn(),
    onDeleteProjects: jest.fn(),
    onNewProject: jest.fn(),
    onCopyProjectUuid: jest.fn(),
    ...props,
  };
  const dialogs = {};
  renderWithServices(
    createElement(ProjectsList, handlers),
    [
      [DialogService, dialogs],
      [ToastService, { showToast: jest.fn() }],
      [LogService, { error: jest.fn() }],
      [PlatformUtilsService, { copyToClipboard: jest.fn(), showToast: jest.fn() }],
      [AccountService, { activeAccount$: new BehaviorSubject({ id: "user-1" }) }],
      [
        OrganizationService,
        {
          organizations$: () => of([{ id: "org-1", name: "Acme", canAccessEventLogs: true }]),
        },
      ],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { handlers, dialogs };
}

describe("ProjectsList", () => {
  it("renders project navigation, copy, edit, events, and delete actions", async () => {
    const row = project();
    const { handlers, dialogs } = renderList({ projects: [row] });

    expect(screen.getByRole("link", { name: "Production" }).getAttribute("href")).toBe(
      "#/sm/org-1/projects/project-1",
    );
    fireEvent.click(screen.getByRole("button", { name: "copyUuid" }));
    expect(handlers.onCopyProjectUuid).toHaveBeenCalledWith("project-1");

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "editProject" }));
    expect(handlers.onEditProject).toHaveBeenCalledWith("project-1");

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "viewEvents" }));
    expect(openEntityEventsDialog).toHaveBeenCalledWith(dialogs, {
      data: {
        name: "Production",
        organizationId: "org-1",
        entityId: "project-1",
        entity: "project",
      },
    });

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "deleteProject" }));
    expect(handlers.onDeleteProjects).toHaveBeenCalledWith([row]);
  });

  it("bulk-selects filtered projects and keeps the Angular delete payload", async () => {
    const writable = project({ id: "write", name: "Writable" });
    const readonly = project({ id: "read", name: "Readonly", write: false });
    const { handlers } = renderList({ projects: [writable, readonly], search: "Writable" });

    fireEvent.click(screen.getByRole("checkbox", { name: "selectAll" }));
    fireEvent.click(screen.getAllByRole("button", { name: "options" })[0]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "deleteProjects" }));
    expect(handlers.onDeleteProjects).toHaveBeenCalledWith([writable]);
  });

  it("hides selection, dates, and menus in read-only overview mode", () => {
    renderList({ showMenus: false });
    expect(screen.getByRole("link", { name: "Production" })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "options" })).toBeNull();
    expect(screen.queryByText("lastEdited")).toBeNull();
  });

  it("shows the add action in the empty state", () => {
    const { handlers } = renderList({ projects: [] });
    fireEvent.click(screen.getByRole("button", { name: "addProject" }));
    expect(handlers.onNewProject).toHaveBeenCalled();
    expect(screen.getByText("projectsNoItemsMessage")).toBeTruthy();
  });
});
