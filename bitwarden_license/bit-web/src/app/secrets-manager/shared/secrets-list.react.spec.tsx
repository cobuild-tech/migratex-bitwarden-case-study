import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogService } from "@bitwarden/components";
import { ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";
import { openEntityEventsDialog } from "@bitwarden/web-vault/app/dirt/event-logs/components/entity-events/entity-events.component";

import { SecretListView } from "../models/view/secret-list.view";
import { SecretsList, SecretsListProps } from "./secrets-list.react";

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

const secret = (overrides: Partial<SecretListView> = {}): SecretListView =>
  ({
    id: "secret-1",
    organizationId: "org-1",
    name: "API key",
    creationDate: "2026-01-01T00:00:00Z",
    revisionDate: "2026-01-02T00:00:00Z",
    projects: [],
    read: true,
    write: true,
    ...overrides,
  }) as SecretListView;

const callbacks = (): Omit<SecretsListProps, "secrets"> => ({
  onEditSecret: jest.fn(),
  onViewSecret: jest.fn(),
  onCopySecretName: jest.fn(),
  onCopySecretValue: jest.fn(),
  onCopySecretUuid: jest.fn(),
  onSecretChecked: jest.fn(),
  onDeleteSecrets: jest.fn(),
  onNewSecret: jest.fn(),
  onRestoreSecrets: jest.fn(),
  onViewVersionHistory: jest.fn(),
});

function renderList(props: Partial<SecretsListProps> = {}) {
  const handlers = callbacks();
  const allProps: SecretsListProps = { secrets: [secret()], ...handlers, ...props };
  const dialogs = {};
  const showToast = jest.fn();
  renderWithServices(
    createElement(SecretsList, allProps),
    [
      [DialogService, dialogs],
      [ToastService, { showToast }],
      [LogService, { error: jest.fn() }],
      [ConfigService, { getFeatureFlag$: jest.fn(() => of(true)) }],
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
  return { handlers: allProps, dialogs, showToast };
}

describe("SecretsList", () => {
  it("shows the normal row actions and preserves read-only view behavior", async () => {
    const readonly = secret({ write: false });
    const { handlers, dialogs } = renderList({ secrets: [readonly] });

    fireEvent.click(screen.getByRole("button", { name: "API key" }));
    expect(handlers.onViewSecret).toHaveBeenCalledWith("secret-1");
    fireEvent.click(screen.getByRole("button", { name: "copyUuid" }));
    expect(handlers.onCopySecretUuid).toHaveBeenCalledWith("secret-1");

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "copySecretName" }));
    expect(handlers.onCopySecretName).toHaveBeenCalledWith("API key");

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "copySecretValue" }));
    expect(handlers.onCopySecretValue).toHaveBeenCalledWith("secret-1");

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "viewEvents" }));
    expect(openEntityEventsDialog).toHaveBeenCalledWith(dialogs, {
      data: {
        name: "API key",
        organizationId: "org-1",
        entityId: "secret-1",
        entity: "secret",
      },
    });

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "versionHistory" }));
    expect(handlers.onViewVersionHistory).toHaveBeenCalledWith("secret-1");
    expect(screen.queryByRole("menuitem", { name: "deleteSecret" })).toBeNull();
  });

  it("selects filtered rows and emits the same bulk delete payload", async () => {
    const alpha = secret({ id: "alpha", name: "Alpha" });
    const beta = secret({ id: "beta", name: "Beta" });
    const { handlers } = renderList({ secrets: [alpha, beta], search: "Alpha" });

    fireEvent.click(screen.getByRole("checkbox", { name: "selectAll" }));
    expect(handlers.onSecretChecked).toHaveBeenLastCalledWith(["alpha"]);
    fireEvent.click(screen.getAllByRole("button", { name: "options" })[0]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "deleteSecrets" }));
    expect(handlers.onDeleteSecrets).toHaveBeenCalledWith([alpha]);
  });

  it("uses restore and permanent-delete actions in trash mode", async () => {
    const row = secret();
    const { handlers } = renderList({ secrets: [row], trash: true });

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "restoreSecret" }));
    expect(handlers.onRestoreSecrets).toHaveBeenCalledWith(["secret-1"]);

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "permanentlyDelete" }));
    expect(handlers.onDeleteSecrets).toHaveBeenCalledWith([row]);
  });

  it("renders distinct normal and trash empty states", () => {
    const { handlers } = renderList({ secrets: [] });
    fireEvent.click(screen.getByRole("button", { name: "addSecret" }));
    expect(handlers.onNewSecret).toHaveBeenCalled();

    const lockup = screen.getByText("secretsNoItemsMessage").closest("bit-status-lockup");
    expect(lockup).not.toBeNull();
    expect(within(lockup as HTMLElement).getByText("secretsNoItemsTitle")).toBeTruthy();
  });

  it("reports an empty bulk action instead of emitting", async () => {
    const { handlers, showToast } = renderList();
    fireEvent.click(screen.getAllByRole("button", { name: "options" })[0]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "deleteSecrets" }));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "nothingSelected",
      }),
    );
    expect(handlers.onDeleteSecrets).not.toHaveBeenCalled();
  });
});
