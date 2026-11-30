import { firstValueFrom, lastValueFrom, Observable } from "rxjs";
import { map } from "rxjs/operators";

import {
  CollectionData,
  CollectionDetailsResponse,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { uuidAsString } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { CipherId, CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import type { DialogRef, DialogService, SimpleDialogOptions } from "@bitwarden/react-components";
import { AttachmentDialogResult } from "@bitwarden/vault/react/cipher-form-login-data";
import { VaultItemDialogMode } from "@bitwarden/vault/react/vault-item-dialog-data";
import { CipherFormConfig } from "@bitwarden/vault/cipher-form/abstractions/cipher-form-config.service";
import { FolderFilter } from "@bitwarden/vault/models/vault-filter.type";
import {
  AddEditFolderDialogResult,
  BulkDeleteDialogResult,
  CollectionAssignmentResult,
} from "@bitwarden/vault/react/collection-folder-dialogs-data";
import { AddItemDialogCloseResult } from "@bitwarden/vault/react/new-item-menu-data";
import {
  openAddEditFolderDialog,
  openAssignCollectionsDialog,
  openBulkDeleteDialog,
  openDeleteSharedFolderDialog,
  PasswordReprompt,
} from "@bitwarden/vault-react";
import { openAddItemDialog } from "@bitwarden/vault/react/new-item-menu";
import { VaultItemDialogParams } from "@bitwarden/vault/react/vault-item-dialog";
import { VaultItemDialogResult } from "@bitwarden/vault/react/vault-item-dialog-data";

import {
  CollectionDialogAction,
  CollectionDialogTabType,
} from "../../../../react/admin-console/collections/collection-dialog";
import { openCollectionDialog } from "../../../../react/admin-console/collections/use-vault-collection-dialogs";
import type { VaultItemEvent } from "../../components/vault-items/vault-item-event";

import {
  ActiveFilterLike,
  addCipherCollectionId,
  addCipherInitialValues,
  addCipherOrganizationId,
  assignableCollections,
  assignOrganizationId,
  bulkRestoreToastKey,
  canCreateCipherIn,
  collectionAfterDelete,
  collectionEligibleOrganizations,
  COPY_FIELDS,
  CopyField,
  defaultCollectionOrganizationId,
  filterOrganizationId,
  focusAfterNavFor,
  needsReprompt,
  restoreToastKey,
  splitDeleteItems,
} from "./vault-page-data";
import type { VaultPageNavigate, VaultPageViewModel } from "./vault-page-store";

type C = CipherViewLike;
type T = (key: string, ...args: Array<string | number | undefined>) => string;
type Closable<R> = Pick<DialogRef<R>, "closed">;

export type VaultPageActionsDeps = {
  userId$: Observable<UserId>;
  organizations$: Observable<Organization[]>;
  /** The page's current state: the bridge's `activeFilter` plus the store's view model. */
  state(): { activeFilter: ActiveFilterLike; vm: VaultPageViewModel | undefined };
  refresh(): void;
  navigate: VaultPageNavigate;
  /** Angular `router.navigate(commands)` (absolute). */
  navigateTo(commands: string[]): Promise<unknown>;
  dialogService: Pick<DialogService, "open" | "openSimpleDialog">;
  openItemDialog(params: VaultItemDialogParams): Closable<VaultItemDialogResult | undefined>;
  openAttachments(params: {
    cipherId: CipherId;
    organizationId?: OrganizationId;
    canEditCipher?: boolean;
  }): Closable<{ action: string } | undefined>;
  reprompt: PasswordReprompt;
  formConfigService: {
    buildConfig(
      mode: CipherFormConfig["mode"],
      cipherId?: CipherId,
      cipherType?: CipherType,
    ): Promise<CipherFormConfig>;
  };
  cipherService: {
    get(id: string, userId: UserId): Promise<unknown>;
    cipherViews$(userId: UserId): Observable<CipherView[] | null>;
    cipherView$(userId: UserId, id: CipherId): Observable<CipherView | undefined | null>;
    getFullCipherView(cipher: C): Promise<CipherView>;
    updateWithServer(cipher: CipherView, userId: UserId): Promise<unknown>;
    restoreWithServer(id: string, userId: UserId): Promise<unknown>;
    restoreManyWithServer(ids: string[], userId: UserId): Promise<unknown>;
    deleteWithServer(id: string, userId: UserId): Promise<unknown>;
    softDeleteWithServer(id: string, userId: UserId): Promise<unknown>;
  };
  cipherArchiveService: {
    archiveWithServer(ids: CipherId | CipherId[], userId: UserId): Promise<unknown>;
    unarchiveWithServer(ids: CipherId | CipherId[], userId: UserId): Promise<unknown>;
  };
  collectionService: {
    upsert(data: CollectionData, userId: UserId): Promise<unknown>;
    delete(ids: CollectionId[], userId: UserId): Promise<unknown>;
  };
  /** `VaultFilterService.filteredCollections$`. */
  filteredCollections$: Observable<CollectionView[]>;
  apiService: { deleteCollection(orgId: string, id: string): Promise<unknown> };
  syncService: { fullSync(force: boolean): Promise<unknown> };
  totpService: { getCode$(key: string): Observable<{ code: string }> };
  eventCollectionService: { collect(type: number, cipherId: string): Promise<unknown> };
  platformUtils: { copyToClipboard(text: string, options?: { window: Window }): void };
  messaging: { send(command: string, data?: Record<string, unknown>): void };
  premiumUpgradePrompt: { promptForPremium(organizationId?: OrganizationId): Promise<unknown> };
  toast: {
    showToast(options: {
      variant: "success" | "error" | "info";
      message: string;
      title?: string;
    }): void;
  };
  i18n: { t: T; collator?: Intl.Collator };
  log: { error(...args: unknown[]): void };
  vfo1(): boolean;
};

/**
 * The action half of the legacy personal `VaultComponent`: item, collection and folder actions on
 * the React dialogs (u29), with the same checks, payloads, toasts and navigation as Angular.
 */
export class VaultPageActions {
  private itemDialogOpen = false;

  constructor(private readonly deps: VaultPageActionsDeps) {}

  /** `vaultItemDialogRef != undefined` */
  get hasOpenDialog(): boolean {
    return this.itemDialogOpen;
  }

  private userId(): Promise<UserId> {
    return firstValueFrom(this.deps.userId$);
  }

  private get activeFilter(): ActiveFilterLike {
    return this.deps.state().activeFilter;
  }

  private get vm(): VaultPageViewModel | undefined {
    return this.deps.state().vm;
  }

  private toast(variant: "success" | "error" | "info", key: string, ...args: string[]): void {
    this.deps.toast.showToast({ variant, message: this.deps.i18n.t(key, ...args) });
  }

  private showMissingPermissionsError(): void {
    this.toast("error", "missingPermissions");
  }

  private showErrorToast(): void {
    this.toast("error", "unexpectedError");
  }

  async repromptCipher(ciphers: readonly C[]): Promise<boolean> {
    return !needsReprompt(ciphers) || (await this.deps.reprompt.showPasswordPrompt());
  }

  private go(queryParams: Record<string, string | null>, focusCipherId?: string) {
    return this.deps.navigate(queryParams, {
      replaceUrl: true,
      focusAfterNav: focusAfterNavFor(focusCipherId),
    });
  }

  async handleUnknownCipher(): Promise<void> {
    this.toast("error", "unknownCipher");
    await this.deps.navigate({ itemId: null, cipherId: null });
  }

  /** `onVaultItemsEvent`. */
  async onEvent(event: VaultItemEvent<C>): Promise<void> {
    switch (event.type) {
      case "viewAttachments":
        return this.editCipherAttachments(event.item);
      case "clone":
        return void (await this.cloneCipher(event.item));
      case "restore":
        return event.items.length === 1
          ? this.restore(event.items[0])
          : this.bulkRestore(event.items);
      case "delete":
        return this.handleDeleteEvent(event.items);
      case "copyField":
        return this.copy(event.item, event.field as CopyField);
      case "editCollection":
        return this.editCollection(event.item, CollectionDialogTabType.Info);
      case "viewCollectionAccess":
        return this.editCollection(event.item, CollectionDialogTabType.Access);
      case "assignToCollections":
        return this.bulkAssignToCollections(event.items);
      case "archive":
        return event.items.length === 1
          ? this.archive(event.items[0])
          : this.bulkArchive(event.items);
      case "unarchive":
        return event.items.length === 1
          ? this.unarchive(event.items[0])
          : this.bulkUnarchive(event.items);
      case "toggleFavorite":
        return this.handleFavoriteEvent(event.item);
      case "editCipher":
        return this.editCipher(event.item);
    }
  }

  // ---- item dialog ---------------------------------------------------------------------------

  async openVaultItemDialog(
    mode: VaultItemDialogMode,
    formConfig: CipherFormConfig,
    activeCollectionId?: CollectionId,
  ): Promise<void> {
    this.itemDialogOpen = true;
    let result: VaultItemDialogResult | undefined;
    try {
      const ref = this.deps.openItemDialog({
        mode,
        formConfig,
        activeCollectionId,
        restore: (c) => this.restore(c),
      });
      result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    } finally {
      this.itemDialogOpen = false;
    }
    if (result === VaultItemDialogResult.PremiumUpgrade) {
      return;
    }
    if (result === VaultItemDialogResult.Deleted || result === VaultItemDialogResult.Saved) {
      this.deps.refresh();
    }
    await this.go(
      { cipherId: null, itemId: null, action: null },
      formConfig.originalCipher?.id ?? undefined,
    );
  }

  async addCipher(cipherType?: CipherType): Promise<void> {
    const filter = this.activeFilter;
    const type = cipherType ?? (filter.cipherType as CipherType | undefined);
    const config = await this.deps.formConfigService.buildConfig("add", undefined, type);
    const collectionId = addCipherCollectionId(filter);
    let organizationId = filterOrganizationId(filter);
    if (collectionId) {
      const fromCollection = (await firstValueFrom(this.deps.filteredCollections$)).find(
        (c) => c.id === filter.collectionId,
      )?.organizationId;
      if (fromCollection) {
        organizationId = fromCollection;
      }
    }
    if (!canCreateCipherIn(this.vm?.allOrganizations ?? [], organizationId)) {
      // The organization is suspended and cannot have new items saved to it.
      return;
    }
    config.initialValues = addCipherInitialValues(filter, organizationId, collectionId);
    await this.openVaultItemDialog("form", config);
  }

  /** The `canCreateCipher` getter. */
  canCreateCipher(): boolean {
    const vm = this.vm;
    if (!vm) {
      return true;
    }
    return canCreateCipherIn(
      vm.allOrganizations,
      addCipherOrganizationId(vm.selectedCollection, vm.filter),
    );
  }

  async editCipher(cipher: C, cloneMode?: boolean): Promise<void> {
    return this.editCipherId(uuidAsString(cipher.id), cloneMode);
  }

  private async loadForDialog(id: string): Promise<CipherView | undefined> {
    const cipher = (await this.deps.cipherService.get(id, await this.userId())) as
      CipherView | undefined;
    if (!cipher) {
      await this.handleUnknownCipher();
      return undefined;
    }
    if (cipher.reprompt !== 0 && !(await this.deps.reprompt.showPasswordPrompt())) {
      await this.go({ cipherId: null, itemId: null, action: null }, cipher.id);
      return undefined;
    }
    return cipher;
  }

  async editCipherId(id: string, cloneMode?: boolean): Promise<void> {
    const cipher = await this.loadForDialog(id);
    if (!cipher) {
      return;
    }
    const config = await this.deps.formConfigService.buildConfig(
      cloneMode ? "clone" : "edit",
      cipher.id as CipherId,
      cipher.type,
    );
    await this.openVaultItemDialog("form", config);
  }

  async viewCipherById(id: string): Promise<void> {
    const cipher = await this.loadForDialog(id);
    if (!cipher) {
      return;
    }
    const config = await this.deps.formConfigService.buildConfig(
      cipher.edit ? "edit" : "partial-edit",
      cipher.id as CipherId,
      cipher.type,
    );
    await this.openVaultItemDialog(
      "view",
      config,
      this.vm?.selectedCollection?.node.id as CollectionId | undefined,
    );
  }

  /** The deep link's `clone` (Angular builds a `CipherView` with only the id). */
  cloneCipherById(id: string): Promise<boolean | void> {
    const cipher = new CipherView();
    cipher.id = id;
    return this.cloneCipher(cipher);
  }

  async cloneCipher(cipher: C): Promise<boolean | void> {
    if (CipherViewLikeUtils.hasFido2Credentials(cipher)) {
      const confirmed = await this.deps.dialogService.openSimpleDialog({
        title: { key: "passkeyNotCopied" },
        content: { key: "passkeyNotCopiedAlert" },
        type: "info",
      } as SimpleDialogOptions);
      if (!confirmed) {
        return false;
      }
    }
    await this.editCipher(cipher, true);
  }

  async openAddItemDialog(): Promise<void> {
    const ref = openAddItemDialog(this.deps.dialogService, {
      canCreateCipher: this.canCreateCipher(),
      canCreateFolder: true,
      canCreateCollection: this.vm?.canCreateCollections ?? false,
      canCreateSshKey: true,
    });
    const result: AddItemDialogCloseResult | undefined = await firstValueFrom(ref.closed, {
      defaultValue: undefined,
    });
    if (!result) {
      return;
    }
    if (result.result === "cipher") {
      await this.addCipher(result.cipherType);
    } else if (result.result === "folder") {
      this.addFolder();
    } else {
      await this.addCollection();
    }
  }

  // ---- attachments / favorite / copy -----------------------------------------------------------

  async editCipherAttachments(cipher: C): Promise<void> {
    if (cipher?.reprompt !== 0 && !(await this.deps.reprompt.showPasswordPrompt())) {
      await this.go(
        { cipherId: null, itemId: null },
        typeof cipher?.id === "string" ? cipher.id : undefined,
      );
      return;
    }
    if (cipher.organizationId == null && !this.vm?.canAccessPremium) {
      await this.deps.premiumUpgradePrompt.promptForPremium();
      return;
    } else if (cipher.organizationId != null) {
      const orgId = uuidAsString(cipher.organizationId);
      const org = (await firstValueFrom(this.deps.organizations$)).find((o) => o.id === orgId);
      if (org != null && (org.maxStorageGb == null || org.maxStorageGb === 0)) {
        this.deps.messaging.send("upgradeOrganization", { organizationId: cipher.organizationId });
        return;
      }
    }
    const ref = this.deps.openAttachments({
      cipherId: cipher.id as CipherId,
      organizationId: cipher.organizationId as OrganizationId,
      canEditCipher: cipher.edit,
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (
      result?.action === AttachmentDialogResult.Uploaded ||
      result?.action === AttachmentDialogResult.Removed
    ) {
      this.deps.refresh();
    }
  }

  async handleFavoriteEvent(cipher: C): Promise<void> {
    const userId = await this.userId();
    const full = await this.deps.cipherService.getFullCipherView(cipher);
    full.favorite = !full.favorite;
    await this.deps.cipherService.updateWithServer(full, userId);
    this.toast("success", full.favorite ? "itemAddedToFavorites" : "itemRemovedFromFavorites");
    this.deps.refresh();
  }

  async copy(cipher: C, field: CopyField): Promise<void> {
    const login = CipherViewLikeUtils.getLogin(cipher);
    const spec = COPY_FIELDS[field];
    if (!login || !spec) {
      this.showErrorToast();
      return;
    }
    let value: string | undefined | null;
    if (field === "username") {
      value = login.username;
    } else if (field === "password") {
      value = await this.passwordOf(cipher);
    } else {
      if (!login.totp) {
        this.showErrorToast();
        return;
      }
      value = (await firstValueFrom(this.deps.totpService.getCode$(login.totp))).code;
    }

    if (
      this.deps.reprompt.protectedFields().includes(spec.aType) &&
      !(await this.repromptCipher([cipher]))
    ) {
      return;
    }
    if (!cipher.viewPassword) {
      return;
    }
    if (!value) {
      this.showErrorToast();
      return;
    }
    this.deps.platformUtils.copyToClipboard(value, { window });
    this.deps.toast.showToast({
      variant: "info",
      message: this.deps.i18n.t("valueCopied", this.deps.i18n.t(spec.typeI18nKey)),
    });
    if (spec.event != null) {
      await this.deps.eventCollectionService.collect(spec.event, uuidAsString(cipher.id));
    }
  }

  /** `CipherListView` has no password; load the full view for it. */
  private async passwordOf(cipher: C): Promise<string | undefined> {
    if (!CipherViewLikeUtils.isCipherListView(cipher)) {
      return (cipher as CipherView)?.login?.password;
    }
    const view = await firstValueFrom(
      this.deps.cipherService.cipherView$(await this.userId(), uuidAsString(cipher.id) as CipherId),
    );
    return view?.login.password;
  }

  // ---- archive / restore / delete ----------------------------------------------------------------

  private async confirm(options: SimpleDialogOptions): Promise<boolean> {
    return this.deps.dialogService.openSimpleDialog(options);
  }

  private async runWithToast(
    work: () => Promise<unknown>,
    successKey: string,
    logMessage: string,
  ): Promise<void> {
    try {
      await work();
      this.toast("success", successKey);
      this.deps.refresh();
    } catch (e) {
      this.deps.log.error(logMessage, e);
      this.toast("error", "errorOccurred");
    }
  }

  async archive(cipher: C): Promise<void> {
    if (!(await this.deps.reprompt.passwordRepromptCheck(cipher))) {
      return;
    }
    const confirmed = await this.confirm({
      title: { key: "archiveItem" },
      content: { key: "archiveItemDialogContent" },
      acceptButtonText: { key: "archiveVerb" },
      type: "info",
    } as SimpleDialogOptions);
    if (!confirmed) {
      return;
    }
    const userId = await this.userId();
    await this.runWithToast(
      () => this.deps.cipherArchiveService.archiveWithServer(cipher.id as CipherId, userId),
      "itemArchiveToast",
      "Error archiving cipher",
    );
  }

  async bulkArchive(ciphers: C[]): Promise<void> {
    if (!(await this.repromptCipher(ciphers))) {
      return;
    }
    const confirmed = await this.confirm({
      title: { key: "archiveBulkItems" },
      content: { key: "archiveBulkItemsConfirmDesc" },
      type: "info",
    } as SimpleDialogOptions);
    if (!confirmed) {
      return;
    }
    const userId = await this.userId();
    const ids = ciphers.map((c) => c.id as CipherId);
    await this.runWithToast(
      () => this.deps.cipherArchiveService.archiveWithServer(ids, userId),
      "bulkArchiveItems",
      "Error archiving ciphers",
    );
  }

  async unarchive(cipher: C): Promise<void> {
    if (!(await this.deps.reprompt.passwordRepromptCheck(cipher))) {
      return;
    }
    const userId = await this.userId();
    await this.runWithToast(
      () => this.deps.cipherArchiveService.unarchiveWithServer(cipher.id as CipherId, userId),
      "itemUnarchivedToast",
      "Error unarchiving cipher",
    );
  }

  async bulkUnarchive(ciphers: C[]): Promise<void> {
    if (!(await this.repromptCipher(ciphers))) {
      return;
    }
    const userId = await this.userId();
    const ids = ciphers.map((c) => c.id as CipherId);
    await this.runWithToast(
      () => this.deps.cipherArchiveService.unarchiveWithServer(ids, userId),
      "bulkUnarchiveItems",
      "Error unarchiving ciphers",
    );
  }

  async restore(c: C): Promise<void> {
    if (!CipherViewLikeUtils.isDeleted(c)) {
      return;
    }
    if (!c.edit) {
      this.showMissingPermissionsError();
      return;
    }
    if (!(await this.repromptCipher([c]))) {
      return;
    }
    const message = this.deps.i18n.t(restoreToastKey(c));
    try {
      await this.deps.cipherService.restoreWithServer(uuidAsString(c.id), await this.userId());
      this.deps.toast.showToast({ variant: "success", message });
      this.deps.refresh();
    } catch (e) {
      this.deps.log.error(e);
    }
  }

  async bulkRestore(ciphers: C[]): Promise<void> {
    if (ciphers.some((c) => !c.edit)) {
      this.showMissingPermissionsError();
      return;
    }
    const message = this.deps.i18n.t(bulkRestoreToastKey(ciphers));
    if (!(await this.repromptCipher(ciphers))) {
      return;
    }
    const ids = ciphers.map((c) => uuidAsString(c.id));
    if (ids.length === 0) {
      this.toast("error", "nothingSelected");
      return;
    }
    await this.deps.cipherService.restoreManyWithServer(ids, await this.userId());
    this.deps.toast.showToast({ variant: "success", message });
    this.deps.refresh();
  }

  private async handleDeleteEvent(items: Parameters<typeof splitDeleteItems<C>>[0]) {
    const { ciphers, collections } = splitDeleteItems(items);
    if (ciphers.length === 1 && collections.length === 0) {
      await this.deleteCipher(ciphers[0]);
    } else if (ciphers.length === 0 && collections.length === 1) {
      await this.deleteCollection(collections[0]);
    } else {
      const orgIds = collections.map((c) => c.organizationId);
      const orgs = await firstValueFrom(
        this.deps.organizations$.pipe(map((all) => all.filter((o) => orgIds.includes(o.id)))),
      );
      await this.bulkDelete(ciphers, collections, orgs);
    }
  }

  async deleteCipher(c: C): Promise<void> {
    if (!(await this.repromptCipher([c]))) {
      return;
    }
    if (!c.edit) {
      this.showMissingPermissionsError();
      return;
    }
    const permanent = CipherViewLikeUtils.isDeleted(c);
    const confirmed = await this.confirm({
      title: { key: permanent ? "permanentlyDeleteItem" : "deleteItem" },
      content: { key: permanent ? "permanentlyDeleteItemConfirmation" : "deleteItemConfirmation" },
      type: "warning",
    } as SimpleDialogOptions);
    if (!confirmed) {
      return;
    }
    try {
      const userId = await this.userId();
      const id = uuidAsString(c.id);
      await (permanent
        ? this.deps.cipherService.deleteWithServer(id, userId)
        : this.deps.cipherService.softDeleteWithServer(id, userId));
      this.toast("success", permanent ? "permanentlyDeletedItem" : "deletedItem");
      this.deps.refresh();
    } catch (e) {
      this.deps.log.error(e);
    }
  }

  async bulkDelete(
    ciphers: C[],
    collections: CollectionView[],
    organizations: Organization[],
  ): Promise<void> {
    if (!(await this.repromptCipher(ciphers))) {
      return;
    }
    if (ciphers.length === 0 && collections.length === 0) {
      this.toast("error", "nothingSelected");
      return;
    }
    const canDeleteCollections = collections.every((c) =>
      c.canDelete(organizations.find((o) => o.id == c.organizationId)),
    );
    const canDeleteCiphers = ciphers.every((c) => c.edit);
    if (!canDeleteCollections || !canDeleteCiphers) {
      this.showMissingPermissionsError();
      return;
    }
    const ref = openBulkDeleteDialog(this.deps.dialogService, {
      data: {
        permanent: this.vm?.filter.type === "trash",
        cipherIds: ciphers.map((c) => uuidAsString(c.id)),
        organizations,
        collections,
      },
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result === BulkDeleteDialogResult.Deleted) {
      this.deps.refresh();
    }
  }

  async bulkAssignToCollections(ciphers: C[]): Promise<void> {
    if (!(await this.repromptCipher(ciphers))) {
      return;
    }
    if (ciphers.length === 0) {
      this.deps.toast.showToast({
        variant: "error",
        title: this.deps.i18n.t("errorOccurred"),
        message: this.deps.i18n.t("nothingSelected"),
      });
      return;
    }
    const filter = this.activeFilter;
    const orgId = assignOrganizationId(filter, ciphers);
    const availableCollections = assignableCollections(
      orgId,
      this.vm?.allOrganizations ?? [],
      this.vm?.allCollections ?? [],
    );

    let toAssign: CipherView[];
    if (ciphers.some(CipherViewLikeUtils.isCipherListView)) {
      const views =
        (await firstValueFrom(this.deps.cipherService.cipherViews$(await this.userId()))) ?? [];
      toAssign = views.filter((v) => ciphers.some((c) => c.id === v.id));
    } else {
      toAssign = ciphers as CipherView[];
    }

    const ref = openAssignCollectionsDialog(this.deps.dialogService, {
      data: {
        ciphers: toAssign,
        organizationId: orgId as OrganizationId,
        availableCollections,
        activeCollection: filter.selectedCollectionNode?.node,
      },
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result === CollectionAssignmentResult.Saved) {
      this.deps.refresh();
    }
  }

  // ---- folders / collections ----------------------------------------------------------------------

  addFolder = (): void => {
    openAddEditFolderDialog(this.deps.dialogService);
  };

  editFolder = async (folder: FolderFilter): Promise<void> => {
    const ref = openAddEditFolderDialog(this.deps.dialogService, {
      editFolderConfig: {
        // Shallow copy, so the filter's own node is not renamed; edit the full (nested) name.
        folder: { ...folder, name: folder.fullName ?? folder.name } as never,
      },
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result === AddEditFolderDialogResult.Deleted) {
      await this.deps.navigate({ folderId: null }, { replaceUrl: true });
    }
  };

  async addCollection(): Promise<void> {
    const eligible = collectionEligibleOrganizations(this.vm?.allOrganizations ?? []).sort(
      Utils.getSortFunction(this.deps.i18n as never, "name"),
    );
    const organizationId = defaultCollectionOrganizationId(
      eligible,
      this.activeFilter,
      this.vm?.allCollections ?? [],
    );
    const ref = openCollectionDialog(this.deps.dialogService, {
      organizationId: organizationId as OrganizationId,
      parentCollectionId: this.vm?.filter.collectionId,
      showOrgSelector: true,
      limitNestedCollections: true,
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result?.action === CollectionDialogAction.Saved) {
      if (result.collection) {
        await this.deps.collectionService.upsert(
          new CollectionData(result.collection as CollectionDetailsResponse),
          await this.userId(),
        );
      }
      this.deps.refresh();
    }
  }

  async editCollection(c: CollectionView, tab: CollectionDialogTabType): Promise<void> {
    const ref = openCollectionDialog(this.deps.dialogService, {
      collectionId: c.id,
      organizationId: c.organizationId,
      initialTab: tab,
      limitNestedCollections: true,
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result === undefined) {
      return;
    }
    const userId = await this.userId();
    if (result.action === CollectionDialogAction.Saved) {
      if (result.collection) {
        await this.deps.collectionService.upsert(
          new CollectionData(result.collection as CollectionDetailsResponse),
          userId,
        );
      }
      this.deps.refresh();
    } else if (result.action === CollectionDialogAction.Deleted) {
      const { navigateAway, parentId } = collectionAfterDelete(this.vm?.selectedCollection, c.id);
      await this.deps.collectionService.delete([result.collection?.id as CollectionId], userId);
      this.deps.refresh();
      if (navigateAway) {
        await this.deps.navigate({ collectionId: parentId }, { replaceUrl: true });
      }
    }
  }

  async deleteCollection(collection: CollectionView): Promise<void> {
    const organization = (await firstValueFrom(this.deps.organizations$)).find(
      (o) => o.id === collection.organizationId,
    );
    if (!collection.canDelete(organization)) {
      this.showMissingPermissionsError();
      return;
    }
    const vfo1 = this.deps.vfo1();
    const confirmed = vfo1
      ? ((await lastValueFrom(
          openDeleteSharedFolderDialog(this.deps.dialogService, collection.name).closed,
          { defaultValue: undefined },
        )) ?? false)
      : await this.confirm({
          title: collection.name,
          content: { key: "deleteCollectionConfirmation" },
          type: "warning",
        } as SimpleDialogOptions);
    if (!confirmed) {
      return;
    }
    try {
      const { navigateAway, parentId } = collectionAfterDelete(
        this.vm?.selectedCollection,
        collection.id,
      );
      await this.deps.apiService.deleteCollection(collection.organizationId, collection.id);
      await this.deps.collectionService.delete(
        [collection.id as CollectionId],
        await this.userId(),
      );
      // Deleting collections alters the ciphers, so sync for fresh cipher data.
      await this.deps.syncService.fullSync(true);
      this.deps.toast.showToast({
        variant: "success",
        message: vfo1
          ? this.deps.i18n.t("sharedFolderDeleted")
          : this.deps.i18n.t("deletedCollectionId", collection.name),
      });
      if (navigateAway) {
        await this.deps.navigate({ collectionId: parentId }, { replaceUrl: true });
      }
      this.deps.refresh();
    } catch (e) {
      this.deps.log.error(e);
    }
  }

  navigateToGetPremium(): Promise<unknown> {
    return this.deps.navigateTo(["/settings/subscription/premium"]);
  }
}
