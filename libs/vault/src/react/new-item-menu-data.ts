import { CipherType } from "@bitwarden/common/vault/enums";
import { RestrictedCipherType } from "@bitwarden/common/vault/services/restricted-item-types.service";
import {
  CIPHER_MENU_ITEMS,
  CipherMenuItem,
  DIALOG_CIPHER_MENU_ITEMS,
} from "@bitwarden/common/vault/types/cipher-menu-items";

import { vfo1IconClass, vfo1Key } from "./collection-folder-dialogs-data";

/** Same values as the Angular `AddItemGridResult` (re-exported there as `AddItemDialogResult`). */
export const AddItemGridResult = Object.freeze({
  Cipher: "cipher",
  Folder: "folder",
  Collection: "collection",
} as const);

export type AddItemGridResult =
  | { result: typeof AddItemGridResult.Cipher; cipherType: CipherType }
  | { result: typeof AddItemGridResult.Folder }
  | { result: typeof AddItemGridResult.Collection };

export { AddItemGridResult as AddItemDialogResult };
export type AddItemDialogCloseResult = AddItemGridResult;

/** Same shape as the Angular `AddItemDialogData`. */
export type AddItemDialogData = {
  canCreateCipher?: boolean;
  canCreateFolder: boolean;
  canCreateCollection: boolean;
  canCreateSshKey: boolean;
};

export type NewItemPermissions = {
  canCreateCipher: boolean;
  canCreateFolder: boolean;
  canCreateCollection: boolean;
  canCreateSshKey: boolean;
};

function allowedCipherItems<T extends CipherMenuItem>(
  items: readonly T[],
  restricted: readonly RestrictedCipherType[],
  canCreateCipher: boolean,
  canCreateSshKey: boolean,
): T[] {
  if (!canCreateCipher) {
    return [];
  }
  return items.filter((item) => {
    if (!canCreateSshKey && item.type === CipherType.SshKey) {
      return false;
    }
    return !restricted.some((r) => r.cipherType === item.type);
  });
}

/** `NewCipherMenuComponent.cipherMenuItems$`. */
export function newCipherMenuItems(
  restricted: readonly RestrictedCipherType[],
  canCreateCipher: boolean,
  canCreateSshKey: boolean,
): CipherMenuItem[] {
  return allowedCipherItems(CIPHER_MENU_ITEMS, restricted, canCreateCipher, canCreateSshKey);
}

/** `NewCipherMenuComponent.isOnlyCollectionCreation`. */
export function isOnlyCollectionCreation(p: Omit<NewItemPermissions, "canCreateSshKey">): boolean {
  return !p.canCreateCipher && !p.canCreateFolder && p.canCreateCollection;
}

/** `NewCipherMenuComponent.getButtonLabel` (an i18n key). */
export function newCipherButtonLabelKey(
  p: Omit<NewItemPermissions, "canCreateSshKey">,
  buttonType: string,
  vfo1: boolean,
): string {
  if (isOnlyCollectionCreation(p)) {
    return vfo1Key(vfo1, "addCollection", "addSharedFolder");
  }
  return buttonType === "secondary" ? "addItem" : "add";
}

/** The menu renders only when something can be created (both template branches). */
export function canCreateAnything(p: Omit<NewItemPermissions, "canCreateSshKey">): boolean {
  return p.canCreateCipher || p.canCreateCollection || p.canCreateFolder;
}

export type AddItemGridItem = {
  icon: string;
  labelKey: string;
  subtitleKey: string;
  result: AddItemGridResult;
};

/** `AddItemGridComponent.items`. */
export function addItemGridItems(
  p: NewItemPermissions,
  restricted: readonly RestrictedCipherType[],
  vfo1: boolean,
): AddItemGridItem[] {
  const items: AddItemGridItem[] = allowedCipherItems(
    DIALOG_CIPHER_MENU_ITEMS,
    restricted,
    p.canCreateCipher,
    p.canCreateSshKey,
  ).map((item) => ({
    icon: item.icon,
    labelKey: item.labelKey,
    subtitleKey: item.subtitleKey,
    result: { result: AddItemGridResult.Cipher, cipherType: item.type },
  }));

  if (p.canCreateFolder) {
    items.push({
      icon: "bwi-folder",
      labelKey: "folder",
      subtitleKey: "folderSubtitle",
      result: { result: AddItemGridResult.Folder },
    });
  }

  if (p.canCreateCollection) {
    items.push({
      icon: vfo1IconClass("bwi-collection-shared", vfo1),
      labelKey: vfo1 ? "sharedFolder" : "collection",
      subtitleKey: "collectionSubtitle",
      result: { result: AddItemGridResult.Collection },
    });
  }

  return items;
}

/** `AddItemDialogComponent.dialogSize`; the grid also goes two-column at the same count. */
export const ADD_ITEM_LARGE_THRESHOLD = 6;
export function addItemDialogSize(itemCount: number): "large" | "default" {
  return itemCount >= ADD_ITEM_LARGE_THRESHOLD ? "large" : "default";
}
