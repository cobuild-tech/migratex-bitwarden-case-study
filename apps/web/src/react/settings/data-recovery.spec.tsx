import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { CipherEncryptionService } from "@bitwarden/common/vault/abstractions/cipher-encryption.service";
import { FolderApiServiceAbstraction } from "@bitwarden/common/vault/abstractions/folder/folder-api.service.abstraction";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { KeyService, UserAsymmetricKeysRegenerationService } from "@bitwarden/key-management";

import { EncryptService } from "@bitwarden/legacy-crypto";
import { LogService } from "@bitwarden/logging";
import { FlightRecorderService } from "@bitwarden/logging-angular";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { DataRecoveryPage } from "./data-recovery";

jest.mock("../angular-component-host", () => ({ AngularComponentHost: () => null }));
jest.mock("@bitwarden/common/platform/abstractions/sdk/sdk-load.service", () => ({
  SdkLoadService: { Ready: Promise.resolve() },
}));

type MockStep = {
  title: string;
  message?: string;
  oldAttachmentCipherIds?: string[];
  runDiagnostics: jest.Mock;
  canRecover: jest.Mock;
  runRecovery: jest.Mock;
};

const stepTitles = [
  "UserInfoStep",
  "SyncStep",
  "PrivateKeyStep",
  "FolderStep",
  "CipherStep",
  "AttachmentStep",
];
let mockSteps: MockStep[] = [];

jest.mock("../../app/key-management/data-recovery/steps", () => {
  const make = (index: number) =>
    jest.fn().mockImplementation(() => {
      const step = mockSteps[index];
      return step;
    });
  return {
    UserInfoStep: make(0),
    SyncStep: make(1),
    PrivateKeyStep: make(2),
    FolderStep: make(3),
    CipherStep: make(4),
    AttachmentStep: make(5),
    RecoveryStep: class {},
  };
});

function newSteps(): MockStep[] {
  return stepTitles.map((title) => ({
    title,
    message: undefined,
    oldAttachmentCipherIds: undefined,
    runDiagnostics: jest.fn().mockResolvedValue(true),
    canRecover: jest.fn().mockReturnValue(false),
    runRecovery: jest.fn().mockResolvedValue(undefined),
  }));
}

function setup({ vfo1 = false } = {}) {
  const downloads = { download: jest.fn() };
  const log = { info: jest.fn(), error: jest.fn() };
  const flightRecorder = { read: jest.fn().mockResolvedValue([]) };
  const navigate = jest.fn().mockResolvedValue(true);
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => `${key}_used-i18n`, translationLocale: "en-US" }],
    [ApiService, {}],
    [AccountService, { activeAccount$: of({ id: "user-id" }) }],
    [KeyService, {}],
    [FolderApiServiceAbstraction, {}],
    [CipherEncryptionService, {}],
    [AngularDialogService, {}],
    [UserAsymmetricKeysRegenerationService, {}],
    [EncryptService, {}],
    [LogService, log],
    [FileDownloadService, downloads],
    [FlightRecorderService, flightRecorder],
    [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      if (!services.has(token)) throw new Error(`Missing test service: ${String(token)}`);
      return services.get(token) as T;
    },
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(
        NavigationProvider,
        { navigation: { navigate, params$: of({}), queryParams$: of({}) } },
        createElement(DataRecoveryPage),
      ),
    ),
  );
  return { downloads, log, flightRecorder, navigate };
}

const button = (name: string) => screen.getByText(name).closest("button") as HTMLButtonElement;

async function runDiagnostics() {
  await act(async () => {
    fireEvent.click(button("runDiagnostics_used-i18n"));
  });
  await waitFor(() => expect(screen.queryByText("runDiagnostics_used-i18n")).toBeNull());
}

describe("DataRecoveryPage", () => {
  beforeEach(() => {
    mockSteps = newSteps();
  });

  it("renders the title without a header when VFO1 is off, plus the event log download", async () => {
    const { flightRecorder, downloads } = setup();
    expect(document.querySelector("h1")?.textContent).toBe("troubleshooting_used-i18n");
    expect(screen.getByText("bitwardenSupport_used-i18n").closest("a")?.getAttribute("href")).toBe(
      "https://bitwarden.com/contact/",
    );
    await act(async () => {
      fireEvent.click(button("download_used-i18n"));
    });
    expect(flightRecorder.read).toHaveBeenCalled();
    expect(downloads.download).toHaveBeenCalled();
  });

  it("shows no steps before diagnostics start", () => {
    setup();
    expect(screen.queryByText("UserInfoStep_used-i18n")).toBeNull();
  });

  it("runs every step in order and marks them completed", async () => {
    setup();
    await runDiagnostics();
    mockSteps.forEach((step) => expect(step.runDiagnostics).toHaveBeenCalledTimes(1));
    stepTitles.forEach((title) =>
      expect(screen.getByText(`${title}_used-i18n`).className).toContain("tw-text-success"),
    );
    expect(button("saveDiagnosticLogs_used-i18n")).toBeTruthy();
    expect(screen.queryByText("repairIssues_used-i18n")).toBeNull();
  });

  it("marks failed and throwing steps as failed and continues", async () => {
    mockSteps[1].runDiagnostics.mockImplementation(async () => {
      mockSteps[1].message = "sync failed";
      return false;
    });
    mockSteps[2].runDiagnostics.mockRejectedValue(new Error("boom"));
    mockSteps[2].oldAttachmentCipherIds = ["ignored"];
    setup();
    await runDiagnostics();
    expect(screen.getByText("SyncStep_used-i18n").className).toContain("tw-text-danger");
    expect(screen.getByText("sync failed")).toBeTruthy();
    expect(screen.getByText("boom")).toBeTruthy();
    expect(screen.queryByText("ignored")).toBeNull();
    expect(mockSteps[5].runDiagnostics).toHaveBeenCalled();
  });

  it("renders a vault edit link for every old attachment cipher id", async () => {
    mockSteps[5].oldAttachmentCipherIds = ["c1", "c2"];
    const { navigate } = setup();
    await runDiagnostics();
    const link = screen.getByText("c1").closest("a")!;
    expect(link.getAttribute("href")).toBe("#/vault?itemId=c1&action=edit");
    fireEvent.click(link);
    expect(navigate).toHaveBeenCalledWith("/vault", {
      queryParams: { itemId: "c1", action: "edit" },
    });
    expect(screen.getByText("c2")).toBeTruthy();
  });

  it("offers repair only when a step can recover, runs only those steps, then re-runs diagnostics", async () => {
    let recovered = false;
    mockSteps[3].canRecover.mockImplementation(() => !recovered);
    mockSteps[3].runRecovery.mockImplementation(async () => {
      recovered = true;
    });
    setup();
    await runDiagnostics();
    await act(async () => {
      fireEvent.click(button("repairIssues_used-i18n"));
    });
    await waitFor(() => expect(screen.queryByText("repairIssues_used-i18n")).toBeNull());
    expect(mockSteps[3].runRecovery).toHaveBeenCalledTimes(1);
    expect(mockSteps[0].runRecovery).not.toHaveBeenCalled();
    mockSteps.forEach((step) => expect(step.runDiagnostics).toHaveBeenCalledTimes(2));
  });

  it("keeps the repair button and logs when recovery is cancelled", async () => {
    mockSteps[3].canRecover.mockReturnValue(true);
    mockSteps[3].runRecovery.mockRejectedValue(new Error("cancelled"));
    const { log } = setup();
    await runDiagnostics();
    await act(async () => {
      fireEvent.click(button("repairIssues_used-i18n"));
    });
    await waitFor(() =>
      expect(log.info).toHaveBeenCalledWith(
        "[DataRecovery] Recovery process cancelled or failed: cancelled",
      ),
    );
    expect(button("repairIssues_used-i18n")).toBeTruthy();
  });

  it("downloads the recorded logs with a timestamped file name", async () => {
    const { downloads } = setup();
    await runDiagnostics();
    await act(async () => {
      fireEvent.click(button("saveDiagnosticLogs_used-i18n"));
    });
    const call = downloads.download.mock.calls.at(-1)[0];
    expect(call.fileName).toMatch(/^data-recovery-logs-.*\.txt$/);
    expect(call.blobData).toContain("Starting diagnostics...");
    expect(call.blobOptions).toEqual({ type: "text/plain" });
  });
});
