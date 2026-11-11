import { useMemo } from "react";
import { firstValueFrom, lastValueFrom, Observable, Subject } from "rxjs";

import {
  CollectionAdminView,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { CipherId, CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { TotpService } from "@bitwarden/common/vault/abstractions/totp.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherRepromptType } from "@bitwarden/common/vault/enums/cipher-reprompt-type";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";
import { CipherFormConfig, CipherFormConfigService, VaultFilter } from "@bitwarden/vault";
import {
  AttachmentDialogResult,
  BulkDeleteDialogResult,
  CollectionAssignmentResult,
  openBulkDeleteDialog,
  VaultDialogs,
  VaultItemDialogMode,
  VaultItemDialogResult,
} from "@bitwarden/vault-react";

import { ACRoutedVaultFilterModel } from "../../../app/admin-console/organizations/collections/models/ac-routed-vault-filter.model";
import { openEntityEventsDialog } from "../../../app/dirt/event-logs/components/entity-events/entity-events.component";
import { useWebVaultDialogs } from "../../vault/web-vault-item-dialog";

/**
 * A navigation request from the actions (Angular's `navigate$`). `focusCipherId` replaces the
 * router `state.focusAfterNav` (`#cipher-btn-<id>`): React navigation carries no state, so the
 * page moves focus itself.
 */
export type VaultCipherNavigation = {
  queryParams: Record<string, string | null>;
  focusCipherId?: string;
};

export type VaultCipherActionsDeps = {
  cipherService: Pick<
    CipherService,
    "restoreWithServer" | "restoreManyWithServer" | "deleteWithServer" | "softDeleteWithServer"
  >;
  formConfigService: Pick<CipherFormConfigService, "buildConfig">;
  totp: Pick<TotpService, "getCode$">;
  events: Pick<EventCollectionService, "collect">;
  dialogs: Pick<DialogService, "openSimpleDialog" | "open">;
  /** Entity events stay Angular (shared with reporting). */
  angularDialogs: AngularDialogService;
  toast: Pick<ToastService, "showToast">;
  log: Pick<LogService, "error">;
  messaging: Pick<MessagingService, "send">;
  platformUtils: Pick<PlatformUtilsService, "copyToClipboard">;
  i18n: Pick<I18nService, "t">;
  /** The u29 openers: item dialog, attachments, assign collections and reprompt. */
  vaultDialogs: Pick<VaultDialogs, "item" | "attachments" | "assignCollections" | "reprompt">;
  userId$: Observable<UserId>;
  organization$: Observable<Organization>;
  filter$: Observable<ACRoutedVaultFilterModel>;
  /** `RoutedVaultFilterBridgeService.activeFilter$`. */
  activeFilter$: Observable<VaultFilter>;
  /** `VaultCollectionService.editableCollections$`. */
  editableCollections$: Observable<CollectionView[]>;
};

/**
 * Framework-free port of `VaultCipherActionsService` for the React org vault. The logic is the
 * Angular service's, line for line; only the dialog openers differ (the u29 React dialogs through
 * `VaultDialogs`, plus the React bulk delete dialog). The Angular service is unchanged and still
 * backs the Angular page, so flag off keeps the Angular dialogs.
 */
export function createVaultCipherActions(deps: VaultCipherActionsDeps) {
  const refreshSubject = new Subject<void>();
  const navigateSubject = new Subject<VaultCipherNavigation>();
  let openDialogs = 0;

  const refresh = () => refreshSubject.next();
  const go = (queryParams: Record<string, string | null>, focusCipherId?: string) =>
    navigateSubject.next(focusCipherId ? { queryParams, focusCipherId } : { queryParams });

  const showMissingPermissionsError = () =>
    deps.toast.showToast({ variant: "error", message: deps.i18n.t("missingPermissions") });

  const repromptCipher = async (ciphers: CipherViewLike[]): Promise<boolean> => {
    const notProtected = !ciphers.find((cipher) => cipher.reprompt !== CipherRepromptType.None);
    return notProtected || (await deps.vaultDialogs.reprompt.showPasswordPrompt());
  };

  const restore = async (c: CipherViewLike): Promise<void> => {
    const organization = await firstValueFrom(deps.organization$);
    if (!CipherViewLikeUtils.isDeleted(c)) {
      return;
    }
    if (
      !organization.permissions.editAnyCollection &&
      !c.edit &&
      !organization.allowAdminAccessToAllCollectionItems
    ) {
      showMissingPermissionsError();
      return;
    }
    if (!(await repromptCipher([c]))) {
      return;
    }
    // Allow restore of an Unassigned Item
    try {
      if (c.id == null || c.id === "") {
        throw new Error("Cipher must have an Id to be restored");
      }
      const activeUserId = await firstValueFrom(deps.userId$);
      const asAdmin = organization.canEditAnyCollection || CipherViewLikeUtils.isUnassigned(c);
      await deps.cipherService.restoreWithServer(c.id as CipherId, activeUserId, asAdmin);
      deps.toast.showToast({ variant: "success", message: deps.i18n.t("restoredItem") });
      refresh();
    } catch (e) {
      deps.log.error(e);
    }
  };

  const openVaultItemDialog = async (
    mode: VaultItemDialogMode,
    formConfig: CipherFormConfig,
    _cipher?: CipherView,
    activeCollectionId?: CollectionId,
  ): Promise<void> => {
    openDialogs++;
    let result: VaultItemDialogResult | undefined;
    try {
      const ref = deps.vaultDialogs.item.open({
        mode,
        formConfig,
        activeCollectionId,
        isAdminConsoleAction: true,
        restore,
      });
      result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    } finally {
      openDialogs--;
    }
    // If the dialog was closed by deleting the cipher, refresh the vault.
    if (result === VaultItemDialogResult.Deleted || result === VaultItemDialogResult.Saved) {
      refresh();
    }
    // When the dialog is closed for a premium upgrade, the user is navigated elsewhere.
    if (result === VaultItemDialogResult.PremiumUpgrade) {
      return;
    }
    // Clear the query params when the dialog closes
    go({ cipherId: null, itemId: null, action: null }, formConfig.originalCipher?.id);
  };

  const editCipherAttachments = async (cipher: CipherView): Promise<void> => {
    if (cipher.reprompt !== 0 && !(await deps.vaultDialogs.reprompt.showPasswordPrompt())) {
      go({ cipherId: null, itemId: null }, cipher.id);
      return;
    }
    const organization = await firstValueFrom(deps.organization$);
    if (organization.maxStorageGb == null || organization.maxStorageGb === 0) {
      deps.messaging.send("upgradeOrganization", { organizationId: cipher.organizationId });
      return;
    }
    const ref = deps.vaultDialogs.attachments.open({
      cipherId: cipher.id as CipherId,
      organizationId: cipher.organizationId as OrganizationId,
      admin: true,
    });
    const result = await firstValueFrom(ref.closed, { defaultValue: undefined });
    if (
      result?.action === AttachmentDialogResult.Removed ||
      result?.action === AttachmentDialogResult.Uploaded
    ) {
      refresh();
    }
  };

  const addCipher = async (cipherType?: CipherType): Promise<void> => {
    const activeFilter = await firstValueFrom(deps.activeFilter$);
    const type = cipherType ?? activeFilter.cipherType;
    const organization = await firstValueFrom(deps.organization$);
    if (!organization.enabled) {
      // The organization is suspended and cannot have new items saved to it.
      return;
    }
    const cipherFormConfig = await deps.formConfigService.buildConfig("add", undefined, type);
    const collectionId = activeFilter.collectionId as CollectionId | undefined;
    cipherFormConfig.initialValues = {
      organizationId: organization.id,
      collectionIds: collectionId ? [collectionId] : [],
    };
    await openVaultItemDialog("form", cipherFormConfig);
  };

  const editCipher = async (cipher: CipherView | undefined, clone?: boolean): Promise<void> => {
    if (
      cipher &&
      cipher.reprompt !== 0 &&
      !(await deps.vaultDialogs.reprompt.showPasswordPrompt())
    ) {
      go({ cipherId: null, itemId: null }, cipher.id);
      return;
    }
    const cipherFormConfig = await deps.formConfigService.buildConfig(
      clone ? "clone" : "edit",
      cipher?.id as CipherId | undefined,
    );
    await openVaultItemDialog("form", cipherFormConfig, cipher);
  };

  const viewCipherById = async (cipher: CipherView): Promise<void> => {
    if (!cipher) {
      return;
    }
    if (cipher.reprompt !== 0 && !(await deps.vaultDialogs.reprompt.showPasswordPrompt())) {
      go({ cipherId: null, itemId: null, action: null }, cipher.id);
      return;
    }
    const cipherFormConfig = await deps.formConfigService.buildConfig(
      "edit",
      cipher.id as CipherId,
      cipher.type,
    );
    const activeFilter = await firstValueFrom(deps.activeFilter$);
    await openVaultItemDialog(
      "view",
      cipherFormConfig,
      cipher,
      activeFilter.collectionId as CollectionId,
    );
  };

  const cloneCipher = async (cipher: CipherView): Promise<boolean | void> => {
    if (cipher.login.hasFido2Credentials) {
      const confirmed = await deps.dialogs.openSimpleDialog({
        title: { key: "passkeyNotCopied" },
        content: { key: "passkeyNotCopiedAlert" },
        type: "info",
      });
      if (!confirmed) {
        return false;
      }
    }
    await editCipher(cipher, true);
  };

  const bulkRestore = async (ciphers: CipherView[]): Promise<void> => {
    const organization = await firstValueFrom(deps.organization$);
    if (
      !organization.permissions.editAnyCollection &&
      ciphers.some((c) => !c.edit && !organization.allowAdminAccessToAllCollectionItems)
    ) {
      showMissingPermissionsError();
      return;
    }
    if (!(await repromptCipher(ciphers))) {
      return;
    }
    const editAccessCiphers: string[] = [];
    const unassignedCiphers: string[] = [];
    const userId = await firstValueFrom(deps.userId$);
    // If user has edit all Access no need to check for unassigned ciphers
    if (organization.canEditAllCiphers) {
      ciphers.forEach((cipher) => editAccessCiphers.push(cipher.id));
    } else {
      ciphers.forEach((cipher) => {
        if (cipher.collectionIds.length === 0) {
          unassignedCiphers.push(cipher.id);
        } else if (cipher.edit) {
          editAccessCiphers.push(cipher.id);
        }
      });
    }
    if (unassignedCiphers.length === 0 && editAccessCiphers.length === 0) {
      deps.toast.showToast({
        variant: "error",
        title: deps.i18n.t("errorOccurred"),
        message: deps.i18n.t("nothingSelected"),
      });
      return;
    }
    await deps.cipherService.restoreManyWithServer(
      [...unassignedCiphers, ...editAccessCiphers],
      userId,
      organization.id,
    );
    deps.toast.showToast({ variant: "success", message: deps.i18n.t("restoredItems") });
    refresh();
  };

  const deleteCipherWithServer = async (
    id: string,
    userId: UserId,
    permanent: boolean,
    isUnassigned: boolean,
  ): Promise<void> => {
    const organization = await firstValueFrom(deps.organization$);
    const asAdmin = organization.canEditAllCiphers || isUnassigned;
    return permanent
      ? deps.cipherService.deleteWithServer(id, userId, asAdmin)
      : deps.cipherService.softDeleteWithServer(id, userId, asAdmin);
  };

  const deleteCipher = async (c: CipherView): Promise<boolean> => {
    const organization = await firstValueFrom(deps.organization$);
    if (!c.edit && !organization.canEditAllCiphers) {
      showMissingPermissionsError();
      return false;
    }
    if (!(await repromptCipher([c]))) {
      return false;
    }
    const permanent = c.isDeleted;
    const confirmed = await deps.dialogs.openSimpleDialog({
      title: { key: permanent ? "permanentlyDeleteItem" : "deleteItem" },
      content: { key: permanent ? "permanentlyDeleteItemConfirmation" : "deleteItemConfirmation" },
      type: "warning",
    });
    if (!confirmed) {
      return false;
    }
    try {
      const activeUserId = await firstValueFrom(deps.userId$);
      await deleteCipherWithServer(c.id, activeUserId, permanent, c.isUnassigned);
      deps.toast.showToast({
        variant: "success",
        message: deps.i18n.t(permanent ? "permanentlyDeletedItem" : "deletedItem"),
      });
      refresh();
      return true;
    } catch (e) {
      deps.log.error(e);
      return false;
    }
  };

  const bulkDelete = async (
    ciphers: CipherView[],
    collections: CollectionView[],
    organization: Organization,
  ): Promise<void> => {
    if (!(await repromptCipher(ciphers))) {
      return;
    }
    // Allow bulk deleting of Unassigned Items
    const unassignedCiphers: string[] = [];
    const assignedCiphers: string[] = [];
    ciphers.forEach((c) => (c.isUnassigned ? unassignedCiphers : assignedCiphers).push(c.id));

    if (ciphers.length === 0 && collections.length === 0) {
      deps.toast.showToast({ variant: "error", message: deps.i18n.t("nothingSelected") });
      return;
    }
    const org = await firstValueFrom(deps.organization$);
    const canDeleteCollections =
      collections == null ||
      collections.every((c) => (c as CollectionAdminView).canDelete(organization));
    const canDeleteCiphers =
      ciphers == null || ciphers.every((c) => c.edit) || org.canEditAllCiphers;
    if (!canDeleteCiphers || !canDeleteCollections) {
      showMissingPermissionsError();
      return;
    }
    const filter = await firstValueFrom(deps.filter$);
    const ref = openBulkDeleteDialog(deps.dialogs, {
      data: {
        permanent: filter.type === "trash",
        cipherIds: assignedCiphers,
        collections,
        organization,
        unassignedCiphers,
      },
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result === BulkDeleteDialogResult.Deleted) {
      refresh();
    }
  };

  const copy = async (
    cipher: CipherView,
    field: "username" | "password" | "totp",
  ): Promise<void> => {
    let aType: string;
    let value: string | null | undefined;
    let typeI18nKey: string;
    if (field === "username") {
      aType = "Username";
      value = cipher.login.username;
      typeI18nKey = "username";
    } else if (field === "password") {
      aType = "Password";
      value = cipher.login.password;
      typeI18nKey = "password";
    } else if (field === "totp" && cipher.login.totp != null) {
      aType = "TOTP";
      const totpResponse = await firstValueFrom(deps.totp.getCode$(cipher.login.totp));
      value = totpResponse.code;
      typeI18nKey = "verificationCodeTotp";
    } else {
      deps.toast.showToast({ variant: "error", message: deps.i18n.t("unexpectedError") });
      return;
    }
    if (
      deps.vaultDialogs.reprompt.protectedFields().includes(aType) &&
      !(await repromptCipher([cipher]))
    ) {
      return;
    }
    if (!cipher.viewPassword || value == null) {
      return;
    }
    deps.platformUtils.copyToClipboard(value, { window: window });
    deps.toast.showToast({
      variant: "info",
      message: deps.i18n.t("valueCopied", deps.i18n.t(typeI18nKey)),
    });
    if (field === "password") {
      await deps.events.collect(EventType.Cipher_ClientCopiedPassword, cipher.id);
    } else if (field === "totp") {
      await deps.events.collect(EventType.Cipher_ClientCopiedHiddenField, cipher.id);
    }
  };

  const bulkAssignToCollections = async (items: CipherView[]): Promise<void> => {
    if (!(await repromptCipher(items))) {
      return;
    }
    if (items.length === 0) {
      deps.toast.showToast({ variant: "error", message: deps.i18n.t("nothingSelected") });
      return;
    }
    const availableCollections = await firstValueFrom(deps.editableCollections$);
    const organization = await firstValueFrom(deps.organization$);
    const activeFilter = await firstValueFrom(deps.activeFilter$);
    const result = await deps.vaultDialogs.assignCollections.open({
      ciphers: items,
      organizationId: organization.id,
      availableCollections,
      activeCollection: activeFilter?.selectedCollectionNode?.node,
      isSingleCipherAdmin:
        items.length === 1 && (organization.canEditAllCiphers || items[0].isUnassigned),
    });
    if (result === CollectionAssignmentResult.Saved) {
      refresh();
    }
  };

  const viewEvents = async (cipher: CipherView): Promise<void> => {
    const organization = await firstValueFrom(deps.organization$);
    openEntityEventsDialog(deps.angularDialogs, {
      data: {
        name: cipher.name,
        organizationId: organization.id,
        entityId: cipher.id,
        showUser: true,
        entity: "cipher",
      },
    });
  };

  return {
    refresh$: refreshSubject.asObservable(),
    navigate$: navigateSubject.asObservable(),
    activeFilter$: deps.activeFilter$,
    /** Whether an item dialog is open (the deep-link handler skips while one is). */
    get hasOpenDialog() {
      return openDialogs > 0;
    },
    editCipherAttachments,
    addCipher,
    editCipher,
    viewCipherById,
    openVaultItemDialog,
    cloneCipher,
    restore,
    bulkRestore,
    deleteCipher,
    bulkDelete,
    copy,
    bulkAssignToCollections,
    viewEvents,
  };
}

export type VaultCipherActions = ReturnType<typeof createVaultCipherActions>;

export type UseVaultCipherActionsOptions = Pick<
  VaultCipherActionsDeps,
  "organization$" | "filter$" | "activeFilter$" | "editableCollections$"
> & {
  /** The page's `CipherFormConfigService` (the org vault binds `AdminConsoleCipherFormConfigService`). */
  formConfigService: Pick<CipherFormConfigService, "buildConfig">;
};

/**
 * React counterpart of the page-scoped `VaultCipherActionsService`, opening the u29 React dialogs.
 * Pass stable observables (memoized by the page).
 */
export function useVaultCipherActions(options: UseVaultCipherActionsOptions): VaultCipherActions {
  const { organization$, filter$, activeFilter$, editableCollections$, formConfigService } =
    options;
  const cipherService = useService(CipherService);
  const totp = useService(TotpService);
  const events = useService(EventCollectionService);
  const dialogs = useService(DialogService);
  const angularDialogs = useService(AngularDialogService);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const messaging = useService(MessagingService);
  const platformUtils = useService(PlatformUtilsService);
  const i18n = useService(I18nService);
  const accountService = useService(AccountService);
  const vaultDialogs = useWebVaultDialogs();

  return useMemo(
    () =>
      createVaultCipherActions({
        cipherService,
        formConfigService,
        totp,
        events,
        dialogs,
        angularDialogs,
        toast,
        log,
        messaging,
        platformUtils,
        i18n,
        vaultDialogs,
        userId$: accountService.activeAccount$.pipe(getUserId),
        organization$,
        filter$,
        activeFilter$,
        editableCollections$,
      }),
    [
      cipherService,
      formConfigService,
      totp,
      events,
      dialogs,
      angularDialogs,
      toast,
      log,
      messaging,
      platformUtils,
      i18n,
      vaultDialogs,
      accountService,
      organization$,
      filter$,
      activeFilter$,
      editableCollections$,
    ],
  );
}
