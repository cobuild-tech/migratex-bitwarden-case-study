/* eslint-disable @typescript-eslint/no-explicit-any -- loose stubs, as in the Angular stories */
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { map, Observable, of } from "rxjs";

import { AbstractThemingService } from "@bitwarden/angular/platform/services/theming/theming.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ClientType } from "@bitwarden/common/enums";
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

import { KeeperDirectImportUpgradeService } from "../../components/import-controls/direct/keeper/keeper-direct-import-upgrade.service";
import { KEEPER_SSO_TAB_MONITOR } from "../../components/keeper/services/keeper-sso-tab-monitor";
import { LastPassDirectImportService } from "../../components/lastpass/lastpass-direct-import.service";
import { DataLoader, Loader } from "../../metadata";
import { CredentialKind, ImportOption, UpgradeImportType } from "../../models";
import {
  ImporterUpgradeCapabilities,
  ImportUpgradeMetadataServiceAbstraction,
  ImportUpgradeServiceAbstraction,
} from "../../services";
import { ImportControls } from "../import-controls";

import { ImporterStoryHost, ImporterStorySetup, storyAction, StoryMessages } from "./story-kit";

function buildOption(overrides: Partial<ImportOption> & { id: string }): ImportOption {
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

const options: Record<string, ImportOption> = {
  keeper: buildOption({
    id: "keeper",
    name: "Keeper",
    hasDirectImporter: true,
    acceptedFileTypes: ["csv", "json"],
    pasteFormats: ["csv", "json"],
    sourceName: "Keeper",
    instructionLink: "https://bitwarden.com/help/import-from-keeper/",
  }),
  keepercsv: buildOption({
    id: "keepercsv",
    name: "Keeper (csv)",
    acceptedFileTypes: ["csv"],
    pasteFormats: ["csv"],
  }),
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
    sourceName: "LastPass",
    instructionLink: "https://bitwarden.com/help/import-from-lastpass/",
  }),
  chromecsv: buildOption({
    id: "chromecsv",
    name: "Chrome",
    isBrowser: true,
    hasDirectImporter: true,
    sourceName: "Chrome",
    instructionLink: "https://bitwarden.com/help/import-from-chrome/",
  }),
  dashlane: buildOption({
    id: "dashlane",
    name: "Dashlane",
    acceptedFileTypes: ["csv", "json"],
    pasteFormats: ["csv", "json"],
    sourceName: "Dashlane",
    instructionKey: "importDashlaneCsvInstructions",
  }),
  dashlanecsv: buildOption({
    id: "dashlanecsv",
    name: "Dashlane (csv)",
    sourceName: "Dashlane",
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
    sourceName: "1Password",
    instructionLink: "https://bitwarden.com/help/import-from-1password/",
  }),
  "1password1pux": buildOption({
    id: "1password1pux",
    name: "1Password (1pux/json)",
    acceptedFileTypes: ["1pux", "json"],
    pasteFormats: ["json"],
    sourceName: "1Password",
    instructionLink: "https://bitwarden.com/help/import-from-1password/",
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
    acceptedFileTypes: ["csv"],
    pasteFormats: ["csv"],
  }),
  "1passwordmaccsv": buildOption({
    id: "1passwordmaccsv",
    name: "1Password 6 and 7 Mac .csv",
    acceptedFileTypes: ["csv"],
    pasteFormats: ["csv"],
  }),
  keepass: buildOption({
    id: "keepass",
    name: "KeePass",
    acceptedFileTypes: ["kdbx", "xml", "csv"],
    pasteFormats: ["xml", "csv"],
    sourceName: "KeePass",
    instructionLink: "https://bitwarden.com/help/import-from-keepass/",
  }),
  keepass2xml: buildOption({
    id: "keepass2xml",
    name: "KeePass 2 (xml)",
    acceptedFileTypes: ["xml"],
    pasteFormats: ["xml"],
    sourceName: "KeePass",
    instructionLink: "https://bitwarden.com/help/import-from-keepass/",
  }),
  keepasskdbx: buildOption({
    id: "keepasskdbx",
    name: "KeePass (kdbx)",
    acceptedFileTypes: ["kdbx"],
    pasteFormats: [],
    // Matches production; without it KdbxCredentials would exercise the wrong (file) branch.
    sdk: { fileTypes: ["kdbx"], credentialKind: CredentialKind.passwordWithKeyFile },
    sourceName: "KeePass",
    instructionLink: "https://bitwarden.com/help/import-from-keepass/",
  }),
  keepassxcsv: buildOption({
    id: "keepassxcsv",
    name: "KeePassX (csv)",
    acceptedFileTypes: ["csv"],
    pasteFormats: ["csv"],
    sourceName: "KeePass",
    instructionLink: "https://bitwarden.com/help/import-from-keepass/",
  }),
};

/** Shared with the specs, which spy on it to see which import path fired. */
export const importServiceStub: Partial<ImportUpgradeServiceAbstraction> = {
  getImportOption: (id: UpgradeImportType) => options[id],
  // Without these, Continue throws "not a function", swallowed into a silently-empty dialog.
  getImporter: () => ({}) as any,
  import: async () =>
    ({ success: true, ciphers: [], folders: [], collections: [], errors: [] }) as any,
  importImportResult: async (result) => result as any,
  importWithSdk: async () => ({ ciphers: [], folders: 0, collections: 0 }) as any,
  sdkErrorMessageKey: () => undefined,
};

function metadataService(
  loaders: readonly DataLoader[] = [Loader.file],
): ImportUpgradeMetadataServiceAbstraction {
  return {
    init: () => Promise.resolve(),
    metadata$: (type$: Observable<UpgradeImportType>) =>
      type$.pipe(map((type): ImporterUpgradeCapabilities => ({ type, loaders: [...loaders] }))),
    getAvailableProfiles: () =>
      Promise.resolve([
        { id: "Default", name: "Default" },
        { id: "Profile 1", name: "Work" },
      ]),
    getChromiumLogins: () => Promise.resolve([]),
  };
}

function metadataServiceNoProfiles(): ImportUpgradeMetadataServiceAbstraction {
  return {
    init: () => Promise.resolve(),
    metadata$: (type$: Observable<UpgradeImportType>) =>
      type$.pipe(
        map((type): ImporterUpgradeCapabilities => ({
          type,
          loaders: [Loader.file, Loader.chromium],
        })),
      ),
    getAvailableProfiles: () => Promise.resolve([]),
    getChromiumLogins: () => Promise.resolve([]),
  };
}

/** The Angular story's `I18nMockService` table, plus the keys the React card resolves. */
export const messages: StoryMessages = {
  back: "Back",
  continue: "Continue",
  method: "Method",
  // bit-callout resolves these unconditionally (close button label, its default
  // landmark name when untitled) and bit-form-field resolves "required" whenever a
  // control has Validators.required — every story here hits both.
  close: "Close",
  callout: "Callout",
  required: "required",
  error: "Error",
  // The kdbxPassword field's empty-value form validator message (import-controls
  // .component.ts), surfaced before submit — not an onContinue()/SDK error path.
  kdbxPasswordRequired: "Password is required.",
  errorOccurred: "An error has occurred.",
  selectFile: "Select a file.",
  selectFileUnsupportedType: "That file type isn't accepted for this source.",
  fileTypeNotSupported: (types?: string) =>
    `This file type isn't supported. Select a ${types} file.`,
  pasteContentFormatMismatch: "The pasted content doesn't match the selected format.",
  pasteContentRequired: "Paste the exported content.",
  selectFormat: "Select the format of the import file.",
  // Chromium's stub always resolves zero logins, so Continue always hits this key.
  importNothingError: "Nothing was imported.",
  // bit-spinner resolves this as its default aria title — hit by the Chromium story
  // specifically, which briefly shows the spinner while capabilities resolve.
  loading: "Loading",
  // bit-file-upload resolves both of these unconditionally (button label, and the
  // "no file chosen yet" placeholder shown by default) — hit by every story that
  // defaults to manual/file mode. fileChosen is the same status readout once a file
  // is actually picked — hit by choosing a file in VendorFormatGrouping/KdbxCredentials,
  // per those stories' own doc comments.
  chooseFile: "Choose file",
  noFileSelected: "No file selected",
  fileChosen: (name?: string) => `${name} chosen`,
  // bit-select resolves this as its default placeholder — hit by the Chromium story's
  // profile select.
  selectPlaceholder: "-- Select --",
  selectProfile: "Select profile",
  // bitPasswordInputToggle resolves this unconditionally at construction — hit by
  // KdbxCredentials' master-password field. inputRequired is bit-form-field's default
  // "required" validation message, resolved on blur of any empty required field
  // (Chromium's profile select, KdbxCredentials' master password, VendorDirect's
  // Keeper email).
  toggleVisibility: "Toggle visibility",
  inputRequired: "This field is required.",
  // bit-error resolves this for the email validator the same way it resolves
  // inputRequired for the required one — reachable by typing a non-email value into
  // VendorDirect's Keeper email field.
  inputEmail: "Input is not an email address.",
  // Only reachable by ChromiumNoProfiles, whose stub resolves an empty profile list.
  noBrowserProfilesFound: "No browser profiles were found",
  uploadFile: "Upload file",
  pasteAsPlainText: "Paste as plain text",
  plainText: "Plain text",
  profile: "Profile",
  email: "Email",
  keeperLoginServerLabel: "Server",
  keeperLoginEmailRequired: "Email is required.",
  keeperLoginEmailInvalid: "Enter a valid email address.",
  lastPassLoginEmailRequired: "Email is required.",
  lastPassLoginEmailInvalid: "Enter a valid email address.",
  lastPassEmail: "Email",
  includeSharedFolders: "Include shared folders",
  importManuallyInstead: "Import manually instead",
  directlyImportInstead: "Directly import instead",
  importDataTitle: "Import your data",
  importDataDirectTitle: "Import your data in minutes",
  importDataDirectSubtitlePrefix: "Import your items directly from",
  importDataDirectSubtitleSuffix: "to get all your data.",
  importDataManualSubtitle: (vendor?: string) =>
    `Import from ${vendor} or copy and paste the export content.`,
  importDataChromiumSubtitle: "Select the profile you wish to import passwords from.",
  importDataLoginTitle: (vendor?: string) => `Log in to ${vendor}`,
  importDataLoginSubtitle: "Your credentials are encrypted in transit and never stored.",
  importDataSecureByDesignTitleV2: "Fast and secure",
  importDataSecureByDesignBodyV2: "This process is end-to-end encrypted. No export file needed.",
  importDataLoginInfoTitleV2: "All you need is your login",
  importDataLoginInfoBodyV2: (vendor?: string) =>
    `In the next step, you'll enter your ${vendor} login details.`,
  importDataAutomaticTransferTitle: "What will transfer",
  importDataAutomaticTransferBody:
    "Your logins, other items, and folders will transfer. Passkeys and attachments may be excluded.",
  importHelpCenterInstructions: (vendor?: string) => `See detailed ${vendor} instructions in our`,
  importHelpCenterLinkText: "Help Center",
  importDashlaneCsvInstructions:
    'Log in to Dashlane, click on "My Account" → "Settings" → "Export file" and select "Export as a CSV file". This will download a zip archive containing various CSV files. Unzip the archive and import each CSV file individually.',
  importDashlaneJsonInstructions:
    "Dashlane no longer supports the JSON format. Only use this if you have an existing JSON for import. Use the CSV importer when creating new exports.",
  importAcceptedFormats: (formats?: string) => `Accepted: ${formats}`,
  importVendorFileType: (vendor?: string) => `${vendor} file type`,
  fastest: "Fastest",
  keePassMasterPasswordV2: (vendor?: string) => `${vendor} password`,
  keyFileUploadV2: "Key file",
  addKeyFile: "Add key file",
};

/** The Angular story's `decoratorsFor()` providers, as a story setup. */
export function setupFor(
  clientType: ClientType,
  loaders: readonly DataLoader[] = [Loader.file],
  metadataServiceOverride?: ImportUpgradeMetadataServiceAbstraction,
): ImporterStorySetup {
  const toast = { showToast: storyAction("ToastService.showToast") };
  return {
    messages,
    needsInjector: true,
    providers: [
      { provide: ImportUpgradeServiceAbstraction, useValue: importServiceStub },
      {
        provide: ImportUpgradeMetadataServiceAbstraction,
        useValue: metadataServiceOverride ?? metadataService(loaders),
      },
      { provide: PlatformUtilsService, useValue: { getClientType: () => clientType } },
      {
        provide: KEEPER_SSO_TAB_MONITOR,
        useValue: {
          launchAndWaitForToken: () => Promise.reject(new Error("No SSO tab in Storybook")),
          cancel: (): void => undefined,
        },
      },
      { provide: LogService, useValue: { error: storyAction("LogService.error") } },
      // Resolves immediately so a story reaching Continue doesn't hang on a real dialog.
      { provide: NgDialogService, useValue: { open: () => ({ closed: of(undefined) }) } },
      { provide: NgToastService, useValue: toast },
      { provide: PolicyService, useValue: { policyAppliesToUser$: () => of(false) } },
      { provide: AccountService, useValue: { activeAccount$: of({ id: "storybook-user" }) } },
      { provide: SyncService, useValue: { fullSync: () => Promise.resolve(true) } },
      { provide: AbstractThemingService, useValue: { theme$: of(ThemeTypes.Light) } },
      {
        provide: KeeperDirectImportUpgradeService,
        useValue: { handleImport: () => Promise.reject(new Error("Not wired up in Storybook.")) },
      },
      {
        provide: LastPassDirectImportService,
        useValue: { handleImport: () => Promise.reject(new Error("Not wired up in Storybook.")) },
      },
    ],
    react: [
      [ReactDialogService, { open: () => ({ closed: of(undefined) }) }],
      [ReactToastService, toast],
    ],
  };
}

type Args = { importType: UpgradeImportType };
type Story = StoryObj<Args> & { parameters: { setup: ImporterStorySetup } };

const host: Decorator = (Story, context) => (
  <ImporterStoryHost setup={context.parameters.setup}>
    <Story />
  </ImporterStoryHost>
);

/** Same title and export names as the Angular story, so both builds share story ids. */
export default {
  title: "Tools/Import/Controls",
  // Data shared with the specs, not stories.
  excludeStories: /^[a-z]/,
  decorators: [host],
  render: ({ importType }) => (
    <ImportControls
      importType={importType}
      onBack={storyAction("onBack")}
      onComplete={storyAction("onComplete")}
      onError={storyAction("onError")}
      requestPassword={() => Promise.resolve(null)}
    />
  ),
} as Meta<Args>;

/** Keeper on Desktop/Browser — defaults to the direct-importer promo card. */
export const VendorDirect: Story = {
  args: { importType: "keeper" },
  parameters: { setup: setupFor(ClientType.Desktop) },
};

/** LastPass on Web — a direct importer exists, but Web never shows it. */
export const VendorDirectHiddenOnWeb: Story = {
  args: { importType: "lastpasscsv" },
  parameters: { setup: setupFor(ClientType.Web) },
};

/** Chrome on Desktop with a chromium profile detected — the profile-picker view. */
export const Chromium: Story = {
  args: { importType: "chromecsv" },
  parameters: { setup: setupFor(ClientType.Desktop, [Loader.file, Loader.chromium]) },
};

/** Chrome on Desktop where the profile fetch succeeds but finds none. */
export const ChromiumNoProfiles: Story = {
  args: { importType: "chromecsv" },
  parameters: {
    setup: setupFor(ClientType.Desktop, undefined, metadataServiceNoProfiles()),
  },
};

/** Dashlane — no direct importer at all; no footer toggle link. */
export const FileOnly: Story = {
  args: { importType: "dashlane" },
  parameters: { setup: setupFor(ClientType.Web) },
};

/** 1Password — the vendor-format-grouping case. */
export const VendorFormatGrouping: Story = {
  args: { importType: "1password" },
  parameters: { setup: setupFor(ClientType.Web) },
};

/** KeePass — always prompts for a format; a .kdbx file shows the password and key file fields. */
export const KdbxCredentials: Story = {
  args: { importType: "keepass" },
  parameters: { setup: setupFor(ClientType.Web) },
};
