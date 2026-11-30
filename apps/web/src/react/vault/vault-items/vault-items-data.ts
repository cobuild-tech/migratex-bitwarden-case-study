/**
 * Framework-free rules of the web `app-vault-items` table (`VaultItemsComponent`,
 * `VaultCipherRowComponent`, `VaultCollectionRowComponent`), copied out of the Angular components
 * so the React table and its specs share one source. Keep in step with the Angular files until u32.
 */
import {
  CollectionAdminView,
  CollectionView,
  Unassigned,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import type { VaultItem } from "@bitwarden/vault";

import { GroupView } from "../../../app/admin-console/organizations/core/views/group.view";
import {
  CollectionPermission,
  convertToPermission,
  getPermissionList,
  permissionLabelId,
} from "../../../app/admin-console/organizations/shared/components/access-selector/access-selector.models";

/** Fixed row height the virtual scroll windows by (`RowHeight`). */
export const RowHeight = 76.5;
export const RowHeightClass = "tw-h-[76.5px]";
export const MaxSelectionCount = 500;

export type ItemPermission = CollectionPermission | "NoAccess";
export type SortDirection = "asc" | "desc";

/** `CollectionView` methods, typed loosely: the views are nullable-strict-ignored in Angular. */
const orgOf = (organizations: Organization[], organizationId: string | undefined | null) =>
  organizations.find((o) => o.id === organizationId);

/** Width of the options column: quick copy shows one icon per field. */
export function optionsColumnWidthClass(showQuickCopyActions: boolean): string {
  return showQuickCopyActions ? "tw-w-48" : "tw-w-32";
}

// --- collection permissions (VaultItemsComponent) ---------------------------------------------

export function canEditCollection(collection: CollectionView, organizations: Organization[]) {
  if (collection.id === Unassigned) {
    return false;
  }
  return collection.canEdit(orgOf(organizations, collection.organizationId)!);
}

export function canDeleteCollection(collection: CollectionView, organizations: Organization[]) {
  if (collection.id === Unassigned) {
    return false;
  }
  return collection.canDelete(orgOf(organizations, collection.organizationId)!);
}

export function canViewCollectionInfo(collection: CollectionView, organizations: Organization[]) {
  return collection.canViewCollectionInfo(orgOf(organizations, collection.organizationId));
}

// --- cipher permissions (VaultItemsComponent) -------------------------------------------------

export type CipherPermissionContext = {
  allOrganizations: Organization[];
  allCollections: CollectionView[];
  viewingOrgVault: boolean;
  showAdminActions: boolean;
  activeCollection?: CollectionView;
};

export function canEditCipher(cipher: CipherViewLike, ctx: CipherPermissionContext): boolean {
  if (cipher.organizationId == null) {
    return true;
  }
  const organization = orgOf(ctx.allOrganizations, cipher.organizationId as string);
  return !!((organization?.canEditAllCiphers && ctx.viewingOrgVault) || cipher.edit);
}

export function canAssignCollections(
  cipher: CipherViewLike,
  ctx: CipherPermissionContext,
): boolean {
  const organization = orgOf(ctx.allOrganizations, cipher.organizationId as string);
  const editableCollections = ctx.allCollections.filter((c) => !c.readOnly);
  return !!(
    (organization?.canEditAllCiphers && ctx.viewingOrgVault) ||
    (CipherViewLikeUtils.canAssignToCollections(cipher) && editableCollections.length > 0)
  );
}

export function canManageCollection(cipher: CipherViewLike, ctx: CipherPermissionContext): boolean {
  if (cipher.organizationId == null) {
    return true;
  }
  if (ctx.showAdminActions) {
    const organization = orgOf(ctx.allOrganizations, cipher.organizationId as string);
    if (cipher.collectionIds.length === 0) {
      return organization?.canEditUnmanagedCollections === true;
    }
    if (
      organization?.permissions.editAnyCollection ||
      (organization?.allowAdminAccessToAllCollectionItems && organization.isAdmin)
    ) {
      return true;
    }
  }
  if (ctx.activeCollection) {
    return ctx.activeCollection.manage === true;
  }
  return ctx.allCollections
    .filter((c) => (cipher.collectionIds as string[]).includes(c.id as string))
    .some((collection) => collection.manage);
}

// --- items and selection ----------------------------------------------------------------------

/** `refreshItems`: collections first, then the ciphers whose type is not restricted. */
export function buildItems<C extends CipherViewLike>(
  collections: CollectionView[],
  ciphers: C[],
  isRestricted: (cipher: C) => boolean,
): VaultItem<C>[] {
  return [
    ...collections.map((collection) => ({ collection })),
    ...ciphers.filter((cipher) => !isRestricted(cipher)).map((cipher) => ({ cipher })),
  ];
}

/**
 * Selectable items: ciphers the user can edit (never partial ones), collections they can edit
 * or delete.
 */
export function editableItems<C extends CipherViewLike>(
  items: VaultItem<C>[],
  ctx: CipherPermissionContext,
): VaultItem<C>[] {
  return items.filter(
    (item) =>
      (item.cipher !== undefined &&
        canEditCipher(item.cipher, ctx) &&
        !CipherViewLikeUtils.isPartial(item.cipher)) ||
      (item.collection !== undefined &&
        (canEditCollection(item.collection, ctx.allOrganizations) ||
          canDeleteCollection(item.collection, ctx.allOrganizations))),
  );
}

export type ItemSort<C extends CipherViewLike> = {
  column?: string;
  direction: SortDirection;
  fn?: (a: VaultItem<C>, b: VaultItem<C>, direction?: SortDirection) => number;
};

/** `getSortedEditableItems`: the editable items in the table's visual order. */
export function sortedEditableItems<C extends CipherViewLike>(
  items: VaultItem<C>[],
  sort: ItemSort<C> | undefined,
): VaultItem<C>[] {
  const copy = [...items];
  if (!sort || !sort.fn) {
    return copy;
  }
  const modifier = sort.direction === "asc" ? 1 : -1;
  return copy.sort((a, b) => sort.fn!(a, b, sort.direction) * modifier);
}

/** Selection key matching `compareVaultItems` (ids, by kind). */
export function vaultItemKey(item: VaultItem<CipherViewLike>): string {
  return item.cipher ? `cipher:${item.cipher.id}` : `collection:${item.collection?.id}`;
}

// --- sorting ----------------------------------------------------------------------------------

function prioritizeCollections<C extends CipherViewLike>(a: VaultItem<C>, b: VaultItem<C>) {
  if (a.collection && !b.collection) {
    return -1;
  }
  if (!a.collection && b.collection) {
    return 1;
  }
  return 0;
}

function compareNames<C extends CipherViewLike>(a: VaultItem<C>, b: VaultItem<C>): number {
  const getName = (item: VaultItem<C>) => item.collection?.name || item.cipher?.name;
  const bName = getName(b);
  return getName(a)?.localeCompare(bName as string) ?? -1;
}

export function sortByName<C extends CipherViewLike>(a: VaultItem<C>, b: VaultItem<C>): number {
  const collectionCompare = prioritizeCollections(a, b);
  if (collectionCompare !== 0) {
    return collectionCompare;
  }
  return compareNames(a, b);
}

export function sortByGroups<C extends CipherViewLike>(
  allGroups: GroupView[],
): (a: VaultItem<C>, b: VaultItem<C>) => number {
  const groupName = (id: string) => allGroups.find((g) => g.id === id)?.name;
  const firstGroupName = (collection: CollectionAdminView): string | null => {
    if (collection.groups.length > 0) {
      return collection.groups.map((group) => groupName(group.id) || "").sort()[0];
    }
    return null;
  };
  return (a, b) => {
    if (
      !(a.collection instanceof CollectionAdminView) &&
      !(b.collection instanceof CollectionAdminView)
    ) {
      return 0;
    }
    const collectionCompare = prioritizeCollections(a, b);
    if (collectionCompare !== 0) {
      return collectionCompare;
    }
    const aGroupName = firstGroupName(a.collection as CollectionAdminView);
    const bGroupName = firstGroupName(b.collection as CollectionAdminView);
    if (aGroupName === null) {
      return 1;
    }
    if (bGroupName === null) {
      return -1;
    }
    return aGroupName.localeCompare(bGroupName);
  };
}

const PERMISSION_ORDER = [
  CollectionPermission.Manage,
  CollectionPermission.Edit,
  CollectionPermission.EditExceptPass,
  CollectionPermission.View,
  CollectionPermission.ViewExceptPass,
] as const;

const PRIORITY: Record<string, number> = {
  [CollectionPermission.Manage]: 5,
  [CollectionPermission.Edit]: 4,
  [CollectionPermission.EditExceptPass]: 3,
  [CollectionPermission.View]: 2,
  [CollectionPermission.ViewExceptPass]: 1,
  NoAccess: 0,
};

/** `getCollectionPermission` (the table's, used for sorting). */
export function collectionPermission(
  collection: CollectionView,
  organizations: Organization[],
): ItemPermission {
  const organization = orgOf(organizations, collection.organizationId);
  if (collection.id == Unassigned && organization?.canEditUnassignedCiphers) {
    return CollectionPermission.Edit;
  }
  if (collection.assigned) {
    return convertToPermission(collection)!;
  }
  return "NoAccess";
}

/** Assigned collections among the cipher's collection ids. */
function assignedCollectionsOf(cipher: CipherViewLike, collections: CollectionView[]) {
  return (collections ?? []).filter(
    (collection) =>
      collection.assigned && (cipher.collectionIds as string[]).some((id) => collection.id === id),
  );
}

/** `getCipherPermission` (the table's, used for sorting). */
export function cipherPermission(
  cipher: CipherViewLike,
  allCollections: CollectionView[],
): ItemPermission {
  if (!cipher.organizationId || cipher.collectionIds.length === 0) {
    return CollectionPermission.Manage;
  }
  const filtered = assignedCollectionsOf(cipher, allCollections);
  if (filtered.length === 1) {
    return convertToPermission(filtered[0])!;
  }
  if (filtered.length > 0) {
    const permissions = filtered.map((collection) => convertToPermission(collection));
    return PERMISSION_ORDER.find((perm) => permissions.includes(perm))!;
  }
  return "NoAccess";
}

export function sortByPermissions<C extends CipherViewLike>(
  allOrganizations: Organization[],
  allCollections: CollectionView[],
): (a: VaultItem<C>, b: VaultItem<C>) => number {
  const priority = (item: VaultItem<C>) => {
    const permission = item.collection
      ? collectionPermission(item.collection, allOrganizations)
      : cipherPermission(item.cipher!, allCollections);
    return PRIORITY[permission as string] ?? -1;
  };
  return (a, b) => {
    const collectionCompare = prioritizeCollections(a, b);
    if (collectionCompare !== 0) {
      return collectionCompare;
    }
    const priorityA = priority(a);
    const priorityB = priority(b);
    if (priorityA !== priorityB) {
      return priorityA - priorityB;
    }
    return compareNames(a, b);
  };
}

// --- bulk delete (legacy `showDelete`) --------------------------------------------------------

/** `showDelete`, kept for parity (the Angular getter is unused by the template). */
export function showDelete<C extends CipherViewLike>(
  selected: VaultItem<C>[],
  ctx: CipherPermissionContext,
): boolean {
  if (selected.length === 0) {
    return true;
  }
  const hasPersonalItems = selected.some(({ cipher }) => !cipher?.organizationId);
  const uniqueCipherOrgIds = new Set(
    selected.flatMap((i): string[] =>
      i.cipher?.organizationId ? [i.cipher.organizationId as string] : [],
    ),
  );
  const canManageCollectionCiphers = selected
    .filter((item) => item.cipher)
    .every(({ cipher }) => canManageCollection(cipher!, ctx));
  const canDeleteCollections = selected
    .filter((item) => item.collection)
    .every((item) => item.collection && canDeleteCollection(item.collection, ctx.allOrganizations));
  const userCanDeleteAccess = canManageCollectionCiphers && canDeleteCollections;
  return (
    userCanDeleteAccess || (hasPersonalItems && (!uniqueCipherOrgIds.size || userCanDeleteAccess))
  );
}

// --- cipher row (VaultCipherRowComponent) -----------------------------------------------------

export type CipherRowFlags = {
  viewingOrgVault: boolean;
  userCanArchive: boolean;
  canEditCipher: boolean;
  canAssignCollections: boolean;
  cloneable: boolean;
  enforceOrgDataOwnershipPolicy: boolean;
  useEvents: boolean;
  hasOrganizations: boolean;
};

export function cipherRowRules(cipher: CipherViewLike, flags: CipherRowFlags) {
  const archived = CipherViewLikeUtils.isArchived(cipher);
  const deleted = CipherViewLikeUtils.isDeleted(cipher);
  const hasAttachments = CipherViewLikeUtils.hasAttachments(cipher);
  return {
    isDeleted: deleted,
    isPartial: CipherViewLikeUtils.isPartial(cipher),
    decryptionFailure: CipherViewLikeUtils.decryptionFailure(cipher),
    hasAttachments,
    showFixOldAttachments: !!(
      (cipher as { hasOldAttachments?: boolean }).hasOldAttachments && cipher.organizationId == null
    ),
    showArchiveButton: !flags.viewingOrgVault && !archived && !deleted,
    showUnArchiveButton: !flags.viewingOrgVault && archived && !deleted,
    showAttachments:
      (archived && !flags.userCanArchive) || deleted
        ? false
        : flags.canEditCipher || hasAttachments,
    showAssignToCollections: !!(flags.hasOrganizations && flags.canAssignCollections && !deleted),
    showClone:
      archived && (!flags.userCanArchive || flags.enforceOrgDataOwnershipPolicy)
        ? false
        : !!flags.cloneable && !deleted,
    showEventLogs: !!(flags.useEvents && cipher.organizationId),
    showFavorite: !(flags.viewingOrgVault || (archived && !flags.userCanArchive) || deleted),
    canLaunch: CipherViewLikeUtils.canLaunch(cipher),
    launchUri: CipherViewLikeUtils.getLaunchUri(cipher),
    clickAction: CipherViewLikeUtils.decryptionFailure(cipher) ? "showFailedToDecrypt" : "view",
  };
}

/** `showCheckbox` of the cipher row. */
export function cipherShowCheckbox(
  cipher: CipherViewLike,
  viewingOrgVault: boolean,
  organization: Organization | undefined,
): boolean {
  if (!viewingOrgVault || !organization) {
    return true;
  }
  return !!(organization.canEditAllCiphers || (cipher.edit && cipher.viewPassword));
}

const permissionLabel = (
  i18n: Pick<I18nService, "t">,
  perm: CollectionPermission | undefined,
  vfo1: boolean,
) =>
  i18n.t(
    permissionLabelId(
      getPermissionList().find((p) => p.perm === perm),
      vfo1,
    )!,
  );

/** The cipher row's permission column text. */
export function cipherPermissionText(
  cipher: CipherViewLike,
  collections: CollectionView[],
  i18n: Pick<I18nService, "t">,
  vfo1: boolean,
): string {
  if (!cipher.organizationId || cipher.collectionIds.length === 0) {
    return permissionLabel(i18n, CollectionPermission.Manage, vfo1);
  }
  const filtered = assignedCollectionsOf(cipher, collections);
  if (filtered.length === 1) {
    return permissionLabel(i18n, convertToPermission(filtered[0]), vfo1);
  }
  if (filtered.length > 1) {
    const perms = filtered.map((collection) => convertToPermission(collection));
    const highest = PERMISSION_ORDER.find((perm) => perms.includes(perm));
    return permissionLabel(i18n, highest, vfo1);
  }
  return i18n.t("noAccess");
}

/** The cipher row's permission tooltip: one line per assigned collection, when more than one. */
export function cipherPermissionTooltip(
  cipher: CipherViewLike,
  collections: CollectionView[],
  i18n: Pick<I18nService, "t">,
  vfo1: boolean,
): string | undefined {
  if (!cipher.organizationId || cipher.collectionIds.length === 0) {
    return undefined;
  }
  const filtered = assignedCollectionsOf(cipher, collections);
  if (filtered.length <= 1) {
    return undefined;
  }
  return filtered
    .map(
      (collection) =>
        `${collection.name}: ${permissionLabel(i18n, convertToPermission(collection), vfo1)}`,
    )
    .join("\n");
}

// --- collection row (VaultCollectionRowComponent) ---------------------------------------------

export function collectionShowAddAccess(
  collection: CollectionView,
  organization: Organization | undefined,
): boolean {
  if (collection.id == Unassigned) {
    return false;
  }
  if (collection instanceof CollectionAdminView) {
    return !!(
      !organization?.allowAdminAccessToAllCollectionItems &&
      collection.unmanaged &&
      organization?.canEditUnmanagedCollections
    );
  }
  return false;
}

export function collectionPermissionText(
  collection: CollectionView,
  organization: Organization | undefined,
  i18n: Pick<I18nService, "t">,
  vfo1: boolean,
): string {
  if (collection.id == Unassigned && organization?.canEditUnassignedCiphers) {
    return i18n.t("editItems");
  }
  if ((collection as CollectionAdminView).assigned) {
    return permissionLabel(i18n, convertToPermission(collection), vfo1);
  }
  return i18n.t("noAccess");
}

export function collectionPermissionTooltip(
  collection: CollectionView,
  i18n: Pick<I18nService, "t">,
  vfo1: boolean,
): string {
  if (collection.id == Unassigned) {
    return i18n.t(vfo1 ? "sharedFolderAdminConsoleManaged" : "collectionAdminConsoleManaged");
  }
  return "";
}

export function collectionGroups(collection: CollectionView) {
  return collection instanceof CollectionAdminView ? collection.groups : [];
}

/** `Vfo1TerminologyService.collectionQueryParams`. */
export function collectionQueryParams(
  collectionId: string | null | undefined,
  vfo1: boolean,
): { collectionId: string | null; sharedFolderId: string | null } {
  const value = collectionId ?? null;
  return vfo1
    ? { sharedFolderId: value, collectionId: null }
    : { collectionId: value, sharedFolderId: null };
}
