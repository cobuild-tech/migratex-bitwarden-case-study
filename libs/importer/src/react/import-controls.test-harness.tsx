import { EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { act, fireEvent, render, RenderResult } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { Observable, of } from "rxjs";

import { AbstractThemingService } from "@bitwarden/angular/platform/services/theming/theming.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ClientType } from "@bitwarden/common/enums";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ThemeTypes } from "@bitwarden/common/platform/enums";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import {
  DialogService as AngularDialogService,
  ToastService as AngularToastService,
} from "@bitwarden/components";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { KeeperDirectImportUpgradeService } from "../components/import-controls/direct/keeper/keeper-direct-import-upgrade.service";
import { LastPassDirectImportService } from "../components/lastpass/lastpass-direct-import.service";
import { Loader } from "../metadata";
import { CredentialKind, ImportOption, UpgradeImportType } from "../models";
import {
  ImporterUpgradeCapabilities,
  ImportUpgradeMetadataServiceAbstraction,
  ImportUpgradeServiceAbstraction,
} from "../services";

import { ImportControls } from "./import-controls";

export function buildOption(overrides: Partial<ImportOption> & { id: string }): ImportOption {
  return {
    name: overrides.id,
    featuredImporter: false,
    isBrowser: false,
    acceptedFileTypes: ["csv"],
    pasteFormats: ["csv"],
    hasDirectImporter: false,
    loaders: [Loader.file],
    ...overrides,
  };
}

/** The same vendor fixtures as `import-controls.component.spec.ts`. */
export function buildOptions(): Record<string, ImportOption> {
  return {
    keeper: buildOption({
      id: "keeper",
      name: "Keeper",
      hasDirectImporter: true,
      acceptedFileTypes: ["csv", "json"],
      pasteFormats: ["csv", "json"],
      instructionLink: "https://bitwarden.com/help/import-from-keeper/",
    }),
    keepercsv: buildOption({ id: "keepercsv", name: "Keeper (csv)" }),
    keeperjson: buildOption({
      id: "keeperjson",
      name: "Keeper (json)",
      acceptedFileTypes: ["json"],
      pasteFormats: ["json"],
    }),
    lastpasscsv: buildOption({
      id: "lastpasscsv",
      name: "LastPass",
      hasDirectImporter: true,
      acceptedFileTypes: ["csv", "html"],
      pasteFormats: ["csv"],
    }),
    chromecsv: buildOption({
      id: "chromecsv",
      name: "Chrome",
      isBrowser: true,
      hasDirectImporter: true,
    }),
    dashlane: buildOption({
      id: "dashlane",
      name: "Dashlane",
      acceptedFileTypes: ["csv", "json"],
      pasteFormats: ["csv", "json"],
      instructionKey: "importDashlaneCsvInstructions",
    }),
    dashlanecsv: buildOption({
      id: "dashlanecsv",
      name: "Dashlane (csv)",
      instructionKey: "importDashlaneCsvInstructions",
    }),
    dashlanejson: buildOption({
      id: "dashlanejson",
      name: "Dashlane (json)",
      acceptedFileTypes: ["json"],
      pasteFormats: ["json"],
      instructionKey: "importDashlaneJsonInstructions",
    }),
    "1password": buildOption({
      id: "1password",
      name: "1Password",
      acceptedFileTypes: ["1pux", "json", "1pif", "csv"],
      pasteFormats: ["json", "1pif", "csv"],
    }),
    "1password1pux": buildOption({
      id: "1password1pux",
      name: "1Password (1pux/json)",
      acceptedFileTypes: ["1pux", "json"],
      pasteFormats: ["json"],
    }),
    "1password1pif": buildOption({
      id: "1password1pif",
      name: "1Password (1pif)",
      acceptedFileTypes: ["1pif"],
      pasteFormats: ["1pif"],
    }),
    "1passwordwincsv": buildOption({
      id: "1passwordwincsv",
      name: "1Password 6 and 7 Windows .csv",
    }),
    "1passwordmaccsv": buildOption({
      id: "1passwordmaccsv",
      name: "1Password 6 and 7 Mac .csv",
    }),
    keepass: buildOption({
      id: "keepass",
      name: "KeePass",
      acceptedFileTypes: ["kdbx", "xml", "csv"],
      pasteFormats: ["xml", "csv"],
    }),
    keepass2xml: buildOption({
      id: "keepass2xml",
      name: "KeePass 2 (xml)",
      acceptedFileTypes: ["xml"],
      pasteFormats: ["xml"],
    }),
    keepasskdbx: buildOption({
      id: "keepasskdbx",
      name: "KeePass (kdbx)",
      acceptedFileTypes: ["kdbx"],
      pasteFormats: [],
      sdk: { fileTypes: ["kdbx"], credentialKind: CredentialKind.passwordWithKeyFile },
    }),
    keepassxcsv: buildOption({ id: "keepassxcsv", name: "KeePassX (csv)" }),
    bravecsv: buildOption({
      id: "bravecsv",
      name: "Brave",
      isBrowser: true,
      hasDirectImporter: true,
      instructionKey: "importChromiumAliasPreamble",
      instructionLink: "https://bitwarden.com/help/import-from-chrome/",
    }),
    delinea: buildOption({
      id: "delinea",
      name: "Delinea",
      acceptedFileTypes: ["xml", "csv"],
      pasteFormats: ["xml", "csv"],
    }),
    delineaxml: buildOption({
      id: "delineaxml",
      name: "Delinea (xml)",
      acceptedFileTypes: ["xml"],
      pasteFormats: ["xml"],
    }),
    delineacsv: buildOption({ id: "delineacsv", name: "Delinea (csv)" }),
    bitwarden: buildOption({
      id: "bitwarden",
      name: "Bitwarden",
      acceptedFileTypes: ["json", "csv"],
      pasteFormats: ["json", "csv"],
    }),
    bitwardenjson: buildOption({
      id: "bitwardenjson",
      name: "Bitwarden (json)",
      acceptedFileTypes: ["json"],
      pasteFormats: ["json"],
    }),
    bitwardencsv: buildOption({ id: "bitwardencsv", name: "Bitwarden (csv)" }),
  };
}

export type Harness = ReturnType<typeof createHarness>;

/** Mocks, render and DOM helpers for `ImportControls`, mirroring the Angular spec's setup. */
export function createHarness() {
  const logService = mock<LogService>();
  const importMetadataService = mock<ImportUpgradeMetadataServiceAbstraction>();
  importMetadataService.init.mockResolvedValue(undefined);
  importMetadataService.metadata$.mockReturnValue(
    of<ImporterUpgradeCapabilities>({ type: "chromecsv", loaders: [Loader.file] }),
  );
  importMetadataService.getAvailableProfiles.mockResolvedValue([]);
  const platformUtilsService = mock<PlatformUtilsService>();
  const dialogService = mock<DialogService>();
  dialogService.open.mockReturnValue({ closed: of(undefined) } as never);
  const angularDialogService = mock<AngularDialogService>();
  angularDialogService.open.mockReturnValue({ closed: of(undefined) } as never);
  const toastService = mock<ToastService>();
  const angularToastService = mock<AngularToastService>();
  const policyService = mock<PolicyService>();
  policyService.policyAppliesToUser$.mockReturnValue(of(false));
  const accountService = mock<AccountService>();
  accountService.activeAccount$ = of({ id: "test-user-id" } as unknown as Account);
  const syncService = mock<SyncService>();
  syncService.fullSync.mockResolvedValue(true);
  const keeperDirectImportService = mock<KeeperDirectImportUpgradeService>();
  const lastPassDirectImportService = mock<LastPassDirectImportService>();
  const i18nService = mock<I18nService>();
  i18nService.t.mockImplementation((key: string) => key);
  const options = buildOptions();
  const importService = mock<ImportUpgradeServiceAbstraction>();
  importService.getImportOption.mockImplementation((id) => options[id]);
  const theming = { theme$: of(ThemeTypes.Light) as Observable<string> };

  const onBack = jest.fn();
  const onComplete = jest.fn();
  const onError = jest.fn();
  const requestPassword = jest.fn<Promise<string | null>, []>().mockResolvedValue(null);

  const providers = () => [
    { provide: ImportUpgradeServiceAbstraction, useValue: importService },
    { provide: ImportUpgradeMetadataServiceAbstraction, useValue: importMetadataService },
    { provide: PlatformUtilsService, useValue: platformUtilsService },
    { provide: I18nService, useValue: i18nService },
    { provide: LogService, useValue: logService },
    { provide: DialogService, useValue: dialogService },
    { provide: AngularDialogService, useValue: angularDialogService },
    { provide: ToastService, useValue: toastService },
    { provide: AngularToastService, useValue: angularToastService },
    { provide: PolicyService, useValue: policyService },
    { provide: AccountService, useValue: accountService },
    { provide: SyncService, useValue: syncService },
    { provide: KeeperDirectImportUpgradeService, useValue: keeperDirectImportService },
    { provide: LastPassDirectImportService, useValue: lastPassDirectImportService },
    { provide: AbstractThemingService, useValue: theming },
  ];

  let view: RenderResult | undefined;
  let locator: ServiceLocator | undefined;

  const element = (importType: UpgradeImportType) => (
    <ServicesProvider locator={locator!}>
      <ImportControls
        importType={importType}
        onBack={onBack}
        onComplete={onComplete}
        onError={onError}
        requestPassword={requestPassword}
      />
    </ServicesProvider>
  );

  /** Lets promises, effects and React updates settle. */
  const flush = async (rounds = 4) => {
    for (let i = 0; i < rounds; i++) {
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    }
  };

  /** Mounts without waiting, for tests that observe the pending state. */
  const mount = (importType: UpgradeImportType, clientType: ClientType) => {
    platformUtilsService.getClientType.mockReturnValue(clientType);
    TestBed.configureTestingModule({ providers: providers() });
    const injector = TestBed.inject(EnvironmentInjector);
    locator = {
      get: <T,>(token: abstract new (...args: never[]) => T) =>
        token === (EnvironmentInjector as unknown) ? (injector as T) : TestBed.inject(token),
      getOptional: <T,>(token: abstract new (...args: never[]) => T) => {
        try {
          return TestBed.inject(token);
        } catch {
          return null as T | null;
        }
      },
    } as ServiceLocator;
    view = render(element(importType));
    return view;
  };

  const setup = async (importType: UpgradeImportType, clientType: ClientType) => {
    mount(importType, clientType);
    await flush();
  };

  const rerender = async (importType: UpgradeImportType) => {
    view!.rerender(element(importType));
    await flush();
  };

  const byId = (id: string) => document.getElementById(id);
  const text = () => document.body.textContent ?? "";
  const continueButton = () => byId("importer-controls_button_continue")!;
  const continueDisabled = () => continueButton().getAttribute("aria-disabled") === "true";
  const click = async (id: string) => {
    fireEvent.click(byId(id)!);
    await flush();
  };
  const clickContinue = () => click("importer-controls_button_continue");
  const clickBack = () => click("importer-controls_button_back");
  /** Submits the form directly, like the component's `submit()`, even while Continue is disabled. */
  const submit = async () => {
    fireEvent.submit(document.querySelector("form")!);
    await flush();
  };
  const toggleToManual = () => click("importer-controls_button_import-manually-instead");
  const toggleToAlternate = () => click("importer-controls_button_directly-import-instead");

  const setMethod = async (method: "file" | "paste") => {
    fireEvent.click(byId(`importer-controls_radio_${method}-input`)!);
    await flush();
  };
  const chooseFile = async (file: File, hostId = "importer-controls_input_file") => {
    const input = document.querySelector<HTMLInputElement>(`#${hostId} input[type="file"]`)!;
    fireEvent.change(input, { target: { files: [file] } });
    await flush();
  };
  const paste = async (content: string) => {
    fireEvent.change(byId("importer-controls_textarea_file-contents")!, {
      target: { value: content },
    });
    await flush();
  };
  const type = async (id: string, value: string) => {
    fireEvent.change(byId(id)!, { target: { value } });
    await flush();
  };

  const select = (id: string) => byId(id)!;
  const selectedLabel = (id: string) =>
    select(id).querySelector('[data-testid="bit-select-value"]')?.textContent ?? null;
  /** The labels a select offers, in order. */
  const optionLabels = (id: string): string[] => {
    fireEvent.mouseDown(select(id));
    const listbox = document.getElementById(`${id}-listbox`);
    const labels = Array.from(listbox?.querySelectorAll('[role="option"]') ?? []).map(
      (option) => option.getAttribute("title") ?? "",
    );
    fireEvent.keyDown(select(id).querySelector("input")!, { key: "Escape" });
    return labels;
  };
  const pickOption = async (id: string, label: string) => {
    fireEvent.mouseDown(select(id));
    const listbox = document.getElementById(`${id}-listbox`)!;
    const option = Array.from(listbox.querySelectorAll('[role="option"]')).find(
      (candidate) => candidate.getAttribute("title") === label,
    );
    if (!option) {
      throw new Error(`No option "${label}" in ${id}`);
    }
    fireEvent.click(option);
    await flush();
  };
  const formatSelect = "importer-controls_select_format-choice";
  const pickFormat = (label: string) => pickOption(formatSelect, label);
  const formatLabel = () => selectedLabel(formatSelect);
  const formatLabels = () => optionLabels(formatSelect);

  const errors = () =>
    Array.from(document.querySelectorAll("bit-error")).map((error) =>
      (error.textContent ?? "").trim(),
    );
  const fileHint = () =>
    byId("importer-controls_input_file")?.querySelector("bit-hint")?.textContent;
  const pasteHint = () => document.querySelector("bit-hint")?.textContent;
  const fileAccept = () =>
    document
      .querySelector<HTMLInputElement>('#importer-controls_input_file input[type="file"]')
      ?.getAttribute("accept");
  const spinner = () => document.querySelector("bit-card-content bit-spinner");

  /** The format the import ran with: what `getImporter` (generic) or `importWithSdk` received. */
  const importedFormat = () =>
    importService.getImporter.mock.calls.at(-1)?.[0] ??
    importService.importWithSdk.mock.calls.at(-1)?.[0];

  return {
    logService,
    importMetadataService,
    platformUtilsService,
    dialogService,
    angularDialogService,
    toastService,
    policyService,
    accountService,
    syncService,
    keeperDirectImportService,
    lastPassDirectImportService,
    i18nService,
    importService,
    options,
    onBack,
    onComplete,
    onError,
    requestPassword,
    flush,
    mount,
    setup,
    rerender,
    byId,
    text,
    continueButton,
    continueDisabled,
    click,
    clickContinue,
    clickBack,
    submit,
    toggleToManual,
    toggleToAlternate,
    setMethod,
    chooseFile,
    paste,
    type,
    selectedLabel,
    optionLabels,
    pickOption,
    formatSelect,
    pickFormat,
    formatLabel,
    formatLabels,
    errors,
    fileHint,
    pasteHint,
    fileAccept,
    spinner,
    importedFormat,
  };
}

/** Whether `t` was called with this key and first interpolation argument. */
export function translatedWith(harness: Harness, key: string, arg: unknown) {
  return harness.i18nService.t.mock.calls.some((call) => call[0] === key && call[1] === arg);
}

export const chromiumCapabilities = (type: string): ImporterUpgradeCapabilities => ({
  type: type as UpgradeImportType,
  loaders: [Loader.file, Loader.chromium],
});
