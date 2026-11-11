import {
  CollectionTypes,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { UnionOfValues } from "@bitwarden/common/vault/types/union-of-values";

/**
 * Framework-free rules for the u29 package g dialogs (assign collections, bulk delete, bulk move,
 * add/edit folder, delete folder, delete shared folder), copied out of the Angular components so
 * the React ports and their specs share one source of truth.
 */

type Translate = (key: string, ...args: Array<string | number | undefined>) => string;

/** A `SelectItemView` as `bit-multi-select` (and the React `MultiSelect`) consumes it. */
export type CollectionSelectItem = {
  id: string;
  icon?: string;
  labelName: string;
  listName: string;
};

/** Translation descriptor accepted by `openSimpleDialog`. */
export type DialogTranslation = { key: string; placeholders?: Array<string | number> };

/** `vfo1I18n` pipe: the VFO1 key when the flag is on, else the legacy key. */
export const vfo1Key = (vfo1: boolean, legacy: string, vfo1Replacement: string) =>
  vfo1 ? vfo1Replacement : legacy;

/** `Vfo1TerminologyService.iconClass`. */
export function vfo1IconClass(icon: string, vfo1: boolean): string {
  if (!vfo1) {
    return icon;
  }
  return icon === "bwi-collection-shared" || icon === "bwi-collection" ? "bwi-shared-folder" : icon;
}

/**
 * Splits a translated sentence around a marker substituted for a placeholder, so the placeholder
 * value can be rendered in its own (italic) span while translators keep word order.
 */
export function splitAroundMarker(sentence: string, marker: string): [string, string] {
  const [before = "", after = ""] = sentence.split(marker);
  return [before, after];
}

// ---------------------------------------------------------------------------------------------
// Assign collections
// ---------------------------------------------------------------------------------------------

export interface CollectionAssignmentParams {
  organizationId: OrganizationId;
  /** The ciphers to be assigned to the collections selected in the dialog. */
  ciphers: CipherView[];
  /** The collections available to assign the ciphers to. */
  availableCollections: CollectionView[];
  /**
   * The currently filtered collection. Selected by default. If the user deselects it in the dialog
   * then it will be removed from the ciphers upon submission.
   */
  activeCollection?: CollectionView;
  /** Use the `/admin` endpoint for a SINGLE cipher (bulk handles admin internally). */
  isSingleCipherAdmin?: boolean;
}

export const CollectionAssignmentResult = {
  Saved: "saved",
  Canceled: "canceled",
} as const;
export type CollectionAssignmentResult = UnionOfValues<typeof CollectionAssignmentResult>;

export const MY_VAULT_ID = "MyVault";

/** Sentinel substituted for the org name in the transfer warning (see `transferWarningSegments`). */
export const ORG_NAME_TOKEN = "￼";

/** `AssignCollectionsComponent.getOrgIcon`. */
export function assignOrgIcon(tier: ProductTierType): "bwi-family" | "bwi-business" {
  return tier === ProductTierType.Free || tier === ProductTierType.Families
    ? "bwi-family"
    : "bwi-business";
}

/**
 * `canAccessDefaultCollection`: the Default (My Items) collection is offered only when every cipher
 * is unassigned or already in a Default collection.
 */
export function canAccessDefaultCollection(
  ciphers: CipherView[],
  collections: CollectionView[],
): boolean {
  const byId = Object.fromEntries(collections.map((c) => [c.id, c]));
  return ciphers.every(
    (cipher) =>
      !cipher.collectionIds.length ||
      cipher.collectionIds.some((id) => byId[id]?.type === CollectionTypes.DefaultUserCollection),
  );
}

/** Maps a collection to the multi-select item shape (icon per type, VFO1 icon swap). */
export function collectionSelectItem(c: CollectionView, vfo1: boolean): CollectionSelectItem {
  return {
    icon: vfo1IconClass(
      c.type === CollectionTypes.DefaultUserCollection ? "bwi-user" : "bwi-collection-shared",
      vfo1,
    ),
    id: c.id,
    labelName: c.name,
    listName: c.name,
  };
}

/** `handleOrganizationCiphers`: the editable collections of an org the ciphers already belong to. */
export function assignableCollections(
  params: Pick<CollectionAssignmentParams, "ciphers" | "availableCollections">,
  org: Organization,
): CollectionView[] {
  const allowDefault = canAccessDefaultCollection(params.ciphers, params.availableCollections);
  return params.availableCollections.filter(
    (c) =>
      c.canEditItems(org) && (allowDefault || c.type !== CollectionTypes.DefaultUserCollection),
  );
}

/** `getCollectionsForOrganization`: non-read-only collections of the org picked in the selector. */
export function orgCollectionsForTransfer(
  collections: CollectionView[],
  orgId: OrganizationId,
  ciphers: CipherView[],
): CollectionView[] {
  const allowDefault = canAccessDefaultCollection(ciphers, collections);
  return collections
    .filter((c) => c.organizationId === orgId)
    .filter(
      (c) => !c.readOnly && (allowDefault || c.type !== CollectionTypes.DefaultUserCollection),
    );
}

/** `setReadOnlyCollectionNames`: read-only collections the ciphers sit in (cannot be removed). */
export function readOnlyCollectionNames(
  params: Pick<CollectionAssignmentParams, "ciphers" | "availableCollections">,
  org: Organization | undefined,
): string[] {
  return params.availableCollections
    .filter(
      (c) =>
        c.readOnly &&
        params.ciphers.some((cipher) => cipher.collectionIds.includes(c.id)) &&
        !c.canEditItems(org as Organization),
    )
    .map((c) => c.name);
}

/**
 * The initial selection: the single cipher's assigned collections (minus the active one), then
 * the active collection. Sorted with the collator, like `selectCollections`.
 */
export function initialAssignSelection(
  params: Pick<CollectionAssignmentParams, "ciphers" | "activeCollection">,
  available: CollectionSelectItem[],
  vfo1: boolean,
  compare: (a: string, b: string) => number,
): CollectionSelectItem[] {
  const sort = (items: CollectionSelectItem[]) =>
    [...items].sort((a, b) => compare(a.labelName, b.labelName));
  let selected: CollectionSelectItem[] = [];
  if (params.ciphers.length === 1) {
    const assigned = params.ciphers[0].collectionIds;
    const fromCipher = available.filter(
      (c) => assigned.includes(c.id) && c.id !== params.activeCollection?.id,
    );
    if (fromCipher.length > 0) {
      selected = sort([...selected, ...fromCipher]);
    }
  }
  if (params.activeCollection) {
    selected = sort([
      ...selected,
      {
        icon: vfo1IconClass("bwi-collection-shared", vfo1),
        id: params.activeCollection.id,
        labelName: params.activeCollection.name,
        listName: params.activeCollection.name,
      },
    ]);
  }
  return selected;
}

/** Counts from `initializeItems`. */
export type AssignmentCounts = {
  totalItemCount: number;
  editableItems: CipherView[];
  editableItemCount: number;
  personalItemsCount: number;
  readonlyItemCount: number;
};

export function assignmentCounts(
  ciphers: CipherView[],
  org: Pick<Organization, "canEditAllCiphers"> | undefined,
): AssignmentCounts {
  const totalItemCount = ciphers.length;
  if (!org) {
    // No org (or "My vault"): every cipher is a personal item.
    return {
      totalItemCount,
      editableItems: ciphers,
      editableItemCount: ciphers.length,
      personalItemsCount: ciphers.length,
      // Angular leaves this undefined here, which never shows the warning.
      readonlyItemCount: 0,
    };
  }
  const editableItems = org.canEditAllCiphers ? ciphers : ciphers.filter((c) => c.edit);
  return {
    totalItemCount,
    editableItems,
    editableItemCount: editableItems.length,
    personalItemsCount: ciphers.filter((c) => c.organizationId == null).length,
    readonlyItemCount: totalItemCount - editableItems.length,
  };
}

/** `collectionAssignmentToastKey`. */
export function collectionAssignmentToastKey(
  ciphersCount: number,
  collectionsCount: number,
  vfo1: boolean,
): string {
  if (ciphersCount === 1) {
    return collectionsCount === 1
      ? vfo1Key(vfo1, "itemMovedToCollection", "itemAddedToSharedFolder")
      : vfo1Key(vfo1, "itemMovedToCollections", "itemAddedToSharedFolders");
  }
  return collectionsCount === 1
    ? vfo1Key(vfo1, "itemsMovedToCollection", "itemsAddedToSharedFolder")
    : vfo1Key(vfo1, "itemsMovedToCollections", "itemsAddedToSharedFolders");
}

/** `transferWarningText`. */
export function transferWarningText(
  t: Translate,
  vfo1: boolean,
  orgName: string | undefined,
  itemsCount: number,
): string {
  const haveOrgName = !!orgName;
  if (itemsCount > 1 && haveOrgName) {
    return t("personalItemsWithOrgTransferWarningPlural", itemsCount, orgName);
  }
  if (itemsCount > 1) {
    return vfo1
      ? t("personalItemsVaultTransferWarningPlural", itemsCount)
      : t("personalItemsTransferWarningPlural", itemsCount);
  }
  if (itemsCount === 1 && haveOrgName) {
    return t("personalItemWithOrgTransferWarningSingular", orgName);
  }
  return vfo1
    ? t("personalItemVaultTransferWarningSingular")
    : t("personalItemTransferWarningSingular");
}

export type TransferWarningSegments =
  | { italicize: false; text: string }
  | { italicize: true; before: string; orgName: string; after: string };

/** `transferWarningSegments`: splits the sentence so the org name can be italicized. */
export function transferWarningSegments(
  t: Translate,
  vfo1: boolean,
  orgName: string | undefined,
  itemsCount: number,
): TransferWarningSegments {
  if (!orgName) {
    return { italicize: false, text: transferWarningText(t, vfo1, orgName, itemsCount) };
  }
  const sentence =
    itemsCount > 1
      ? t("personalItemsWithOrgTransferWarningPlural", itemsCount, ORG_NAME_TOKEN)
      : t("personalItemWithOrgTransferWarningSingular", ORG_NAME_TOKEN);
  const [before, after] = splitAroundMarker(sentence, ORG_NAME_TOKEN);
  return { italicize: true, before, orgName, after };
}

/** `submitButtonText`: "assign" when VFO1 is off, else "transferAndAdd" / "add". */
export function assignSubmitButtonKey(vfo1: boolean, personalItemsCount: number): string {
  if (!vfo1) {
    return "assign";
  }
  return personalItemsCount > 0 ? "transferAndAdd" : "add";
}

// ---------------------------------------------------------------------------------------------
// Bulk delete (web dialog + web adapter)
// ---------------------------------------------------------------------------------------------

export interface BulkDeleteDialogParams {
  cipherIds?: string[];
  permanent?: boolean;
  organization?: Organization;
  organizations?: Organization[];
  collections?: CollectionView[];
  unassignedCiphers?: string[];
}

export const BulkDeleteDialogResult = {
  Deleted: "deleted",
  Canceled: "canceled",
} as const;
export type BulkDeleteDialogResult = UnionOfValues<typeof BulkDeleteDialogResult>;

/** Item toast after a delete (`BulkDeleteDialogComponent.submit` and the adapter). */
export function deletedItemsToastKey(permanent: boolean, count: number): string {
  if (permanent) {
    return count === 1 ? "permanentlyDeletedItem" : "permanentlyDeletedItems";
  }
  return count === 1 ? "deletedItem" : "deletedItems";
}

/**
 * `BulkDeleteDialogComponent.deleteCollections` permission gate: `true` when every collection can be
 * deleted. Returns `undefined` when there is no org context at all (Angular skips the delete).
 */
export function canDeleteCollections(
  collections: CollectionView[],
  organization: Organization | undefined,
  organizations: Organization[] | undefined,
): boolean | undefined {
  if (organization) {
    return !collections.some((c) => !c.canDelete(organization));
  }
  if (organizations && collections) {
    for (const org of organizations) {
      const orgCollections = collections.filter((c) => c.organizationId === org.id);
      if (orgCollections.some((c) => !c.canDelete(org))) {
        return false;
      }
    }
    return true;
  }
  return undefined;
}

/** `BulkDeleteDialogWebAdapter.itemDeleteTitle`. */
export function itemDeleteTitle(permanent: boolean, count: number): DialogTranslation {
  if (count === 1) {
    return { key: permanent ? "deleteItemPermanently" : "deleteItem" };
  }
  return {
    key: permanent ? "deleteItemsPermanentlyCount" : "deleteItemsCount",
    placeholders: [count],
  };
}

/** `BulkDeleteDialogWebAdapter.itemDeleteContent`. */
export function itemDeleteContent(permanent: boolean, count: number): DialogTranslation {
  if (permanent) {
    return { key: count === 1 ? "deleteItemPermanentlyDesc" : "deleteItemsPermanentlyDesc" };
  }
  return { key: count === 1 ? "deleteItemDesc" : "deleteItemsDesc" };
}

/** Collection-delete confirmation copy (adapter, generic simple dialog path). */
export function collectionDeleteDialogCopy(
  count: number,
  vfo1: boolean,
): { title: DialogTranslation; content: DialogTranslation } {
  return {
    title:
      count === 1
        ? { key: "deleteCollection" }
        : {
            key: vfo1 ? "deleteSharedFoldersCount" : "deleteCollectionsCount",
            placeholders: [count],
          },
    content: {
      key: vfo1
        ? "deleteSharedFoldersKeepItemsDesc"
        : count === 1
          ? "deleteCollectionDesc"
          : "deleteCollectionsDesc",
    },
  };
}

/** Collection toast in the adapter. */
export function collectionsDeletedToastKey(count: number, vfo1: boolean): string {
  if (vfo1) {
    return count === 1 ? "sharedFolderDeleted" : "sharedFoldersDeleted";
  }
  return count === 1 ? "collectionDeleted" : "collectionsDeleted";
}

// ---------------------------------------------------------------------------------------------
// Bulk move
// ---------------------------------------------------------------------------------------------

export interface BulkMoveDialogParams {
  cipherIds?: string[];
}

export const BulkMoveDialogResult = {
  Moved: "moved",
  Canceled: "canceled",
} as const;
export type BulkMoveDialogResult = UnionOfValues<typeof BulkMoveDialogResult>;

export const movedItemsToastKey = (count: number) => (count === 1 ? "movedItem" : "movedItems");

// ---------------------------------------------------------------------------------------------
// Folders
// ---------------------------------------------------------------------------------------------

export const AddEditFolderDialogResult = {
  Created: "created",
  Deleted: "deleted",
} as const;
export type AddEditFolderDialogResult = UnionOfValues<typeof AddEditFolderDialogResult>;

/**
 * The folder-name rule: a bare `required` without VFO1; with VFO1, a trimmed-empty name yields
 * `folderNameRequired` with the `enterAName` message.
 */
export function folderNameErrors(
  value: string,
  vfo1: boolean,
  t: Translate,
): Record<string, unknown> | null {
  if (!vfo1) {
    return value == null || value.length === 0 ? { required: true } : null;
  }
  if ((value ?? "").trim().length === 0) {
    return { folderNameRequired: { message: t("enterAName") } };
  }
  return null;
}

/** `AddEditFolderDialogComponent.savedMessageKey`. */
export function folderSavedMessageKey(vfo1: boolean, variant: "add" | "edit"): string {
  if (!vfo1) {
    return "editedFolder";
  }
  return variant === "edit" ? "folderEdited" : "addedFolder";
}

/** One folder is named in the copy; several are referred to by count alone. */
export type DeleteFolderDialogParams = { folderName: string } | { count: number };

export interface DeleteSharedFolderDialogParams {
  /** Decrypted name of the shared folder being deleted. */
  folderName: string;
}

/** Control character marker for the folder-name placeholder (never in translated copy). */
export const FOLDER_NAME_MARKER = "\u0000";

/** `DeleteFolderDialogComponent` title and description parts. */
export function deleteFolderCopy(
  params: DeleteFolderDialogParams,
  t: Translate,
): { title: string; folderName?: string; before: string; after: string } {
  if ("folderName" in params) {
    const [before, after] = splitAroundMarker(
      t("deleteFolderDescription", FOLDER_NAME_MARKER),
      FOLDER_NAME_MARKER,
    );
    return { title: t("deleteFolder"), folderName: params.folderName, before, after };
  }
  return {
    title: t("deleteFoldersCount", params.count),
    before: t("deleteFoldersDescription"),
    after: "",
  };
}
