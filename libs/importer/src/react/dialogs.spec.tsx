import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { of } from "rxjs";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { DialogRef, DialogScope } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { ImportRecordError, ImportRecordErrorReason, ImportResult } from "../models";

import {
  ImportSkippedItemsDialog,
  ImportSkippedItemsDialogData,
  ImportSuccessDialog,
  ImportSuccessDialogData,
  importSuccessRows,
} from "./dialogs";

const locator: ServiceLocator = {
  get: <T,>(token: abstract new (...args: never[]) => T) => {
    if (token === I18nService) return { t: (key: string) => key } as T;
    throw new Error(`Missing service: ${token.name}`);
  },
  getOptional: <T,>() => null as T | null,
};

function renderDialog(element: ReactElement, data: unknown) {
  const ref = { close: jest.fn().mockResolvedValue(true) } as unknown as DialogRef<
    unknown,
    unknown
  >;
  const navigate = jest.fn().mockResolvedValue(true);
  render(
    <ServicesProvider locator={locator}>
      <NavigationProvider navigation={{ navigate, params$: of({}), queryParams$: of({}) }}>
        <DialogScope dialogRef={ref} data={data}>
          {element}
        </DialogScope>
      </NavigationProvider>
    </ServicesProvider>,
  );
  return { close: ref.close as jest.Mock, navigate };
}

/** Data rows: every table row that contains cells (header rows hold column headers instead). */
const bodyRows = () =>
  screen
    .getAllByRole("row")
    .filter((row) => within(row).queryAllByRole("cell").length > 0)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent?.trim()),
    );

function createCipher(type: CipherType = CipherType.Login): CipherView {
  const cipher = new CipherView();
  cipher.type = type;
  return cipher;
}

describe("ImportSkippedItemsDialog (React)", () => {
  const renderSkipped = (data: ImportSkippedItemsDialogData) =>
    renderDialog(<ImportSkippedItemsDialog />, data);

  it("renders one row per skipped item with its identifier (UID) and localized reason", () => {
    renderSkipped({
      errors: [
        new ImportRecordError("ssh-key-uuid", ImportRecordErrorReason.SshKeyParseFailed),
        new ImportRecordError("weird-item-uuid", ImportRecordErrorReason.Error),
      ],
    });
    expect(bodyRows()).toEqual([
      ["ssh-key-uuid", "importSkipReasonSshKeyParse"],
      ["weird-item-uuid", "importSkipReasonGeneric"],
    ]);
  });

  it("falls back to a placeholder when the item had no identifier", () => {
    renderSkipped({ errors: [new ImportRecordError("", ImportRecordErrorReason.Error)] });
    expect(bodyRows()).toEqual([["—", "importSkipReasonGeneric"]]);
  });

  it("uses the singular title key for exactly one skipped item", () => {
    renderSkipped({ errors: [new ImportRecordError("only-uuid", ImportRecordErrorReason.Error)] });
    expect(screen.getByText("importPartialErrorTitleSingular")).toBeTruthy();
  });

  it("uses the plural title key for multiple skipped items", () => {
    renderSkipped({
      errors: [
        new ImportRecordError("a", ImportRecordErrorReason.Error),
        new ImportRecordError("b", ImportRecordErrorReason.Error),
      ],
    });
    expect(screen.getByText("importPartialErrorTitle")).toBeTruthy();
    expect(screen.queryByText("importPartialErrorTitleSingular")).toBeNull();
  });

  it("shows a close button and no return button without a return destination", () => {
    const { close } = renderSkipped({
      errors: [new ImportRecordError("x", ImportRecordErrorReason.Error)],
    });
    expect(screen.queryByTestId("return-button")).toBeNull();
    fireEvent.click(screen.getByTestId("ok-button"));
    expect(close).toHaveBeenCalledWith(true);
  });

  it("shows the return button and navigates back when a return destination is provided", () => {
    const { close, navigate } = renderSkipped({
      errors: [new ImportRecordError("x", ImportRecordErrorReason.Error)],
      returnUrl: "/vault",
      returnLabel: "Back to vault",
    });
    const returnButton = screen.getByTestId("return-button");
    expect(returnButton.textContent).toContain("Back to vault");
    expect(screen.queryByTestId("ok-button")).toBeNull();

    fireEvent.click(returnButton);

    expect(close).toHaveBeenCalledWith(true);
    expect(navigate).toHaveBeenCalledWith("/vault");
  });
});

describe("ImportSuccessDialog (React)", () => {
  const renderSuccess = (data: ImportSuccessDialogData) =>
    renderDialog(<ImportSuccessDialog />, data);

  it("closes with undefined (Angular navigateBack) and navigates when the return button is clicked", () => {
    const { close, navigate } = renderSuccess({
      returnUrl: "/vault",
      returnLabel: "Back to vault",
    });
    fireEvent.click(screen.getByTestId("return-button"));
    expect(close).toHaveBeenCalledWith(undefined);
    expect(navigate).toHaveBeenCalledWith("/vault");
  });

  it("imports into root with no folders shows only the cipher type row", () => {
    const importResult = new ImportResult();
    importResult.ciphers = [createCipher(), createCipher()];

    expect(importSuccessRows({ importResult })).toEqual([
      { icon: "globe", type: "typeLogin", count: 2 },
    ]);
    renderSuccess({ importResult });
    expect(bodyRows()).toEqual([["typeLogin", "2"]]);
  });

  it("imports into an existing folder with no source folders does not show a Folders row", () => {
    const importResult = new ImportResult();
    importResult.ciphers = [createCipher()];
    importResult.folders = [Object.assign(new FolderView(), { id: "existing", name: "Work" })];
    importResult.targetFolderIncluded = true;

    expect(importSuccessRows({ importResult })).toEqual([
      { icon: "globe", type: "typeLogin", count: 1 },
    ]);
  });

  it("imports into an existing folder with nested source folders shows only the new folder count", () => {
    const importResult = new ImportResult();
    importResult.ciphers = [createCipher()];
    importResult.folders = [
      Object.assign(new FolderView(), { id: "existing", name: "Work" }),
      Object.assign(new FolderView(), { name: "Work/Nested" }),
    ];
    importResult.targetFolderIncluded = true;

    expect(importSuccessRows({ importResult })).toEqual([
      { icon: "globe", type: "typeLogin", count: 1 },
      { icon: "folder", type: "folders", count: 1 },
    ]);
    renderSuccess({ importResult });
    expect(bodyRows()).toEqual([
      ["typeLogin", "1"],
      ["folders", "1"],
    ]);
  });

  it("imports into an existing collection with no source collections does not show a Collections row", () => {
    const importResult = new ImportResult();
    importResult.ciphers = [createCipher()];
    importResult.collections = [
      new CollectionView({
        id: "existing" as CollectionId,
        name: "Engineering",
        organizationId: "org" as OrganizationId,
      }),
    ];
    importResult.targetCollectionIncluded = true;

    expect(importSuccessRows({ importResult })).toEqual([
      { icon: "globe", type: "typeLogin", count: 1 },
    ]);
  });
});
