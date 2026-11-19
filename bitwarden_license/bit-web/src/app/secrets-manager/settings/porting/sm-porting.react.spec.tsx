import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { DialogRef, DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { SecretsManagerImportErrorDialog } from "../dialog/sm-import-error-dialog.react";
import { SecretsManagerImportError } from "../models/error/sm-import-error";
import { SecretsManagerPortingApiService } from "../services/sm-porting-api.service";
import { SecretsManagerPortingService } from "../services/sm-porting.service";
import { SecretsManagerExportPage } from "./sm-export.react";
import { SecretsManagerImportPage } from "./sm-import.react";

const verifyUser = jest.fn();
jest.mock("@bitwarden/web-vault/app/auth/shared/components/user-verification", () => ({
  openUserVerificationPrompt: (...args: unknown[]) => verifyUser(...args),
}));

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

function importSetup(importResult: Promise<void> = Promise.resolve()) {
  const importData = jest.fn().mockReturnValue(importResult);
  const showToast = jest.fn();
  const open = jest.fn();
  const error = jest.fn();
  const rendered = renderWithServices(
    createElement(SecretsManagerImportPage),
    [
      [ConfigService, { getFeatureFlag$: () => of(true) }],
      [SecretsManagerPortingApiService, { import: importData }],
      [LogService, { error }],
      [DialogService, { open }],
      [ToastService, { showToast }],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { ...rendered, error, importData, open, showToast };
}

describe("SecretsManagerImportPage", () => {
  it("requires content and imports pasted JSON, then clears the form", async () => {
    const { importData, showToast } = importSetup();

    fireEvent.click(screen.getByRole("button", { name: "importVerb" }));
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "error", message: "selectFile" }),
    );

    fireEvent.change(screen.getByRole("textbox", { name: "copyPasteImportContents" }), {
      target: { value: '  {"projects":[]}  ' },
    });
    fireEvent.click(screen.getByRole("button", { name: "importVerb" }));

    await waitFor(() => expect(importData).toHaveBeenCalledWith("org-1", '{"projects":[]}'));
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "importSuccess" }),
    );
    expect(
      (screen.getByRole("textbox", { name: "copyPasteImportContents" }) as HTMLTextAreaElement)
        .value,
    ).toBe("");
  });

  it("opens the detailed dialog for line errors", async () => {
    const importError = new SecretsManagerImportError();
    importError.lines = [{ id: 2, type: "Secret", key: "API key", errorMessage: "Invalid" }];
    const { open } = importSetup(Promise.reject(importError));

    fireEvent.change(screen.getByRole("textbox", { name: "copyPasteImportContents" }), {
      target: { value: "{}" },
    });
    fireEvent.click(screen.getByRole("button", { name: "importVerb" }));

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(SecretsManagerImportErrorDialog, {
        data: { error: importError },
      }),
    );
  });

  it("prefers the selected file over pasted contents", async () => {
    const { importData } = importSetup();
    const file = new File(['{"secrets":[{"key":"from-file"}]}'], "import.json", {
      type: "application/json",
    });
    fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, {
      target: { files: [file] },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "copyPasteImportContents" }), {
      target: { value: '{"secrets":[{"key":"from-paste"}]}' },
    });
    fireEvent.click(screen.getByRole("button", { name: "importVerb" }));

    await waitFor(() =>
      expect(importData).toHaveBeenCalledWith("org-1", '{"secrets":[{"key":"from-file"}]}'),
    );
  });
});

describe("SecretsManagerExportPage", () => {
  function exportSetup(verified: boolean) {
    const exportData = jest.fn().mockResolvedValue('{"projects":[]}');
    const getFileName = jest.fn().mockResolvedValue("bitwarden_export_20261113.json");
    const download = jest.fn();
    const showToast = jest.fn();
    verifyUser.mockReturnValue({ closed: of(verified) });
    renderWithServices(
      createElement(SecretsManagerExportPage),
      [
        [ConfigService, { getFeatureFlag$: () => of(true) }],
        [AccountService, { activeAccount$: of({ id: "user-1" }) }],
        [OrganizationService, { organizations$: () => of([{ id: "org-1", name: "Acme" }]) }],
        [AngularDialogService, {}],
        [SecretsManagerPortingApiService, { export: exportData }],
        [SecretsManagerPortingService, { getFileName }],
        [FileDownloadService, { download }],
        [ToastService, { showToast }],
      ],
      {},
      { organizationId: "org-1" },
    );
    return { download, exportData, getFileName, showToast };
  }

  it("verifies the user, exports and downloads the JSON file", async () => {
    const { download, exportData, showToast } = exportSetup(true);

    expect(await screen.findByText("exportingOrganizationSecretDataDescription:Acme")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "exportVerb" }));

    await waitFor(() => expect(exportData).toHaveBeenCalledWith("org-1"));
    expect(download).toHaveBeenCalledWith({
      fileName: "bitwarden_export_20261113.json",
      blobData: '{"projects":[]}',
      blobOptions: { type: "text/plain" },
    });
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "dataExportSuccess" }),
    );
  });

  it("does not export when user verification is cancelled", async () => {
    const { exportData, download } = exportSetup(false);

    fireEvent.click(screen.getByRole("button", { name: "exportVerb" }));

    await waitFor(() => expect(verifyUser).toHaveBeenCalled());
    expect(exportData).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });
});

describe("SecretsManagerImportErrorDialog", () => {
  it("renders each import error and closes", () => {
    const error = new SecretsManagerImportError();
    error.lines = [{ id: 7, type: "Project", key: "Project A", errorMessage: "Duplicate" }];
    const close = jest.fn().mockResolvedValue(undefined);
    const data = { error };
    const ref = {
      close,
      data,
      isDrawer: false,
      ariaModal: true,
      disableClose: false,
    } as unknown as DialogRef<void, typeof data>;
    renderWithServices(
      createElement(
        DialogScope,
        { dialogRef: ref, data },
        createElement(SecretsManagerImportErrorDialog),
      ),
      [],
    );

    expect(screen.getByText("[7] [Project] Project A")).toBeTruthy();
    expect(screen.getByText("Duplicate")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ok" }));
    expect(close).toHaveBeenCalled();
  });
});
