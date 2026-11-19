import { EnvironmentInjector, runInInjectionContext } from "@angular/core";
import { ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { firstValueFrom, map, of, switchMap } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { CipherId, CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { ViewPasswordHistoryService } from "@bitwarden/common/vault/abstractions/view-password-history.service";
import { CipherData } from "@bitwarden/common/vault/models/data/cipher.data";
import { Cipher } from "@bitwarden/common/vault/models/domain/cipher";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CipherAuthorizationService } from "@bitwarden/common/vault/services/cipher-authorization.service";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import {
  Button,
  ChipAction,
  CopyClick,
  Dialog,
  DialogRef,
  DialogService,
  Icon,
  IconButton,
  Item,
  ItemContent,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import {
  type Navigation,
  ServiceLocator,
  ServicesProvider,
  ServiceToken,
  useI18n,
  useNavigate,
  useObservable,
  useService,
  useServiceLocator,
} from "@bitwarden/react-core";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";
import { CipherFormService } from "../cipher-form/abstractions/cipher-form.service";
import { DefaultCipherFormService } from "../cipher-form/services/default-cipher-form.service";

import { openAttachmentsDialog } from "./cipher-attachments";
import { AttachmentDialogResult } from "./cipher-form-login-data";
import { CipherView as CipherViewPanel } from "./cipher-view";
import { CipherForm, CipherFormSubmitState } from "./cipher-form";
import {
  CipherFormGeneratorProvider,
  CipherFormGeneratorRenderProps,
} from "./cipher-form-sections";
import { CipherFormContainer } from "./cipher-form-store";
import { openPasswordHistoryDialog } from "./dialogs";
import {
  decryptionFailureKeys,
  deleteAsAdmin,
  VaultItemDialogMode,
  VaultItemDialogResult,
  vaultItemDialogFlags,
  vaultItemDialogTitleKey,
} from "./vault-item-dialog-data";
import { PremiumBadge } from "./vault-icon";

export type VaultItemDialogParams = {
  mode: VaultItemDialogMode;
  formConfig: CipherFormConfig;
  activeCollectionId?: CollectionId;
  isAdminConsoleAction?: boolean;
  restore?: (c: CipherViewLike) => Promise<void>;
};

/**
 * Host hooks the Angular dialog gets through DI: the `SHARE_ITEM_ENTRY_POINT` component and
 * client service overrides (web's generator dialog). `libs/vault` cannot import either.
 */
export type VaultItemDialogHostOptions = {
  /** Navigation captured by the page opening the dialog, preserving its active route context. */
  navigate?: Navigation["navigate"];
  renderShareButton?: (cipher: CipherView) => ReactNode;
  serviceOverrides?: ReadonlyArray<readonly [ServiceToken<unknown>, unknown]>;
  /** The generator the form's `CipherFormGenerator` renders (`CipherFormGeneratorProvider`). */
  renderGenerator?: (props: CipherFormGeneratorRenderProps) => ReactNode;
};

type Session = {
  /** `_cipherModified`: an X/Escape close reports `Saved`. */
  modified: boolean;
  /** `confirmedPremiumUpgrade`: keep the close result untouched. */
  premiumConfirmed: boolean;
};

// The Angular dialog mutates its params, form config and close state in place; these helpers keep
// that contract (callers share the same objects) outside of render.
function setParamsMode(params: VaultItemDialogParams, mode: VaultItemDialogMode) {
  params.mode = mode;
}

function setSessionFlag(session: Session, key: keyof Session, value: boolean) {
  session[key] = value;
}

/** A newly created (add/clone) cipher continues in edit mode. */
function switchConfigToEdit(config: CipherFormConfig) {
  config.mode = "edit";
  config.initialValues = null as unknown as CipherFormConfig["initialValues"];
}

/** Later edits start from the most recent stored cipher. */
function setOriginalCipher(config: CipherFormConfig, cipher: Cipher | null) {
  config.originalCipher = cipher as Cipher;
}

type VaultItemDialogData = VaultItemDialogParams & {
  session: Session;
  host: VaultItemDialogHostOptions;
};

/**
 * `CipherFormModule`'s `CipherFormService` provider. The Angular dialog gets it from that module's
 * import, not from the root injector, so the React dialog creates the same default in Angular's
 * environment injector, unless something above already provides one. (`CipherFormGenerationService`
 * comes from the host's `serviceOverrides`.)
 */
function useCipherFormModuleServices(): ReadonlyArray<readonly [ServiceToken<unknown>, unknown]> {
  const locator = useServiceLocator();
  return useMemo(() => {
    if (locator.getOptional(CipherFormService)) {
      return [];
    }
    const injector = locator.get(EnvironmentInjector);
    return [
      [
        CipherFormService as unknown as ServiceToken<unknown>,
        runInInjectionContext(injector, () => new DefaultCipherFormService()),
      ],
    ];
  }, [locator]);
}

/** Overrides some service tokens for a subtree, falling back to the surrounding locator. */
export function ServiceOverrides({
  overrides,
  children,
}: {
  overrides: ReadonlyArray<readonly [ServiceToken<unknown>, unknown]>;
  children: ReactNode;
}) {
  const parent = useServiceLocator();
  const locator = useMemo<ServiceLocator>(() => {
    const map = new Map<unknown, unknown>(overrides);
    return {
      get: <T,>(token: ServiceToken<T>) =>
        map.has(token) ? (map.get(token) as T) : parent.get(token),
      getOptional: <T,>(token: ServiceToken<T>) =>
        map.has(token) ? (map.get(token) as T) : parent.getOptional(token),
    };
  }, [overrides, parent]);
  return <ServicesProvider locator={locator}>{children}</ServicesProvider>;
}

/** React port of `VaultItemDialogComponent` (`app-vault-item-dialog`). */
export function VaultItemDialog() {
  const data = useDialogData<VaultItemDialogData>();
  const dialogs = useService(DialogService);
  const cipherFormServices = useCipherFormModuleServices();
  const overrides = useMemo(
    () =>
      [
        ...cipherFormServices,
        // `VaultViewPasswordHistoryService`, opening the React history dialog.
        [
          ViewPasswordHistoryService,
          {
            viewPasswordHistory: async (cipher: CipherView) => {
              openPasswordHistoryDialog(dialogs, { data: { cipher } });
            },
          },
        ] as const,
        ...(data.host.serviceOverrides ?? []),
      ] as ReadonlyArray<readonly [ServiceToken<unknown>, unknown]>,
    [cipherFormServices, dialogs, data.host.serviceOverrides],
  );
  return (
    <ServiceOverrides overrides={overrides}>
      <CipherFormGeneratorProvider value={data.host.renderGenerator ?? null}>
        <VaultItemDialogContent data={data} />
      </CipherFormGeneratorProvider>
    </ServiceOverrides>
  );
}

function VaultItemDialogContent({ data }: { data: VaultItemDialogData }) {
  const { t } = useI18n();
  const ref = useDialogRef<VaultItemDialogResult>();
  const fallbackNavigate = useNavigate();
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const messaging = useService(MessagingService);
  const log = useService(LogService);
  const cipherService = useService(CipherService);
  const accounts = useService(AccountService);
  const billing = useService(BillingAccountProfileStateService);
  const premiumUpgrade = useService(PremiumUpgradePromptService);
  const authorization = useService(CipherAuthorizationService);
  const api = useService(ApiService);
  const events = useService(EventCollectionService);
  const archiveService = useService(CipherArchiveService);
  const config = useService(ConfigService);

  const { session, host, isAdminConsoleAction = false } = data;
  const navigate = host.navigate ?? fallbackNavigate;
  // The Angular dialog mutates `params.formConfig` in place; React keeps the same object.
  const formConfig = data.formConfig;
  const originalFormMode = useRef(formConfig.mode);

  const userId$ = useMemo(() => accounts.activeAccount$.pipe(getUserId), [accounts]);
  const userHasPremium$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((account) => billing.hasPremiumFromAnySource$(account!.id)),
      ),
    [accounts, billing],
  );
  const userCanArchive = useObservable(
    useMemo(
      () => userId$.pipe(switchMap((id) => archiveService.userCanArchive$(id))),
      [userId$, archiveService],
    ),
    false,
  );
  const newItemTypes = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.PM32009NewItemTypes), [config]),
    false,
  );
  const hasPremium = useObservable(userHasPremium$, false);

  const [loading, setLoading] = useState(true);
  const [dialogMode, setDialogMode] = useState<VaultItemDialogMode>(data.mode);
  const [loadForm, setLoadForm] = useState(data.mode === "form");
  const [formReady, setFormReady] = useState(false);
  const [cipher, setCipher] = useState<CipherView | undefined>(undefined);
  const cipherRef = useRef<CipherView | undefined>(undefined);
  const [collections, setCollections] = useState<CollectionView[] | undefined>();
  const [organization, setOrganization] = useState<Organization | undefined>();
  const [canEdit, setCanEdit] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [showRestore, setShowRestore] = useState(false);
  const [attachmentsDisabled, setAttachmentsDisabled] = useState(false);
  const [submitState, setSubmitState] = useState<CipherFormSubmitState>({
    loading: false,
    disabled: false,
  });
  const [, setConfigVersion] = useState(0);

  const contentRef = useRef<HTMLDivElement>(null);
  const formContainer = useRef<CipherFormContainer | null>(null);
  const formReadyWaiters = useRef<Array<() => void>>([]);

  const updateCipher = (next: CipherView | undefined) => {
    cipherRef.current = next;
    setCipher(next);
  };

  const upgradeConfirmed = useObservable(
    useMemo(() => premiumUpgrade.upgradeConfirmed$ ?? of(false), [premiumUpgrade]),
    false,
  );
  useEffect(() => {
    if (upgradeConfirmed) {
      setSessionFlag(session, "premiumConfirmed", true);
    }
  }, [upgradeConfirmed, session]);

  const authorize = useCallback(
    async (c: CipherView) => {
      setCanEdit(await firstValueFrom(authorization.canEditCipher$(c, isAdminConsoleAction)));
      setCanDelete(await firstValueFrom(authorization.canDeleteCipher$(c, isAdminConsoleAction)));
    },
    [authorization, isAdminConsoleAction],
  );

  // `ngOnInit`
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let decrypted: CipherView | undefined;
      if (formConfig.originalCipher != null) {
        const userId = await firstValueFrom(userId$);
        decrypted = await cipherService.decrypt(formConfig.originalCipher, userId);
      }
      if (cancelled) {
        return;
      }
      if (decrypted) {
        if (decrypted.decryptionFailure) {
          openDecryptionFailureDialog(dialogs, { cipherIds: [decrypted.id as CipherId] });
          await ref.close();
          return;
        }
        updateCipher(decrypted);
        setCollections(
          formConfig.collections.filter((c) => decrypted!.collectionIds?.includes(c.id)),
        );
        const org = formConfig.organizations.find((o) => o.id === decrypted!.organizationId);
        setOrganization(org);
        const deletable = await firstValueFrom(
          authorization.canDeleteCipher$(decrypted, isAdminConsoleAction),
        );
        const editable = await firstValueFrom(
          authorization.canEditCipher$(decrypted, isAdminConsoleAction),
        );
        setCanDelete(deletable);
        setCanEdit(editable);
        const disableEdit = !editable && formConfig.mode !== "partial-edit";
        // A cipher that cannot be edited (or has partial data) opens in view mode.
        if ((disableEdit || decrypted.partial) && data.mode === "form") {
          setParamsMode(data, "view");
          setDialogMode("view");
          setLoadForm(false);
        }
        await events.collect(
          EventType.Cipher_ClientViewed,
          decrypted.id,
          false,
          decrypted.organizationId,
        );
      }
      setShowRestore(!!decrypted?.isDeleted && !!decrypted?.permissions?.restore);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flags = vaultItemDialogFlags({
    cipher,
    dialogMode,
    formMode: formConfig.mode,
    loadForm,
    formReady,
    canEdit,
    showRestore,
    isAdminConsoleAction,
    userCanArchive,
  });

  const title = t(
    vaultItemDialogTitleKey(
      dialogMode,
      formConfig.mode,
      cipher?.type ?? formConfig.cipherType,
      newItemTypes,
    ),
  );

  const onFormReady = useCallback(() => {
    setFormReady(true);
    const waiters = formReadyWaiters.current;
    formReadyWaiters.current = [];
    waiters.forEach((resolve) => resolve());
  }, []);

  const changeMode = async (mode: VaultItemDialogMode) => {
    setFormReady(false);
    if (mode === "form") {
      // Wait for the form to initialize so the dialog does not flash empty.
      const ready = new Promise<void>((resolve) => formReadyWaiters.current.push(resolve));
      setLoadForm(true);
      await ready;
    } else {
      setLoadForm(false);
    }
    setParamsMode(data, mode);
    setDialogMode(mode);
    const scroller = contentRef.current?.parentElement;
    if (scroller) {
      scroller.scrollTop = 0;
    }
    // Refocus the title; the dialog's own focus handling only runs on open.
    contentRef.current?.closest("bit-dialog")?.querySelector<HTMLElement>("h2")?.focus();
    await navigate([], {
      relative: true,
      queryParams: { action: mode === "form" ? "edit" : "view", itemId: cipherRef.current?.id },
      queryParamsHandling: "merge",
      replaceUrl: true,
    });
  };

  const onCipherSaved = async (saved: CipherView) => {
    updateCipher(saved);
    setCollections(formConfig.collections.filter((c) => saved.collectionIds?.includes(c.id)));
    // A newly created (add/clone) cipher continues in edit mode.
    if (originalFormMode.current === "add" || originalFormMode.current === "clone") {
      switchConfigToEdit(formConfig);
    }
    const userId = await firstValueFrom(userId$);
    let stored = await cipherService.get(saved.id, userId);
    // Admin console: read the cipher from the admin endpoint when not in local state.
    if (formConfig.isAdminConsole && (stored == null || formConfig.admin)) {
      const response = await api.getCipherAdmin(saved.id);
      response.edit = true;
      response.viewPassword = true;
      stored = new Cipher(new CipherData(response));
      saved.organizationUseTotp = stored.organizationUseTotp;
    }
    setOriginalCipher(formConfig, stored);
    setSessionFlag(session, "modified", true);
    await authorize(saved);
    setConfigVersion((v) => v + 1);
    await changeMode("view");
  };

  const restore = async () => {
    await data.restore?.(cipherRef.current!);
    await ref.close(VaultItemDialogResult.Restored);
  };

  const deleteItem = async () => {
    const current = cipherRef.current;
    if (!current) {
      return;
    }
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "deleteItem" },
      content: {
        key: current.isDeleted ? "permanentlyDeleteItemConfirmation" : "deleteItemConfirmation",
      },
      type: "warning",
    });
    if (!confirmed) {
      return;
    }
    try {
      const asAdmin = deleteAsAdmin(
        isAdminConsoleAction,
        organization?.canEditAllCiphers,
        current.isUnassigned,
      );
      const activeUserId = await firstValueFrom(
        accounts.activeAccount$.pipe(map((a) => a?.id as UserId)),
      );
      if (current.isDeleted) {
        await cipherService.deleteWithServer(current.id, activeUserId, asAdmin);
      } else {
        await cipherService.softDeleteWithServer(current.id, activeUserId, asAdmin);
      }
      toast.showToast({
        variant: "success",
        title: t("success"),
        message: t(current.isDeleted ? "permanentlyDeletedItem" : "deletedItem"),
      });
      messaging.send(current.isDeleted ? "permanentlyDeletedCipher" : "deletedCipher");
    } catch (e) {
      log.error(e);
    }
    setSessionFlag(session, "modified", false);
    await ref.close(VaultItemDialogResult.Deleted);
  };

  const openAttachments = async () => {
    if (!(await firstValueFrom(userHasPremium$))) {
      await premiumUpgrade.promptForPremium(cipherRef.current?.organizationId);
      return;
    }
    const original = formConfig.originalCipher;
    const attachmentsRef = openAttachmentsDialog(dialogs, {
      cipherId: original?.id as CipherId,
      organizationId: original?.organizationId as OrganizationId,
      canEditCipher: original?.edit,
      admin: formConfig.admin,
    });
    const result = await firstValueFrom(attachmentsRef.closed);
    if (
      result?.action !== AttachmentDialogResult.Removed &&
      result?.action !== AttachmentDialogResult.Uploaded
    ) {
      return;
    }
    const userId = await firstValueFrom(userId$);
    let updated: CipherView;
    if (formConfig.admin) {
      const response = await api.getCipherAdmin(original!.id);
      updated = await cipherService.decrypt(new Cipher(new CipherData(response)), userId);
    } else {
      updated = await firstValueFrom(cipherService.cipherView$(userId, original!.id as CipherId));
    }
    formContainer.current?.patchCipher((current) => {
      current.attachments = updated.attachments;
      current.revisionDate = updated.revisionDate;
      return current;
    });
    setSessionFlag(session, "modified", true);
  };

  const cancel = async () => {
    const current = cipherRef.current;
    if (dialogMode === "view" || current == null || formConfig.mode === "clone") {
      await ref.close(session.modified ? VaultItemDialogResult.Saved : undefined);
      return;
    }
    // Refresh from local state so attachments changed during edit are current in view mode.
    const userId = await firstValueFrom(userId$);
    const latest = await firstValueFrom(cipherService.cipherView$(userId, current.id as CipherId));
    if (latest != null) {
      updateCipher(latest);
    }
    await changeMode("view");
  };

  const updateFromResponse = async (response: CipherData, userId: UserId) => {
    const next = new Cipher(response);
    next.collectionIds = [...(cipherRef.current?.collectionIds ?? [])];
    await onCipherSaved(await cipherService.decrypt(next, userId));
  };

  const archiveAction = async (kind: "archive" | "unarchive") => {
    if (kind === "archive") {
      const confirmed = await dialogs.openSimpleDialog({
        title: { key: "archiveItem" },
        content: { key: "archiveItemDialogContent" },
        acceptButtonText: { key: "archiveVerb" },
        type: "info",
      });
      if (!confirmed) {
        return;
      }
    }
    const userId = await firstValueFrom(userId$);
    const id = cipherRef.current!.id as CipherId;
    try {
      const response =
        kind === "archive"
          ? await archiveService.archiveWithServer(id, userId)
          : await archiveService.unarchiveWithServer(id, userId);
      await updateFromResponse(response, userId);
      toast.showToast({
        variant: "success",
        message: t(kind === "archive" ? "itemArchiveToast" : "itemUnarchivedToast"),
      });
    } catch {
      toast.showToast({ variant: "error", message: t("errorOccurred") });
    }
  };

  const footer = (
    <>
      {showRestore && (
        <Button buttonType="primary" type="button" action={restore}>
          {t("restore")}
        </Button>
      )}
      {flags.showEdit && (
        <Button
          buttonType="primary"
          type="button"
          action={() => (cipherRef.current ? changeMode("form") : undefined)}
          disabled={flags.disableEdit}
        >
          {t("edit")}
        </Button>
      )}
      <Button
        buttonType="primary"
        type="submit"
        form="cipherForm"
        loading={submitState.loading}
        disabled={submitState.disabled}
        hidden={flags.showCipherView || showRestore}
      >
        {flags.isCipherArchived && !hasPremium ? t("unArchiveAndSave") : t("save")}
      </Button>
      {flags.showCancel && (
        <Button
          buttonType="secondary"
          type="button"
          onClick={() => {
            void cancel();
          }}
        >
          {t("cancel")}
        </Button>
      )}
      {flags.showClose && (
        <Button
          buttonType="secondary"
          type="button"
          onClick={() => {
            void cancel();
          }}
        >
          {t("close")}
        </Button>
      )}
      {flags.showActionButtons && (
        <div className="tw-ml-auto">
          {flags.showArchiveOptions && flags.showUnarchiveBtn && (
            <IconButton
              type="button"
              className="tw-mr-1"
              icon="bwi-unarchive"
              label={t("unArchive")}
              action={() => archiveAction("unarchive")}
            />
          )}
          {flags.showArchiveOptions && flags.showArchiveBtn && (
            <IconButton
              type="button"
              className="tw-mr-1"
              icon="bwi-archive"
              label={t("archiveVerb")}
              action={() => archiveAction("archive")}
            />
          )}
          {cipher && (
            <IconButton
              type="button"
              icon="bwi-trash"
              buttonType="dangerGhost"
              label={t("delete")}
              action={deleteItem}
              disabled={!canDelete}
              data-testid="delete-cipher-btn"
            />
          )}
        </div>
      )}
    </>
  );

  return (
    <Dialog
      size="large"
      background="alt"
      loading={loading}
      titleContent={
        <span className="tw-flex tw-items-center tw-gap-1" aria-live="polite">
          {title}
        </span>
      }
      headerEnd={
        flags.isCipherArchived && !isAdminConsoleAction ? (
          <ChipAction type="button" label={t("archived")} />
        ) : undefined
      }
      footer={footer}
    >
      <div ref={contentRef}>
        {flags.showCipherView && cipher && (
          <CipherViewPanel
            cipher={cipher}
            collections={collections}
            isAdminConsole={formConfig.isAdminConsole}
          >
            {host.renderShareButton && <div>{host.renderShareButton(cipher)}</div>}
          </CipherViewPanel>
        )}
        {loadForm && (
          <CipherForm
            formId="cipherForm"
            config={formConfig}
            onFormReady={onFormReady}
            onCipherSaved={(saved) => void onCipherSaved(saved)}
            onSubmitStateChange={setSubmitState}
            onFormStatusChange={(status) => setAttachmentsDisabled(status === "disabled")}
            containerRef={formContainer}
            attachmentButton={
              <Item>
                <ItemContent
                  as="button"
                  type="button"
                  disabled={attachmentsDisabled}
                  onClick={() => {
                    void openAttachments();
                  }}
                  end={<Icon name="bwi-angle-right" />}
                >
                  <div className="tw-flex tw-items-center tw-gap-2">
                    {t("attachments")}
                    <PremiumBadge />
                  </div>
                </ItemContent>
              </Item>
            }
          />
        )}
      </div>
    </Dialog>
  );
}

/** Wraps a vault-item dialog ref so an X/Escape close after a save reports `Saved`. */
function withSessionResult(
  ref: DialogRef<VaultItemDialogResult, VaultItemDialogData>,
  session: Session,
): DialogRef<VaultItemDialogResult, VaultItemDialogParams> {
  const closed = ref.closed.pipe(
    map((result) =>
      result === undefined && session.modified && !session.premiumConfirmed
        ? VaultItemDialogResult.Saved
        : result,
    ),
  );
  // During Angular coexistence `ReactDialogBridge` returns the Angular `CdkDialogRef`, whose
  // `closed` member is a getter-only property. `Object.assign(Object.create(ref), { closed })`
  // therefore throws after the overlay has opened, so callers never subscribe to its result.
  // A proxy can replace only the observable while keeping every operation bound to the real ref
  // (important for drawer refs, whose close state is stored on the original instance).
  return new Proxy(ref, {
    get(target, property) {
      if (property === "closed") {
        return closed;
      }
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
    set(target, property, value) {
      return Reflect.set(target, property, value, target);
    },
  }) as unknown as DialogRef<VaultItemDialogResult, VaultItemDialogParams>;
}

function dialogData(
  params: VaultItemDialogParams,
  host: VaultItemDialogHostOptions,
): VaultItemDialogData {
  return { ...params, session: { modified: false, premiumConfirmed: false }, host };
}

/** `VaultItemDialogComponent.open(dialogService, params)`. */
export function openVaultItemDialog(
  dialogService: Pick<DialogService, "open">,
  params: VaultItemDialogParams,
  host: VaultItemDialogHostOptions = {},
) {
  const data = dialogData(params, host);
  const ref = dialogService.open<VaultItemDialogResult, VaultItemDialogData>(VaultItemDialog, {
    data,
  });
  return withSessionResult(ref, data.session);
}

/** `VaultItemDialogComponent.openDrawer(dialogService, params)`. */
export async function openVaultItemDrawer(
  dialogService: Pick<DialogService, "openDrawer">,
  params: VaultItemDialogParams,
  host: VaultItemDialogHostOptions = {},
) {
  const data = dialogData(params, host);
  const ref = await dialogService.openDrawer<VaultItemDialogResult, VaultItemDialogData>(
    VaultItemDialog,
    { data },
  );
  return ref ? withSessionResult(ref, data.session) : undefined;
}

/** React opener with the Angular dialog's `open` / `openDrawer` params and results. */
export function useVaultItemDialog(host: VaultItemDialogHostOptions = {}) {
  const dialogs = useService(DialogService);
  const { navigate, renderShareButton, serviceOverrides, renderGenerator } = host;
  return useMemo(
    () => ({
      open: (params: VaultItemDialogParams) =>
        openVaultItemDialog(dialogs, params, {
          navigate,
          renderShareButton,
          serviceOverrides,
          renderGenerator,
        }),
      openDrawer: (params: VaultItemDialogParams) =>
        openVaultItemDrawer(dialogs, params, {
          navigate,
          renderShareButton,
          serviceOverrides,
          renderGenerator,
        }),
    }),
    [dialogs, navigate, renderShareButton, serviceOverrides, renderGenerator],
  );
}

// ---------------------------------------------------------------------------------------------
// Decryption failure dialog
// ---------------------------------------------------------------------------------------------

export type DecryptionFailureDialogParams = { cipherIds: CipherId[] };

/**
 * React port of `DecryptionFailureDialogComponent`. Uses the standard dialog shell at every
 * width (the Angular narrow-viewport simple-dialog layout is not ported).
 */
export function DecryptionFailureDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<boolean>();
  const { cipherIds } = useDialogData<DecryptionFailureDialogParams>();
  const labelId = useId();
  const keys = decryptionFailureKeys(cipherIds.length);
  return (
    <Dialog
      titleContent={
        <span className="tw-flex tw-items-center tw-gap-2">
          <Icon name="bwi-error" className="tw-text-danger" />
          {t("decryptionError")}
        </span>
      }
      footer={
        <>
          <CopyClick value={cipherIds.join("\n")} valueLabel={t(keys.label)} showToast>
            <Button type="button" buttonType="primary" startIcon="bwi-clone">
              {t(keys.copyButton)}
            </Button>
          </CopyClick>
          <Button
            type="button"
            buttonType="secondary"
            onClick={() => {
              void ref.close(false);
            }}
          >
            {t("close")}
          </Button>
        </>
      }
    >
      <p>{t(keys.description)}</p>
      <span id={labelId} className="tw-block tw-mb-4 tw-font-bold">
        {t(keys.label)}
      </span>
      <div
        role="group"
        tabIndex={0}
        aria-labelledby={labelId}
        className="tw-max-h-[10.25rem] tw-overflow-auto tw-rounded-xl tw-border tw-border-solid tw-border-border-strong tw-bg-bg-secondary tw-px-3 tw-py-2 tw-text-start"
      >
        {cipherIds.map((id) => (
          <div key={id} className="tw-whitespace-nowrap tw-font-mono tw-text-sm tw-leading-6">
            {id}
          </div>
        ))}
      </div>
    </Dialog>
  );
}

/** `DecryptionFailureDialogComponent.open(dialogService, params)`. */
export function openDecryptionFailureDialog(
  dialogService: Pick<DialogService, "open">,
  params: DecryptionFailureDialogParams,
) {
  return dialogService.open<boolean, DecryptionFailureDialogParams>(DecryptionFailureDialog, {
    data: params,
    centerPosition: true,
  });
}
