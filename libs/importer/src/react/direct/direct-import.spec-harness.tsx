/* Test-only harness for the React direct-import card. Not a spec itself. */
import { LiveAnnouncer } from "@angular/cdk/a11y";
import { EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { act, fireEvent, render, RenderResult } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { of } from "rxjs";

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
  DialogService as NgDialogService,
  ToastService as NgToastService,
} from "@bitwarden/components";
import {
  DialogService as ReactDialogService,
  ToastService as ReactToastService,
} from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { KeeperDirectImportUpgradeService } from "../../components/import-controls/direct/keeper/keeper-direct-import-upgrade.service";
import { LastPassDirectImportService } from "../../components/lastpass/lastpass-direct-import.service";
import { Loader } from "../../metadata";
import { ImportOption, ImportResult, UpgradeImportType } from "../../models";
import {
  ImporterUpgradeCapabilities,
  ImportUpgradeMetadataServiceAbstraction,
  ImportUpgradeServiceAbstraction,
} from "../../services";
import { ImportControls } from "../import-controls";

export type Harness = ReturnType<typeof createHarness>;

/** The same services the Angular card specs provide, reachable from React and from the Angular
 *  login UIs (which `inject()` theirs through the injector). */
export function createHarness(importType: UpgradeImportType) {
  const result = new ImportResult();
  const importService = mock<ImportUpgradeServiceAbstraction>();
  importService.importImportResult.mockResolvedValue(result);
  importService.import.mockResolvedValue(result);
  importService.getImporter.mockReturnValue({} as never);
  const option: ImportOption = {
    id: importType,
    name: importType === "keeper" ? "Keeper" : "LastPass",
    featuredImporter: false,
    isBrowser: false,
    acceptedFileTypes: ["csv", "json"],
    pasteFormats: ["csv", "json"],
    hasDirectImporter: true,
    loaders: [Loader.file],
  } as ImportOption;
  importService.getImportOption.mockImplementation((id) =>
    id === importType ? option : undefined,
  );
  const metadata = mock<ImportUpgradeMetadataServiceAbstraction>();
  metadata.init.mockResolvedValue(undefined);
  metadata.metadata$.mockReturnValue(
    of<ImporterUpgradeCapabilities>({ type: importType, loaders: [Loader.file] } as never),
  );
  const platform = mock<PlatformUtilsService>();
  platform.getClientType.mockReturnValue(ClientType.Desktop);
  const ngDialogs = mock<NgDialogService>();
  ngDialogs.open.mockReturnValue({ closed: of(undefined) } as never);
  ngDialogs.openSimpleDialog.mockResolvedValue(true);
  const reactDialogs = mock<ReactDialogService>();
  reactDialogs.open.mockReturnValue({ closed: of(true) } as never);
  const toast = mock<NgToastService>();
  const policy = mock<PolicyService>();
  policy.policyAppliesToUser$.mockReturnValue(of(false));
  const accounts = mock<AccountService>();
  accounts.activeAccount$ = of({ id: "test-user-id" } as unknown as Account);
  const sync = mock<SyncService>();
  sync.fullSync.mockResolvedValue(true);
  const log = mock<LogService>();
  const keeperService = mock<KeeperDirectImportUpgradeService>();
  const lastPassService = mock<LastPassDirectImportService>();
  const i18n = mock<I18nService>({ t: (key: string) => key });
  const theming = { theme$: of(ThemeTypes.Light) } as Partial<AbstractThemingService>;

  const onBack = jest.fn();
  const onComplete = jest.fn();
  const onError = jest.fn();

  const providers = (extra: unknown[]) => [
    { provide: ImportUpgradeServiceAbstraction, useValue: importService },
    { provide: ImportUpgradeMetadataServiceAbstraction, useValue: metadata },
    { provide: PlatformUtilsService, useValue: platform },
    { provide: I18nService, useValue: i18n },
    { provide: LogService, useValue: log },
    { provide: LiveAnnouncer, useValue: mock<LiveAnnouncer>() },
    { provide: NgDialogService, useValue: ngDialogs },
    { provide: NgToastService, useValue: toast },
    { provide: PolicyService, useValue: policy },
    { provide: AccountService, useValue: accounts },
    { provide: SyncService, useValue: sync },
    { provide: KeeperDirectImportUpgradeService, useValue: keeperService },
    { provide: LastPassDirectImportService, useValue: lastPassService },
    { provide: AbstractThemingService, useValue: theming },
    ...(extra as never[]),
  ];

  let view: RenderResult;

  const h = {
    result,
    importService,
    platform,
    ngDialogs,
    reactDialogs,
    toast,
    policy,
    sync,
    log,
    keeperService,
    lastPassService,
    onBack,
    onComplete,
    onError,
    get view() {
      return view;
    },
    /** Renders the card on the given client, at the intro. */
    mount: async (clientType: ClientType = ClientType.Desktop, extra: unknown[] = []) => {
      platform.getClientType.mockReturnValue(clientType);
      TestBed.configureTestingModule({ providers: providers(extra) });
      const injector = TestBed.inject(EnvironmentInjector);
      const reactTokens = new Map<unknown, unknown>([
        [ReactDialogService, reactDialogs],
        [ReactToastService, toast],
        [EnvironmentInjector, injector],
      ]);
      const locator: ServiceLocator = {
        get: ((token: never) =>
          reactTokens.has(token)
            ? reactTokens.get(token)
            : injector.get(token)) as ServiceLocator["get"],
        getOptional: ((token: never) =>
          reactTokens.has(token)
            ? reactTokens.get(token)
            : injector.get(token, null, { optional: true })) as ServiceLocator["getOptional"],
      };
      await act(async () => {
        view = render(
          <ServicesProvider locator={locator}>
            <ImportControls
              importType={importType}
              onBack={onBack}
              onComplete={onComplete}
              onError={onError}
              requestPassword={async () => null}
            />
          </ServicesProvider>,
        );
      });
      await h.settle();
    },
    /** Flushes microtasks and the signal effects the card follows. */
    settle: async () => {
      for (let i = 0; i < 3; i++) {
        await act(async () => {
          for (let j = 0; j < 10; j++) {
            await Promise.resolve();
          }
          TestBed.tick();
        });
      }
    },
    byId: (id: string) => document.getElementById(id) as HTMLElement | null,
    text: () => document.body.textContent ?? "",
    isShown: (id: string) => {
      const element = document.getElementById(id);
      return element != null && element.closest("[hidden]") === null;
    },
    isDisabled: (id: string) => {
      const element = document.getElementById(id) as HTMLButtonElement;
      return element.disabled || element.getAttribute("aria-disabled") === "true";
    },
    continueDisabled: () => h.isDisabled("importer-controls_button_continue"),
    backDisabled: () => h.isDisabled("importer-controls_button_back"),
    /** Continue draws its spinner over the label once the button's short delay has passed. */
    continueBusy: async () => {
      await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
      return document.querySelector("#importer-controls_button_continue bit-spinner") != null;
    },
    click: async (id: string) => {
      const element = document.getElementById(id)!;
      fireEvent.mouseDown(element);
      fireEvent.click(element);
      await h.settle();
    },
    submit: async () => {
      fireEvent.submit(document.querySelector("form")!);
      await h.settle();
    },
    type: async (id: string, value: string) => {
      const input = document.getElementById(id) as HTMLInputElement;
      fireEvent.change(input, { target: { value } });
      await h.settle();
    },
    blur: async (id: string) => {
      fireEvent.blur(document.getElementById(id)!);
      await h.settle();
    },
    typeAndContinue: async (id: string, value: string) => {
      await h.type(id, value);
      await h.submit();
    },
    input: (id: string) => document.getElementById(id) as HTMLInputElement,
    /** The validation message shown under a field, if any. */
    fieldError: (id: string) => {
      const input = document.getElementById(id);
      const field = input?.closest("bit-form-field");
      return (
        field?.querySelector("bit-error, [id$='-error'], .tw-text-danger")?.textContent?.trim() ??
        null
      );
    },
    hint: (id: string) => {
      const field = document.getElementById(id)?.closest("bit-form-field");
      return field?.querySelector("bit-hint")?.textContent?.trim() ?? null;
    },
    /** From the intro to the credentials step. */
    continueFromIntro: async () => {
      await h.submit();
    },
  };
  return h;
}
