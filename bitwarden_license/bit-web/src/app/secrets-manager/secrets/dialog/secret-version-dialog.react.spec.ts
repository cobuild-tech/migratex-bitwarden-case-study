import { mock } from "jest-mock-extended";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService, ToastService } from "@bitwarden/react-components";

import { SecretView } from "../../models/view/secret.view";
import { SecretService } from "../secret.service";
import { SecretVersionDialog } from "./secret-version.react";
import { openSecretVersionHistory } from "./secret-version-dialog.react";

const organizationId = "org-1" as OrganizationId;

describe("openSecretVersionHistory", () => {
  const dialogs = mock<DialogService>();
  const secrets = mock<SecretService>();
  const i18n = mock<I18nService>();
  const log = mock<LogService>();
  const toast = mock<ToastService>();
  const dependencies = { dialogs, secrets, i18n, log, toast };

  beforeEach(() => {
    jest.resetAllMocks();
    i18n.t.mockImplementation((key) => key);
  });

  it("loads the secret and opens the React drawer with its current value", async () => {
    const secret = Object.assign(new SecretView(), {
      name: "API key",
      value: "current-value",
      revisionDate: "2026-03-01T09:02:00.000Z",
      write: true,
    });
    secrets.getBySecretId.mockResolvedValue(secret);

    await openSecretVersionHistory(dependencies, organizationId, "secret-1");

    expect(dialogs.openDrawer).toHaveBeenCalledWith(SecretVersionDialog, {
      data: {
        organizationId,
        secretId: "secret-1",
        name: "API key",
        currentValue: "current-value",
        revisionDate: "2026-03-01T09:02:00.000Z",
        canWrite: true,
      },
    });
  });

  it("reports a load failure and opens nothing", async () => {
    const error = new Error("boom");
    secrets.getBySecretId.mockRejectedValue(error);

    await openSecretVersionHistory(dependencies, organizationId, "secret-1");

    expect(dialogs.openDrawer).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalledWith("Retrieving secret failed", error);
    expect(toast.showToast).toHaveBeenCalledWith({ variant: "error", message: "errorOccurred" });
  });
});
