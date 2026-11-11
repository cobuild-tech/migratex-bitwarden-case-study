import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import type { CipherFormMode } from "../cipher-form/abstractions/cipher-form-config.service";

/** Framework-free rules of `VaultItemDialogComponent`, copied out so React can share them. */

export type VaultItemDialogMode = "view" | "form";

/** Same values as the Angular `VaultItemDialogResult`. */
export const VaultItemDialogResult = Object.freeze({
  Saved: "saved",
  Deleted: "deleted",
  PremiumUpgrade: "premiumUpgrade",
  Restored: "restored",
} as const);

export type VaultItemDialogResult =
  (typeof VaultItemDialogResult)[keyof typeof VaultItemDialogResult];

type TitleMode = "view" | "edit" | "new";

/** `updateTitle()`'s translation table. */
export function vaultItemDialogTitleKey(
  dialogMode: VaultItemDialogMode,
  formMode: CipherFormMode,
  type: CipherType,
  newItemTypes: boolean,
): string {
  let mode: TitleMode = "view";
  if (dialogMode === "form") {
    mode = formMode === "edit" || formMode === "partial-edit" ? "edit" : "new";
  }
  const note = {
    view: newItemTypes ? "viewItemHeaderSecureNote" : "viewItemHeaderNoteSentenceCase",
    new: newItemTypes ? "addItemHeaderSecureNote" : "addItemHeaderNote",
    edit: newItemTypes ? "editItemHeaderSecureNote" : "editItemHeaderNoteSentenceCase",
  };
  const table: Record<TitleMode, Partial<Record<CipherType, string>>> = {
    view: {
      [CipherType.Login]: "viewItemHeaderLoginSentenceCase",
      [CipherType.Card]: "viewItemHeaderCardSentenceCase",
      [CipherType.Identity]: "viewItemHeaderIdentitySentenceCase",
      [CipherType.SecureNote]: note.view,
      [CipherType.SshKey]: "viewItemHeaderSshKey",
      [CipherType.BankAccount]: "viewItemHeaderBankAccount",
      [CipherType.DriversLicense]: "viewItemHeaderLicense",
      [CipherType.Passport]: "viewItemHeaderPassport",
    },
    new: {
      [CipherType.Login]: "addItemHeaderLogin",
      [CipherType.Card]: "addItemHeaderCard",
      [CipherType.Identity]: "addItemHeaderIdentity",
      [CipherType.SecureNote]: note.new,
      [CipherType.SshKey]: "addItemHeaderSshKey",
      [CipherType.BankAccount]: "addItemHeaderBankAccount",
      [CipherType.DriversLicense]: "addItemHeaderDriversLicense",
      [CipherType.Passport]: "addItemHeaderPassport",
    },
    edit: {
      [CipherType.Login]: "editItemHeaderLoginSentenceCase",
      [CipherType.Card]: "editItemHeaderCardSentenceCase",
      [CipherType.Identity]: "editItemHeaderIdentitySentenceCase",
      [CipherType.SecureNote]: note.edit,
      [CipherType.SshKey]: "editItemHeaderSshKey",
      [CipherType.BankAccount]: "editItemHeaderBankAccount",
      [CipherType.DriversLicense]: "editItemHeaderLicense",
      [CipherType.Passport]: "editItemHeaderPassport",
    },
  };
  return table[mode][type] as string;
}

export type VaultItemDialogFlagsInput = {
  cipher: CipherView | undefined;
  dialogMode: VaultItemDialogMode;
  formMode: CipherFormMode;
  loadForm: boolean;
  formReady: boolean;
  canEdit: boolean;
  showRestore: boolean;
  isAdminConsoleAction: boolean;
  userCanArchive: boolean;
};

/** The template getters (`showCancel`, `showEdit`, …) of `VaultItemDialogComponent`. */
export function vaultItemDialogFlags(input: VaultItemDialogFlagsInput) {
  const { cipher, dialogMode, formMode } = input;
  const isTrashFilter = !!cipher?.isDeleted;
  const loadingForm = input.loadForm && !input.formReady;
  const showCipherView = cipher != undefined && (dialogMode === "view" || loadingForm);
  const isPartialData = cipher?.partial ?? false;
  const isCipherArchived = !!cipher?.isArchived;
  return {
    isTrashFilter,
    loadingForm,
    showCipherView,
    isPartialData,
    isCipherArchived,
    disableEdit: !input.canEdit && formMode !== "partial-edit",
    showCancel: !isTrashFilter && !showCipherView,
    showClose: isTrashFilter && !input.showRestore,
    // Angular compares with `!== null`, so an undefined cipher (add mode) still shows them.
    showActionButtons: cipher !== null && formMode !== "clone",
    showEdit: showCipherView && !isTrashFilter && !input.showRestore && !isPartialData,
    showArchiveOptions: !input.isAdminConsoleAction && dialogMode === "view",
    showArchiveBtn: input.userCanArchive && !!cipher?.canBeArchived,
    showUnarchiveBtn: isCipherArchived && !cipher?.isDeleted,
  };
}

/** `deleteCipher()`: delete as admin for admin-console actions on manageable or unassigned items. */
export function deleteAsAdmin(
  isAdminConsoleAction: boolean | undefined,
  canEditAllCiphers: boolean | undefined,
  cipherIsUnassigned: boolean,
): boolean {
  return !!isAdminConsoleAction && (!!canEditAllCiphers || cipherIsUnassigned);
}

/** Decryption failure dialog keys (singular vs plural). */
export function decryptionFailureKeys(count: number) {
  const single = count === 1;
  return {
    description: single ? "couldNotDecryptVaultItem" : "couldNotDecryptVaultItems",
    label: single ? "itemId" : "itemIds",
    copyButton: single ? "copyId" : "copyAllIds",
  };
}
