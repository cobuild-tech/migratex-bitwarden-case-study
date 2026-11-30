import { formatDate } from "@angular/common";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DialogRef, DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { SecretVersionView } from "../../models/view/secret-version.view";
import { SecretVersionService } from "../secret-version.service";
import { SecretService } from "../secret.service";
import { SecretVersionDialogParams } from "./secret-version.types";
import { SecretVersionDialog } from "./secret-version.react";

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
  const params: SecretVersionDialogParams = {
    organizationId: "org-1",
    secretId: "secret-1",
    name: "API key",
    currentValue: "current-value",
    revisionDate: "2026-03-01T09:02:00.000Z",
    canWrite: true,
  };
  const previous = new SecretVersionView({
    id: "version-1",
    secretId: "secret-1",
    value: "old-value",
    versionDate: "2026-02-01T09:02:00.000Z",
    authorName: "Ada",
  });
  const getSecretVersions = jest.fn().mockResolvedValue({
    currentValueAuthorName: "Grace",
    currentValueDate: params.revisionDate,
    versions: [previous],
  });
  const copyToClipboard = jest.fn();
  const restoreVersion = jest.fn().mockResolvedValue(undefined);
  const getBySecretId = jest.fn().mockResolvedValue({
    value: "old-value",
    revisionDate: "2026-03-02T09:02:00.000Z",
  });
  const showToast = jest.fn();
  const openSimpleDialog = jest.fn().mockResolvedValue(true);
  const ref = {
    data: params,
    isDrawer: true,
    ariaModal: true,
    disableClose: false,
  } as unknown as DialogRef<void, SecretVersionDialogParams>;
  renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref, data: params },
      createElement(SecretVersionDialog),
    ),
    [
      [I18nService, { t: (key: string) => key, translationLocale: "en-US" }],
      [SecretVersionService, { getSecretVersions }],
      [SecretService, { restoreVersion, getBySecretId }],
      [PlatformUtilsService, { copyToClipboard }],
      [ToastService, { showToast }],
      [DialogService, { openSimpleDialog }],
      [LogService, { error: jest.fn() }],
      [ValidationService, { showError: jest.fn() }],
    ],
  );
  return {
    copyToClipboard,
    getBySecretId,
    getSecretVersions,
    openSimpleDialog,
    previous,
    restoreVersion,
    showToast,
  };
}

describe("SecretVersionDialog", () => {
  it("loads history hidden and copies the current value", async () => {
    const { copyToClipboard, getSecretVersions } = setup();

    expect(await screen.findByText("currentVersion")).toBeTruthy();
    expect(getSecretVersions).toHaveBeenCalledWith("org-1", "secret-1");
    await waitFor(() => expect(screen.getAllByDisplayValue("•".repeat(16))).toHaveLength(2));
    fireEvent.click(screen.getAllByRole("button", { name: "copyValue" })[0]);
    expect(copyToClipboard).toHaveBeenCalledWith("current-value");
  });

  it("confirms and restores a previous version, then refreshes the current secret", async () => {
    const { getBySecretId, openSimpleDialog, previous, restoreVersion, showToast } = setup();
    // Angular `date: "medium"`, as the version list renders it.
    const versionDate = formatDate(previous.versionDate, "medium", "en-US");

    fireEvent.click(await screen.findByRole("button", { name: new RegExp(versionDate) }));
    fireEvent.click(await screen.findByRole("button", { name: "restoreThisVersion" }));

    await waitFor(() => expect(openSimpleDialog).toHaveBeenCalled());
    expect(restoreVersion).toHaveBeenCalledWith("secret-1", "version-1");
    expect(getBySecretId).toHaveBeenCalledWith("secret-1");
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "secretVersionRestored" }),
    );
  });
});
