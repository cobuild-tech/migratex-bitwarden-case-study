import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { DialogRef, DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { SecretListView } from "../models/view/secret-list.view";
import { SecretService } from "../secrets/secret.service";
import {
  SecretHardDeleteDialog,
  SecretHardDeleteDialogData,
} from "./dialog/secret-hard-delete.react";
import { SecretRestoreDialog, SecretRestoreDialogData } from "./dialog/secret-restore.react";
import { TrashPage } from "./trash.react";

jest.mock("../shared/new-menu.react", () => ({ NewMenu: () => null }));
jest.mock("@bitwarden/web-vault/react/web-header", () => {
  const { createElement: createTestElement } = jest.requireActual<typeof import("react")>("react");
  return {
    WebHeader: ({ title, children }: { title: string; children: React.ReactNode }) =>
      createTestElement("header", null, title, children),
  };
});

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

const secret = {
  id: "secret-1",
  organizationId: "org-1",
  name: "API key",
  creationDate: "2026-01-01T00:00:00Z",
  revisionDate: "2026-01-02T00:00:00Z",
  projects: [],
  read: true,
  write: true,
} as SecretListView;

describe("TrashPage", () => {
  it("loads trashed secrets and opens restore and permanent-delete dialogs", async () => {
    const getTrashedSecrets = jest.fn().mockResolvedValue([secret]);
    const open = jest.fn();
    const closeAll = jest.fn();
    renderWithServices(
      createElement(TrashPage),
      [
        [SecretService, { secret$: new BehaviorSubject(null), getTrashedSecrets }],
        [DialogService, { open, closeAll }],
        [AngularDialogService, { open: jest.fn() }],
        [PlatformUtilsService, {}],
        [I18nService, { t: (key: string) => key, translationLocale: "en-US" }],
        [ConfigService, { getFeatureFlag$: () => of(false) }],
        [AccountService, { activeAccount$: new BehaviorSubject({ id: "user-1" }) }],
        [
          OrganizationService,
          {
            organizations$: () => of([{ id: "org-1", enabled: true, canAccessEventLogs: false }]),
          },
        ],
        [ToastService, { showToast: jest.fn() }],
        [LogService, { error: jest.fn() }],
      ],
      {},
      { organizationId: "org-1" },
    );

    expect(await screen.findByText("API key")).toBeTruthy();
    expect(screen.getByText("trashCleanupWarning")).toBeTruthy();
    expect(getTrashedSecrets).toHaveBeenCalledWith("org-1");

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "restoreSecret" }));
    expect(open).toHaveBeenCalledWith(SecretRestoreDialog, {
      data: { organizationId: "org-1", secretIds: ["secret-1"] },
      centerPosition: true,
    });

    fireEvent.click(screen.getAllByRole("button", { name: "options" })[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "permanentlyDelete" }));
    expect(open).toHaveBeenCalledWith(SecretHardDeleteDialog, {
      data: { organizationId: "org-1", secretIds: ["secret-1"] },
      centerPosition: true,
    });
  });
});

function renderDialog(
  component: typeof SecretHardDeleteDialog | typeof SecretRestoreDialog,
  data: SecretHardDeleteDialogData | SecretRestoreDialogData,
) {
  const close = jest.fn().mockResolvedValue(undefined);
  const deleteTrashed = jest.fn().mockResolvedValue(undefined);
  const restoreTrashed = jest.fn().mockResolvedValue(undefined);
  const showToast = jest.fn();
  const ref = {
    close,
    data,
    isDrawer: false,
    ariaModal: true,
    disableClose: false,
  } as unknown as DialogRef<string[], typeof data>;
  renderWithServices(
    createElement(DialogScope, { dialogRef: ref, data }, createElement(component)),
    [
      [SecretService, { deleteTrashed, restoreTrashed }],
      [ToastService, { showToast }],
      [I18nService, { t: (key: string) => key }],
    ],
  );
  return { close, deleteTrashed, restoreTrashed, showToast };
}

describe("Trash dialogs", () => {
  it("permanently deletes multiple secrets and returns their ids", async () => {
    const data = { organizationId: "org-1", secretIds: ["secret-1", "secret-2"] };
    const { close, deleteTrashed, showToast } = renderDialog(SecretHardDeleteDialog, data);

    fireEvent.click(screen.getByRole("button", { name: "deleteSecrets" }));

    await waitFor(() =>
      expect(deleteTrashed).toHaveBeenCalledWith("org-1", ["secret-1", "secret-2"]),
    );
    expect(close).toHaveBeenCalledWith(data.secretIds);
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "hardDeletesSuccessToast" }),
    );
  });

  it("restores one secret and returns its id", async () => {
    const data = { organizationId: "org-1", secretIds: ["secret-1"] };
    const { close, restoreTrashed, showToast } = renderDialog(SecretRestoreDialog, data);

    fireEvent.click(screen.getByRole("button", { name: "restoreSecret" }));

    await waitFor(() => expect(restoreTrashed).toHaveBeenCalledWith("org-1", ["secret-1"]));
    expect(close).toHaveBeenCalledWith(data.secretIds);
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "secretRestoredSuccessToast" }),
    );
  });
});
