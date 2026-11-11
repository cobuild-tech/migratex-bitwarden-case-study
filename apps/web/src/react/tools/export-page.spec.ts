import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { UserVerificationDialogComponent } from "@bitwarden/auth/angular";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { CredentialGeneratorService } from "@bitwarden/generator-core";
import { ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { VaultExportServiceAbstraction } from "@bitwarden/vault-export-core";

import { ExportPage, OrganizationExportPage } from "./export-page";

// The header's product switcher and account menu are hosted Angular components.
jest.mock("../angular-component-host", () => ({ AngularComponentHost: () => null }));
jest.mock("@bitwarden/auth/angular", () => ({
  UserVerificationDialogComponent: { open: jest.fn() },
}));

const account = { id: "00000000-0000-0000-0000-000000000001" };
const orgId = "00000000-0000-0000-0000-0000000000aa";

function setup({
  disablePersonal = false,
  ownership = false,
  formats = [
    { name: ".json", format: "json" },
    { name: ".json (Encrypted)", format: "encrypted_json" },
  ],
  params = {},
  score = 4,
}: {
  disablePersonal?: boolean;
  ownership?: boolean;
  formats?: { name: string; format: string }[];
  params?: Record<string, string>;
  score?: number;
} = {}) {
  const exportService = {
    formats$: jest.fn(() => of(formats)),
    getExport: jest.fn().mockResolvedValue({
      fileName: "export.json",
      data: "{}",
      type: "text/plain",
    }),
    getOrganizationExport: jest.fn().mockResolvedValue({
      fileName: "org.json",
      data: "{}",
      type: "text/plain",
    }),
  };
  const toast = { showToast: jest.fn() };
  const downloads = { download: jest.fn() };
  const events = { collect: jest.fn().mockResolvedValue(undefined) };
  const platform = { copyToClipboard: jest.fn() };
  const services = new Map<unknown, unknown>([
    [
      I18nService,
      {
        t: (key: string, ...v: string[]) =>
          [key, ...v.filter((x) => x != null && x !== "")].join(":"),
      },
    ],
    [ConfigService, { getFeatureFlag$: () => of(false) }],
    [AccountService, { activeAccount$: of(account) }],
    [OrganizationService, { memberOrganizations$: () => of([{ id: orgId, name: "Acme" }]) }],
    [CollectionService, { decryptedCollections$: () => of([]) }],
    [
      PolicyService,
      {
        policyAppliesToUser$: (type: PolicyType) =>
          of(type === PolicyType.DisablePersonalVaultExport ? disablePersonal : ownership),
        policies$: () => of([]),
      },
    ],
    [VaultExportServiceAbstraction, exportService],
    [EventCollectionService, events],
    [CredentialGeneratorService, { generate$: () => of({ credential: "generated-pw" }) }],
    [FileDownloadService, downloads],
    [AngularDialogService, {}],
    [ToastService, toast],
    [LogService, { error: jest.fn() }],
    [PlatformUtilsService, platform],
    [PasswordStrengthServiceAbstraction, { getPasswordStrength: () => ({ score }) }],
  ]);
  const locator: ServiceLocator = {
    get: <T>(token: abstract new (...args: never[]) => T) => {
      if (!services.has(token)) {
        throw new Error(`Missing test service: ${String(token)}`);
      }
      return services.get(token) as T;
    },
    getOptional: <T>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  const page = params.organizationId ? OrganizationExportPage : ExportPage;
  const view = render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(
        NavigationProvider,
        {
          navigation: {
            navigate: jest.fn().mockResolvedValue(true),
            params$: of(params),
            queryParams$: of({}),
          },
        },
        createElement(page),
      ),
    ),
  );
  return { view, exportService, toast, downloads, events, platform };
}

function button(label: string, index = 0) {
  const found = Array.from(
    document.querySelectorAll<HTMLButtonElement>(`button[aria-label="${label}"]`),
  );
  if (!found[index]) {
    throw new Error(`No button labelled ${label}`);
  }
  return found[index];
}

function exportButton() {
  const found = Array.from(document.querySelectorAll<HTMLButtonElement>("button[type=submit]"));
  return found[0];
}

async function chooseEncryptedFormat() {
  const format = await waitFor(() => {
    const select = document.querySelector<HTMLSelectElement>("select[bitinput]");
    if (!select) {
      throw new Error("No format select");
    }
    return select;
  });
  fireEvent.change(format, { target: { value: "encrypted_json" } });
}

describe("React vault export page", () => {
  beforeEach(() => jest.mocked(UserVerificationDialogComponent.open).mockReset());

  it("shows the policy callout and disables export when personal export is disabled", () => {
    setup({ disablePersonal: true });

    expect(screen.getByText("vaultExportDisabled")).toBeTruthy();
    expect(exportButton().disabled || exportButton().getAttribute("aria-disabled") === "true").toBe(
      true,
    );
  });

  it("does not apply the personal policy to the organization export route", () => {
    setup({ disablePersonal: true, params: { organizationId: orgId } });

    expect(screen.queryByText("vaultExportDisabled")).toBeNull();
  });

  it("rejects an invalid organizationId route parameter", () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => setup({ params: { organizationId: "not-a-guid" } })).toThrow(
      "Invalid OrganizationId",
    );
  });

  it("shows encrypted type hints and the file password controls", async () => {
    setup();
    await chooseEncryptedFormat();

    expect(screen.getByText("accountRestrictedOptionDescription")).toBeTruthy();
    expect(screen.getByText("passwordProtectedOptionDescription")).toBeTruthy();

    fireEvent.click(document.getElementById("FileEncrypted-input")!);
    const password = document.getElementById("filePassword") as HTMLInputElement;
    expect(password.type).toBe("password");
    expect(screen.getByText("exportPasswordDescription")).toBeTruthy();
    expect(screen.getByTestId("tools-password-strength")).toBeTruthy();
  });

  it("generates, reveals, copies, and scores the file password", async () => {
    const { platform } = setup();
    await chooseEncryptedFormat();
    fireEvent.click(document.getElementById("FileEncrypted-input")!);

    const copy = button("password");
    expect(copy.disabled || copy.getAttribute("aria-disabled") === "true").toBe(true);

    fireEvent.click(button("generatePassword"));
    const password = document.getElementById("filePassword") as HTMLInputElement;
    await waitFor(() => expect(password.value).toBe("generated-pw"));
    expect((document.getElementById("confirmFilePassword") as HTMLInputElement).value).toBe(
      "generated-pw",
    );
    expect(screen.getByText("strong")).toBeTruthy();

    fireEvent.click(button("password"));
    expect(platform.copyToClipboard).toHaveBeenCalledWith("generated-pw");

    fireEvent.click(button("toggleVisibility"));
    expect(password.type).toBe("text");
    expect((document.getElementById("confirmFilePassword") as HTMLInputElement).type).toBe("text");
  });

  it("stops on a confirmation mismatch before asking for verification", async () => {
    const { toast } = setup();
    await chooseEncryptedFormat();
    fireEvent.click(document.getElementById("FileEncrypted-input")!);
    fireEvent.change(document.getElementById("filePassword")!, { target: { value: "a" } });
    fireEvent.change(document.getElementById("confirmFilePassword")!, {
      target: { value: "b" },
    });
    fireEvent.submit(document.getElementById("react-export-form")!);

    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "filePasswordConfirmationMismatch" }),
      ),
    );
    expect(UserVerificationDialogComponent.open).not.toHaveBeenCalled();
  });

  it("shows required errors on empty file passwords and stops before verification", async () => {
    setup();
    await chooseEncryptedFormat();
    fireEvent.click(document.getElementById("FileEncrypted-input")!);
    fireEvent.submit(document.getElementById("react-export-form")!);

    await waitFor(() => expect(screen.getAllByText("inputRequired")).toHaveLength(2));
    expect(UserVerificationDialogComponent.open).not.toHaveBeenCalled();
  });

  it("resets the file passwords when the encryption type changes, as adjustValidators does", async () => {
    setup();
    await chooseEncryptedFormat();
    fireEvent.click(document.getElementById("FileEncrypted-input")!);
    fireEvent.change(document.getElementById("filePassword")!, { target: { value: "typed" } });

    fireEvent.click(document.getElementById("AccountEncrypted-input")!);
    fireEvent.click(document.getElementById("FileEncrypted-input")!);

    expect((document.getElementById("filePassword") as HTMLInputElement).value).toBe("");
  });

  it("does nothing when verification is cancelled", async () => {
    jest
      .mocked(UserVerificationDialogComponent.open)
      .mockResolvedValue({ userAction: "cancel", verificationSuccess: false } as never);
    const { exportService } = setup();
    fireEvent.submit(document.getElementById("react-export-form")!);

    await waitFor(() => expect(UserVerificationDialogComponent.open).toHaveBeenCalled());
    expect(exportService.getExport).not.toHaveBeenCalled();
  });

  it("downloads a personal export and records the user audit event", async () => {
    jest
      .mocked(UserVerificationDialogComponent.open)
      .mockResolvedValue({ userAction: "confirm", verificationSuccess: true } as never);
    const { exportService, downloads, events } = setup();
    fireEvent.submit(document.getElementById("react-export-form")!);

    await waitFor(() =>
      expect(events.collect).toHaveBeenCalledWith(
        EventType.User_ClientExportedVault,
        null,
        false,
        undefined,
      ),
    );
    expect(exportService.getExport).toHaveBeenCalledWith(account.id, "json", "");
    expect(downloads.download).toHaveBeenCalledWith(
      expect.objectContaining({ fileName: "export.json" }),
    );
  });

  it("exports the fixed organization with the organization audit event", async () => {
    jest
      .mocked(UserVerificationDialogComponent.open)
      .mockResolvedValue({ userAction: "confirm", verificationSuccess: true } as never);
    const { exportService, events } = setup({ params: { organizationId: orgId } });
    fireEvent.submit(document.getElementById("react-export-form")!);

    await waitFor(() =>
      expect(exportService.getOrganizationExport).toHaveBeenCalledWith(
        account.id,
        orgId,
        "json",
        "",
        false,
      ),
    );
    await waitFor(() =>
      expect(events.collect).toHaveBeenCalledWith(
        EventType.Organization_ClientExportedVault,
        null,
        false,
        orgId,
      ),
    );
  });
});
