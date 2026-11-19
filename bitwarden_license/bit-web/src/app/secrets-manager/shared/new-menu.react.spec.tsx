import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DialogService } from "@bitwarden/components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ProjectDialogComponent } from "../projects/dialog/project-dialog.component";
import { OperationType, SecretDialogComponent } from "../secrets/dialog/secret-dialog.component";
import { ServiceAccountDialogComponent } from "../service-accounts/dialog/service-account-dialog.component";
import { NewMenu } from "./new-menu.react";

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

function setup() {
  const open = jest.fn();
  const activeAccount$ = new BehaviorSubject({ id: "user-1" });
  const organizations$ = jest.fn(() => of([{ id: "org-1", name: "Acme", enabled: false }]));
  renderWithServices(
    createElement(NewMenu),
    [
      [DialogService, { open }],
      [AccountService, { activeAccount$ }],
      [OrganizationService, { organizations$ }],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { open, organizations$ };
}

function setupWithSecretHandler() {
  const open = jest.fn();
  const onNewSecret = jest.fn();
  renderWithServices(
    createElement(NewMenu, { onNewSecret }),
    [
      [DialogService, { open }],
      [AccountService, { activeAccount$: new BehaviorSubject({ id: "user-1" }) }],
      [OrganizationService, { organizations$: () => of([{ id: "org-1", enabled: true }]) }],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { onNewSecret, open };
}

function setupWithProjectHandler() {
  const open = jest.fn();
  const onNewProject = jest.fn();
  renderWithServices(
    createElement(NewMenu, { onNewProject }),
    [
      [DialogService, { open }],
      [AccountService, { activeAccount$: new BehaviorSubject({ id: "user-1" }) }],
      [OrganizationService, { organizations$: () => of([{ id: "org-1", enabled: true }]) }],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { onNewProject, open };
}

function setupWithServiceAccountHandler() {
  const open = jest.fn();
  const onNewServiceAccount = jest.fn();
  renderWithServices(
    createElement(NewMenu, { onNewServiceAccount }),
    [
      [DialogService, { open }],
      [AccountService, { activeAccount$: new BehaviorSubject({ id: "user-1" }) }],
      [OrganizationService, { organizations$: () => of([{ id: "org-1", enabled: true }]) }],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { onNewServiceAccount, open };
}

async function select(label: string) {
  fireEvent.click(screen.getByRole("button", { name: "add" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: label }));
}

describe("NewMenu", () => {
  it("delegates the project action to a React owner without opening the Angular dialog", async () => {
    const { onNewProject, open } = setupWithProjectHandler();

    await select("project");

    expect(onNewProject).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });

  it("delegates the secret action to a React owner without also opening the Angular dialog", async () => {
    const { onNewSecret, open } = setupWithSecretHandler();

    await select("secret");

    expect(onNewSecret).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });

  it("delegates the machine-account action without also opening the Angular dialog", async () => {
    const { onNewServiceAccount, open } = setupWithServiceAccountHandler();

    await select("machineAccount");

    expect(onNewServiceAccount).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    ["project", ProjectDialogComponent],
    ["secret", SecretDialogComponent],
    ["machineAccount", ServiceAccountDialogComponent],
  ])("opens the %s add dialog with the current disabled organization", async (label, component) => {
    const { open, organizations$ } = setup();
    await waitFor(() => expect(organizations$).toHaveBeenCalledWith("user-1"));

    await select(label);

    expect(open).toHaveBeenCalledWith(component, {
      data: {
        organizationId: "org-1",
        operation: OperationType.Add,
        organizationEnabled: false,
      },
    });
  });
});
