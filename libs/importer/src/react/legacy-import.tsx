import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { catchError, combineLatest, firstValueFrom, map, of } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import {
  CollectionTypes,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ClientType } from "@bitwarden/common/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { isId, OrganizationId } from "@bitwarden/common/types/guid";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import {
  Button,
  Callout,
  Card,
  DialogService,
  FileUpload,
  FormControlGroup,
  FormField,
  Hint,
  Input,
  Label,
  Link,
  PasswordInputToggle,
  RadioButton,
  Section,
  SectionHeader,
  Select,
  SelectOption,
  ToastService,
  useControlState,
  ValidatorFn,
  Validators,
} from "@bitwarden/react-components";
import {
  ServiceToken,
  useI18n,
  useObservable,
  useOptionalService,
  useService,
} from "@bitwarden/react-core";

import {
  availableImportSourceGroup,
  ImportSourceGroup,
  importSourceGroup,
  importSourceGroupForFormat,
  ImportSourceGroupId,
  isImportSourceGroupId,
} from "../components/import-source-groups";
import {
  defaultKeeperImportMethod,
  KeeperImportMethod,
} from "../components/keeper/import-keeper.component";
import {
  KEEPER_SSO_TAB_MONITOR,
  KeeperSsoTabMonitor,
} from "../components/keeper/services/keeper-sso-tab-monitor";
import { LastPassDirectImportService } from "../components/lastpass/lastpass-direct-import.service";
import { Importer } from "../importers/importer";
import { KeeperRegion } from "../importers/keeper/access";
import { KeeperCsvImporter } from "../importers/keeper/keeper-csv-importer";
import { KeeperJsonImporter } from "../importers/keeper/keeper-json-importer";
import { DataLoader, Loader } from "../metadata";
import {
  CredentialKind,
  HIDDEN_IMPORT_TYPE_IDS,
  ImportOption,
  ImportResult,
  ImportType,
  OnePasswordImportSummary,
  SdkImportCredentials,
} from "../models";
import { OnePasswordSignInDomain, onePasswordErrorLogName } from "../sdk";
import {
  ImporterCapabilities,
  ImportCollectionServiceAbstraction,
  ImportMetadataServiceAbstraction,
  ImportServiceAbstraction,
  readImportFileContents,
} from "../services";

import { PartialImportDialog, PartialImportDialogData } from "./dialogs";
import { ImportCompletion } from "./import-controls";
import {
  ChromeFields,
  ImportFromBrowser,
  LoadProfilesFromBrowser,
  loadChromiumCsv,
} from "./legacy-vendors/chrome";
import {
  KeeperAuthController,
  KeeperFields,
  keeperImportGate,
  keeperValidationErrorI18nKey,
  shouldSubmitAfterDialog,
} from "./legacy-vendors/keeper";
import {
  createLastPassDialogSession,
  LastPassFields,
  lastPassEmailValidators,
  lastPassValidationErrorI18nKey,
} from "./legacy-vendors/lastpass";
import {
  describeOnePasswordError,
  OnePasswordFields,
  onePasswordSignsInWithPassword,
  requiredWithMessage,
  runOnePasswordImport,
  subdomainWithMessage,
  trimmedEmailWithMessage,
} from "./legacy-vendors/onepassword";

/** An entry in the source dropdown. */
type ImportSource = { id: string; name: string; featured: boolean };

/** A value 1Password refused, marked on its field until it is changed. */
type OnePasswordRejection = { control: "email" | "subdomain"; value: string; message: string };

const isDirectClient = (clientType: ClientType) =>
  clientType === ClientType.Desktop || clientType === ClientType.Browser;

/** A control error set from outside its validators (`control.setErrors`), cleared on submit. */
const externalError =
  (message: string | undefined): ValidatorFn =>
  () =>
    message != null ? { errors: { message } } : null;

export function LegacyImport({
  fixedOrganizationId,
  defaultOrganizationId,
  defaultCollectionId,
  onComplete,
  onResult,
  onError,
  requestPassword,
  embedded = false,
  onLoadingChange,
  onDisabledChange,
  onLoadProfilesFromBrowser,
  onImportFromBrowser,
}: {
  /** Hosted in the vault import dialog: the dialog footer owns the submit button. */
  embedded?: boolean;
  onLoadingChange?: (loading: boolean) => void;
  onDisabledChange?: (disabled: boolean) => void;
  fixedOrganizationId?: OrganizationId;
  defaultOrganizationId?: string;
  defaultCollectionId?: string;
  /** `onSuccessfulImport`: runs after the post-import sync (awaited or not, as in Angular). */
  onComplete: (result: ImportCompletion, organizationId?: OrganizationId) => void | Promise<void>;
  /** Opens the result dialog. Angular opens it before the post-import sync starts. */
  onResult?: (result: ImportCompletion) => void;
  onError: (error: unknown) => void;
  requestPassword: () => Promise<string | null>;
  /** `ImportComponent.onLoadProfilesFromBrowser`: only clients with a chromium loader set it. */
  onLoadProfilesFromBrowser?: LoadProfilesFromBrowser;
  /** `ImportComponent.onImportFromBrowser`: only clients with a chromium loader set it. */
  onImportFromBrowser?: ImportFromBrowser;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const importer = useService(ImportServiceAbstraction);
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const folders = useService(FolderService);
  const collections = useService(CollectionService);
  const adminCollections = useOptionalService(ImportCollectionServiceAbstraction);
  const importMetadata = useOptionalService(ImportMetadataServiceAbstraction);
  const policies = useService(PolicyService);
  const sync = useService(SyncService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const dialogs = useService(DialogService);
  const platformUtils = useService(PlatformUtilsService);
  const configService = useService(ConfigService);
  const vfo1Enabled$ = useMemo(
    () => configService.getFeatureFlag$(FeatureFlag.VFO1Foundation),
    [configService],
  );
  const vfo1Enabled = useObservable(vfo1Enabled$, false);
  const restrictedItemTypes = useService(RestrictedItemTypesService);
  const validationService = useOptionalService(ValidationService);
  const lastPassDirectImport = useService(LastPassDirectImportService);
  const keeperSsoTabMonitor = useOptionalService(
    KEEPER_SSO_TAB_MONITOR as unknown as ServiceToken<KeeperSsoTabMonitor>,
  );
  const clientType = platformUtils.getClientType();
  const account = useObservable(accounts.activeAccount$, undefined);
  const [organizationId, setOrganizationId] = useState<string>(
    fixedOrganizationId ?? defaultOrganizationId ?? "myVault",
  );
  // `targetSelector`: starts empty; the default collection (once) or My Items (policy) fill it.
  const [targetId, setTargetId] = useState<string>("");

  // Data section (`formGroup` controls of ImportComponent).
  const [source, setSource] = useState<string>("");
  const [method, setMethod] = useState<ImportType | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileContents, setFileContents] = useState("");
  const [kdbxPassword, setKdbxPassword] = useState("");
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [showKeyFile, setShowKeyFile] = useState(false);
  const [lastPassType, setLastPassType] = useState<"csv" | "direct">("direct");
  const [loading, setLoading] = useState(false);
  const [touchAll, setTouchAll] = useState(0);
  const [fixedOrganizationCollections, setFixedOrganizationCollections] = useState<
    CollectionView[]
  >([]);

  // `<import-lastpass>`
  const [lastPassEmail, setLastPassEmail] = useState("");
  const [lastPassIncludeShared, setLastPassIncludeShared] = useState(false);
  const [lastPassPending, setLastPassPending] = useState(false);
  const [lastPassError, setLastPassError] = useState<string | undefined>();
  // `<import-chrome>`
  const [chromeProfile, setChromeProfile] = useState("");
  const [chromeError, setChromeError] = useState<string | undefined>();
  // `<import-keeper>`
  const [keeperMethod, setKeeperMethod] = useState<KeeperImportMethod>(() =>
    defaultKeeperImportMethod(platformUtils),
  );
  const [keeperEmail, setKeeperEmail] = useState("");
  const [keeperRegion, setKeeperRegion] = useState<KeeperRegion>(KeeperRegion.Us);
  const [keeperImporting, setKeeperImporting] = useState(false);
  const [keeperError, setKeeperError] = useState<string | undefined>();
  // `<import-onepassword>`
  const [onePasswordEmail, setOnePasswordEmail] = useState("");
  const [onePasswordSubdomain, setOnePasswordSubdomain] = useState("my");
  const [onePasswordDomain, setOnePasswordDomain] = useState<OnePasswordSignInDomain>("Global");
  const [onePasswordRejection, setOnePasswordRejection] = useState<
    OnePasswordRejection | undefined
  >();
  const onePasswordImportRunning = useRef(false);

  const keeperController = useMemo(
    () =>
      new KeeperAuthController(
        dialogs,
        keeperSsoTabMonitor ?? {
          launchAndWaitForToken: (url: string) => {
            platformUtils.launchUri(url);
            return Promise.reject(
              new Error("SSO token auto-capture is not supported in this client"),
            );
          },
          cancel: () => undefined,
        },
        clientType === ClientType.Browser,
      ),
    [clientType, dialogs, keeperSsoTabMonitor, platformUtils],
  );

  useEffect(() => {
    let active = true;
    if (fixedOrganizationId == null || account == null || adminCollections == null) return;
    void adminCollections
      .getAllAdminCollections(fixedOrganizationId, account.id)
      .then((values) => {
        if (active) {
          setFixedOrganizationCollections(
            [...values].sort(Utils.getSortFunction(i18n, "name")) as CollectionView[],
          );
        }
      })
      .catch((error) => log.error("Unable to load organization import collections", error));
    return () => {
      active = false;
    };
  }, [account, adminCollections, fixedOrganizationId, i18n, log]);

  const context$ = useMemo(() => {
    if (account == null) {
      return of({
        organizations: [],
        allOrganizations: [],
        folders: [],
        collections: [],
        policy: false,
        loaded: false,
      });
    }
    return combineLatest({
      organizations: organizations.memberOrganizations$(account.id),
      // The `organizationId` setter resolves the selected organization from `organizations$`.
      allOrganizations: organizations.organizations$(account.id),
      folders: folders.folderViews$(account.id),
      collections: collections.decryptedCollections$(account.id),
      policy: policies.policyAppliesToUser$(PolicyType.OrganizationDataOwnership, account.id),
    }).pipe(
      map((value) => ({
        ...value,
        loaded: true,
        folders: value.folders.filter((folder) => !!folder.id),
      })),
    );
  }, [account, collections, folders, organizations, policies]);
  const context = useObservable(context$, {
    organizations: [],
    allOrganizations: [],
    folders: [] as FolderView[],
    collections: [] as CollectionView[],
    policy: false,
    loaded: false,
  });
  const restricted$ = useMemo(
    () => restrictedItemTypes.restricted$.pipe(map((items) => items.length > 0)),
    [restrictedItemTypes],
  );
  const isCardTypeRestricted = useObservable(restricted$, false);
  const availableOrganizations = useMemo(() => {
    const filtered = context.organizations.filter((organization) =>
      fixedOrganizationId
        ? organization.id === fixedOrganizationId &&
          (organization.canAccessImport || organization.canCreateNewCollections)
        : context.collections.some(
            (collection) => collection.organizationId === organization.id && collection.manage,
          ),
    );
    return fixedOrganizationId ? filtered : filtered.sort(Utils.getSortFunction(i18n, "name"));
  }, [context.organizations, context.collections, fixedOrganizationId, i18n]);
  const selectedOrganizationId = organizationId;
  const requestedOrganizationId =
    selectedOrganizationId === "myVault"
      ? undefined
      : isId<OrganizationId>(selectedOrganizationId)
        ? selectedOrganizationId
        : undefined;
  const organization = context.allOrganizations.find((item) => item.id === requestedOrganizationId);
  // Angular's `organizationId` setter overwrites the id with `organization?.id` once
  // `organizations$` emits, so an unknown organization falls back to personal-vault semantics.
  const organizationsLoaded = context.loaded;
  const effectiveOrganizationId =
    organizationsLoaded && requestedOrganizationId != null && organization == null
      ? undefined
      : requestedOrganizationId;
  // `organization?.canAccessImport && isFromAC`
  const canAccessImportExport = fixedOrganizationId != null && !!organization?.canAccessImport;
  const availableTargets = fixedOrganizationId
    ? fixedOrganizationCollections
    : effectiveOrganizationId
      ? context.collections
          .filter(
            (collection) =>
              collection.organizationId === effectiveOrganizationId && collection.manage,
          )
          .sort(Utils.getSortFunction(i18n, "name"))
      : context.folders;
  const effectiveTargetId = targetId;
  // `formGroup.disable()` when the policy applies and no organization can take the import.
  const blocked = context.policy && availableOrganizations.length === 0;

  // `handlePolicies`: with the policy and an organization, force the first organization (which
  // clears the target, as any vault change does) and then select the user's My Items collection.
  // The user can still pick another collection, or none, afterwards.
  const firstOrganizationId = availableOrganizations[0]?.id as OrganizationId | undefined;
  const policyOrganizationId =
    context.policy && firstOrganizationId != null ? firstOrganizationId : undefined;
  const [lastPolicyOrganizationId, setLastPolicyOrganizationId] = useState<
    OrganizationId | undefined
  >(undefined);
  if (lastPolicyOrganizationId !== policyOrganizationId) {
    setLastPolicyOrganizationId(policyOrganizationId);
    if (policyOrganizationId != null && !fixedOrganizationId) {
      setOrganizationId(policyOrganizationId);
      setTargetId("");
    }
  }
  const myItems$ = useMemo(
    () =>
      policyOrganizationId == null || account == null
        ? of(undefined)
        : collections.defaultUserCollection$(account.id, policyOrganizationId),
    [account, collections, policyOrganizationId],
  );
  const myItems = useObservable<CollectionView | undefined>(myItems$, undefined);
  // Each My Items emission selects it (`filter(Boolean)`), as the Angular subscription does.
  const [lastMyItems, setLastMyItems] = useState<CollectionView | undefined>(undefined);
  if (lastMyItems !== myItems) {
    setLastMyItems(myItems);
    if (myItems?.id) setTargetId(myItems.id);
  }

  // Angular combines `vaultSelector.valueChanges` with `organizations$`, so every organizations or
  // collections emission (a sync, for example) clears the target. With the policy, `handlePolicies`
  // then re-forces the first organization and its `defaultUserCollection$` switchMap re-selects
  // My Items.
  const [lastOrganizationsEmission, setLastOrganizationsEmission] =
    useState(availableOrganizations);
  if (lastOrganizationsEmission !== availableOrganizations) {
    setLastOrganizationsEmission(availableOrganizations);
    if (!fixedOrganizationId) {
      if (policyOrganizationId != null) setOrganizationId(policyOrganizationId);
      setTargetId(policyOrganizationId != null && myItems?.id ? myItems.id : "");
    }
  }
  // Angular stores the My Items `CollectionView` itself in `targetSelector`, so it stays the
  // target even when it isn't one of the listed `manage` collections.
  const target: FolderView | CollectionView | undefined =
    availableTargets.find((item) => item.id === effectiveTargetId) ??
    (myItems != null && myItems.id === effectiveTargetId && effectiveTargetId !== ""
      ? myItems
      : undefined);

  // Pre-fill `defaultCollectionId` once, when the default organization is selected and the
  // collection is one of its manageable collections.
  const [defaultCollectionApplied, setDefaultCollectionApplied] = useState(false);
  if (
    !defaultCollectionApplied &&
    defaultCollectionId &&
    !fixedOrganizationId &&
    selectedOrganizationId === defaultOrganizationId &&
    availableTargets.some((item) => item.id === defaultCollectionId)
  ) {
    setDefaultCollectionApplied(true);
    setTargetId(defaultCollectionId);
  }

  // -------------------------------------------------------------------------------------------
  // Sources (`setImportOptions`), groups and the selected format
  // -------------------------------------------------------------------------------------------

  const isImportOptionAvailable = (option: ImportOption | undefined) =>
    option?.id !== "onepassword" || isDirectClient(clientType);
  const availableSourceGroup = (group: ImportSourceGroup) =>
    availableImportSourceGroup(group, (format) =>
      isImportOptionAvailable(importer.getImportOption(format)),
    );

  const { featuredSources, regularSources } = useMemo(() => {
    const sources: ImportSource[] = [];
    const addedGroups = new Set<ImportSourceGroupId>();
    for (const option of importer.importOptions) {
      const group = importSourceGroupForFormat(option.id);
      if (group == null) {
        if (isImportOptionAvailable(option)) {
          sources.push({ id: option.id, name: option.name, featured: option.featuredImporter });
        }
      } else if (!addedGroups.has(group.id)) {
        addedGroups.add(group.id);
        if (availableSourceGroup(group)) {
          sources.push({ id: group.id, name: group.name, featured: group.featuredImporter });
        }
      }
    }
    const regular = sources
      .filter((item) => !item.featured && !HIDDEN_IMPORT_TYPE_IDS.has(item.id))
      .sort((a, b) => {
        if (a.name == null && b.name != null) return -1;
        if (a.name != null && b.name == null) return 1;
        if (a.name == null && b.name == null) return 0;
        return i18n.collator ? i18n.collator.compare(a.name, b.name) : a.name.localeCompare(b.name);
      });
    return { featuredSources: sources.filter((item) => item.featured), regularSources: regular };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientType, i18n, importer]);

  const selectedSourceGroup = isImportSourceGroupId(source)
    ? availableSourceGroup(importSourceGroup(source))
    : undefined;
  const format: ImportType | null = selectedSourceGroup
    ? method
    : source
      ? (source as ImportType)
      : null;
  // `metadata$(format.valueChanges)`: the loaders for the format.
  const capabilities$ = useMemo(
    () =>
      importMetadata == null || format == null
        ? of(undefined)
        : importMetadata.metadata$(of(format)).pipe(
            catchError((err: unknown) => {
              log.error("an error occurred", err);
              return of(undefined);
            }),
          ),
    [format, importMetadata, log],
  );
  const capabilities = useObservable<ImporterCapabilities | undefined>(capabilities$, undefined);
  // Each new capabilities value resets the loader to chromium when offered, else its first loader.
  const [chromiumLoaderChoice, setChromiumLoaderChoice] = useState<{
    for: ImporterCapabilities | undefined;
    value: DataLoader;
  }>({ for: undefined, value: Loader.file });
  const chromiumLoader: DataLoader =
    capabilities != null && chromiumLoaderChoice.for === capabilities
      ? chromiumLoaderChoice.value
      : capabilities != null
        ? capabilities.loaders?.includes(Loader.chromium)
          ? Loader.chromium
          : (capabilities.loaders?.[0] ?? Loader.file)
        : chromiumLoaderChoice.value;
  const setChromiumLoader = (value: DataLoader) =>
    setChromiumLoaderChoice({ for: capabilities, value });

  const selectedImportOption = format == null ? undefined : importer.getImportOption(format);
  const selectedMethodHint = selectedSourceGroup?.methods.find((m) => m.format === method)?.hint;
  const fileInputAcceptHint = selectedImportOption?.sdk?.fileTypes
    ? selectedImportOption.sdk.fileTypes.map((type) => `.${type}`).join(",")
    : null;
  const instructionTitleName = selectedSourceGroup
    ? (selectedImportOption?.sourceName ?? selectedSourceGroup.name)
    : selectedImportOption?.name;

  const isKeeperFormat = format === "keeper";
  const isOnePasswordDirectFormat = format === "onepassword";
  const showLastPassToggle = format === "lastpasscsv" && isDirectClient(clientType);
  const showLastPassOptions = showLastPassToggle && lastPassType === "direct";
  const browserImporterAvailable = (capabilities?.loaders ?? []).includes(Loader.chromium);
  const showChromiumOptions = chromiumLoader === Loader.chromium;
  const keeperDirectSupported = isDirectClient(clientType);
  const keeperMethods: KeeperImportMethod[] = [
    ...(keeperDirectSupported ? (["direct"] as const) : []),
    "csv",
    "json",
  ];

  // Which `@if` branch of the template renders (first match wins).
  const branch = isOnePasswordDirectFormat
    ? "onepassword"
    : showLastPassOptions
      ? "lastpass"
      : showChromiumOptions
        ? "chrome"
        : format === "keepasskdbx"
          ? "kdbx"
          : "file";
  const showKeeper = branch === "file" && isKeeperFormat;

  const chooseSource = (value: string | null | undefined) => {
    const next = value ?? "";
    setSource(next);
    if (isImportSourceGroupId(next)) {
      setMethod(availableSourceGroup(importSourceGroup(next))?.methods[0].format ?? null);
    } else {
      setMethod(null);
    }
  };

  useEffect(() => {
    void importMetadata?.init();
  }, [importMetadata]);

  // `updateKdbxControls`: leaving KDBX clears its password and key file. Vendor sub-forms are
  // added on init and removed on destroy, so a re-shown one starts fresh. (State adjusted during
  // render when the shown branch changes.)
  const [previousView, setPreviousView] = useState({ format, branch, showKeeper });
  if (
    previousView.format !== format ||
    previousView.branch !== branch ||
    previousView.showKeeper !== showKeeper
  ) {
    setPreviousView({ format, branch, showKeeper });
    if (format !== "keepasskdbx") {
      setKdbxPassword("");
      setKeyFile(null);
      setShowKeyFile(false);
    }
    if (branch !== "lastpass") {
      setLastPassEmail("");
      setLastPassIncludeShared(false);
      setLastPassError(undefined);
    }
    if (branch !== "chrome") {
      setChromeProfile("");
      setChromeError(undefined);
    }
    if (branch !== "onepassword") {
      setOnePasswordEmail("");
      setOnePasswordSubdomain("my");
      setOnePasswordDomain("Global");
      setOnePasswordRejection(undefined);
    }
    if (!showKeeper) {
      setKeeperMethod(defaultKeeperImportMethod(platformUtils));
      setKeeperEmail("");
      setKeeperRegion(KeeperRegion.Us);
      setKeeperError(undefined);
    }
  }

  useEffect(() => onLoadingChange?.(loading), [loading, onLoadingChange]);
  useEffect(() => onDisabledChange?.(blocked), [blocked, onDisabledChange]);

  // -------------------------------------------------------------------------------------------
  // Control state
  // -------------------------------------------------------------------------------------------

  const sourceControl = useControlState({
    value: source,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });
  const kdbxPasswordValidator: ValidatorFn = ({ value }) =>
    ((value as string) ?? "").length > 0
      ? null
      : { invalidMasterPassword: { message: t("invalidMasterPassword") } };
  const kdbxPasswordControl = useControlState({
    value: kdbxPassword,
    validators: [kdbxPasswordValidator],
    disabled: branch !== "kdbx",
    touchAllVersion: touchAll,
  });
  const lastPassEmailControl = useControlState({
    value: lastPassEmail,
    validators: [...lastPassEmailValidators, externalError(lastPassError)],
    disabled: branch !== "lastpass",
    touchAllVersion: touchAll,
  });
  const chromeProfileControl = useControlState({
    value: chromeProfile,
    validators: [Validators.required, externalError(chromeError)],
    disabled: branch !== "chrome",
    touchAllVersion: touchAll,
  });
  const keeperEmailControl = useControlState({
    value: keeperEmail,
    validators: [Validators.required, Validators.email, externalError(keeperError)],
    disabled: !showKeeper || keeperMethod !== "direct" || !keeperDirectSupported,
    touchAllVersion: touchAll,
  });
  const keeperEmailTouched = keeperEmailControl.markAsTouched;
  const onePasswordRejectionValidator =
    (control: OnePasswordRejection["control"]): ValidatorFn =>
    ({ value }) =>
      onePasswordRejection?.control === control && value === onePasswordRejection.value
        ? { rejected: { message: onePasswordRejection.message } }
        : null;
  const onePasswordEmailControl = useControlState({
    value: onePasswordEmail,
    validators: [
      requiredWithMessage(t("emailIsRequired")),
      Validators.required,
      trimmedEmailWithMessage(t("enterValidEmailAddress")),
      onePasswordRejectionValidator("email"),
    ],
    disabled: branch !== "onepassword",
    touchAllVersion: touchAll,
  });
  const onePasswordSubdomainControl = useControlState({
    value: onePasswordSubdomain,
    validators: [
      requiredWithMessage(t("signInAddressIsRequired")),
      Validators.required,
      subdomainWithMessage(t("enterValidSignInAddress")),
      onePasswordRejectionValidator("subdomain"),
    ],
    disabled: branch !== "onepassword",
    touchAllVersion: touchAll,
  });
  const markOnePasswordEmailTouched = onePasswordEmailControl.markAsTouched;
  const markOnePasswordSubdomainTouched = onePasswordSubdomainControl.markAsTouched;

  // -------------------------------------------------------------------------------------------
  // Import paths
  // -------------------------------------------------------------------------------------------

  /**
   * Angular opens the result dialog first, then syncs, then emits `onSuccessfulImport`. The
   * file/paste path (`doImport`) does not await the sync; the SDK and 1Password paths do, and a
   * failing awaited sync lands in their catch, which opens the error dialog.
   */
  const finish = async (
    completion: ImportCompletion,
    { awaitSync, beforeSync }: { awaitSync: boolean; beforeSync?: () => void },
  ) => {
    onResult?.(completion);
    beforeSync?.();
    if (awaitSync) {
      try {
        await sync.fullSync(true);
      } catch (error) {
        onError(error);
        log.error(error);
        return;
      }
    } else {
      void sync.fullSync(true).catch((error: unknown) => log.error(error));
    }
    await onComplete(completion, effectiveOrganizationId);
  };

  const validateImport = async (): Promise<boolean> => {
    const isImportingToMyItems =
      target != null && "type" in target && target.type === CollectionTypes.DefaultUserCollection;
    if (organization && !isImportingToMyItems) {
      const confirmed = await dialogs.openSimpleDialog({
        title: { key: "warning" },
        content: { key: "importWarning", placeholders: [organization.name] },
        type: "warning",
      });
      if (!confirmed) return false;
    }
    if (context.policy && effectiveOrganizationId == null) {
      toast.showToast({
        variant: "error",
        title: undefined,
        message: t("personalOwnershipPolicyInEffectImports"),
      });
      return false;
    }
    return true;
  };

  const doImport = async (importFunc: () => Promise<ImportResult>) => {
    let result: ImportResult;
    try {
      result = await importFunc();
    } catch (error) {
      onError(error);
      log.error(error);
      return;
    }
    await finish({ kind: "imported", result }, { awaitSync: false });
  };

  // Factory only exposes "keeper"; csv/json variants are picked from the Keeper Method dropdown.
  const resolveKeeperFileImporter = (): Importer => {
    let keeperImporter: Importer;
    switch (keeperMethod) {
      case "csv":
        keeperImporter = new KeeperCsvImporter(configService);
        break;
      case "json":
        keeperImporter = new KeeperJsonImporter(configService);
        break;
      default:
        throw new Error(`Unsupported Keeper method for file import: ${keeperMethod}`);
    }
    keeperImporter.organizationId = effectiveOrganizationId as OrganizationId;
    return keeperImporter;
  };

  const collectSdkCredentials = async (
    kind: CredentialKind | undefined,
  ): Promise<SdkImportCredentials | null> => {
    switch (kind) {
      case CredentialKind.none:
        return { kind: "none" };
      case CredentialKind.password: {
        const password = await requestPassword();
        return password == null ? null : { kind: "password", password };
      }
      case CredentialKind.passwordWithKeyFile:
        return {
          kind: "passwordWithKeyFile",
          password: kdbxPassword,
          keyFile: keyFile ? new Uint8Array(await keyFile.arrayBuffer()) : null,
        };
      default:
        return null;
    }
  };

  const performSdkImport = async (sdkFormat: ImportType) => {
    if (!(await validateImport())) return;
    const fileBytes = file == null ? null : new Uint8Array(await file.arrayBuffer());
    if (fileBytes == null || fileBytes.length === 0) {
      toast.showToast({ variant: "error", title: t("errorOccurred"), message: t("selectFile") });
      return;
    }
    const credentials = await collectSdkCredentials(selectedImportOption?.sdk?.credentialKind);
    if (credentials == null) return;
    let summary;
    try {
      summary = await importer.importWithSdk(
        sdkFormat,
        fileBytes,
        credentials,
        effectiveOrganizationId,
        target,
        canAccessImportExport,
      );
    } catch (error) {
      const messageKey = importer.sdkErrorMessageKey(sdkFormat, error);
      onError(messageKey != null ? new Error(t(messageKey)) : error);
      log.error(error);
      return;
    }
    await finish({ kind: "sdk", summary }, { awaitSync: true });
  };

  const performImport = async (importFormat: ImportType, contentsOverride?: string) => {
    if (selectedImportOption?.sdk != null) {
      await performSdkImport(importFormat);
      return;
    }
    if (!(await validateImport())) return;

    const parser = isKeeperFormat
      ? resolveKeeperFileImporter()
      : importer.getImporter(
          importFormat,
          // Angular returns `dialog.closed` as is, so a cancelled prompt yields `undefined`.
          async () => (await requestPassword()) as string,
          effectiveOrganizationId,
        );
    if (parser == null) {
      toast.showToast({ variant: "error", title: t("errorOccurred"), message: t("selectFormat") });
      return;
    }

    let contents = contentsOverride ?? fileContents;
    if (file != null) {
      try {
        const content = await readImportFileContents(importFormat, file);
        if (content != null) contents = content;
      } catch (error) {
        log.error(error);
      }
    }
    if (contents == null || contents === "") {
      toast.showToast({ variant: "error", title: t("errorOccurred"), message: t("selectFile") });
      return;
    }

    await doImport(() =>
      importer.import(parser, contents, effectiveOrganizationId, target, canAccessImportExport),
    );
  };

  const performDirectImport = async (result: ImportResult) => {
    if (!(await validateImport())) return;
    await doImport(() =>
      importer.importImportResult(result, effectiveOrganizationId, target, canAccessImportExport),
    );
  };

  /** `ImportKeeperComponent.submitDirect`. */
  const submitKeeperDirect = async () => {
    if (keeperMethod !== "direct") return;
    if (keeperEmailControl.state.status === "INVALID") return;
    setKeeperImporting(true);
    setKeeperError(undefined);
    try {
      const { result, errors } = await keeperController.handleImport(
        keeperEmail,
        keeperRegion,
        effectiveOrganizationId,
      );
      setKeeperImporting(false);
      const { needsConfirmation, canImport } = keeperImportGate(result, errors);
      let submitResult = true;
      if (needsConfirmation) {
        const dialog = dialogs.open<boolean, PartialImportDialogData>(PartialImportDialog, {
          data: { errors, canImport },
        });
        submitResult = shouldSubmitAfterDialog(canImport, await firstValueFrom(dialog.closed));
      }
      if (submitResult) {
        // `importCompleted.emit(...)`: the parent's handler is not awaited.
        void performDirectImport(result);
      }
    } catch (error) {
      log.error(`Keeper importer error: ${error}`);
      setKeeperError(t(keeperValidationErrorI18nKey(error)));
      keeperEmailTouched();
    } finally {
      setKeeperImporting(false);
    }
  };

  const showOnePasswordResult = async (summary: OnePasswordImportSummary) => {
    const skipped = summary.skipped_vaults.length + summary.skipped_items.length;
    await finish(
      { kind: "sdk", summary: summary.imported },
      {
        awaitSync: true,
        beforeSync: () => {
          if (skipped > 0) {
            toast.showToast({
              variant: "warning",
              title: undefined,
              message: t("onePasswordPartialImport", skipped.toString()),
            });
          }
        },
      },
    );
  };

  const rejectOnePassword = (control: OnePasswordRejection["control"], message: string) => {
    setOnePasswordRejection({
      control,
      value: control === "email" ? onePasswordEmail : onePasswordSubdomain,
      message,
    });
    if (control === "email") markOnePasswordEmailTouched();
    else markOnePasswordSubdomainTouched();
  };

  /** `performOnePasswordImport` + `ImportOnePasswordComponent.submitDirect`. */
  const performOnePasswordImport = async () => {
    if (onePasswordImportRunning.current) return;
    onePasswordImportRunning.current = true;
    try {
      if (effectiveOrganizationId && !target && !canAccessImportExport) {
        toast.showToast({
          variant: "error",
          title: undefined,
          message: t("importUnassignedItemsError"),
        });
        return;
      }
      if (!(await validateImport())) return;

      const onePasswordAccount = {
        email: onePasswordEmail.trim(),
        subdomain: onePasswordSubdomain.trim(),
        domain: onePasswordDomain,
      };
      let summary: OnePasswordImportSummary | undefined;
      try {
        if (!(await onePasswordSignsInWithPassword(importer, onePasswordAccount))) {
          rejectOnePassword("email", t("onePasswordOnlyPasswordLoginTryAgain"));
          return;
        }
        summary = await runOnePasswordImport(
          dialogs,
          importer,
          t,
          onePasswordAccount,
          effectiveOrganizationId,
          target,
          canAccessImportExport,
        );
      } catch (error) {
        log.error(`1Password importer error: ${onePasswordErrorLogName(error)}`);
        const { field, message } = describeOnePasswordError(error, t);
        if (field === "email" || field === "signInAddress") {
          rejectOnePassword(field === "email" ? "email" : "subdomain", message);
        } else {
          toast.showToast({ variant: "error", message });
        }
        return;
      }
      if (summary != null) await showOnePasswordResult(summary);
    } catch (error) {
      log.error(error);
    } finally {
      onePasswordImportRunning.current = false;
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (blocked || loading) return;

    // `formGroup.invalid`: the synchronous validators of every control that is rendered.
    const invalid =
      sourceControl.state.status === "INVALID" ||
      format == null ||
      kdbxPasswordControl.state.status === "INVALID" ||
      (branch === "lastpass" &&
        lastPassEmailValidators.some((validator) => validator({ value: lastPassEmail }) != null)) ||
      (branch === "chrome" && !chromeProfile) ||
      (showKeeper &&
        keeperMethod === "direct" &&
        keeperDirectSupported &&
        (Validators.required({ value: keeperEmail }) != null ||
          Validators.email({ value: keeperEmail }) != null)) ||
      onePasswordEmailControl.state.status === "INVALID" ||
      onePasswordSubdomainControl.state.status === "INVALID";
    if (invalid || format == null) {
      // `formGroup.markAllAsTouched()` only when the form is invalid.
      setTouchAll((value) => value + 1);
      return;
    }

    // 1Password's prompts show the import's progress, so the form is not left busy behind them.
    if (branch === "onepassword") {
      void performOnePasswordImport();
      return;
    }

    setLoading(true);
    try {
      // Async validators (`updateOn: "submit"`) of the LastPass and Chrome sub-forms.
      let contentsOverride: string | undefined;
      if (branch === "lastpass") {
        setLastPassError(undefined);
        setLastPassPending(true);
        try {
          contentsOverride = await lastPassDirectImport.handleImport(
            lastPassEmail,
            lastPassIncludeShared,
            createLastPassDialogSession(dialogs, t),
          );
          setFileContents(contentsOverride);
        } catch (error) {
          log.error(`LP importer error: ${error}`);
          setLastPassError(t(lastPassValidationErrorI18nKey(error)));
          return;
        } finally {
          setLastPassPending(false);
        }
      } else if (branch === "chrome") {
        setChromeError(undefined);
        if (onImportFromBrowser == null) return;
        const loaded = await loadChromiumCsv(onImportFromBrowser, format, chromeProfile, t, log);
        if ("error" in loaded) {
          setChromeError(loaded.error);
          return;
        }
        contentsOverride = loaded.csv;
        setFileContents(loaded.csv);
      }

      // Keeper direct runs its own login flow; csv/json fall through to the file import.
      if (isKeeperFormat && keeperMethod === "direct") {
        await submitKeeperDirect();
        return;
      }

      await performImport(format, contentsOverride);
    } catch (error) {
      // Errors thrown outside the import's own try reach `bitSubmit` in Angular, which logs them
      // and shows them through ValidationService instead of opening the error dialog.
      log.error(`Async submit exception: ${error}`);
      validationService?.showError(error);
    } finally {
      setLoading(false);
    }
  };

  const chooseOrganization = (value: string | null | undefined) => {
    setOrganizationId(value ?? "myVault");
    setTargetId("");
    // A manual vault change happens after the initial default-organization selection.
    setDefaultCollectionApplied(true);
  };

  const fileFields = (
    <>
      <FileUpload
        id="import_input_file"
        label={<Label>{t("selectImportFile")}</Label>}
        accept={fileInputAcceptHint ?? ""}
        value={file}
        onChange={setFile}
        disabled={blocked}
      />
      <FormField
        disableMargin
        label={t("orCopyPasteFileContents")}
        controlId="import_textarea_fileContents"
      >
        <Input
          as="textarea"
          disabled={blocked}
          value={fileContents}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
            setFileContents(event.target.value)
          }
        />
      </FormField>
    </>
  );

  return (
    <>
      {isCardTypeRestricted && (
        <Callout title={t("restrictCardTypeImport")} type="info">
          {t("restrictCardTypeImportDesc")}
        </Callout>
      )}
      <form noValidate onSubmit={(event) => void submit(event)} id="import_form_importForm">
        <Section>
          <SectionHeader>
            {/* Angular's `bitTypography="h5"` isn't active here (no TypographyModule), so the
                global h2 style applies; kept for parity. */}
            <h2 className="tw-font-medium">{t("destination")}</h2>
          </SectionHeader>
          <Card>
            {!fixedOrganizationId && (
              <FormField label={t("vault")}>
                <Select
                  value={selectedOrganizationId}
                  onChange={chooseOrganization}
                  disabled={blocked}
                >
                  {!context.policy && (
                    <SelectOption value="myVault" label={t("myVault")} icon="bwi-user" />
                  )}
                  {availableOrganizations.map((item) => (
                    <SelectOption
                      key={item.id}
                      value={item.id}
                      label={item.name}
                      icon="bwi-business"
                    />
                  ))}
                </Select>
              </FormField>
            )}
            <FormField
              label={
                effectiveOrganizationId
                  ? t(vfo1Enabled ? "sharedFolder" : "collection")
                  : t(vfo1Enabled ? "myFolders" : "folder")
              }
              hint={
                vfo1Enabled ? undefined : (
                  <Hint>
                    {t(
                      effectiveOrganizationId
                        ? "importTargetHintCollection"
                        : "importTargetHintFolder",
                    )}
                  </Hint>
                )
              }
              disableMargin
            >
              <Select
                value={effectiveTargetId}
                onChange={(value) => setTargetId(value ?? "")}
                disabled={blocked}
                className={effectiveTargetId === "" ? "[&_.ng-value]:tw-text-fg-body-subtle" : ""}
              >
                <SelectOption value="" label={t("selectPlaceholder")} />
                {availableTargets.map((item) => (
                  <SelectOption
                    key={item.id}
                    value={item.id!}
                    label={item.name}
                    icon={
                      effectiveOrganizationId
                        ? "type" in item && item.type === CollectionTypes.DefaultUserCollection
                          ? "bwi-user"
                          : vfo1Enabled
                            ? "bwi-shared-folder"
                            : "bwi-collection-shared"
                        : "bwi-folder"
                    }
                  />
                ))}
              </Select>
            </FormField>
          </Card>
        </Section>
        <Section>
          <SectionHeader>
            {/* Angular's `bitTypography="h5"` isn't active here (no TypographyModule), so the
                global h2 style applies; kept for parity. */}
            <h2 className="tw-font-medium">{t("data")}</h2>
          </SectionHeader>
          <Card>
            <FormField
              className="@2xl:tw-w-1/2"
              label={t("fileFormat")}
              control={sourceControl.state}
            >
              <Select
                value={source}
                onChange={chooseSource}
                onBlur={sourceControl.markAsTouched}
                disabled={blocked}
              >
                <SelectOption value="" label={`-- ${t("select")} --`} />
                <SelectOption value="-" label={t("commonImportFormats")} disabled />
                {featuredSources.map((item) => (
                  <SelectOption key={item.id} value={item.id} label={item.name} />
                ))}
                {regularSources.length > 0 && (
                  <SelectOption value="-" label="--------------------------------------" disabled />
                )}
                {regularSources.map((item) => (
                  <SelectOption key={item.id} value={item.id} label={item.name} />
                ))}
              </Select>
            </FormField>
            {format && (
              <Callout
                type="info"
                title={
                  instructionTitleName ? t("instructionsFor", instructionTitleName) : undefined
                }
              >
                {selectedImportOption?.instructionKey && t(selectedImportOption.instructionKey)}
                {selectedImportOption?.instructionLink && (
                  <>
                    {" "}
                    {t("importHelpCenterInstructions", selectedImportOption.sourceName)}{" "}
                    <Link
                      linkType="primary"
                      target="_blank"
                      rel="noreferrer"
                      href={selectedImportOption.instructionLink}
                      endIcon="bwi-external-link"
                    >
                      {t("importHelpCenterLinkText")}
                    </Link>
                    .
                  </>
                )}
                {showLastPassToggle && (
                  <FormControlGroup
                    as="bit-radio-group"
                    disabled={blocked}
                    value={lastPassType}
                    onChange={(value) => setLastPassType(value as "csv" | "direct")}
                  >
                    <RadioButton
                      className="tw-block"
                      id="import_bit-radio-button_lp-direct"
                      value="direct"
                      label={t("importDirectlyFromLastPass")}
                    />
                    <RadioButton
                      className="tw-block"
                      id="import_bit-radio-button_lp-csv"
                      value="csv"
                      label={t("importFromCSV")}
                    />
                  </FormControlGroup>
                )}
                {format === "zohovaultcsv" && (
                  <>
                    {t("importZohoInstructions")} <code>zoho_export.csv</code>.
                  </>
                )}
                {format === "gnomejson" && (
                  <>
                    {t("importGnomeInstructionsIntro")}{" "}
                    <Link
                      linkType="primary"
                      target="_blank"
                      rel="noreferrer"
                      href="https://github.com/spookylukey/gnome-keyring-import-export"
                    >
                      {t("importGnomeInstructionsLinkText")}
                    </Link>{" "}
                    {t("importGnomeInstructionsScriptLabel")} <code>pw_helper.py</code>
                    {t("importGnomeInstructionsRunTerminal")}{" "}
                    <code>chmod +rx Desktop/pw_helper.py</code>{" "}
                    {t("importGnomeInstructionsAndThen")}{" "}
                    <code>python Desktop/pw_helper.py export Desktop/my_passwords.json</code>
                    {t("importGnomeInstructionsUploadResult")} <code>my_passwords.json</code>{" "}
                    {t("importGnomeInstructionsFileHere")}
                  </>
                )}
                {browserImporterAvailable && (
                  <FormControlGroup
                    as="bit-radio-group"
                    disabled={blocked}
                    value={chromiumLoader}
                    onChange={(value) => setChromiumLoader(value as DataLoader)}
                  >
                    <RadioButton
                      className="tw-block"
                      id="import_bit-radio-button_chrome-browser"
                      value={Loader.chromium}
                      label={t("importDirectlyFromBrowser")}
                    />
                    <RadioButton
                      className="tw-block"
                      id="import_bit-radio-button_chrome-file"
                      value={Loader.file}
                      label={t("importFromCSV")}
                    />
                  </FormControlGroup>
                )}
              </Callout>
            )}
            {selectedSourceGroup && (
              <FormField
                className="@2xl:tw-w-1/2"
                label={t("method")}
                hint={selectedMethodHint ? <Hint>{t(selectedMethodHint)}</Hint> : undefined}
              >
                <Select
                  id="import_bit-select_method"
                  disabled={blocked}
                  value={method}
                  onChange={(value) => {
                    if (value) setMethod(value);
                  }}
                >
                  {selectedSourceGroup.methods.map((item) => (
                    <SelectOption
                      key={item.format}
                      value={item.format}
                      label={item.translate ? t(item.label) : item.label}
                    />
                  ))}
                </Select>
              </FormField>
            )}
            {branch === "onepassword" && (
              <OnePasswordFields
                email={onePasswordEmail}
                onEmailChange={setOnePasswordEmail}
                emailControl={onePasswordEmailControl.state}
                subdomain={onePasswordSubdomain}
                onSubdomainChange={setOnePasswordSubdomain}
                subdomainControl={onePasswordSubdomainControl.state}
                domain={onePasswordDomain}
                onDomainChange={setOnePasswordDomain}
              />
            )}
            {branch === "lastpass" && (
              <LastPassFields
                email={lastPassEmail}
                onEmailChange={setLastPassEmail}
                includeSharedFolders={lastPassIncludeShared}
                onIncludeSharedFoldersChange={setLastPassIncludeShared}
                control={lastPassEmailControl.state}
                importing={lastPassPending}
              />
            )}
            {branch === "chrome" && format != null && (
              <ChromeFields
                format={format}
                profile={chromeProfile}
                onProfileChange={setChromeProfile}
                control={chromeProfileControl.state}
                onLoadProfilesFromBrowser={onLoadProfilesFromBrowser}
                onError={(message) =>
                  toast.showToast({ variant: "error", title: t("errorOccurred"), message })
                }
              />
            )}
            {branch === "kdbx" && (
              <>
                <FormField
                  label={t("keePassMasterPassword")}
                  control={kdbxPasswordControl.state}
                  controlId="import_input_kdbxPassword"
                  suffix={<PasswordInputToggle />}
                >
                  <Input
                    type="password"
                    required
                    disabled={blocked}
                    // `appInputVerbatim`
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="none"
                    spellCheck={false}
                    inputMode={"verbatim" as never}
                    value={kdbxPassword}
                    onBlur={kdbxPasswordControl.markAsTouched}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      setKdbxPassword(event.currentTarget.value)
                    }
                  />
                </FormField>
                {showKeyFile ? (
                  <FileUpload
                    id="import_input_keyFile"
                    label={<Label>{t("keyFileUpload")}</Label>}
                    value={keyFile}
                    onChange={setKeyFile}
                    disabled={blocked}
                  />
                ) : (
                  <Link
                    as="button"
                    type="button"
                    linkType="primary"
                    startIcon="bwi-plus"
                    id="import_button_addKeyFile"
                    className="tw-mb-6 tw-block"
                    disabled={blocked}
                    onClick={() => setShowKeyFile(true)}
                  >
                    {t("addKeyFile")}
                  </Link>
                )}
                <FileUpload
                  id="import_input_file"
                  label={<Label>{t("kdbxFileUpload")}</Label>}
                  hint={<Hint>{t("acceptedFormatsKdbx")}</Hint>}
                  accept={fileInputAcceptHint ?? ""}
                  value={file}
                  onChange={setFile}
                  disabled={blocked}
                />
              </>
            )}
            {branch === "file" && (
              <>
                {isKeeperFormat && (
                  <KeeperFields
                    methods={keeperMethods}
                    method={keeperMethod}
                    onMethodChange={setKeeperMethod}
                    email={keeperEmail}
                    onEmailChange={setKeeperEmail}
                    emailControl={keeperEmailControl.state}
                    region={keeperRegion}
                    onRegionChange={setKeeperRegion}
                    importing={keeperImporting}
                  />
                )}
                {(!isKeeperFormat || keeperMethod !== "direct") && fileFields}
              </>
            )}
            {!embedded && (
              <Button type="submit" loading={loading} disabled={blocked}>
                {t("importData")}
              </Button>
            )}
          </Card>
        </Section>
      </form>
    </>
  );
}
