import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  combineLatest,
  filter,
  firstValueFrom,
  lastValueFrom,
  switchMap,
  of,
  map,
  tap,
} from "rxjs";

import { DialogService as AngularDialogService } from "@bitwarden/components";
import { NudgesService, NudgeType } from "@bitwarden/angular/vault";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { SendView } from "@bitwarden/common/tools/send/models/view/send.view";
import { SendApiService } from "@bitwarden/common/tools/send/services/send-api.service.abstraction";
import { SendDecryptionService } from "@bitwarden/common/tools/send/services/send-decryption.service";
import { SendService } from "@bitwarden/common/tools/send/services/send.service.abstraction";
import { SendFilterType } from "@bitwarden/common/tools/send/types/send-filter-type";
import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import { I18nKeyOrLiteral } from "@bitwarden/common/tools/types";
import { isI18nKey } from "@bitwarden/common/tools/util";
import { SendId } from "@bitwarden/common/types/guid";
import {
  Button,
  Callout,
  Card,
  ColorPassword,
  Container,
  Dialog,
  DialogRef,
  DialogService,
  FormField,
  IconButton,
  Link,
  Select,
  SelectOption,
  ToastService,
  Toggle,
  ToggleGroup,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import {
  AlgorithmMetadata,
  Algorithm,
  CredentialAlgorithm,
  CredentialGeneratorService,
  CredentialPreference,
  GenerateRequest,
  GeneratedCredential,
  isForwarderExtensionId,
} from "@bitwarden/generator-core";
import { GeneratorHistoryService } from "@bitwarden/generator-history";
import {
  DefaultSendFormConfigService,
  SendAddEditDialogComponent,
  SendFormService,
  SendItemDialogResult,
  SendItemsService,
  SendListFiltersService,
  SendPolicyService,
} from "@bitwarden/send-ui";

import { registerUnsavedSendEditsHandler } from "../../app/tools/guards/unsaved-send-edits-handler";

import { GeneratorSettings } from "./generator-settings";
import {
  openUnsavedEditsDialog,
  SendAddEditDrawer,
  SendDrawerData,
  SendSuccessDrawer,
} from "./send-drawer";
import { generateOnce } from "./generate-once";
import { NewSendDropdown, SendList } from "./sends-list";
import { SendFormStore } from "./send-form-store";
import { WebHeader } from "../web-header";

function algorithmKey(id: CredentialAlgorithm): string {
  return typeof id === "string" ? id : JSON.stringify(id);
}

function settingsSource(id: CredentialAlgorithm): string {
  if (id === Algorithm.plusAddress) return "subaddress settings";
  return `${algorithmKey(id)} settings`;
}

const IDENTIFIER = "identifier";
const FORWARDER = "forwarder";
const NONE_SELECTED = "none";

type GeneratorNavigation = {
  accountId: string;
  root?: string;
  identifier?: string;
  forwarder?: string;
};

function translateGenerator(value: I18nKeyOrLiteral, i18n: I18nService): string {
  return isI18nKey(value) ? i18n.t(value) : value.literal;
}

type GeneratorHistoryData = { account: Account };

function GeneratorNudge({ account }: { account: Account }) {
  const { t } = useI18n();
  const nudges = useService(NudgesService);
  const show$ = useMemo(
    () => nudges.showNudgeSpotlight$(NudgeType.GeneratorNudgeStatus, account.id),
    [account.id, nudges],
  );
  const show = useObservable(show$, false);
  if (!show) return null;
  return (
    <div className="tw-mb-4">
      <Callout
        title={t("generatorNudgeTitle")}
        icon={null}
        onDismiss={() => void nudges.dismissNudge(NudgeType.GeneratorNudgeStatus, account.id)}
      >
        <span className="tw-text-main tw-mb-0 tw-block">
          <span className="tw-sr-only">{t("generatorNudgeBodyAria")}</span>
          <span aria-hidden="true">
            {t("generatorNudgeBodyOne")} <i className="bwi bwi-generate" />{" "}
            {t("generatorNudgeBodyTwo")}
          </span>
        </span>
      </Callout>
    </div>
  );
}

function GeneratorHistoryDialog() {
  const { t } = useI18n();
  const { account } = useDialogData<GeneratorHistoryData>();
  const ref = useDialogRef();
  const history = useService(GeneratorHistoryService);
  const dialogs = useService(DialogService);
  const credentials$ = useMemo(() => history.credentials$(account.id), [account.id, history]);
  const credentials = useObservable(credentials$, []);
  return (
    <Dialog
      title={t("generatorHistory")}
      footer={
        <>
          <Button
            type="button"
            onClick={() => {
              void ref.close();
            }}
          >
            {t("close")}
          </Button>
          <Button
            type="button"
            buttonType="danger"
            disabled={credentials.length === 0}
            onClick={async () => {
              const confirmed = await dialogs.openSimpleDialog({
                title: { key: "clearGeneratorHistoryTitle" },
                content: { key: "clearGeneratorHistoryDescription" },
                type: "warning",
                acceptButtonText: { key: "clearHistory" },
              });
              if (confirmed) await history.clear(account.id);
            }}
          >
            {t("clearHistory")}
          </Button>
        </>
      }
    >
      {credentials.length === 0 ? (
        <p>{t("noPasswordsInList")}</p>
      ) : (
        <ul className="tw-list-none tw-m-0 tw-p-0">
          {credentials.map((entry) => (
            <li
              key={`${entry.generationDate.valueOf()}:${entry.credential}`}
              className="tw-border-0 tw-border-b tw-border-solid tw-border-border-base tw-py-3"
            >
              <ColorPassword password={entry.credential} />
              <div className="tw-text-sm tw-text-muted">
                {entry.generationDate.toLocaleString()}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

export function GeneratorPage() {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const generator = useService(CredentialGeneratorService);
  const accounts = useService(AccountService);
  const history = useService(GeneratorHistoryService);
  const dialogs = useService(DialogService);
  const platform = useService(PlatformUtilsService);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const account = useObservable(accounts.activeAccount$, null);
  const [navigation, setNavigation] = useState<GeneratorNavigation>({ accountId: "" });
  const [generated, setGenerated] = useState<GeneratedCredential | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [loading, setLoading] = useState(false);
  const account$ = useMemo(
    () => accounts.activeAccount$.pipe(filter((value): value is Account => value != null)),
    [accounts],
  );
  const passwordAlgorithms$ = useMemo(
    () =>
      generator
        .algorithms$("password", { account$ })
        .pipe(map((values) => [...values].sort((a, b) => a.weight - b.weight))),
    [account$, generator],
  );
  const identifierAlgorithms$ = useMemo(
    () =>
      combineLatest([
        generator.algorithms$("username", { account$ }),
        generator.algorithms$("email", { account$ }),
      ]).pipe(
        map(([username, email]) => [...username, ...email].sort((a, b) => a.weight - b.weight)),
      ),
    [account$, generator],
  );
  const passwordAlgorithms = useObservable<AlgorithmMetadata[]>(passwordAlgorithms$, []);
  const identifierAlgorithms = useObservable<AlgorithmMetadata[]>(identifierAlgorithms$, []);
  const nonForwarderAlgorithms = identifierAlgorithms.filter(
    (candidate) => !isForwarderExtensionId(candidate.id),
  );
  const forwarderAlgorithms = identifierAlgorithms.filter((candidate) =>
    isForwarderExtensionId(candidate.id),
  );
  const preferencesSubject = useMemo(
    () => generator.preferences({ account$ }),
    [account$, generator],
  );
  const preferences = useObservable<CredentialPreference | null>(preferencesSubject, null);
  const currentNavigation = navigation.accountId === account?.id ? navigation : undefined;
  const preferredIdentifier = preferences
    ? preferences.email.updated > preferences.username.updated
      ? preferences.email
      : preferences.username
    : null;
  const preferredIdentifierIsForwarder = preferredIdentifier
    ? isForwarderExtensionId(preferredIdentifier.algorithm)
    : false;
  const preferredRoot =
    preferences && preferredIdentifier && preferredIdentifier.updated > preferences.password.updated
      ? IDENTIFIER
      : preferences
        ? algorithmKey(preferences.password.algorithm)
        : algorithmKey(passwordAlgorithms[0]?.id ?? Algorithm.password);
  const rootSelection = currentNavigation?.root ?? preferredRoot;
  const identifierSelection =
    currentNavigation?.identifier ??
    (preferredIdentifierIsForwarder
      ? FORWARDER
      : preferredIdentifier
        ? algorithmKey(preferredIdentifier.algorithm)
        : algorithmKey(nonForwarderAlgorithms[0]?.id ?? Algorithm.username));
  const forwarderSelection =
    currentNavigation?.forwarder ??
    (preferredIdentifierIsForwarder && preferredIdentifier
      ? algorithmKey(preferredIdentifier.algorithm)
      : NONE_SELECTED);
  const selected =
    rootSelection !== IDENTIFIER
      ? passwordAlgorithms.find((candidate) => algorithmKey(candidate.id) === rootSelection)
      : identifierSelection !== FORWARDER
        ? nonForwarderAlgorithms.find(
            (candidate) => algorithmKey(candidate.id) === identifierSelection,
          )
        : forwarderAlgorithms.find(
            (candidate) => algorithmKey(candidate.id) === forwarderSelection,
          );
  const generate = async (source = "user request") => {
    if (!selected || !account) return;
    setLoading(true);
    try {
      const value = await generateOnce(
        generator,
        { algorithm: selected.id, source } satisfies GenerateRequest,
        account$,
      );
      setGenerated(value);
      if (source === "user request") {
        setAnnouncement(translateGenerator(selected.i18nKeys.credentialGenerated, i18n));
      }
      await history.track(
        account.id,
        value.credential,
        value.category,
        value.generationDate,
        typeof selected.id === "string" ? selected.id : undefined,
      );
    } catch (error) {
      if (typeof error === "string") toast.showToast({ variant: "error", message: error });
      else log.error(error);
    } finally {
      setLoading(false);
    }
  };
  const generateForEffect = useEffectEvent(generate);
  const selectedKey = selected ? algorithmKey(selected.id) : null;

  useEffect(() => {
    const timer = setTimeout(() => {
      if (selected?.capabilities.autogenerate) void generateForEffect("autogenerate");
      else setGenerated(null);
    });
    return () => clearTimeout(timer);
  }, [selected?.capabilities.autogenerate, selectedKey]);

  const storePreference = (algorithm: AlgorithmMetadata | undefined) => {
    if (!algorithm || !preferences) return;
    preferencesSubject.next({
      ...preferences,
      [algorithm.type]: {
        algorithm: algorithm.id,
        updated: new Date(),
      },
    });
  };
  const selectRoot = (value: string) => {
    if (!account) return;
    setNavigation((current) => ({
      ...(current.accountId === account.id ? current : { accountId: account.id }),
      accountId: account.id,
      root: value,
    }));
    if (value !== IDENTIFIER) {
      storePreference(passwordAlgorithms.find((candidate) => algorithmKey(candidate.id) === value));
    }
  };
  const selectIdentifier = (value: string | null) => {
    if (!account || !value) return;
    setNavigation((current) => ({
      ...(current.accountId === account.id ? current : { accountId: account.id }),
      accountId: account.id,
      identifier: value,
    }));
    if (value !== FORWARDER) {
      storePreference(
        nonForwarderAlgorithms.find((candidate) => algorithmKey(candidate.id) === value),
      );
    }
  };
  const selectForwarder = (value: string | null) => {
    if (!account || !value) return;
    setNavigation((current) => ({
      ...(current.accountId === account.id ? current : { accountId: account.id }),
      accountId: account.id,
      forwarder: value,
    }));
    if (value !== NONE_SELECTED) {
      storePreference(
        forwarderAlgorithms.find((candidate) => algorithmKey(candidate.id) === value),
      );
    }
  };
  return (
    <>
      <WebHeader title={t("generator")} />
      <Container>
        <ToggleGroup
          selected={rootSelection}
          onSelectedChange={selectRoot}
          fullWidth
          label={t("type")}
          className="tw-mb-4"
        >
          {passwordAlgorithms.map((candidate) => (
            <Toggle key={algorithmKey(candidate.id)} value={algorithmKey(candidate.id)}>
              {translateGenerator(candidate.i18nKeys.name, i18n)}
            </Toggle>
          ))}
          <Toggle value={IDENTIFIER}>{t("username")}</Toggle>
        </ToggleGroup>
        {account && <GeneratorNudge account={account} />}
        <Card className="tw-flex tw-justify-between tw-mb-4">
          <div className="tw-min-w-0 tw-grow tw-flex tw-flex-col tw-justify-center tw-font-mono">
            {generated ? (
              <>
                <ColorPassword password={generated.credential} />
                {selected?.id === Algorithm.passphrase && (
                  <p className="tw-mb-0 tw-mt-2 tw-text-sm tw-text-muted">
                    {t("length")}: {generated.credential.length}
                  </p>
                )}
              </>
            ) : (
              <ColorPassword password="-" />
            )}
          </div>
          <div className="tw-flex tw-gap-1">
            <IconButton
              icon="bwi-generate"
              label={
                selected
                  ? translateGenerator(selected.i18nKeys.generateCredential, i18n)
                  : t("generate")
              }
              type="button"
              loading={loading}
              disabled={!selected}
              onClick={() => void generate("user request")}
            />
            <IconButton
              icon="bwi-clone"
              label={
                selected ? translateGenerator(selected.i18nKeys.copyCredential, i18n) : t("copy")
              }
              type="button"
              disabled={!selected}
              onClick={() => {
                if (!selected) return;
                platform.copyToClipboard(generated?.credential ?? "-");
                toast.showToast({
                  variant: "success",
                  message: t(
                    "valueCopied",
                    selected
                      ? translateGenerator(selected.i18nKeys.credentialType, i18n)
                      : t("password"),
                  ),
                });
              }}
            />
          </div>
        </Card>
        <span className="tw-sr-only" aria-live="polite">
          {announcement}
        </span>
        {rootSelection === IDENTIFIER && (
          <Card className="tw-mb-4">
            <FormField
              label={t("type")}
              hint={
                selected?.i18nKeys.description
                  ? translateGenerator(selected.i18nKeys.description, i18n)
                  : undefined
              }
            >
              <Select value={identifierSelection} onChange={selectIdentifier}>
                {nonForwarderAlgorithms.length === 0 && forwarderAlgorithms.length > 0 && (
                  <SelectOption value={FORWARDER} label={t("forwardedEmail")} />
                )}
                {nonForwarderAlgorithms.flatMap((candidate, index) => [
                  ...(index === Math.max(0, nonForwarderAlgorithms.length - 1)
                    ? [
                        <SelectOption
                          key={FORWARDER}
                          value={FORWARDER}
                          label={t("forwardedEmail")}
                        />,
                      ]
                    : []),
                  <SelectOption
                    key={algorithmKey(candidate.id)}
                    value={algorithmKey(candidate.id)}
                    label={translateGenerator(candidate.i18nKeys.name, i18n)}
                  />,
                ])}
              </Select>
            </FormField>
            {identifierSelection === FORWARDER && (
              <FormField label={t("service")}>
                <Select value={forwarderSelection} onChange={selectForwarder}>
                  <SelectOption value={NONE_SELECTED} label={t("select")} />
                  {forwarderAlgorithms.map((candidate) => (
                    <SelectOption
                      key={algorithmKey(candidate.id)}
                      value={algorithmKey(candidate.id)}
                      label={translateGenerator(candidate.i18nKeys.name, i18n)}
                    />
                  ))}
                </Select>
              </FormField>
            )}
          </Card>
        )}
        {account && selected && (
          <GeneratorSettings
            account={account}
            algorithm={selected}
            onUpdated={() => void generate(settingsSource(selected.id))}
          />
        )}
        <div>
          <Link
            as="button"
            type="button"
            onClick={() => account && dialogs.open(GeneratorHistoryDialog, { data: { account } })}
          >
            {t("generatorHistory")}
          </Link>
        </div>
      </Container>
    </>
  );
}

export function SendsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const params = useQueryParams();
  const items = useService(SendItemsService);
  const policy = useService(SendPolicyService);
  const billing = useService(BillingAccountProfileStateService);
  const accounts = useService(AccountService);
  const auth = useService(AuthService);
  const environment = useService(EnvironmentService);
  const platform = useService(PlatformUtilsService);
  const api = useService(SendApiService);
  const validation = useService(ValidationService);
  const log = useService(LogService);
  const i18n = useService(I18nService);
  const toast = useService(ToastService);
  const angularDialogs = useService(AngularDialogService);
  const config = useService(DefaultSendFormConfigService);
  const form = useService(SendFormService);
  const filters = useService(SendListFiltersService);
  const dialogs = useService(DialogService);
  const sendService = useService(SendService);
  const decryption = useService(SendDecryptionService);
  const store = useMemo(
    () =>
      new SendFormStore(
        { accounts, api, sends: sendService, decryption, policy, dialogs, toast, i18n },
        () => openUnsavedEditsDialog(dialogs),
      ),
    [accounts, api, sendService, decryption, policy, dialogs, toast, i18n],
  );
  const drawerRef = useRef<DialogRef<SendItemDialogResult, SendDrawerData> | undefined>(undefined);
  const angularDrawerRef = useRef<{ close: () => Promise<{ closed: boolean }> } | undefined>(
    undefined,
  );
  const sends = useObservable(items.filteredAndSortedSends$, []);
  const loading = useObservable(items.loading$, true);
  const disabled = useObservable(policy.disableSend$, false);
  const search = useObservable(items.latestSearchText$, "");
  const premium$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((account) =>
          account ? billing.hasPremiumFromAnySource$(account.id) : of(false),
        ),
      ),
    [accounts, billing],
  );
  const allowed$ = useMemo(
    () =>
      combineLatest([policy.allowedSendTypes$, premium$]).pipe(
        map(([types, premium]) =>
          premium
            ? types
            : types.filter((type) => type !== SendType.File && type !== SendType.Item),
        ),
      ),
    [policy, premium$],
  );
  const allowed = useObservable<SendType[]>(allowed$, []);
  // The create dropdown reads the policy types unfiltered; the premium badge gates File.
  const policyAllowed = useObservable<SendType[]>(policy.allowedSendTypes$, [
    SendType.Text,
    SendType.File,
  ]);
  const applyFilter = useCallback((text: string) => items.applyFilter(text), [items]);
  const hasPremium = useObservable(premium$, false);
  const authStatus = useObservable(auth.activeAccountStatus$, AuthenticationStatus.LoggedOut);
  const [dialogOpen, setDialogOpen] = useState(false);
  const selectedFilter =
    params.type === SendFilterType.Text || (params.type === SendFilterType.File && hasPremium)
      ? params.type
      : SendFilterType.All;

  useEffect(() => {
    filters.filterForm.patchValue({
      sendType:
        selectedFilter === SendFilterType.Text
          ? SendType.Text
          : selectedFilter === SendFilterType.File
            ? SendType.File
            : null,
    });
  }, [filters, selectedFilter]);

  // Lock/logout always wins over the unsaved-edits prompt; set before the reload fires and never
  // cleared, as in `SendComponent.lockOrLogoutInFlight`.
  const lockOrLogout$ = useMemo(
    () => auth.activeAccountStatus$.pipe(tap((status) => store.noteAuthStatus(status))),
    [auth, store],
  );
  useObservable(lockOrLogout$, null);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (
        !store.lockOrLogoutInFlight &&
        authStatus === AuthenticationStatus.Unlocked &&
        (store.sendFormHasEdits() || form.sendFormHasEdits())
      ) {
        event.preventDefault();
        event.returnValue = i18n.t("sendHasUnsavedEdits");
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [authStatus, form, i18n, store]);

  // `SendComponent.saveUnsavedSendEdits` for `unsavedSendEditsGuard`, and `ngOnDestroy`.
  useEffect(() => {
    const release = registerUnsavedSendEditsHandler(async () => {
      const drawer = drawerRef.current ?? angularDrawerRef.current;
      if (drawer) {
        return (await drawer.close()).closed;
      }
      return form.promptForUnsavedEdits();
    });
    return () => {
      release();
      dialogs.closeAll();
      angularDialogs.closeAll();
    };
  }, [angularDialogs, dialogs, form]);

  const openSend = async (
    mode: "add" | "edit",
    send: SendView | null,
    type: SendType = SendType.Text,
  ) => {
    if (disabled && mode === "add") return;
    const formConfig = await config.buildConfig(
      mode,
      send?.id as SendId | undefined,
      send?.type ?? type,
    );
    if (formConfig.sendType === SendType.Item) {
      // Item Sends render the vault cipher viewer, which has no React port until u29.
      const ref = await SendAddEditDialogComponent.openDrawer(angularDialogs, {
        formConfig,
        closePredicate: form.promptForUnsavedEdits.bind(form),
      });
      if (!ref) return;
      angularDrawerRef.current = ref;
      setDialogOpen(true);
      const result = await lastValueFrom(ref.closed);
      angularDrawerRef.current = undefined;
      setDialogOpen(false);
      if (result?.result === SendItemDialogResult.Created && result.send) {
        await dialogs.openDrawer(SendSuccessDrawer, { data: result.send });
      } else if (result?.result === SendItemDialogResult.Updated && result.send) {
        await openSend("edit", result.send);
      }
      return;
    }
    const ref = await dialogs.openDrawer<SendItemDialogResult, SendDrawerData>(SendAddEditDrawer, {
      data: { formConfig, store },
      closePredicate: async (result) => {
        const canClose = await store.promptForUnsavedEdits(result);
        if (canClose) {
          store.abortPendingSubmission();
        }
        return canClose;
      },
    });
    if (!ref) return;
    drawerRef.current = ref;
    setDialogOpen(true);
    const result = await lastValueFrom(ref.closed);
    drawerRef.current = undefined;
    setDialogOpen(false);
    if (result?.result === SendItemDialogResult.Created && result.send) {
      await dialogs.openDrawer(SendSuccessDrawer, { data: result.send });
    } else if (result?.result === SendItemDialogResult.Updated && result.send) {
      await openSend("edit", result.send);
    }
  };
  const copy = async (send: SendView) => {
    const account = await firstValueFrom(accounts.activeAccount$);
    const env = await firstValueFrom(environment.getEnvironment$(account?.id));
    platform.copyToClipboard(`${env.getSendUrl()}${send.accessId}/${send.urlB64Key}`);
    toast.showToast({ variant: "success", message: t("valueCopied", t("sendLink")) });
  };
  const removePassword = async (send: SendView) => {
    if (
      disabled ||
      !(await angularDialogs.openSimpleDialog({
        title: { key: "removePassword" },
        content: { key: "removePasswordConfirmation" },
        type: "warning",
      }))
    )
      return;
    try {
      await api.removePassword(send.id);
      toast.showToast({ variant: "success", message: t("removedPassword") });
    } catch (error) {
      validation.showError(error);
      log.error(error);
    }
  };
  const deleteSend = async (send: SendView) => {
    if (
      !(await angularDialogs.openSimpleDialog({
        title: { key: "deleteSend" },
        content: { key: "deleteSendConfirmation" },
        type: "warning",
      }))
    )
      return;
    try {
      await api.delete(send.id);
      toast.showToast({ variant: "success", message: t("deletedSend") });
    } catch (error) {
      validation.showError(error);
      log.error(error);
    }
  };
  return (
    <>
      <WebHeader title={t("send")}>
        {!disabled && (
          <NewSendDropdown
            allowedSendTypes={policyAllowed}
            canAccessPremium={hasPremium}
            onCreate={(type) => {
              void openSend("add", null, type);
            }}
          />
        )}
      </WebHeader>
      {disabled && (
        <Callout type="warning" title={t("sendDisabled")}>
          {t("sendDisabledWarning")}
        </Callout>
      )}
      <div>
        <SendList
          sends={sends}
          loading={loading}
          disableSend={disabled}
          searchText={search}
          applyFilter={applyFilter}
          onEditSend={(send) => {
            void openSend("edit", send);
          }}
          onCopySend={(send) => {
            void copy(send);
          }}
          onRemovePassword={(send) => {
            void removePassword(send);
          }}
          onDeleteSend={(send) => {
            void deleteSend(send);
          }}
          filters={
            // Hide the filters if a single type of Send is allowed
            allowed.length !== 1 && (
              <div className="tw-mt-4">
                <ToggleGroup
                  selected={selectedFilter}
                  onSelectedChange={(value) =>
                    void navigate("/sends", {
                      queryParams: { type: value === SendFilterType.All ? null : value },
                      queryParamsHandling: "merge",
                    })
                  }
                  label={t("filterSends")}
                >
                  <Toggle value={SendFilterType.All}>{t("allSends")}</Toggle>
                  {allowed.includes(SendType.Text) && (
                    <Toggle value={SendFilterType.Text}>{t("sendTypeText")}</Toggle>
                  )}
                  {allowed.includes(SendType.File) && (
                    <Toggle value={SendFilterType.File}>{t("sendTypeFile")}</Toggle>
                  )}
                </ToggleGroup>
              </div>
            )
          }
          emptyButton={
            !disabled && (
              <NewSendDropdown
                hideIcon
                allowedSendTypes={policyAllowed}
                canAccessPremium={hasPremium}
                onCreate={(type) => {
                  void openSend("add", null, type);
                }}
              />
            )
          }
        />
      </div>
      {dialogOpen && (
        <span className="tw-sr-only" aria-live="polite">
          {t("loading")}
        </span>
      )}
    </>
  );
}
