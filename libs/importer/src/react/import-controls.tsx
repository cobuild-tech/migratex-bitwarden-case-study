import {
  ChangeEvent,
  FormEvent,
  MouseEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { catchError, defer, map, NEVER, Observable, of, switchMap } from "rxjs";

import { AbstractThemingService } from "@bitwarden/angular/platform/services/theming/theming.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ClientType } from "@bitwarden/common/enums";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ThemeTypes } from "@bitwarden/common/platform/enums";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import {
  announce,
  Button,
  Callout,
  CardContent,
  ControlState,
  FileUpload,
  FormControlGroup,
  FormField,
  Input,
  Link,
  PasswordInputToggle,
  RadioButton,
  SegmentedCard,
  Select,
  Spinner,
  ToastService,
  Typography,
  ValidationErrors,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";
import { isPasswordProtected } from "@bitwarden/vault-export-core";

import { chromiumLoginsToCsv } from "../components/chrome/chromium-login-csv";
import { ImportOutcome } from "../components/import-controls/import-outcome";
import {
  detectPasteContentShape,
  expectedPasteShapeFor,
  vendorSupportsPasteShapeNarrowing,
} from "../components/import-controls/paste-content-shape";
import { pickerIconFor } from "../components/import-source-select/import-source-picker-metadata";
import {
  pickerAlwaysPromptsFormat,
  pickerDisplayNameFor,
  pickerFormatsFor,
} from "../components/import-source-select/picker-vendor-data";
import { KeeperRegion } from "../importers/keeper/access";
import { Loader } from "../metadata";
import {
  CredentialKind,
  ImportOption,
  ImportResult,
  ImportResultError,
  ImportResultErrorKey,
  ImportType,
  SdkImportCredentials,
  SdkImportSummary,
  UpgradeImportType,
} from "../models";
import {
  ImporterProfile,
  ImportUpgradeMetadataServiceAbstraction,
  ImportUpgradeServiceAbstraction,
  readImportFileContents,
} from "../services";

import { DirectImportPanel } from "./direct/direct-import-view";
import { useDirectImport } from "./direct/use-direct-import";

export type ImportCompletion =
  { kind: "imported"; result: ImportResult } | { kind: "sdk"; summary: SdkImportSummary };

type ImportControlsProps = {
  importType: UpgradeImportType;
  onBack: () => void;
  /** The host shows the success or skipped-items dialog (Angular opens them in the component). */
  onComplete: (result: ImportCompletion) => void | Promise<void>;
  /** The host shows the generic error dialog with this `Error`. */
  onError: (error: Error) => void;
  /** The file-password prompt dialog; `null` when dismissed. */
  requestPassword: () => Promise<string | null>;
};

/** How import data is provided: vendor direct importer, Chromium importer, or file/paste. */
type ImportStrategy = "direct" | "chromium" | "manual";
type Method = "file" | "paste";
type PeekStatus = "pending" | "protected" | "not-protected";
type TouchedField =
  "file" | "fileContents" | "formatChoice" | "profile" | "kdbxPassword" | "filePassword";

const UNTOUCHED: Record<TouchedField, boolean> = {
  file: false,
  fileContents: false,
  formatChoice: false,
  profile: false,
  kdbxPassword: false,
  filePassword: false,
};

const dedupe = (values: readonly string[]): string[] => Array.from(new Set(values));

const toHint = (picked: readonly string[] | undefined, union: readonly string[]): string =>
  (picked?.length ? picked : union).map((type) => `.${type}`).join(", ");

/** The `ControlState` an Angular `FormControl` with these errors and touched state reports. */
function controlState(
  errors: ValidationErrors | null,
  touched: boolean,
  required: boolean,
  markAsUntouched?: () => void,
): ControlState {
  return {
    status: errors ? "INVALID" : "VALID",
    touched,
    dirty: false,
    errors,
    required,
    requiredTrue: false,
    markAsUntouched,
  };
}

/** `<importer-instructions-callout>` */
function InstructionsCallout({
  instructionKey,
  instructionLink,
  vendorName,
}: {
  instructionKey?: string;
  instructionLink?: string;
  vendorName: string;
}) {
  const { t } = useI18n();
  if (!instructionKey && !instructionLink) {
    return null;
  }
  return (
    <Callout type="info" className="[&_aside]:!tw-py-1">
      {instructionKey ? t(instructionKey) : null}
      {instructionLink ? (
        <>
          {" "}
          {t("importHelpCenterInstructions", vendorName)}{" "}
          <Link
            linkType="primary"
            target="_blank"
            rel="noreferrer"
            href={instructionLink}
            endIcon="bwi-external-link"
          >
            {t("importHelpCenterLinkText")}
          </Link>
        </>
      ) : null}
    </Callout>
  );
}

/**
 * Step 2 of the upgraded importer, the React port of `ImportControlsComponent`. Keyed by vendor so a
 * new `importType` starts step 2 over, as the component's importType() reset effect does.
 */
export function ImportControls(props: ImportControlsProps) {
  return <ImportControlsCard key={props.importType} {...props} />;
}

function ImportControlsCard({
  importType,
  onBack,
  onComplete,
  onError,
  requestPassword,
}: ImportControlsProps) {
  const { t } = useI18n();
  const importService = useService(ImportUpgradeServiceAbstraction);
  const metadata = useService(ImportUpgradeMetadataServiceAbstraction);
  const accounts = useService(AccountService);
  const policies = useService(PolicyService);
  const sync = useService(SyncService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const platform = useService(PlatformUtilsService);
  const theming = useService(AbstractThemingService);

  const vendor = importService.getImportOption(importType)!;
  const vendorName = pickerDisplayNameFor(importType);
  const [clientType] = useState(() => platform.getClientType());

  const dark$ = useMemo(
    () => theming.theme$.pipe(map((theme) => theme === ThemeTypes.Dark)),
    [theming],
  );
  const isDark = useObservable(dark$, false);

  const formatOptions = useMemo(
    () =>
      pickerFormatsFor(importType)
        .map((id) => importService.getImportOption(id))
        .filter((option): option is ImportOption => option != null),
    [importService, importType],
  );
  const acceptedFileTypes = useMemo(
    () => dedupe(formatOptions.flatMap((option) => option.acceptedFileTypes)),
    [formatOptions],
  );
  const pasteFormats = useMemo(
    () => dedupe(formatOptions.flatMap((option) => option.pasteFormats)),
    [formatOptions],
  );
  const alwaysPromptFormat = pickerAlwaysPromptsFormat(importType);

  // Capabilities: subscribed after init(), which discovers browsers on Desktop.
  type Capabilities = {
    resolved: boolean;
    value: { type: string; loaders: readonly string[] } | undefined;
  };
  const capabilities$ = useMemo(
    (): Observable<Capabilities> =>
      defer(() => metadata.init()).pipe(
        switchMap(() => metadata.metadata$(of(importType))),
        map((value): Capabilities => ({ resolved: true, value })),
        // A rejected init() or metadata$ resolves to "no capabilities", as the component's catchError does.
        catchError(() => of<Capabilities>({ resolved: true, value: undefined })),
      ),
    [importType, metadata],
  );
  const capabilities = useObservable(capabilities$, { resolved: false, value: undefined });

  const isChromiumAvailable =
    capabilities.value?.type === importType && capabilities.value.loaders.includes(Loader.chromium);
  // Avoids flashing the manual UI for browser vendors while capabilities load.
  const capabilitiesPending = vendor.isBrowser && !capabilities.resolved;
  const isVendorDirectAvailable =
    vendor.hasDirectImporter &&
    !vendor.isBrowser &&
    (clientType === ClientType.Desktop || clientType === ClientType.Browser);
  const hasAlternate = isVendorDirectAvailable || isChromiumAvailable;
  const defaultPrimaryMode: ImportStrategy = isVendorDirectAvailable
    ? "direct"
    : isChromiumAvailable
      ? "chromium"
      : "manual";
  // `undefined` until the footer link is used.
  const [primaryModeOverride, setPrimaryModeOverride] = useState<ImportStrategy | undefined>(
    undefined,
  );
  const primaryMode = primaryModeOverride ?? defaultPrimaryMode;

  const direct = useDirectImport({
    importType,
    onCredentialsStep: (step) => primaryMode === "direct" && step === "credentials",
    importCsv: (csv) => runGenericImport("lastpasscsv", csv),
  });

  // Chromium profiles, fetched each time chromium mode is entered.
  // Each entry into chromium mode is a new fetch (`seq`), so a re-entry never shows a stale list.
  const chromiumProfilesFor = primaryMode === "chromium" ? importType : undefined;
  const [profilesFetch, setProfilesFetch] = useState<{
    forType: typeof chromiumProfilesFor;
    seq: number;
  }>({ forType: undefined, seq: 0 });
  if (profilesFetch.forType !== chromiumProfilesFor) {
    setProfilesFetch({ forType: chromiumProfilesFor, seq: profilesFetch.seq + 1 });
  }
  const [fetchedProfiles, setFetchedProfiles] = useState<{
    seq: number;
    profiles: ImporterProfile[];
    error: string | undefined;
  }>({ seq: -1, profiles: [], error: undefined });
  const profilesResult = !chromiumProfilesFor
    ? { resolved: true, profiles: [] as ImporterProfile[], error: undefined }
    : fetchedProfiles.seq === profilesFetch.seq
      ? { resolved: true, profiles: fetchedProfiles.profiles, error: fetchedProfiles.error }
      : { resolved: false, profiles: [] as ImporterProfile[], error: undefined };
  useEffect(() => {
    const { forType, seq } = profilesFetch;
    if (!forType) return;
    let active = true;
    const setProfilesResult = (result: {
      profiles: ImporterProfile[];
      error: string | undefined;
    }) => setFetchedProfiles({ seq, ...result });
    Promise.resolve()
      .then(() => metadata.getAvailableProfiles(forType))
      .then(
        (profiles) =>
          active &&
          setProfilesResult({
            profiles,
            error: profiles.length === 0 ? t("noBrowserProfilesFound") : undefined,
          }),
        (error: unknown) => {
          if (!active) return;
          log.error("Error loading chromium profiles:", error);
          setProfilesResult({
            profiles: [],
            error: error instanceof Error ? error.message : t("errorOccurred"),
          });
        },
      );
    return () => {
      active = false;
    };
  }, [profilesFetch, log, metadata, t]);
  const profiles = profilesResult.profiles;
  const profilesError = profilesResult.error;
  // requestBrowserAccess can block on an OS permission prompt; avoids an empty select meanwhile.
  const profilesPending = primaryMode === "chromium" && !profilesResult.resolved;
  useEffect(() => {
    if (profilesError) {
      void announce(profilesError, "assertive");
    }
  }, [profilesError]);

  // No initial value: Continue stays blocked until this resolves. "error" (null account or failed
  // lookup) fails closed without blaming the org policy.
  const policy$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((account) =>
          account == null
            ? of<"error">("error")
            : policies.policyAppliesToUser$(PolicyType.OrganizationDataOwnership, account.id).pipe(
                catchError((error: unknown) => {
                  log.error("Error checking personal ownership policy:", error);
                  return of<"error">("error");
                }),
              ),
        ),
        catchError(() => NEVER),
      ),
    [accounts, log, policies],
  );
  const personalOwnershipPolicyApplies = useObservable<boolean | "error" | undefined>(
    policy$,
    undefined,
  );
  const personalOwnershipPolicyPending = personalOwnershipPolicyApplies === undefined;

  // Form values.
  const [method, setMethodValue] = useState<Method>("file");
  const [file, setFileValue] = useState<File | null>(null);
  const [fileContents, setFileContentsValue] = useState("");
  const [formatChoice, setFormatChoiceValue] = useState<ImportType | null>(null);
  const [profile, setProfile] = useState("");
  const [kdbxPassword, setKdbxPasswordValue] = useState("");
  const [kdbxPasswordInvalid, setKdbxPasswordInvalid] = useState(false);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [showKeyFile, setShowKeyFile] = useState(false);
  const [filePassword, setFilePasswordValue] = useState("");
  const [filePasswordInvalid, setFilePasswordInvalid] = useState(false);
  const [filePasswordRequested, setFilePasswordRequested] = useState(false);
  const [touched, setTouched] = useState(UNTOUCHED);
  const [submitting, setSubmitting] = useState(false);
  const touch = (field: TouchedField, value: boolean) =>
    setTouched((current) => (current[field] === value ? current : { ...current, [field]: value }));

  const candidatesFor = (forMethod: Method, forFile: File | null, content: string) => {
    if (forMethod === "paste") {
      if (!content.trim()) {
        return [];
      }
      const candidates = formatOptions.filter((option) => option.pasteFormats.length > 0);
      if (!vendorSupportsPasteShapeNarrowing(importType)) {
        return candidates;
      }
      const shape = detectPasteContentShape(content);
      const narrowed = candidates.filter((option) => expectedPasteShapeFor(option) === shape);
      return narrowed.length > 0 ? narrowed : candidates;
    }
    const extension = forFile?.name.split(".").pop()?.toLowerCase();
    return extension
      ? formatOptions.filter((option) => option.acceptedFileTypes.includes(extension))
      : [];
  };

  /** Candidate formats: by extension (file mode) or content shape/sibling list (paste mode). */
  const candidateFormats = candidatesFor(method, file, fileContents);
  const needsFormatDisambiguation = candidateFormats.length > 1;
  /** Shown on an extension collision, or always for always-prompt vendors. */
  const showFormatChoice = needsFormatDisambiguation || alwaysPromptFormat;
  /** Every sibling format; paste mode excludes formats that can't be pasted. */
  const formatChoiceOptions =
    method === "paste"
      ? formatOptions.filter((option) => option.pasteFormats.length > 0)
      : formatOptions;
  const formatChoiceActive = primaryMode === "manual" && showFormatChoice;

  /** Primary extension (".1pif"), or the full name if it collides with another option's. */
  const formatChoiceLabel = (candidate: ImportOption): string => {
    if (candidate.id === "1password1pux") {
      return candidate.acceptedFileTypes.map((extension) => `.${extension}`).join("/");
    }
    const extensionsFor = (option: ImportOption) =>
      method === "paste" ? option.pasteFormats : option.acceptedFileTypes;
    const extensions = extensionsFor(candidate);
    if (extensions.length === 0) {
      return candidate.name;
    }
    const sharesAnyExtension = extensions.some((extension) =>
      formatChoiceOptions.some(
        (option) => option.id !== candidate.id && extensionsFor(option).includes(extension),
      ),
    );
    return sharesAnyExtension ? candidate.name : `.${extensions[0]}`;
  };

  // The component's formatChoice effect: disabled and reset outside manual or without a dropdown;
  // seeded unless the dropdown is shown only because an upload collided.
  if (!formatChoiceActive) {
    if (formatChoice != null || touched.formatChoice) {
      setFormatChoiceValue(null);
      touch("formatChoice", false);
    }
  } else if (!(needsFormatDisambiguation && !alwaysPromptFormat)) {
    if (!formatChoiceOptions.some((option) => option.id === formatChoice)) {
      const seed = (formatChoiceOptions[0]?.id as ImportType | undefined) ?? null;
      if (seed !== formatChoice) {
        setFormatChoiceValue(seed);
      }
    }
  }

  const selectedFormat = formatChoiceActive
    ? formatOptions.find((option) => option.id === formatChoice)
    : undefined;
  /** Distinguishes "nothing chosen yet" from "chose something matching no format". */
  const hasAttemptedContent = method === "paste" ? fileContents.trim().length > 0 : file != null;
  const resolvedFormat: ImportType | undefined = formatChoiceActive
    ? candidateFormats.length === 0 && hasAttemptedContent
      ? undefined
      : (formatChoice ?? undefined)
    : candidateFormats.length === 1
      ? (candidateFormats[0].id as ImportType)
      : candidateFormats.length > 1
        ? (formatChoice ?? undefined)
        : undefined;

  const activeInstructions = (() => {
    if (!resolvedFormat) {
      return vendor;
    }
    const option = formatOptions.find((candidate) => candidate.id === resolvedFormat);
    return !option || (!option.instructionLink && !option.instructionKey) ? vendor : option;
  })();

  const fileAccept = (selectedFormat?.acceptedFileTypes ?? acceptedFileTypes)
    .map((type) => `.${type}`)
    .join(",");
  /** The selected format's extensions (1Password's .1pux advertises only .1pux), else the union. */
  const displayedFileTypes = (() => {
    const picked =
      selectedFormat?.id === "1password1pux" ? ["1pux"] : selectedFormat?.acceptedFileTypes;
    return picked?.length ? picked : acceptedFileTypes;
  })();
  const acceptedFileTypesHint = displayedFileTypes.map((type) => `.${type}`).join(", ");
  const pasteFormatsHint = toHint(selectedFormat?.pasteFormats, pasteFormats);

  // kdbx can't be pasted, so this only resolves in file mode.
  const needsKdbxCredentials = resolvedFormat === "keepasskdbx";
  if (
    !needsKdbxCredentials &&
    (kdbxPassword !== "" || kdbxPasswordInvalid || keyFile != null || showKeyFile)
  ) {
    setKdbxPasswordValue("");
    setKdbxPasswordInvalid(false);
    setKeyFile(null);
    setShowKeyFile(false);
  }
  if (!needsKdbxCredentials && touched.kdbxPassword) {
    touch("kdbxPassword", false);
  }

  if (primaryMode !== "chromium" && profile !== "") {
    setProfile("");
    touch("profile", false);
  }

  // Peeks a chosen bitwardenjson file for password protection; "pending" holds Continue.
  const [peek, setPeek] = useState<{ file: File | null; status: PeekStatus }>({
    file: null,
    status: "not-protected",
  });
  const peekWanted = file != null && resolvedFormat === "bitwardenjson";
  const peekStatus: PeekStatus =
    peek.file === file ? peek.status : peekWanted ? "pending" : "not-protected";
  // Keyed on the chosen file: one that isn't peeked is settled during render, never in the effect.
  if (peek.file !== file && (!peekWanted || file == null)) {
    setPeek({ file, status: "not-protected" });
  }
  useEffect(() => {
    if (peek.file === file || !peekWanted || file == null) {
      return;
    }
    let active = true;
    readImportFileContents("bitwardenjson", file)
      .then((contents) =>
        isPasswordProtected(JSON.parse(contents)) ? "protected" : "not-protected",
      )
      .catch((error: unknown) => {
        // Name only: JSON.parse's message embeds file content.
        log.error(
          "Error peeking at chosen file for password protection:",
          error instanceof Error ? error.name : "unknown error",
        );
        return "not-protected" as const;
      })
      .then((status) => active && setPeek({ file, status }));
    return () => {
      active = false;
    };
    // Keyed on the chosen file, as the component's chosenFile() stream is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);
  const filePasswordCheckPending = peekStatus === "pending";
  // File mode only: a method switch keeps the chosen file.
  const isFilePasswordProtected =
    method === "file" && resolvedFormat === "bitwardenjson" && peekStatus === "protected";
  const needsFilePassword = isFilePasswordProtected && filePasswordRequested;
  if (!needsFilePassword && (filePassword !== "" || filePasswordInvalid)) {
    setFilePasswordValue("");
    setFilePasswordInvalid(false);
  }
  if (!needsFilePassword && touched.filePassword) {
    touch("filePassword", false);
  }
  useEffect(() => {
    if (needsFilePassword) {
      void announce(t("filePassword"), "polite");
    }
  }, [needsFilePassword, t]);

  // Validators, in the component's order so the custom messages win.
  const manualActive = primaryMode === "manual";
  const fileErrors: ValidationErrors | null = (() => {
    if (!manualActive || method !== "file") return null;
    if (file == null) return { required: true };
    const accepted = selectedFormat?.acceptedFileTypes ?? acceptedFileTypes;
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (accepted.includes(extension)) return null;
    const types = new Intl.ListFormat(document.documentElement.lang || undefined, {
      style: "long",
      type: "disjunction",
    }).format(displayedFileTypes.map((type) => `.${type}`));
    return { fileTypeNotSupported: { message: t("fileTypeNotSupported", types) } };
  })();
  const fileContentsErrors: ValidationErrors | null = (() => {
    if (!manualActive || method !== "paste") return null;
    if (fileContents.trim() === "") return { required: true };
    const expected = selectedFormat ? expectedPasteShapeFor(selectedFormat) : undefined;
    if (!expected || detectPasteContentShape(fileContents) === expected) return null;
    return { pasteContentFormatMismatch: { message: t("pasteContentFormatMismatch") } };
  })();
  const formatChoiceErrors: ValidationErrors | null =
    formatChoiceActive && formatChoice == null ? { required: true } : null;
  const kdbxPasswordErrors: ValidationErrors | null = !needsKdbxCredentials
    ? null
    : kdbxPasswordInvalid
      ? { kdbxPasswordInvalid: { message: t("kdbxPasswordInvalid") } }
      : kdbxPassword.length > 0
        ? null
        : { kdbxPasswordRequired: { message: t("kdbxPasswordRequired") } };
  const filePasswordErrors: ValidationErrors | null = !needsFilePassword
    ? null
    : filePasswordInvalid
      ? { invalidFilePassword: { message: t("filePasswordInvalid") } }
      : filePassword.length > 0
        ? null
        : { filePasswordRequired: { message: t("filePasswordRequired") } };
  const profileErrors: ValidationErrors | null =
    primaryMode === "chromium" && !profile ? { required: true } : null;
  const directEmail =
    primaryMode === "direct" && direct.step === "credentials"
      ? direct.isKeeper
        ? direct.keeperEmail
        : direct.isLastPass
          ? direct.lastPassEmail
          : undefined
      : undefined;
  const formInvalid =
    fileErrors != null ||
    fileContentsErrors != null ||
    formatChoiceErrors != null ||
    kdbxPasswordErrors != null ||
    filePasswordErrors != null ||
    profileErrors != null ||
    (directEmail?.invalid() ?? false);

  // Single source for submit()'s gate and the button's disabled state.
  const continueBlocked =
    capabilitiesPending ||
    profilesPending ||
    personalOwnershipPolicyPending ||
    filePasswordCheckPending ||
    direct.waiting;

  // Value changes, mirroring the component's valueChanges subscriptions.
  const formatChoiceByMethod = useRef(new Map<Method, ImportType | null>());
  const previousFile = useRef<File | null>(null);
  const previousCandidateIds = useRef<string | null>(null);

  const setMethod = (next: Method) => {
    if (next === method) return;
    formatChoiceByMethod.current.set(method, formatChoice);
    setMethodValue(next);
    setFilePasswordRequested(false);
    // An always-prompt vendor's selection survives the switch; the seed replaces it only if the
    // new method can't offer it (kdbx can't be pasted).
    if (!alwaysPromptFormat) {
      setFormatChoiceValue(null);
      touch("formatChoice", false);
    } else {
      const remembered = formatChoiceByMethod.current.get(next);
      if (remembered != null) {
        setFormatChoiceValue(remembered);
      }
    }
    // The file and pasted content survive the switch.
    touch("file", false);
    touch("fileContents", false);
  };

  const setFile = (next: File | null) => {
    setFileValue(next);
    setFilePasswordRequested(false);
    const keepCurrent =
      previousFile.current == null &&
      candidatesFor(method, next, fileContents).some((option) => option.id === formatChoice);
    if (!keepCurrent && !alwaysPromptFormat) {
      setFormatChoiceValue(null);
      touch("formatChoice", false);
    }
    if (previousFile.current != null && previousFile.current !== next) {
      setKdbxPasswordValue("");
      setKdbxPasswordInvalid(false);
      touch("kdbxPassword", false);
      setKeyFile(null);
      setShowKeyFile(false);
      setFilePasswordValue("");
      setFilePasswordInvalid(false);
      touch("filePassword", false);
    }
    previousFile.current = next;
  };

  const setFileContents = (next: string) => {
    setFileContentsValue(next);
    // Resets only when the candidate set changes; never keeps a pre-content pick.
    const ids = candidatesFor(method, file, next)
      .map((option) => option.id)
      .join(",");
    if (ids !== previousCandidateIds.current && !alwaysPromptFormat) {
      setFormatChoiceValue(null);
      touch("formatChoice", false);
    }
    previousCandidateIds.current = ids;
  };

  /** Step 2 as first shown: the default mode's first page, with nothing filled in or chosen. */
  const startOver = () => {
    direct.keeperUi.leave();
    direct.lastPassUi.leave();
    setPrimaryModeOverride(undefined);
    direct.setStep("intro");
    setShowKeyFile(false);
    direct.keeperEmail.reset();
    direct.lastPassEmail.reset();
    direct.setKeeperRegion(KeeperRegion.Us);
    direct.setIncludeSharedFolders(false);
    setProfile("");
    setMethodValue("file");
    setFileValue(null);
    setFileContentsValue("");
    setKdbxPasswordValue("");
    setKdbxPasswordInvalid(false);
    setKeyFile(null);
    setFilePasswordValue("");
    setFilePasswordInvalid(false);
    setFilePasswordRequested(false);
    setFormatChoiceValue(null);
    setTouched(UNTOUCHED);
    formatChoiceByMethod.current.clear();
    previousFile.current = null;
    previousCandidateIds.current = "";
  };
  // The login UIs return to a fresh first page after a fatal login error.
  useLayoutEffect(() => {
    direct.setStartOver(startOver);
  });

  /** Runs `action` at once, or once the user confirms cancelling a request sent to their device. */
  const afterLeaveConfirmed = (action: () => void) => {
    if (!direct.keeperUi.leaveNeedsConfirm()) {
      action();
      return;
    }
    void direct.keeperUi.confirmLeave().then((confirmed) => {
      // The approval can land while the dialog is open; once importing there is nothing to cancel.
      if (confirmed && !direct.keeperUi.importing() && !direct.lastPassUi.importing()) {
        action();
      }
    });
  };

  /** False on any page reached from step 2's first one, where Back starts over instead. */
  const atStepStart =
    primaryModeOverride === undefined &&
    direct.step === "intro" &&
    !direct.keeperLoginActive &&
    !direct.lastPassLoginActive &&
    !needsFilePassword;

  const handleBack = () => {
    if (direct.importing) return;
    if (atStepStart) {
      onBack();
      return;
    }
    afterLeaveConfirmed(startOver);
  };

  const toggleToManual = () => {
    if (direct.importing) return;
    afterLeaveConfirmed(() => {
      direct.keeperUi.leave();
      direct.lastPassUi.leave();
      setPrimaryModeOverride("manual");
      direct.setStep("intro");
      // touched survives disable/enable; clear it to avoid a stale error.
      touch("file", false);
      touch("fileContents", false);
    });
  };

  const toggleToAlternate = () => {
    setPrimaryModeOverride(undefined);
    direct.setStep("intro");
    touch("profile", false);
  };

  const continueFromIntro = () => {
    // touched survives disable/enable; clear it to avoid a stale error.
    direct.keeperEmail.control.state.markAsUntouched?.();
    direct.lastPassEmail.control.state.markAsUntouched?.();
    direct.setStep("credentials");
  };

  const promptForPassword = async () => (await requestPassword()) ?? "";

  const runGenericImport = async (
    format: UpgradeImportType,
    contents: string,
    passwordCallback: () => Promise<string> = promptForPassword,
  ): Promise<ImportResult> => {
    const importer = importService.getImporter(format, passwordCallback, undefined);
    if (importer == null) {
      throw new Error(t("selectFormat"));
    }
    return importService.import(importer, contents, undefined, undefined, false);
  };

  // Pending and "error" both block, without blaming the org policy.
  const blockedByPersonalOwnershipPolicy = () => {
    if (personalOwnershipPolicyApplies === false) return false;
    toast.showToast({
      variant: "error",
      title: undefined,
      message: t(
        personalOwnershipPolicyApplies === true
          ? "personalOwnershipPolicyInEffectImports"
          : "errorOccurred",
      ),
    });
    return true;
  };

  const runChromiumImport = async (): Promise<ImportOutcome> => {
    const logins = await metadata.getChromiumLogins(importType, profile);
    const csvResult = chromiumLoginsToCsv(logins);
    if ("errorKey" in csvResult) {
      if (csvResult.errorKey === "errorOccurred") {
        log.error("Chromium importer failure:", csvResult.failureDetail);
      }
      throw new Error(t(csvResult.errorKey));
    }
    return { kind: "imported", result: await runGenericImport(importType, csvResult.csv) };
  };

  const unresolvedImportMessageKey = () => {
    if (candidateFormats.length > 1) return "selectFormat";
    if (method === "paste") return "pasteContentRequired";
    return file != null ? "selectFileUnsupportedType" : "selectFile";
  };

  // Caller guarantees a chosen file exists here; empty/unreadable content throws errorReadingFile.
  const readChosenFileContents = async (format: ImportType): Promise<string> => {
    let contents: string;
    try {
      contents = await readImportFileContents(format, file!);
    } catch (error) {
      log.error(error);
      throw new Error(t("errorReadingFile"));
    }
    if (contents.trim() === "") {
      throw new Error(t("errorReadingFile"));
    }
    return contents;
  };

  /** Dispatches on the format's declared SDK credential kind, matching legacy's own logic. */
  const collectSdkCredentials = async (
    kind: CredentialKind | undefined,
  ): Promise<SdkImportCredentials | null> => {
    switch (kind) {
      case CredentialKind.none:
        return { kind: "none" };
      case CredentialKind.password: {
        const password = await promptForPassword();
        return password === "" ? null : { kind: "password", password };
      }
      case CredentialKind.passwordWithKeyFile:
        return {
          kind: "passwordWithKeyFile",
          password: kdbxPassword,
          keyFile: keyFile ? new Uint8Array(await keyFile.arrayBuffer()) : null,
        };
      default:
        throw new Error(`No SDK credential collector is wired up for kind: ${kind}`);
    }
  };

  const runSdkImport = async (format: ImportType): Promise<ImportOutcome> => {
    if (file == null) {
      // Defensive: unreachable through the UI.
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("selectFile"),
      });
      return { kind: "cancelled" };
    }
    const fileBytes = new Uint8Array(await file.arrayBuffer());
    if (fileBytes.length === 0) {
      throw new Error(t("errorReadingFile"));
    }
    const credentials = await collectSdkCredentials(
      importService.getImportOption(format)?.sdk?.credentialKind,
    );
    if (credentials == null) {
      return { kind: "cancelled" };
    }
    try {
      const sdkSummary = await importService.importWithSdk(
        format,
        fileBytes,
        credentials,
        undefined,
        undefined,
        false,
      );
      return { kind: "importedWithSdk", sdkSummary };
    } catch (error) {
      log.error("SDK importer error:", error);
      const messageKey = importService.sdkErrorMessageKey(format, error);
      if (messageKey === "invalidFilePassword") {
        // Only the kdbx importer maps to this key; shown inline.
        setKdbxPasswordInvalid(true);
        touch("kdbxPassword", true);
        return { kind: "cancelled" };
      }
      throw messageKey != null ? new Error(t(messageKey)) : error;
    }
  };

  const runManualImport = async (): Promise<ImportOutcome> => {
    const format = resolvedFormat;
    if (format == null) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t(unresolvedImportMessageKey()),
      });
      return { kind: "cancelled" };
    }
    if (filePasswordCheckPending) {
      return { kind: "cancelled" };
    }
    if (importService.getImportOption(format)?.sdk != null) {
      return runSdkImport(format);
    }
    const needsPassword = needsFilePassword;
    const password = filePassword;
    const contents = method === "paste" ? fileContents : await readChosenFileContents(format);
    if (needsPassword) {
      try {
        const result = await runGenericImport(format, contents, () => Promise.resolve(password));
        return { kind: "imported", result };
      } catch (error) {
        if (
          error instanceof ImportResultError &&
          error.errorKey === ImportResultErrorKey.InvalidFilePassword
        ) {
          setFilePasswordInvalid(true);
          touch("filePassword", true);
          return { kind: "cancelled" };
        }
        throw error;
      }
    }
    try {
      return { kind: "imported", result: await runGenericImport(format, contents) };
    } catch (error) {
      // Set only by UpgradeBitwardenEncryptedJsonImporter; shown as a toast, not the error dialog.
      if (
        error instanceof ImportResultError &&
        error.errorKey === ImportResultErrorKey.AccountMismatch
      ) {
        toast.showToast({
          variant: "error",
          title: undefined,
          message: t("importAccountMismatchError"),
        });
        return { kind: "cancelled" };
      }
      throw error;
    }
  };

  const runImport = async (): Promise<ImportOutcome> => {
    if (primaryMode === "direct") {
      if (direct.isKeeper) return direct.runKeeper();
      if (direct.isLastPass) return direct.runLastPass();
      throw new Error(`No direct-import handler is wired up for vendor: ${importType}`);
    }
    if (primaryMode === "chromium") {
      return runChromiumImport();
    }
    return runManualImport();
  };

  const onContinue = async () => {
    if (blockedByPersonalOwnershipPolicy()) {
      return;
    }
    let outcome: ImportOutcome;
    try {
      outcome = await runImport();
    } catch (error) {
      log.error(error);
      // The dialog reads .message; an unmapped SDK rejection may not be an Error.
      onError(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    if (outcome.kind === "cancelled") {
      return;
    }
    // Before the dialog so Continue's spinner covers the wait. Failures are only logged.
    try {
      const synced = await sync.fullSync(true);
      if (!synced) {
        log.warning("Post-import sync did not complete");
      }
    } catch (error) {
      log.error("Post-import sync failed:", error);
    }
    await onComplete(
      outcome.kind === "imported"
        ? { kind: "imported", result: outcome.result }
        : { kind: "sdk", summary: outcome.sdkSummary },
    );
  };

  /** Keeps the card busy from Continue until the import ends, however it ends. */
  const runDirectLogin = async <S,>(ui: { begin(): S; end(session: S): void }) => {
    const session = ui.begin();
    try {
      await onContinue();
    } catch (error) {
      log.error(error);
    } finally {
      ui.end(session);
    }
  };

  const markAllAsTouched = () => {
    setTouched({
      file: true,
      fileContents: true,
      formatChoice: true,
      profile: true,
      kdbxPassword: true,
      filePassword: true,
    });
    directEmail?.touch();
  };

  const submit = async () => {
    if (continueBlocked || submitting) return;
    if (primaryMode === "direct" && direct.step === "intro") {
      continueFromIntro();
      return;
    }
    if (direct.keeperUi.loginActive()) {
      direct.keeperUi.answer();
      return;
    }
    if (direct.lastPassUi.loginActive()) {
      direct.lastPassUi.answer();
      return;
    }
    // Clears a stale login-failure error while still re-running the real validators.
    direct.keeperEmail.clearLoginError();
    direct.lastPassEmail.clearLoginError();
    if (formInvalid) {
      markAllAsTouched();
      return;
    }
    if (isFilePasswordProtected && !filePasswordRequested) {
      setFilePasswordRequested(true);
      return;
    }
    // Not awaited: the login is interactive, so Continue doesn't hold a pending state.
    if (primaryMode === "direct" && direct.isKeeper) {
      void runDirectLogin(direct.keeperUi);
      return;
    }
    if (primaryMode === "direct" && direct.isLastPass) {
      void runDirectLogin(direct.lastPassUi);
      return;
    }
    setSubmitting(true);
    try {
      await onContinue();
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };

  const formatChoiceItems = formatChoiceOptions.map((candidate) => ({
    value: candidate.id as ImportType,
    label: formatChoiceLabel(candidate),
  }));

  return (
    <form noValidate onSubmit={onSubmit}>
      <SegmentedCard>
        <CardContent>
          {capabilitiesPending || profilesPending ? (
            <div className="tw-flex tw-justify-center tw-py-8">
              <Spinner size="lg" />
            </div>
          ) : primaryMode === "direct" ? (
            <DirectImportPanel
              direct={direct}
              importType={importType}
              vendorName={vendorName}
              vendorIcon={pickerIconFor(importType, isDark)}
            />
          ) : primaryMode === "chromium" ? (
            <>
              <Typography as="h2" variant="h2" noMargin className="tw-mb-1">
                {t("importDataTitle")}
              </Typography>
              <Typography as="p" variant="body1" className="tw-text-fg-body-subtle">
                {t("importDataChromiumSubtitle")}
              </Typography>
              <InstructionsCallout
                instructionKey={vendor.instructionKey}
                instructionLink={vendor.instructionLink}
                vendorName={vendorName}
              />
              {profilesError && (
                <Callout type="danger" id="importer-controls_callout_profiles-error">
                  {profilesError}
                </Callout>
              )}
              <FormField
                className="tw-max-w-sm"
                label={t("profile")}
                controlId="importer-controls_select_profile"
                control={controlState(profileErrors, touched.profile, true, () =>
                  touch("profile", false),
                )}
              >
                <Select<string>
                  value={profile || null}
                  placeholder={t("selectProfile")}
                  items={profiles.map((item) => ({ value: item.id, label: item.name }))}
                  onChange={(value) => setProfile(value ?? "")}
                  onBlur={() => touch("profile", true)}
                />
              </FormField>
            </>
          ) : (
            <>
              <Typography as="h2" variant="h2" noMargin className="tw-mb-1">
                {t("importDataTitle")}
              </Typography>
              <Typography as="p" variant="body1" className="tw-text-fg-body-subtle">
                {needsFilePassword
                  ? t("filePasswordProtectedSubtitle")
                  : t("importDataManualSubtitle", vendorName)}
              </Typography>
              <InstructionsCallout
                instructionKey={activeInstructions.instructionKey}
                instructionLink={activeInstructions.instructionLink}
                vendorName={vendorName}
              />
              {!needsFilePassword && (
                <FormControlGroup
                  as="bit-radio-group"
                  block
                  label={t("method")}
                  value={method}
                  onChange={(value) => setMethod(value as Method)}
                >
                  <RadioButton
                    className="tw-block"
                    value="file"
                    id="importer-controls_radio_file"
                    label={t("uploadFile")}
                  />
                  <RadioButton
                    className="tw-block"
                    value="paste"
                    id="importer-controls_radio_paste"
                    label={t("pasteAsPlainText")}
                  />
                </FormControlGroup>
              )}
              {formatChoiceActive && (
                <FormField
                  className="tw-mt-4 tw-max-w-sm"
                  label={t("importVendorFileType", vendorName)}
                  controlId="importer-controls_select_format-choice"
                  control={controlState(formatChoiceErrors, touched.formatChoice, true, () =>
                    touch("formatChoice", false),
                  )}
                >
                  <Select<ImportType>
                    value={formatChoice}
                    items={formatChoiceItems}
                    onChange={(value) => setFormatChoiceValue(value ?? null)}
                    onBlur={() => touch("formatChoice", true)}
                  />
                </FormField>
              )}
              {needsKdbxCredentials && (
                <>
                  <FormField
                    className="tw-max-w-sm"
                    label={t("keePassMasterPasswordV2", vendorName)}
                    controlId="importer-controls_input_kdbx-password"
                    control={controlState(kdbxPasswordErrors, touched.kdbxPassword, true, () =>
                      touch("kdbxPassword", false),
                    )}
                    suffix={<PasswordInputToggle />}
                  >
                    <Input
                      type="password"
                      value={kdbxPassword}
                      onBlur={() => touch("kdbxPassword", true)}
                      onChange={(event: ChangeEvent<HTMLInputElement>) => {
                        setKdbxPasswordValue(event.target.value);
                        setKdbxPasswordInvalid(false);
                      }}
                    />
                  </FormField>
                  {showKeyFile ? (
                    <FileUpload
                      id="importer-controls_input_key-file"
                      label={t("keyFileUploadV2")}
                      value={keyFile}
                      onChange={setKeyFile}
                    />
                  ) : (
                    <Link
                      as="button"
                      type="button"
                      linkType="primary"
                      startIcon="bwi-plus"
                      className="tw-block tw-mb-4"
                      onClick={() => setShowKeyFile(true)}
                      id="importer-controls_button_add-key-file"
                    >
                      {t("addKeyFile")}
                    </Link>
                  )}
                </>
              )}
              {method === "file" ? (
                needsFilePassword ? (
                  <FormField
                    className="tw-max-w-sm"
                    label={t("filePassword")}
                    controlId="importer-controls_input_file-password"
                    control={controlState(filePasswordErrors, touched.filePassword, true, () =>
                      touch("filePassword", false),
                    )}
                    suffix={<PasswordInputToggle />}
                  >
                    <Input
                      type="password"
                      value={filePassword}
                      onBlur={() => touch("filePassword", true)}
                      onChange={(event: ChangeEvent<HTMLInputElement>) => {
                        setFilePasswordValue(event.target.value);
                        setFilePasswordInvalid(false);
                      }}
                    />
                  </FormField>
                ) : (
                  <FileUpload
                    id="importer-controls_input_file"
                    accept={fileAccept}
                    className="[&_bit-form-field]:!tw-mb-0"
                    label={t("uploadFile")}
                    hint={t("importAcceptedFormats", acceptedFileTypesHint)}
                    value={file}
                    control={controlState(fileErrors, touched.file, true, () =>
                      touch("file", false),
                    )}
                    onBlur={() => touch("file", true)}
                    onChange={setFile}
                  />
                )
              ) : (
                <FormField
                  disableMargin
                  label={t("plainText")}
                  hint={t("importAcceptedFormats", pasteFormatsHint)}
                  controlId="importer-controls_textarea_file-contents"
                  control={controlState(fileContentsErrors, touched.fileContents, true, () =>
                    touch("fileContents", false),
                  )}
                >
                  <Input
                    as="textarea"
                    value={fileContents}
                    onBlur={() => touch("fileContents", true)}
                    onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
                      setFileContents(event.target.value)
                    }
                  />
                </FormField>
              )}
            </>
          )}
        </CardContent>
        <CardContent>
          <div className="tw-flex tw-justify-between tw-items-center">
            {/* cancel mousedown so that back navigates as expected instead of surfacing form field error */}
            {hasAlternate ? (
              primaryMode === "manual" ? (
                <Button
                  type="button"
                  buttonType="primaryGhost"
                  onMouseDown={(event: MouseEvent) => event.preventDefault()}
                  onClick={toggleToAlternate}
                  id="importer-controls_button_directly-import-instead"
                >
                  {t("directlyImportInstead")}
                </Button>
              ) : (
                <Button
                  type="button"
                  buttonType="subtleGhost"
                  disabled={direct.importing}
                  onMouseDown={(event: MouseEvent) => event.preventDefault()}
                  onClick={toggleToManual}
                  id="importer-controls_button_import-manually-instead"
                >
                  {t("importManuallyInstead")}
                </Button>
              )
            ) : (
              <span></span>
            )}
            <div className="tw-flex tw-gap-3">
              <Button
                type="button"
                buttonType="secondary"
                disabled={submitting || direct.importing}
                onMouseDown={(event: MouseEvent) => event.preventDefault()}
                onClick={handleBack}
                id="importer-controls_button_back"
              >
                {t("back")}
              </Button>
              <Button
                type="submit"
                buttonType="primary"
                disabled={continueBlocked}
                loading={submitting || direct.busy}
                id="importer-controls_button_continue"
              >
                {t("continue")}
              </Button>
            </div>
          </div>
        </CardContent>
      </SegmentedCard>
    </form>
  );
}
